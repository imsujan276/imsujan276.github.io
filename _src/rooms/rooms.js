/* Rooms for online games: a small Cloudflare Worker with two Durable Objects.

   The server only passes messages between the players of a room. The games run in
   each player's browser, and the browser of the player who made the room (the host)
   decides everything that needs one answer: dice, dealing, computer players.

   POST /api/rooms/create            {"game": "chess", "max": 2}  ->  {"code", "token", "seat"}
   GET  /api/rooms/ABCD/ws?token=... WebSocket. The server speaks first with "welcome".
   GET  /api/rooms/health            {"ok": true}
   GET  /api/rooms/match/GAME/ws?min=2&max=4   WebSocket: Quick match, a queue for players
                                     who want a game with anyone. When enough are
                                     waiting, a room is opened and each is told its code:
                                     {t:"queued", waiting} {t:"matched", code, token?, host, expect}
                                     {t:"timeout"} {t:"error", code, text}

   Cloudflare's free plan allows 100,000 Worker requests and 100,000 Durable Object
   requests a day. The Budget object counts every request this service causes and
   refuses everything once DAILY_BUDGET (60,000) is used, so the free limits are never
   reached. When anything goes wrong it refuses too. Details: README.md next to this file.

   Messages (JSON text):
   from a player  {t:"msg", to:"all"|"host"|seat, data}  {t:"start", config}  {t:"leave"}
                  {t:"kick", seat}  {t:"hello"}  {t:"ping"}
   from the room  {t:"welcome", code, game, max, seat, token, host, seats, started, config}
                  {t:"join", seat}  {t:"seats", seats}  {t:"start", config, seats}
                  {t:"msg", from, data}  {t:"pong"}  {t:"warn", code}
                  {t:"error", code, text}  {t:"closed", reason, text} */

const SITE_ORIGIN = "https://sujangainju.com.np";
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";   // 24 letters, without I and O
const CHUNK = 50;          // operations a room gets from Budget at a time
const LOW = 20;            // a room asks for the next chunk when fewer than this are left
const CREATE_COST = 4;     // Worker request, Budget call, Room set-up, the room's closing report
const JOIN_COST = 3;       // Worker request, Budget call, Room request (each WebSocket upgrade)
const CHUNK_CALL = 1;      // the room's own call to Budget for a chunk
const REFUND_KEEP = 10;    // kept back from a closing room's refund, for messages still on the way
const MAX_SOCKETS = 6;
const MAX_BYTES = 8192;
const MAX_RATE = 30;       // messages a second from one connection
const MAX_STRIKES = 5;     // seconds over the rate before the connection is closed
const IDLE_MS = 15 * 60 * 1000;
const LIFE_MS = 3 * 60 * 60 * 1000;
const GRACE_MS = 60 * 1000;
const STALE_MS = LIFE_MS + 10 * 60 * 1000;   // Budget forgets a room that never said goodbye
const CALL_MS = 5000;
const QUEUE_COST = 3;      // Worker request, Budget call, Match request (each queue connection)
const OP_COST = 2;         // one Match event (alarm, message, closing) and its call to Budget
const MAX_WAITING = 8;     // people in one queue at once
const WAIT_MS = 2 * 60 * 1000;   // nobody found in 2 minutes: the queue lets them go
const FILL_MS = 12 * 1000;       // games for more than 2: wait this long for extra players

const TEXT = {
  budget: "Online play has reached today's free limit. You can keep playing on one device; it opens again after 00:00 UTC.",
  rooms: "All online rooms are in use right now. Try again in a few minutes, or play on one device.",
  busy: "Too many tries from this device in a minute. Wait a moment and try again.",
  unavailable: "Online play is not available right now. You can keep playing on one device.",
  not_found: "There is no room with that code. Check the code, or ask for a new link.",
  full: "That room is full.",
  started: "That game has already started.",
  closed: "That room has closed.",
  host_left: "The host left, so the room has closed.",
  idle: "The room closed after 15 minutes without a move.",
  lifetime: "The room closed after 3 hours. Make a new room to keep playing.",
  kicked: "The host removed you from the room.",
  replaced: "This room was opened in another tab.",
  rate: "Too many messages. The connection was closed.",
  bad_request: "Something was wrong with that request.",
  origin: "Online play only works on sujangainju.com.np.",
  queue_full: "Lots of people are looking for a game right now. Try again in a minute, or make a room for friends.",
  no_match: "Nobody else is looking for this game right now."
};

// Time comes from here, so tests can move the clock (day changes, alarms).
export const clock = { now: () => Date.now() };

function utcDay(t) { return new Date(t).toISOString().slice(0, 10); }
function limitOf(v) { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0; }

function randomCode() {
  let out = "";
  const b = new Uint8Array(1);
  while (out.length < 4) {
    crypto.getRandomValues(b);
    if (b[0] < 240) out += ALPHABET[b[0] % 24];   // 240 = 24 * 10, so every letter is equally likely
  }
  return out;
}
function validCode(c) { return typeof c === "string" && c.length === 4 && [...c].every((ch) => ALPHABET.includes(ch)); }

function newToken() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

function originOk(origin, env) {
  if (origin === SITE_ORIGIN) return true;
  return env.DEV === "1" && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin || "");
}

function json(status, body, origin) {
  const headers = { "Content-Type": "application/json", "Cache-Control": "no-store" };
  if (origin) { headers["Access-Control-Allow-Origin"] = origin; headers.Vary = "Origin"; }
  return new Response(JSON.stringify(body), { status, headers });
}

function refusal(code) { return { error: code, text: TEXT[code] || TEXT.unavailable }; }

function byteLength(s) { return s.length * 3 <= MAX_BYTES ? s.length : new TextEncoder().encode(s).length; }

function withTimeout(promise) {
  let t;
  return Promise.race([promise, new Promise((_, no) => { t = setTimeout(() => no(new Error("timeout")), CALL_MS); })])
    .finally(() => clearTimeout(t));
}

// One call to the Budget object. Throws on any problem, so callers refuse.
async function callBudget(env, op, body) {
  const stub = env.BUDGET.get(env.BUDGET.idFromName("budget"));
  const res = await withTimeout(stub.fetch("https://budget/" + op, { method: "POST", body: JSON.stringify(body) }));
  if (res.status !== 200) throw new Error("budget " + res.status);
  return res.json();
}

function roomStub(env, code) { return env.ROOMS.get(env.ROOMS.idFromName(code)); }

// A WebSocket that only says why it cannot join, then closes. A browser cannot read
// the reply to a refused upgrade, so this is how it learns the reason.
function refuseSocket(code) {
  const pair = new WebSocketPair();
  const client = pair[0], server = pair[1];
  server.accept();
  server.send(JSON.stringify({ t: "error", ...refusal(code), code }));
  server.close(4000, code);
  return new Response(null, { status: 101, webSocket: client });
}

/* --- Worker ------------------------------------------------------------------------ */

// Set when Budget says the day is used up, so this copy of the Worker stops asking
// for a while (until 00:00 UTC, or 5 minutes, as rooms that close give some back).
export const cache = { refusedUntil: 0 };
const REFUSED_MS = 5 * 60 * 1000;
function refusedNow() { return clock.now() < cache.refusedUntil; }
function rememberRefusal() {
  const now = clock.now(), midnight = Date.parse(utcDay(now)) + 86400000;
  cache.refusedUntil = Math.min(midnight, now + REFUSED_MS);
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env || {});
    } catch (e) {
      return json(503, refusal("unavailable"));
    }
  }
};

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "");
  const origin = request.headers.get("Origin") || "";
  const allowed = originOk(origin, env);

  // Each visitor may make about 20 requests a minute (creating, joining, reconnecting).
  // Messages inside a room do not come through here. This stops one visitor from
  // spending the free allowance on refused requests.
  if (env.VISITORS) {
    const who = request.headers.get("CF-Connecting-IP") || "unknown";
    const { success } = await env.VISITORS.limit({ key: who });
    if (!success) return json(429, refusal("busy"), allowed ? origin : null);
  }
  if (path === "/api/rooms/health" && request.method === "GET") return json(200, { ok: true }, allowed ? origin : null);
  if (!allowed) return json(403, refusal("origin"));
  if (path === "/api/rooms/create") {
    if (request.method !== "POST") return json(405, refusal("bad_request"), origin);
    return create(request, env, origin);
  }
  const q = /^\/api\/rooms\/match\/([a-z0-9-]{1,24})\/ws$/.exec(path);
  if (q && request.method === "GET") return queue(request, env, q[1], url);
  const m = /^\/api\/rooms\/([A-Za-z]{4})\/ws$/.exec(path);
  if (m && request.method === "GET") return connect(request, env, m[1].toUpperCase(), url);
  return json(404, refusal("bad_request"), origin);
}

async function readJson(request) {
  const text = await request.text();
  if (text.length > 1024) return {};
  try { return JSON.parse(text) || {}; } catch (e) { return {}; }
}

async function create(request, env, origin) {
  const body = await readJson(request);
  const game = typeof body.game === "string" && /^[a-z0-9-]{1,24}$/.test(body.game) ? body.game : "";
  const max = Math.floor(Number(body.max));
  if (!game || !(max >= 2 && max <= MAX_SOCKETS)) return json(400, refusal("bad_request"), origin);
  if (refusedNow()) return json(429, refusal("budget"), origin);
  const r = await openRoom(env, game, max);
  if (r.error) return json(r.error === "budget" || r.error === "rooms" ? 429 : 503, refusal(r.error), origin);
  return json(200, { code: r.code, token: r.token, seat: 0 }, origin);
}

// Opens a room (paid for through Budget). {code, token} for its host, or {error}.
async function openRoom(env, game, max) {
  // Three codes to choose from, so a code already in use never needs another call.
  const codes = [randomCode(), randomCode(), randomCode()];
  let grant;
  try { grant = await callBudget(env, "grant", { kind: "create", codes }); } catch (e) { return { error: "unavailable" }; }
  if (!grant.ok) {
    if (grant.reason === "budget") rememberRefusal();
    return { error: grant.reason };
  }
  const code = grant.code, token = newToken();
  let res = null;
  try {
    res = await withTimeout(roomStub(env, code).fetch("https://room/init", {
      method: "POST",
      body: JSON.stringify({ code, game, max, token, day: grant.day, left: grant.chunk })
    }));
  } catch (e) { res = null; }
  if (!res || res.status !== 200) {
    // The room never opened: give its place back (this call was paid for in CREATE_COST).
    try { await callBudget(env, "close", { code, refund: 0, day: grant.day }); } catch (e) { /* forgotten after STALE_MS */ }
    return { error: "unavailable" };
  }
  return { code, token };
}

// Quick match: one queue for each game and number of players.
async function queue(request, env, game, url) {
  if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") return json(426, refusal("bad_request"));
  const max = Math.floor(Number(url.searchParams.get("max"))), min = Math.floor(Number(url.searchParams.get("min")) || 2);
  if (!(max >= 2 && max <= MAX_SOCKETS && min >= 2 && min <= max)) return refuseSocket("bad_request");
  if (refusedNow()) return refuseSocket("budget");
  let grant;
  try { grant = await callBudget(env, "grant", { kind: "queue" }); } catch (e) { return refuseSocket("unavailable"); }
  if (!grant.ok) {
    if (grant.reason === "budget") rememberRefusal();
    return refuseSocket(grant.reason);
  }
  const key = game + ":" + min + ":" + max;
  return env.MATCH.get(env.MATCH.idFromName(key)).fetch(new Request("https://match/" + key, request));
}

async function connect(request, env, code) {
  if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") return json(426, refusal("bad_request"));
  if (!validCode(code)) return refuseSocket("not_found");
  if (refusedNow()) return refuseSocket("budget");
  let grant;
  try { grant = await callBudget(env, "grant", { kind: "join", code }); } catch (e) { return refuseSocket("unavailable"); }
  if (!grant.ok) {
    if (grant.reason === "budget") rememberRefusal();
    return refuseSocket(grant.reason);
  }
  return roomStub(env, code).fetch(request);
}

/* --- Budget: one object for the whole site ----------------------------------------- */

export class Budget {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.ledger = { day: "", used: 0 };
    this.rooms = {};
    this.denied = 0;
    this.ready = state.blockConcurrencyWhile(async () => {
      const got = await state.storage.get(["day", "rooms"]);
      this.ledger = got.get("day") || this.ledger;
      this.rooms = got.get("rooms") || {};
    });
  }

  async fetch(request) {
    try {
      await this.ready;
      const op = new URL(request.url).pathname.slice(1);
      const body = request.method === "POST" ? JSON.parse(await request.text() || "{}") : {};
      const out = await this.handle(op, body);
      return new Response(JSON.stringify(out), { headers: { "Content-Type": "application/json" } });
    } catch (e) {
      return new Response(JSON.stringify({ ok: false, reason: "unavailable" }), { status: 500 });
    }
  }

  limit() { return limitOf(this.env.DAILY_BUDGET); }
  maxRooms() { return limitOf(this.env.MAX_ROOMS); }

  async handle(op, body) {
    const now = clock.now(), today = utcDay(now);
    if (this.ledger.day !== today) { this.ledger = { day: today, used: 0 }; this.denied = 0; }   // 00:00 UTC
    for (const c in this.rooms) if (now - this.rooms[c] > STALE_MS) delete this.rooms[c];
    if (op === "grant") return this.grant(body, today, now);
    if (op === "close") return this.close(body, today);
    if (op === "status") {
      return { ok: true, day: today, used: this.ledger.used, limit: this.limit(), denied: this.denied, rooms: Object.keys(this.rooms).length };
    }
    return this.deny("bad_request");
  }

  deny(reason) { this.denied++; return { ok: false, reason }; }

  async grant(body, today, now) {
    let cost, chunk = 0, code = "";
    if (body.kind === "create") { chunk = CHUNK; cost = CREATE_COST + CHUNK; }
    else if (body.kind === "join") cost = JOIN_COST;
    else if (body.kind === "chunk") { chunk = CHUNK; cost = CHUNK_CALL + CHUNK; }
    else if (body.kind === "queue") cost = QUEUE_COST;
    else if (body.kind === "op") cost = OP_COST;
    else return this.deny("bad_request");

    if (this.ledger.used + cost > this.limit()) return this.deny("budget");
    if (body.kind === "queue" || body.kind === "op") {
      this.ledger.used += cost;
      await this.state.storage.put({ day: this.ledger });
      return { ok: true, day: today, used: this.ledger.used };
    }
    if (body.kind === "create") {
      if (Object.keys(this.rooms).length >= this.maxRooms()) return this.deny("rooms");
      code = (Array.isArray(body.codes) ? body.codes : []).find((c) => validCode(c) && !this.rooms[c]) || "";
      if (!code) return this.deny("unavailable");
    } else {
      code = String(body.code || "");
      if (!this.rooms[code]) return this.deny(body.kind === "join" ? "not_found" : "closed");
    }
    this.ledger.used += cost;
    if (body.kind === "create") this.rooms[code] = now;
    // Saved before the answer goes out, so a restart never loses count.
    await this.state.storage.put(body.kind === "create" ? { day: this.ledger, rooms: this.rooms } : { day: this.ledger });
    return { ok: true, code, day: today, chunk, used: this.ledger.used };
  }

  async close(body, today) {
    const code = String(body.code || "");
    delete this.rooms[code];
    // Unspent operations of today come back. Never more than one chunk.
    const refund = Math.min(CHUNK, Math.max(0, Math.floor(Number(body.refund)) || 0));
    if (body.day === today && refund) this.ledger.used = Math.max(0, this.ledger.used - refund);
    await this.state.storage.put({ day: this.ledger, rooms: this.rooms });
    return { ok: true };
  }
}

/* --- Room: one object for each room code ------------------------------------------- */

function att(ws) {
  try { return ws.deserializeAttachment() || {}; } catch (e) { return {}; }
}

export class Room {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.meta = undefined;    // room details, kept in storage until the room closes
    this.ledger = null;       // { day, left, at, v }: operations left and the last activity
    this.rate = new Map();
    this.refilling = null;
    this.closing = false;
    this.refused = "budget";
  }

  async load() {
    if (this.meta === undefined) this.meta = (await this.state.storage.get("meta")) || null;
    return this.meta;
  }

  // The newest count is found on the open connections (it is saved on each of them
  // after every message, which is free) or in storage. If none is found, nothing is
  // left and the room asks Budget again, which can only count too much, never too little.
  ensureLedger(extra) {
    if (this.ledger) return;
    let best = this.meta.ledger || { day: "", left: 0, at: this.meta.created, v: 0 };
    const all = this.state.getWebSockets().concat(extra ? [extra] : []);
    for (const ws of all) {
      const lg = att(ws).lg;
      if (lg && lg.v > best.v) best = lg;
    }
    this.ledger = { ...best };
  }

  saveLedger() {
    for (const ws of this.state.getWebSockets()) {
      try { ws.serializeAttachment({ ...att(ws), lg: this.ledger }); } catch (e) { /* closed */ }
    }
  }

  async saveMeta() {
    this.meta.ledger = { ...this.ledger };
    await this.state.storage.put("meta", this.meta);
  }

  // Pay for n operations from this room's allowance. False: stop the room.
  async spend(n) {
    const lg = this.ledger, today = utcDay(clock.now());
    if (lg.day !== today) { lg.day = today; lg.left = 0; }   // yesterday's allowance does not count today
    let paid = false;
    if (lg.left >= n) { lg.left -= n; paid = true; }
    lg.v++;
    if (lg.left < LOW) {
      const ok = await this.refill();
      if (!ok) return false;
      if (!paid) {
        if (this.ledger.left < n) return false;
        this.ledger.left -= n;
      }
    }
    return true;
  }

  refill() {
    if (!this.refilling) {
      this.refilling = (async () => {
        try {
          const r = await callBudget(this.env, "grant", { kind: "chunk", code: this.meta.code });
          if (!r.ok) { this.refused = r.reason === "budget" ? "budget" : "unavailable"; return false; }
          if (this.ledger.day !== r.day) { this.ledger.day = r.day; this.ledger.left = 0; }
          this.ledger.left += r.chunk;
          this.ledger.v++;
          await this.saveMeta();
          return true;
        } catch (e) {
          this.refused = "unavailable";
          return false;
        } finally {
          this.refilling = null;
        }
      })();
    }
    return this.refilling;
  }

  async fetch(request) {
    try {
      const url = new URL(request.url);
      if (url.pathname === "/init" && request.method === "POST") return await this.init(JSON.parse(await request.text()));
      if ((request.headers.get("Upgrade") || "").toLowerCase() === "websocket") return await this.join(url);
      return json(404, refusal("bad_request"));
    } catch (e) {
      return json(500, refusal("unavailable"));
    }
  }

  async init(b) {
    if (await this.load()) return json(409, refusal("unavailable"));
    const now = clock.now();
    this.closing = false;
    this.rate.clear();
    this.ledger = { day: b.day, left: b.left, at: now, v: 1 };
    this.meta = {
      code: b.code, game: b.game, max: b.max, created: now, host: 0,
      tokens: { 0: b.token },     // seat -> token; null marks a seat whose player left a started game
      live: {},                   // seat -> id of its current connection
      gone: { 0: now + GRACE_MS },   // seat -> time its player must be back by (the host must arrive)
      started: false, config: null, ledger: null
    };
    await this.saveMeta();
    await this.schedule();
    return json(200, { ok: true });
  }

  seatList() {
    const m = this.meta, out = [];
    for (let s = 0; s < m.max; s++) {
      if (!(s in m.tokens)) continue;
      out.push({ seat: s, online: !!m.live[s], left: m.tokens[s] === null });
    }
    return out;
  }

  liveSockets() {
    return this.state.getWebSockets().filter((ws) => { const a = att(ws); return this.meta.live[a.seat] === a.id; });
  }

  send(ws, obj) { try { ws.send(JSON.stringify(obj)); } catch (e) { /* closed */ } }

  broadcast(obj, except) {
    const text = JSON.stringify(obj);
    for (const ws of this.liveSockets()) if (ws !== except) { try { ws.send(text); } catch (e) { /* closed */ } }
  }

  async join(url) {
    const meta = await this.load();
    if (!meta || this.closing) return refuseSocket("not_found");
    this.ensureLedger();
    let token = url.searchParams.get("token") || "", seat = -1;
    for (const s in meta.tokens) if (token && meta.tokens[s] === token) seat = +s;
    if (seat < 0) {
      if (meta.started) return refuseSocket("started");
      for (let s = 0; s < meta.max && seat < 0; s++) if (!(s in meta.tokens)) seat = s;
      if (seat < 0) return refuseSocket("full");
      token = newToken();
    }
    const others = this.liveSockets().filter((ws) => att(ws).seat !== seat);
    if (others.length >= MAX_SOCKETS) return refuseSocket("full");
    // The same seat coming back (a reload, another tab) replaces its old connection.
    for (const ws of this.liveSockets()) {
      if (att(ws).seat === seat) { this.send(ws, { t: "error", code: "replaced", text: TEXT.replaced }); try { ws.close(4001, "replaced"); } catch (e) { /* closed */ } }
    }
    const pair = new WebSocketPair();
    const client = pair[0], server = pair[1];
    const id = newToken().slice(0, 12);
    meta.tokens[seat] = token;
    meta.live[seat] = id;
    delete meta.gone[seat];
    this.state.acceptWebSocket(server);
    server.serializeAttachment({ seat, id, lg: this.ledger });
    await this.saveMeta();
    await this.schedule();
    const seats = this.seatList();
    this.send(server, { t: "welcome", code: meta.code, game: meta.game, max: meta.max, seat, token, host: meta.host, seats, started: meta.started, config: meta.config });
    this.broadcast({ t: "join", seat }, server);
    this.broadcast({ t: "seats", seats }, server);
    return new Response(null, { status: 101, webSocket: client });
  }

  limited(id, now) {
    let r = this.rate.get(id);
    if (!r || now - r.start >= 1000) {
      r = { start: now, n: 0, warned: false, strikes: r ? r.strikes : 0 };
      this.rate.set(id, r);
    }
    r.n++;
    if (r.n <= MAX_RATE) return 0;
    if (r.warned) return 1;
    r.warned = true;
    r.strikes++;
    return r.strikes >= MAX_STRIKES ? 3 : 2;
  }

  async webSocketMessage(ws, message) {
    const meta = await this.load();
    if (!meta || this.closing) { try { ws.close(4000, "closed"); } catch (e) { /* closed */ } return; }
    this.ensureLedger(ws);
    // Every message is a request, whatever it says, so it is paid for first.
    if (!(await this.spend(1))) return this.closeRoom(this.refused);
    try {
      await this.handle(ws, message, meta);
    } finally {
      if (!this.closing) this.saveLedger();
    }
  }

  async handle(ws, message, meta) {
    const a = att(ws), now = clock.now();
    if (meta.live[a.seat] !== a.id) return;   // an old connection of a seat that came back
    const over = this.limited(a.id, now);
    if (over) {
      if (over >= 2) this.send(ws, { t: "warn", code: "rate" });
      if (over === 3) { this.send(ws, { t: "error", code: "rate", text: TEXT.rate }); try { ws.close(4002, "rate"); } catch (e) { /* closed */ } }
      return;
    }
    if (typeof message !== "string" || byteLength(message) > MAX_BYTES) { this.send(ws, { t: "warn", code: "too_big" }); return; }
    let m;
    try { m = JSON.parse(message); } catch (e) { m = null; }
    if (!m || typeof m !== "object") { this.send(ws, { t: "warn", code: "bad" }); return; }

    if (m.t === "ping" || m.t === "hello") { this.send(ws, { t: "pong" }); return; }   // not activity
    this.ledger.at = now;
    const host = a.seat === meta.host;
    if (m.t === "msg") {
      const out = JSON.stringify({ t: "msg", from: a.seat, data: m.data === undefined ? null : m.data });
      const to = m.to === "host" ? meta.host : m.to;
      for (const s of this.liveSockets()) {
        const seat = att(s).seat;
        if (to === "all" ? s !== ws : seat === to) { try { s.send(out); } catch (e) { /* closed */ } }
      }
    } else if (m.t === "start" && host) {
      meta.started = true;
      meta.config = m.config === undefined ? null : m.config;
      // A seat that is still away when the game starts keeps its place (it may come back).
      await this.saveMeta();
      this.broadcast({ t: "start", config: meta.config, seats: this.seatList() });
    } else if (m.t === "leave") {
      if (host) return this.closeRoom("host_left");
      await this.removeSeat(a.seat, ws, null);
    } else if (m.t === "kick" && host && Number.isInteger(m.seat) && m.seat !== meta.host && m.seat in meta.tokens) {
      const target = this.liveSockets().find((s) => att(s).seat === m.seat);
      await this.removeSeat(m.seat, target, "kicked");
    } else {
      this.send(ws, { t: "warn", code: "bad" });
    }
  }

  async removeSeat(seat, ws, why) {
    const meta = this.meta;
    if (meta.started) meta.tokens[seat] = null; else delete meta.tokens[seat];
    delete meta.live[seat];
    delete meta.gone[seat];
    if (ws) {
      if (why) this.send(ws, { t: "error", code: why, text: TEXT[why] });
      try { ws.close(why ? 4003 : 1000, why || "left"); } catch (e) { /* closed */ }
    }
    await this.saveMeta();
    this.broadcast({ t: "seats", seats: this.seatList() });
  }

  async webSocketClose(ws, code, reason) {
    try { ws.close(1000, "bye"); } catch (e) { /* already closed */ }
    const meta = await this.load();
    if (!meta || this.closing) return;
    this.ensureLedger(ws);
    if (!(await this.spend(1))) return this.closeRoom(this.refused);
    const a = att(ws);
    this.rate.delete(a.id);
    if (meta.live[a.seat] !== a.id) { this.saveLedger(); return; }
    delete meta.live[a.seat];
    meta.gone[a.seat] = clock.now() + GRACE_MS;   // keep the seat for a minute
    this.saveLedger();
    await this.saveMeta();                        // the count is safe even if nobody is left
    await this.schedule();
    this.broadcast({ t: "seats", seats: this.seatList() });
  }

  async webSocketError(ws) { return this.webSocketClose(ws, 1006, "error"); }

  async alarm() {
    const meta = await this.load();
    if (!meta || this.closing) return;
    this.ensureLedger();
    if (!(await this.spend(1))) return this.closeRoom(this.refused);
    const now = clock.now();
    if (now >= meta.created + LIFE_MS) return this.closeRoom("lifetime");
    if (now >= this.ledger.at + IDLE_MS) return this.closeRoom("idle");
    let changed = false;
    for (const s in meta.gone) {
      if (now < meta.gone[s]) continue;
      if (+s === meta.host) return this.closeRoom("host_left");
      delete meta.gone[s];
      if (!meta.started) delete meta.tokens[s];   // in the lobby the place opens for someone else
      changed = true;
    }
    this.saveLedger();
    await this.saveMeta();
    await this.schedule();
    if (changed) this.broadcast({ t: "seats", seats: this.seatList() });
  }

  // One alarm: the next of "idle", "3 hours" and "must be back by".
  async schedule() {
    const m = this.meta;
    let t = Math.min(m.created + LIFE_MS, this.ledger.at + IDLE_MS);
    for (const s in m.gone) t = Math.min(t, m.gone[s]);
    await this.state.storage.setAlarm(t);
  }

  async closeRoom(reason) {
    if (this.closing || !this.meta) return;
    this.closing = true;
    const meta = this.meta, lg = this.ledger || { day: "", left: 0 };
    const text = JSON.stringify({ t: "closed", reason, text: TEXT[reason] || TEXT.closed });
    for (const ws of this.state.getWebSockets()) {
      try { ws.send(text); ws.close(4000, reason); } catch (e) { /* closed */ }
    }
    this.meta = null;
    this.ledger = null;
    try { await this.state.storage.deleteAlarm(); await this.state.storage.deleteAll(); } catch (e) { /* nothing left to keep */ }
    try {
      await callBudget(this.env, "close", { code: meta.code, refund: Math.max(0, lg.left - REFUND_KEEP), day: lg.day });
    } catch (e) { /* Budget forgets the room after STALE_MS */ }
  }
}

/* --- Match: the Quick match queue for one game and number of players ----------------- */

// Waiting people are WebSocket connections (free while idle). Every event this object
// handles is paid for through Budget first; if Budget says no, everyone is let go.
export class Match {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.forming = false;
    this.k = "";
  }

  // Its queue ("game:min:max") comes with the first request and is kept for alarms.
  async loadKey(fromUrl) {
    if (!this.k && fromUrl) { this.k = fromUrl; await this.state.storage.put("key", fromUrl); }
    if (!this.k) this.k = (await this.state.storage.get("key")) || "";
    return this.k;
  }
  key() { return this.k; }
  sizes() {
    const parts = this.key().split(":");
    return { game: parts[0], min: Math.max(2, +parts[1] || 2), max: Math.max(2, +parts[2] || 2) };
  }
  waiting() { return this.state.getWebSockets().filter((ws) => !att(ws).done).sort((a, b) => att(a).at - att(b).at); }

  async pay() {
    try { const r = await callBudget(this.env, "grant", { kind: "op" }); if (r.ok) return true; if (r.reason === "budget") rememberRefusal(); } catch (e) { /* refuse */ }
    this.release({ t: "error", code: "budget", text: TEXT.budget });
    return false;
  }

  release(msg) {
    const text = JSON.stringify(msg);
    for (const ws of this.waiting()) { try { ws.serializeAttachment({ ...att(ws), done: true }); ws.send(text); ws.close(4000, msg.code || msg.t); } catch (e) { /* closed */ } }
  }

  tell() {
    const list = this.waiting(), text = JSON.stringify({ t: "queued", waiting: list.length });
    for (const ws of list) { try { ws.send(text); } catch (e) { /* closed */ } }
  }

  async fetch(request) {
    try {
      if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") return json(404, refusal("bad_request"));
      const key = decodeURIComponent(new URL(request.url).pathname.slice(1));
      if (!/^[a-z0-9-]{1,24}:\d:\d$/.test(key)) return refuseSocket("bad_request");
      await this.loadKey(key);
      if (this.waiting().length >= MAX_WAITING) return refuseSocket("queue_full");
      const pair = new WebSocketPair();
      const client = pair[0], server = pair[1];
      this.state.acceptWebSocket(server);
      server.serializeAttachment({ at: clock.now(), id: newToken().slice(0, 12) });
      this.tell();
      await this.check();
      return new Response(null, { status: 101, webSocket: client });
    } catch (e) {
      return refuseSocket("unavailable");
    }
  }

  // Match now if there are enough people, or plan when to.
  async check() {
    if (this.forming) return;
    const { min, max } = this.sizes(), list = this.waiting(), now = clock.now();
    if (list.length >= max || (list.length >= min && (min === max || now >= ((await this.state.storage.get("fillAt")) || Infinity)))) {
      return this.form(list.slice(0, max));
    }
    let next = list.length ? att(list[0]).at + WAIT_MS : null;
    if (list.length >= min) {
      let fillAt = await this.state.storage.get("fillAt");
      if (!fillAt) { fillAt = now + FILL_MS; await this.state.storage.put("fillAt", fillAt); }
      next = Math.min(next, fillAt);
    } else await this.state.storage.delete("fillAt");
    if (next) await this.state.storage.setAlarm(next); else await this.state.storage.deleteAlarm();
  }

  async form(group) {
    this.forming = true;
    try {
      await this.state.storage.delete("fillAt");
      const { game, max } = this.sizes();
      for (const ws of group) { try { ws.serializeAttachment({ ...att(ws), done: true }); } catch (e) { /* closed */ } }
      const r = await openRoom(this.env, game, max);
      group.forEach((ws, i) => {
        const msg = r.error ? { t: "error", code: r.error, text: TEXT[r.error] || TEXT.unavailable }
          : { t: "matched", code: r.code, host: i === 0, token: i === 0 ? r.token : undefined, expect: group.length };
        try { ws.send(JSON.stringify(msg)); ws.close(1000, "matched"); } catch (e) { /* closed */ }
      });
    } finally {
      this.forming = false;
    }
    this.tell();
    await this.check();
  }

  async alarm() {
    await this.loadKey();
    if (!(await this.pay())) return;
    const now = clock.now();
    for (const ws of this.waiting()) {
      if (now >= att(ws).at + WAIT_MS) {
        try { ws.serializeAttachment({ ...att(ws), done: true }); ws.send(JSON.stringify({ t: "timeout", text: TEXT.no_match })); ws.close(4000, "timeout"); } catch (e) { /* closed */ }
      }
    }
    this.tell();
    await this.check();
  }

  // People in the queue send nothing but "leave". Anything is paid for first.
  async webSocketMessage(ws) {
    await this.loadKey();
    if (!(await this.pay())) return;
    try { ws.serializeAttachment({ ...att(ws), done: true }); ws.close(1000, "left"); } catch (e) { /* closed */ }
    this.tell();
    await this.check();
  }

  async webSocketClose(ws) {
    try { ws.close(1000, "bye"); } catch (e) { /* closed */ }
    if (att(ws).done) return;     // matched or let go: already paid for
    try { ws.serializeAttachment({ ...att(ws), done: true }); } catch (e) { /* closed */ }
    await this.loadKey();
    if (!(await this.pay())) return;
    this.tell();
    await this.check();
  }

  async webSocketError(ws) { return this.webSocketClose(ws); }
}

export const LIMITS = { CHUNK, LOW, CREATE_COST, JOIN_COST, CHUNK_CALL, REFUND_KEEP, MAX_SOCKETS, MAX_BYTES, MAX_RATE, IDLE_MS, LIFE_MS, GRACE_MS, ALPHABET, QUEUE_COST, OP_COST, MAX_WAITING, WAIT_MS, FILL_MS };
