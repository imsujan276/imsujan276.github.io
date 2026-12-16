/* Runs the online game rooms on this computer, without Cloudflare and without npm.

   node _src/rooms/dev-server.mjs            ->  http://localhost:8788 and ws://localhost:8788
   DAILY_BUDGET=200 node _src/rooms/dev-server.mjs   a tiny daily budget, to see the limit message
   PORT=8790 MAX_ROOMS=3 node _src/rooms/dev-server.mjs

   It loads the same rooms.js that Cloudflare runs, under a small stand-in for the
   Cloudflare runtime: Durable Objects with storage in memory, alarms with setTimeout,
   the WebSocket Hibernation calls, and a plain WebSocket server (RFC 6455).
   Pages from the site server (http://localhost:4173) may connect.

   Local extras (only here, never on Cloudflare):
   GET /__dev/status                   the Budget's count for today
   GET /__dev/budget?set=200           change the daily budget while it runs */

import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const MAX_FRAME = 64 * 1024;

/* --- Stand-in for the Cloudflare runtime ------------------------------------------- */

const NodeResponse = globalThis.Response;

// Cloudflare lets a Worker answer 101 with a WebSocket; Node's Response does not.
class ShimResponse extends NodeResponse {
  constructor(body, init) {
    if (init && init.status === 101) {
      super(null, { status: 200 });
      this._status = 101;
      this._ws = init.webSocket || null;
    } else super(body, init);
  }
  get status() { return this._status || super.status; }
  get ok() { return this._status ? false : super.ok; }
  get webSocket() { return this._ws || null; }
}

// One end of a WebSocketPair. The end a Durable Object keeps is "server"; the end
// handed back in the 101 answer is "client" and is joined to a real connection.
class FakeSocket {
  constructor() {
    this.peer = null;
    this.readyState = 1;
    this.owner = null;        // { state } when accepted with state.acceptWebSocket
    this.attachment = null;
    this.out = [];            // what this end sent before anyone listened
    this.listener = null;     // (kind, data, code, reason) on the other end
    this.listeners = {};
  }
  accept() { this.accepted = true; }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  send(data) {
    if (this.readyState !== 1) throw new Error("WebSocket is closed");
    const p = this.peer;
    if (p.listener) p.listener("message", data); else p.out.push(["message", data]);
  }
  close(code, reason) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    if (this.owner) this.owner.state._drop(this);
    const p = this.peer;
    if (p.listener) p.listener("close", null, code, reason); else p.out.push(["close", null, code, reason]);
  }
  serializeAttachment(v) { this.attachment = v === undefined ? null : structuredClone(v); }
  deserializeAttachment() { return this.attachment === null ? null : structuredClone(this.attachment); }
  // The client end: messages arrive from a real browser.
  listen(fn) {
    this.listener = fn;
    const queued = this.out.splice(0);
    for (const q of queued) fn(...q);
  }
  // A message from the browser for the server end.
  deliver(text) {
    const s = this.peer;
    if (s.readyState !== 1) return Promise.resolve();
    if (s.owner) return s.owner.state._event((inst) => inst.webSocketMessage(s, text));
    for (const fn of s.listeners.message || []) fn({ data: text });
    return Promise.resolve();
  }
  // The browser went away.
  hangUp(code, reason) {
    const s = this.peer;
    if (s.readyState === 3) return Promise.resolve();
    s.readyState = 3;
    if (s.owner) {
      s.owner.state._drop(s);
      return s.owner.state._event((inst) => inst.webSocketClose(s, code || 1005, reason || "", true));
    }
    for (const fn of s.listeners.close || []) fn({ code, reason });
    return Promise.resolve();
  }
}

class FakePair {
  constructor() {
    const a = new FakeSocket(), b = new FakeSocket();
    a.peer = b; b.peer = a;
    this[0] = a; this[1] = b;
  }
}

class FakeStorage {
  constructor(state) { this.map = new Map(); this.alarmAt = null; this.state = state; this.writes = 0; }
  async get(key) {
    if (Array.isArray(key)) {
      const out = new Map();
      for (const k of key) if (this.map.has(k)) out.set(k, structuredClone(this.map.get(k)));
      return out;
    }
    return this.map.has(key) ? structuredClone(this.map.get(key)) : undefined;
  }
  async put(key, value) {
    if (typeof key === "object") { for (const k in key) { this.map.set(k, structuredClone(key[k])); this.writes++; } return; }
    this.map.set(key, structuredClone(value));
    this.writes++;
  }
  async delete(key) { return this.map.delete(key); }
  async deleteAll() { this.map.clear(); }
  async setAlarm(t) { this.alarmAt = +t; this.state._armAlarm(); }
  async getAlarm() { return this.alarmAt; }
  async deleteAlarm() { this.alarmAt = null; this.state._armAlarm(); }
}

// What a Durable Object gets as `state`. The object itself can be thrown away and made
// again from the same state, which is what hibernation does.
class FakeState {
  constructor(name, make, opts) {
    this.id = { name, toString: () => name };
    this.storage = new FakeStorage(this);
    this.sockets = new Set();
    this.make = make;
    this.opts = opts;
    this.timer = null;
    this.instance = null;
    this.waiting = null;
  }
  blockConcurrencyWhile(fn) { const p = Promise.resolve().then(fn); this.waiting = p; return p; }
  acceptWebSocket(ws) { ws.owner = { state: this }; this.sockets.add(ws); }
  getWebSockets() { return [...this.sockets].filter((ws) => ws.readyState === 1); }
  _drop(ws) { this.sockets.delete(ws); }
  obj() {
    if (!this.instance) this.instance = this.make(this);
    return this.instance;
  }
  async _event(fn) {
    const inst = this.obj();
    if (this.waiting) await this.waiting;
    return fn(inst);
  }
  // Forget everything in memory, keep storage and connections.
  hibernate() { this.instance = null; this.waiting = null; }
  _armAlarm() {
    clearTimeout(this.timer);
    if (!this.opts.alarms || this.storage.alarmAt === null) return;
    const at = this.storage.alarmAt;
    this.timer = setTimeout(() => {
      if (this.storage.alarmAt !== at) return;
      this.storage.alarmAt = null;
      this._event((inst) => inst.alarm()).catch((e) => console.error("alarm failed", e));
    }, Math.min(2147483647, Math.max(0, at - Date.now())));
    if (this.timer.unref) this.timer.unref();
  }
  async runAlarm() {   // for tests: fire the alarm now
    this.storage.alarmAt = null;
    return this._event((inst) => inst.alarm());
  }
}

class FakeNamespace {
  constructor(Cls, getEnv, opts) { this.Cls = Cls; this.getEnv = getEnv; this.opts = opts; this.states = new Map(); this.calls = 0; this.fail = null; }
  idFromName(name) { return { name: String(name) }; }
  state(name) {
    if (!this.states.has(name)) this.states.set(name, new FakeState(name, (st) => new this.Cls(st, this.getEnv()), this.opts));
    return this.states.get(name);
  }
  get(id) {
    const ns = this;
    return {
      async fetch(input, init) {
        ns.calls++;
        if (ns.fail) throw ns.fail;
        const req = input instanceof Request && !init ? input : new Request(input, init);
        return ns.state(id.name)._event((inst) => inst.fetch(req));
      }
    };
  }
}

let rooms = null;

// Loads rooms.js once (as a module from its text, so no package.json is needed).
export async function loadRooms() {
  if (rooms) return rooms;
  globalThis.Response = ShimResponse;
  globalThis.WebSocketPair = FakePair;
  const file = path.join(HERE, "rooms.js");
  const src = fs.readFileSync(file, "utf8") + "\n//# sourceURL=" + pathToFileURL(file).href;
  rooms = await import("data:text/javascript;base64," + Buffer.from(src).toString("base64"));
  return rooms;
}

// A fresh Cloudflare-like world: env with the two namespaces.
export async function makeWorld(vars, opts) {
  const mod = await loadRooms();
  const env = { DAILY_BUDGET: "40000", MAX_ROOMS: "20", DEV: "1", ...vars };
  const o = { alarms: true, ...opts };
  env.ROOMS = new FakeNamespace(mod.Room, () => env, o);
  env.BUDGET = new FakeNamespace(mod.Budget, () => env, o);
  env.MATCH = new FakeNamespace(mod.Match, () => env, o);
  return { env, mod, worker: mod.default };
}

/* --- WebSocket server (RFC 6455, text frames) -------------------------------------- */

function frame(opcode, payload) {
  const body = Buffer.isBuffer(payload) ? payload : Buffer.from(payload || "");
  const n = body.length;
  let head;
  if (n < 126) head = Buffer.from([0x80 | opcode, n]);
  else if (n < 65536) { head = Buffer.alloc(4); head[0] = 0x80 | opcode; head[1] = 126; head.writeUInt16BE(n, 2); }
  else { head = Buffer.alloc(10); head[0] = 0x80 | opcode; head[1] = 127; head.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([head, body]);
}

function closeFrame(code, reason) {
  if (!code) return frame(8, Buffer.alloc(0));
  const r = Buffer.from(String(reason || "").slice(0, 120));
  const b = Buffer.alloc(2 + r.length);
  b.writeUInt16BE(code, 0);
  r.copy(b, 2);
  return frame(8, b);
}

// Joins a real TCP connection to the client end of a FakePair.
function bridge(socket, client, head) {
  let buf = head && head.length ? Buffer.from(head) : Buffer.alloc(0), closed = false;
  const write = (b) => { if (!socket.destroyed) socket.write(b); };
  const finish = (code, reason) => {
    if (closed) return;
    closed = true;
    client.hangUp(code, reason).catch((e) => console.error(e));
  };
  client.listen((kind, data, code, reason) => {
    if (kind === "message") write(frame(typeof data === "string" ? 1 : 2, typeof data === "string" ? data : Buffer.from(data)));
    else if (kind === "close") { write(closeFrame(code || 1000, reason)); closed = true; socket.end(); }
  });
  let chain = Promise.resolve();
  socket.on("data", (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (buf.length < 2) return;
      const op = buf[0] & 15, masked = buf[1] & 128;
      let len = buf[1] & 127, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      if (len > MAX_FRAME) { write(closeFrame(1009, "too big")); socket.end(); finish(1009, "too big"); return; }
      const need = off + (masked ? 4 : 0) + len;
      if (buf.length < need) return;
      let payload = buf.subarray(off + (masked ? 4 : 0), need);
      if (masked) {
        const key = buf.subarray(off, off + 4);
        payload = Buffer.from(payload);
        for (let i = 0; i < payload.length; i++) payload[i] ^= key[i & 3];
      }
      buf = buf.subarray(need);
      if (op === 1) { const text = payload.toString("utf8"); chain = chain.then(() => client.deliver(text)).catch((e) => console.error(e)); }
      else if (op === 2) { const bin = new Uint8Array(payload).buffer; chain = chain.then(() => client.deliver(bin)).catch((e) => console.error(e)); }
      else if (op === 8) {
        const code = payload.length >= 2 ? payload.readUInt16BE(0) : 1005;
        const reason = payload.length > 2 ? payload.subarray(2).toString("utf8") : "";
        if (!closed) write(closeFrame(code === 1005 ? 1000 : code, ""));
        socket.end();
        chain = chain.then(() => finish(code, reason));
        return;
      } else if (op === 9) write(frame(10, payload));
      // op 10 (pong) and anything else: nothing to do
    }
  });
  socket.on("close", () => { chain = chain.then(() => finish(1006, "")); });
  socket.on("error", () => { /* "close" follows */ });
}

function requestFrom(req, body) {
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
  const init = { method: req.method, headers };
  if (body && body.length && req.method !== "GET" && req.method !== "HEAD") init.body = body;
  return new Request("http://" + (req.headers.host || "localhost") + req.url, init);
}

export async function startServer(port, vars) {
  const world = await makeWorld(vars);
  const { env, worker } = world;

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      if (url.pathname === "/__dev/status" || url.pathname === "/__dev/budget") {
        if (url.pathname === "/__dev/budget" && url.searchParams.has("set")) env.DAILY_BUDGET = String(+url.searchParams.get("set") || 0);
        const r = await env.BUDGET.get(env.BUDGET.idFromName("budget")).fetch("https://budget/status", { method: "POST", body: "{}" });
        res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
        res.end(await r.text());
        return;
      }
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const out = await worker.fetch(requestFrom(req, Buffer.concat(chunks)), env);
      const headers = {};
      out.headers.forEach((v, k) => { headers[k] = v; });
      res.writeHead(out.status, headers);
      res.end(Buffer.from(await out.arrayBuffer()));
    } catch (e) {
      console.error(e);
      res.writeHead(500);
      res.end("error");
    }
  });

  server.on("upgrade", async (req, socket, head) => {
    socket.on("error", () => {});
    try {
      const out = await worker.fetch(requestFrom(req), env);
      if (out.status !== 101 || !out.webSocket) {
        socket.end(`HTTP/1.1 ${out.status} Refused\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n` + (await out.text()));
        return;
      }
      const accept = crypto.createHash("sha1").update(req.headers["sec-websocket-key"] + GUID).digest("base64");
      socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n");
      socket.setNoDelay(true);
      bridge(socket, out.webSocket, head);
    } catch (e) {
      console.error(e);
      socket.end("HTTP/1.1 500 Error\r\nConnection: close\r\n\r\n");
    }
  });

  await new Promise((ok) => server.listen(port, ok));
  return { server, ...world };
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const port = +(process.env.PORT || 8788);
  const vars = {};
  if (process.env.DAILY_BUDGET) vars.DAILY_BUDGET = process.env.DAILY_BUDGET;
  if (process.env.MAX_ROOMS) vars.MAX_ROOMS = process.env.MAX_ROOMS;
  const { env } = await startServer(port, vars);
  console.log(`Game rooms on http://localhost:${port} (daily budget ${env.DAILY_BUDGET}, at most ${env.MAX_ROOMS} rooms)`);
}
