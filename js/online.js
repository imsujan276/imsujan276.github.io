/* Online play for the games: players on different devices share a room.

   The room server (_src/rooms/rooms.js on Cloudflare) only passes messages along.
   Each game runs in every player's browser; the host's browser (the player who made
   the room) decides dice, deals, computer players and anything hidden.

   window.Online:
   - enabled(): false when online play is switched off in _src/custom/settings.json;
   - create(game, {max}) -> Promise<Room>, join(game, code) -> Promise<Room>;
   - modePicker(box, {game, allowCpu, labels, lines, onChoose(mode)}): the cards
     "Computer", "Friends on this device" and "Online" (mode "cpu", "local", "online");
   - lobby(box, {game, title, minPlayers, maxPlayers, allowCpuFill, options(el), code,
     onStart(room, config, resumed), onLeave(), onOffline(reason)}): create or join a
     room, share it and wait for players; the host starts;
   - quickMatch(game, {min, max}) -> a queue for playing anyone: .on("waiting", n),
     .on("matched", room), .on("timeout", text), .on("error", e); .cancel(). The lobby
     shows it as a "Quick match" button (turn off with {quick: false}); a matched room
     has room.quick = {expect} and its host starts the game by itself;
   - chip(room): a small "Online · 2 players" / "Reconnecting…" label;
   - roomFromUrl(): the code in ?room=ABCD, or "".

   Room: .code .seat .isHost .hostSeat .seats [{seat, name, type, online, left}] .max
   .started .config .connected; .send(data, to) with to "all" (the others, the default),
   "host" or a seat number; .on(event, fn) for "seats", "start", "msg" (data, from),
   "closed" ({reason, text}), "error", "reconnecting", "reconnected"; .start(config)
   (host); .kick(seat) (host); .leave(). */
(function () {
  "use strict";

  var LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var ENDPOINT = LOCAL ? "ws://localhost:8788" : "wss://sujangainju.com.np";
  var HTTP = ENDPOINT.replace(/^ws/, "http");
  var CODE_RE = /^[A-HJ-NP-Z]{4}$/;
  var PING_MS = 25000;            // every ping is paid for from the daily budget: not more often
  var DEAD_MS = 70000;            // nothing heard for this long: the connection is gone
  var RETRY = [1000, 2000, 4000, 8000, 15000, 15000, 20000, 30000];
  var COLORS = ["#4fc3f7", "#ff8a65", "#ba68c8", "#ffd54f", "#81c784", "#f06292"];
  var ICON = {
    human: '<circle cx="12" cy="8.5" r="3.6"/><path d="M5 20c.8-3.8 3.6-5.8 7-5.8s6.2 2 7 5.8"/>',
    cpu: '<rect x="5" y="8" width="14" height="10" rx="3"/><path d="M12 8V5M10 4.5h4"/><circle cx="9.3" cy="13" r="1.2"/><circle cx="14.7" cy="13" r="1.2"/><path d="M3 12v3M21 12v3"/>'
  };
  var TEXT = {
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
    offline: "You seem to be offline. Check your connection, or play on one device.",
    network: "Could not reach the game server. Check your connection, or play on one device.",
    lost: "The connection was lost and could not be restored.",
    left: "You left the room.",
    off: "Online play is switched off.",
    code: "Type the 4 letters of the room code.",
    queue_full: "Lots of people are looking for a game right now. Try again in a minute, or make a room for friends.",
    no_match: "Nobody else is looking for this game right now.",
    no_show: "The other players did not arrive. Try Quick match again, or make a room for friends."
  };
  var QUICK_START_MS = 15000;     // a matched host starts with whoever has arrived by then
  var QUICK_HINT_MS = 60000;      // still waiting after a minute: offer other ways to play
  // Reasons after which only offline play is left (for now).
  var OFFLINE_ONLY = { budget: 1, rooms: 1, unavailable: 1, offline: 1, network: 1, off: 1 };

  function enabled() {
    var m = document.querySelector('meta[name="online-play"]');
    return !m || m.getAttribute("content") !== "off";
  }

  function fail(code, text) {
    var e = new Error(text || TEXT[code] || TEXT.unavailable);
    e.code = code;
    e.text = text || TEXT[code] || TEXT.unavailable;
    return e;
  }
  function netFail() { return fail(navigator.onLine === false ? "offline" : "network"); }

  function store(code, value) {
    try {
      if (value) sessionStorage.setItem("room-" + code, JSON.stringify(value));
      else sessionStorage.removeItem("room-" + code);
    } catch (e) { /* private mode: no reconnect after a reload */ }
  }
  function stored(code) {
    try { return JSON.parse(sessionStorage.getItem("room-" + code) || "null"); } catch (e) { return null; }
  }

  function roomFromUrl() {
    var m = /[?&]room=([A-Za-z]{4})(?:&|$)/.exec(location.search);
    var c = m ? m[1].toUpperCase() : "";
    return CODE_RE.test(c) ? c : "";
  }
  function setUrl(code) {
    try {
      var u = new URL(location.href);
      if (code) u.searchParams.set("room", code); else u.searchParams.delete("room");
      history.replaceState(history.state, "", u.pathname + u.search + u.hash);
    } catch (e) { /* old browser */ }
  }
  function shareLink(code) {
    var c = document.querySelector('link[rel="canonical"]');
    var base = LOCAL || !c ? location.origin + location.pathname : c.href;
    return base + "?room=" + code;
  }

  // Names in seat order: people are "Player 1, Player 2…", computers "Computer 1…".
  function named(list) {
    var p = 0, c = 0;
    return list.slice().sort(function (a, b) { return a.seat - b.seat; }).map(function (s) {
      return { seat: s.seat, type: s.type, online: s.type === "cpu" ? true : !!s.online, left: !!s.left,
        name: s.type === "cpu" ? "Computer " + (++c) : "Player " + (++p) };
    });
  }

  /* --- Room ---------------------------------------------------------------------------- */

  function Room(game, code, token) {
    this.game = game;
    this.code = code;
    this.token = token || "";
    this.seat = -1;
    this.hostSeat = 0;
    this.isHost = false;
    this.seats = [];
    this.max = 0;
    this.started = false;
    this.config = null;
    this.connected = false;
    this.closed = false;
    this._ws = null;
    this._on = {};
    this._queue = [];
    this._tries = 0;
    this._human = [];
  }

  Room.prototype.on = function (ev, fn) { (this._on[ev] = this._on[ev] || []).push(fn); return this; };
  Room.prototype.off = function (ev, fn) { this._on[ev] = (this._on[ev] || []).filter(function (f) { return f !== fn; }); return this; };
  Room.prototype._emit = function (ev, a, b) {
    (this._on[ev] || []).slice().forEach(function (fn) {
      try { fn(a, b); } catch (e) { setTimeout(function () { throw e; }); }
    });
  };

  Room.prototype._raw = function (obj) {
    var ws = this._ws;
    if (ws && ws.readyState === 1) { ws.send(JSON.stringify(obj)); return true; }
    return false;
  };

  // to: "all" (everyone else), "host" or a seat number.
  Room.prototype.send = function (data, to) {
    if (this.closed) return false;
    var msg = { t: "msg", to: to === undefined || to === null ? "all" : to, data: data };
    if (this._raw(msg)) return true;
    if (this._queue.length < 50) this._queue.push(msg);   // sent after reconnecting
    return false;
  };
  Room.prototype.start = function (config) { if (this.isHost) this._raw({ t: "start", config: config || {} }); };
  Room.prototype.kick = function (seat) { if (this.isHost) this._raw({ t: "kick", seat: seat }); };
  Room.prototype.leave = function () {
    if (this.closed) return;
    this._raw({ t: "leave" });
    this._end("left");
  };

  Room.prototype._setSeats = function (list) {
    this._human = (list || []).map(function (s) { return { seat: s.seat, type: "human", online: s.online, left: s.left }; });
    var all = this._human.slice(), cpu = this.started && this.config && this.config.cpu;
    if (Array.isArray(cpu)) cpu.forEach(function (s) { if (!all.some(function (h) { return h.seat === s; })) all.push({ seat: s, type: "cpu" }); });
    this.seats = named(all);
  };

  Room.prototype._welcome = function (m, ws) {
    this._ws = ws;
    this.seat = m.seat;
    this.token = m.token;
    this.hostSeat = m.host;
    this.isHost = m.seat === m.host;
    this.max = m.max;
    this.started = !!m.started;
    this.config = m.config;
    this.connected = true;
    this._tries = 0;
    this._setSeats(m.seats);
    store(this.code, { token: m.token, game: this.game });
    this._beat();
    var q = this._queue.splice(0);
    for (var i = 0; i < q.length; i++) this._raw(q[i]);
  };

  Room.prototype._handle = function (m) {
    if (m.t === "seats") { this._setSeats(m.seats); this._emit("seats", this.seats); }
    else if (m.t === "start") {
      this.started = true;
      this.config = m.config;
      this._setSeats(m.seats);
      this._emit("start", this.config);
    } else if (m.t === "msg") this._emit("msg", m.data, m.from);
    else if (m.t === "warn") this._emit("error", fail(m.code, m.code === "rate" ? "Slow down: some moves were not sent." : "A message was too big to send."));
  };

  Room.prototype._beat = function () {
    var self = this;
    clearInterval(this._ping);
    this._seen = Date.now();
    this._ping = setInterval(function () {
      if (Date.now() - self._seen > DEAD_MS) { self._drop(); return; }
      self._raw({ t: "ping" });
    }, PING_MS);
  };

  // The connection died without a word from the server: try again.
  Room.prototype._drop = function () {
    var ws = this._ws;
    this._ws = null;
    if (ws) { ws.onclose = null; ws.onmessage = null; try { ws.close(); } catch (e) { /* gone */ } }
    this._lost();
  };

  Room.prototype._lost = function () {
    if (this.closed) return;
    var self = this;
    clearInterval(this._ping);
    if (this.connected) { this.connected = false; this._emit("reconnecting"); }
    if (this._tries >= RETRY.length) { this._end("lost"); return; }
    var wait = RETRY[this._tries++];
    clearTimeout(this._retry);
    this._retry = setTimeout(function again() {
      if (self.closed) return;
      if (navigator.onLine === false) {   // costs nothing to wait for the network
        window.addEventListener("online", function () { self._retry = setTimeout(again, 500); }, { once: true });
        return;
      }
      connect(self).then(function () {
        self._emit("reconnected");
        self._emit("seats", self.seats);
      }, function (e) {
        if (e.code === "network" || e.code === "offline") self._lost();
        else self._end(e.code, e.text);
      });
    }, wait);
  };

  Room.prototype._end = function (reason, text) {
    if (this.closed) return;
    this.closed = true;
    this.connected = false;
    clearInterval(this._ping);
    clearTimeout(this._retry);
    var ws = this._ws;
    this._ws = null;
    if (ws) { ws.onclose = null; ws.onmessage = null; try { ws.close(1000); } catch (e) { /* gone */ } }
    store(this.code, null);
    this._emit("closed", { reason: reason, text: text || TEXT[reason] || TEXT.closed });
  };

  // Opens the WebSocket; resolves on "welcome", rejects with {code, text}.
  function connect(room) {
    return new Promise(function (resolve, reject) {
      var url = ENDPOINT + "/api/rooms/" + room.code + "/ws" + (room.token ? "?token=" + encodeURIComponent(room.token) : "");
      var ws, welcomed = false, final = false;
      try { ws = new WebSocket(url); } catch (e) { reject(netFail()); return; }
      ws.onmessage = function (ev) {
        var m;
        try { m = JSON.parse(ev.data); } catch (e) { return; }
        room._seen = Date.now();
        if (m.t === "welcome") {
          if (m.game !== room.game) {
            final = true;
            ws.onclose = null;
            ws.close(1000);
            reject(fail("not_found", "That code is for another game. Open the link you were sent."));
            return;
          }
          welcomed = true;
          room._welcome(m, ws);
          resolve(room);
        } else if (m.t === "error") {
          final = true;
          if (!welcomed) reject(fail(m.code, m.text)); else room._end(m.code, m.text);
        } else if (m.t === "closed") {
          final = true;
          if (!welcomed) reject(fail("closed", m.text)); else room._end(m.reason, m.text);
        } else if (welcomed) room._handle(m);
      };
      ws.onclose = function () {
        if (!welcomed) { if (!final) reject(netFail()); return; }
        if (room._ws === ws) room._ws = null;
        if (!final) room._lost();
      };
    });
  }

  function create(game, opts) {
    if (!enabled()) return Promise.reject(fail("off"));
    var max = Math.max(2, Math.min(6, (opts && opts.max) || 2));
    // Plain text, so the browser sends it without an extra check request.
    return fetch(HTTP + "/api/rooms/create", { method: "POST", body: JSON.stringify({ game: game, max: max }), headers: { "Content-Type": "text/plain" } })
      .catch(function () { throw netFail(); })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (body) {
          if (!res.ok || !body.code) throw fail(body.error || "unavailable", body.text);
          var room = new Room(game, body.code, body.token);
          store(body.code, { token: body.token, game: game });
          return connect(room);
        });
      });
  }

  function join(game, code) {
    if (!enabled()) return Promise.reject(fail("off"));
    code = String(code || "").trim().toUpperCase();
    if (!CODE_RE.test(code)) return Promise.reject(fail("code"));
    var s = stored(code);
    return connect(new Room(game, code, s && s.game === game ? s.token : ""));
  }

  // Quick match: wait in the server's queue for this game until a room is made for us.
  function quickMatch(game, o) {
    o = o || {};
    var min = Math.max(2, o.min || 2), max = Math.max(min, Math.min(6, o.max || min));
    var handlers = {}, ws = null, done = false, cancelled = false;
    var ctl = {
      on: function (ev, fn) { (handlers[ev] = handlers[ev] || []).push(fn); return ctl; },
      cancel: function () {
        if (done || cancelled) return;
        cancelled = true;
        try { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: "leave" })); } catch (e) { /* closed */ }
        try { if (ws) ws.close(1000); } catch (e) { /* closed */ }
      }
    };
    function emit(ev, v) { setTimeout(function () { (handlers[ev] || []).forEach(function (fn) { fn(v); }); }, 0); }
    if (!enabled()) { emit("error", fail("off")); return ctl; }
    try { ws = new WebSocket(ENDPOINT + "/api/rooms/match/" + game + "/ws?min=" + min + "&max=" + max); } catch (e) { emit("error", netFail()); return ctl; }
    ws.onmessage = function (ev) {
      var m;
      try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (cancelled) return;
      if (m.t === "queued") emit("waiting", m.waiting);
      else if (m.t === "matched") {
        done = true;
        var p;
        if (m.host) {
          store(m.code, { token: m.token, game: game });
          p = connect(new Room(game, m.code, m.token));
        } else p = join(game, m.code);
        p.then(function (room) { room.quick = { expect: m.expect || 2 }; emit("matched", room); }, function (e) { emit("error", e); });
      } else if (m.t === "timeout") { done = true; emit("timeout", m.text || TEXT.no_match); }
      else if (m.t === "error") { done = true; emit("error", fail(m.code, m.text)); }
    };
    ws.onclose = function () { if (!done && !cancelled) { done = true; emit("error", netFail()); } };
    return ctl;
  }

  /* --- Shared pieces of the page --------------------------------------------------------- */

  function sfx(name) { if (window.Sfx && window.Sfx.play) window.Sfx.play(name); }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function avatar(type, seat) {
    var e = el("span", "ol-av");
    e.style.setProperty("--av", COLORS[(seat || 0) % COLORS.length]);
    e.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ICON[type] || ICON.human) + "</svg>";
    return e;
  }

  var MODE_ICONS = {
    cpu: '<rect x="4" y="6" width="16" height="12" rx="3"/><path d="M12 6V3M9.5 2.5h5"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><path d="M9.5 15.5h5M2 10v4M22 10v4"/>',
    local: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 18.5h3"/><circle cx="10" cy="9" r="1.6"/><circle cx="14" cy="12.5" r="1.6"/>',
    online: '<rect x="2" y="5" width="8" height="14" rx="2"/><rect x="14" y="5" width="8" height="14" rx="2"/><path d="M10 9.5c1.2-1 2.8-1 4 0M10.8 12c.7-.5 1.7-.5 2.4 0"/>'
  };

  function modePicker(box, o) {
    o = o || {};
    var labels = o.labels || {}, lines = o.lines || {};
    var modes = [
      { id: "cpu", title: labels.cpu || "Computer", line: lines.cpu || "Play against the computer." },
      { id: "local", title: labels.local || "Friends on this device", line: lines.local || "Take turns on one phone or computer." },
      { id: "online", title: labels.online || "Online", line: lines.online || "Friends join from their own phones with a room code." }
    ].filter(function (m) { return (m.id !== "cpu" || o.allowCpu !== false) && (m.id !== "online" || enabled()); });
    var wrap = el("div", "ol-modes");
    wrap.setAttribute("role", "group");
    wrap.setAttribute("aria-label", "How to play");
    var current = o.value || modes[0].id;
    var buttons = modes.map(function (m) {
      var b = el("button", "ol-mode");
      b.type = "button";
      b.setAttribute("data-mode", m.id);
      b.innerHTML = '<svg class="ol-mode__icon" viewBox="0 0 24 24" aria-hidden="true">' + MODE_ICONS[m.id] + "</svg>" +
        '<span class="ol-mode__text"><strong></strong><span></span></span>';
      b.querySelector("strong").textContent = m.title;
      b.querySelector(".ol-mode__text span").textContent = m.line;
      b.addEventListener("click", function () {
        if (current === m.id && !o.repeat) return;
        set(m.id);
        if (o.onChoose) o.onChoose(m.id);
      });
      wrap.appendChild(b);
      return b;
    });
    function set(id) {
      current = id;
      buttons.forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-mode") === id)); });
    }
    set(current);
    box.textContent = "";
    box.appendChild(wrap);
    return { el: wrap, set: set, value: function () { return current; }, has: function (id) { return modes.some(function (m) { return m.id === id; }); } };
  }

  function chip(room) {
    var c = el("span", "ol-chip");
    c.setAttribute("role", "status");
    function show() {
      var on = room.seats.filter(function (s) { return s.type === "human" && s.online; }).length;
      c.className = "ol-chip" + (room.closed ? " is-off" : room.connected ? "" : " is-wait");
      c.textContent = room.closed ? "Offline" : room.connected ? "Online · " + on + (on === 1 ? " player" : " players") : "Reconnecting…";
    }
    ["seats", "reconnecting", "reconnected", "closed", "start"].forEach(function (ev) { room.on(ev, show); });
    show();
    return c;
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (ok, no) {
      var t = el("textarea");
      t.value = text;
      t.setAttribute("readonly", "");
      t.style.position = "fixed";
      t.style.opacity = "0";
      document.body.appendChild(t);
      t.select();
      try { document.execCommand("copy") ? ok() : no(); } catch (e) { no(e); }
      t.remove();
    });
  }

  /* Lobby: create or join a room, then wait for players. */
  function lobby(box, o) {
    o = o || {};
    var min = o.minPlayers || 2, max = o.maxPlayers || 2, title = o.title || document.title.split(" - ")[0];
    var room = null, busy = false, getConfig = null, cpuFill = !!o.allowCpuFill;
    var wrap = el("div", "ol-lobby");
    box.textContent = "";
    box.appendChild(wrap);

    function msgBox(text, bad, offlineOnly) {
      var p = el("div", "ol-msg" + (bad ? " is-bad" : ""));
      p.setAttribute("role", bad ? "alert" : "status");
      p.appendChild(el("p", "", text));
      if (offlineOnly && o.onOffline) {
        var b = el("button", "btn btn--sm btn--ghost", "Play on this device");
        b.type = "button";
        b.addEventListener("click", function () { o.onOffline(); });
        p.appendChild(b);
      }
      return p;
    }

    var hunt = null;      // the Quick match queue while waiting

    function otherWays(box, waitingText) {
      var row = el("div", "ol-ways");
      if (o.onComputer) {
        var cpu = el("button", "btn btn--sm", "Play the computer");
        cpu.type = "button";
        cpu.addEventListener("click", function () { stopHunt(); o.onComputer(); });
        row.appendChild(cpu);
      } else if (o.onOffline) {
        var local = el("button", "btn btn--sm", "Play on this device");
        local.type = "button";
        local.addEventListener("click", function () { stopHunt(); o.onOffline(); });
        row.appendChild(local);
      }
      var mk = el("button", "btn btn--sm btn--ghost", "Make a room for friends");
      mk.type = "button";
      mk.addEventListener("click", function () {
        stopHunt();
        showStart();
        var b = wrap.querySelector(".ol-create");
        if (b) b.click();
      });
      row.appendChild(mk);
      if (waitingText) {
        var keep = el("button", "btn btn--sm btn--ghost", waitingText);
        keep.type = "button";
        keep.addEventListener("click", function () { row.remove(); });
        row.appendChild(keep);
      }
      box.appendChild(row);
    }

    function stopHunt() { if (hunt) { hunt.cancel(); hunt = null; } clearInterval(wrap._clock); clearTimeout(wrap._hint); }

    function showQueue() {
      stopHunt();
      wrap.textContent = "";
      var card = el("div", "ol-queue");
      card.setAttribute("role", "status");
      card.appendChild(el("span", "ol-queue__spin"));
      var line = el("p", "ol-queue__title", "Looking for players…");
      var info = el("p", "ol-queue__info", "You are the only one waiting.");
      var clock = el("p", "ol-queue__clock", "0:00");
      card.appendChild(line);
      card.appendChild(info);
      card.appendChild(clock);
      var cancel = el("button", "btn btn--ghost ol-queue__cancel", "Cancel");
      cancel.type = "button";
      cancel.addEventListener("click", function () { stopHunt(); sfx("leave"); showStart(); });
      card.appendChild(cancel);
      wrap.appendChild(card);
      wrap.appendChild(el("p", "ol-note", "You will play people who are looking for a " + title + " game right now. Nothing but the moves is shared."));
      var started = Date.now();
      wrap._clock = setInterval(function () {
        var s2 = Math.floor((Date.now() - started) / 1000);
        clock.textContent = Math.floor(s2 / 60) + ":" + String(s2 % 60).padStart(2, "0");
      }, 1000);
      wrap._hint = setTimeout(function () {
        info.textContent = "Still looking. Nobody else may be playing " + title + " right now.";
        otherWays(card, "Keep waiting");
      }, QUICK_HINT_MS);
      sfx("open");
      var me = quickMatch(o.game, { min: min, max: max });
      hunt = me;
      me.on("waiting", function (n) {
        if (hunt !== me) return;
        info.textContent = n > 1 ? n + " people are waiting. Matching now…" : "You are the only one waiting.";
        if (n > 1) sfx("join");
      }).on("matched", function (r) { hunt = null; stopHunt(); sfx("notify"); entered(r); })
        .on("timeout", function (text) {
          hunt = null;
          stopHunt();
          wrap.textContent = "";
          var box2 = el("div", "ol-queue is-done");
          box2.appendChild(el("p", "ol-queue__title", text));
          var again = el("button", "btn", "Try again");
          again.type = "button";
          again.addEventListener("click", showQueue);
          box2.appendChild(again);
          otherWays(box2);
          wrap.appendChild(box2);
        })
        .on("error", function (e) { hunt = null; stopHunt(); showStart(e.text || TEXT.unavailable, e.code); });
    }

    function showStart(error, reason) {
      stopHunt();
      room = null;
      wrap.textContent = "";
      if (o.quick !== false) {
        var quick = el("div", "ol-quick");
        var qb = el("button", "btn ol-quick__btn", "Quick match");
        qb.type = "button";
        qb.addEventListener("click", function () { if (!busy) showQueue(); });
        quick.appendChild(qb);
        quick.appendChild(el("p", "ol-quick__line", "Play anyone who is looking for a game now."));
        wrap.appendChild(quick);
        wrap.appendChild(el("p", "ol-or", "or play with friends"));
      }
      var start = el("div", "ol-start");
      var make = el("button", "btn ol-create", "Create room");
      make.type = "button";
      var or = el("p", "ol-or", "or join a friend's room");
      var form = el("div", "ol-join");
      var input = el("input", "ol-code-input");
      input.type = "text";
      input.maxLength = 12;
      input.placeholder = "ABCD";
      input.setAttribute("aria-label", "Room code");
      input.setAttribute("autocomplete", "off");
      input.setAttribute("autocapitalize", "characters");
      input.setAttribute("spellcheck", "false");
      input.setAttribute("enterkeyhint", "go");
      var go = el("button", "btn btn--ghost ol-join__go", "Join");
      go.type = "button";
      form.appendChild(input);
      form.appendChild(go);
      start.appendChild(make);
      start.appendChild(or);
      start.appendChild(form);
      wrap.appendChild(start);
      if (error) wrap.appendChild(msgBox(error, true, OFFLINE_ONLY[reason]));
      wrap.appendChild(el("p", "ol-note", "Rooms close after 15 minutes without a move. Nothing is saved."));

      // Paste-friendly: a whole link or "abcd" both become ABCD.
      input.addEventListener("input", function () {
        var v = input.value, m = /room=([A-Za-z]{4})/.exec(v);
        v = (m ? m[1] : v).toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
        if (input.value !== v) input.value = v;
      });
      input.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); go.click(); } });
      make.addEventListener("click", function () {
        if (busy) return;
        working(make, "Creating…");
        create(o.game, { max: max }).then(entered, failed);
      });
      go.addEventListener("click", function () {
        if (busy) return;
        if (!CODE_RE.test(input.value)) { showStart(TEXT.code, "code"); return; }
        working(go, "Joining…");
        join(o.game, input.value).then(entered, failed);
      });
    }

    function working(btn, text) {
      busy = true;
      wrap.querySelectorAll("button, input").forEach(function (b) { b.disabled = true; });
      btn.textContent = text;
    }

    function failed(e) {
      busy = false;
      setUrl(null);
      showStart(e.text || TEXT.unavailable, e.code);
    }

    function entered(r) {
      busy = false;
      room = r;
      setUrl(r.code);
      var people = online(r);
      r.on("seats", function () {
        var n = online(r);
        if (!r.started && room === r) {
          if (n > people) sfx("join"); else if (n < people) sfx("leave");
          showRoom();
        }
        people = n;
      });
      r.on("reconnecting", function () { if (!r.started && room === r) showRoom(); });
      r.on("reconnected", function () { if (!r.started && room === r) showRoom(); });
      r.on("start", function (config) { if (room === r) { sfx("start"); hide(); if (o.onStart) o.onStart(r, config, false); } });
      r.on("closed", function (info) {
        if (room !== r) return;
        setUrl(null);
        if (!wrap.hidden) showStart(info.reason === "left" ? "" : info.text, info.reason);
        room = null;
      });
      if (r.started) { hide(); if (o.onStart) o.onStart(r, r.config, true); }
      else { sfx("open"); showRoom(); }
      if (r.quick && r.isHost && !r.started) quickStart(r);
    }

    // A Quick match host starts by itself: when everyone matched has arrived, or after
    // 15 seconds with whoever is there (empty seats become computers where allowed).
    function quickStart(r) {
      var cancel = false;
      function go() {
        if (cancel || room !== r || r.started) return;
        r.off("seats", check);
        if (online(r) < 2) {
          var old = room; room = null; old.leave(); setUrl(null);
          showStart(TEXT.no_show, "no_show");
          return;
        }
        doStart(r, !!o.allowCpuFill);
      }
      function check() { if (online(r) >= r.quick.expect) go(); }
      r.on("seats", check);
      r.on("closed", function () { cancel = true; });
      setTimeout(go, QUICK_START_MS);
      check();
    }

    function doStart(r, fill) {
      var humans = r.seats.filter(function (s) { return s.type === "human" && !s.left && s.online; });
      var cpu = [];
      var size = r.max || max;
      if (fill) for (var k = 0; k < size; k++) if (!humans.some(function (h) { return h.seat === k; })) cpu.push(k);
      var config = getConfig ? getConfig() : {};
      config = Object.assign({}, config || {}, { cpu: cpu });
      r.start(config);
    }

    function online(r) { return r.seats.filter(function (s) { return s.type === "human" && s.online; }).length; }

    function showRoom() {
      var r = room;
      wrap.hidden = false;
      wrap.textContent = "";
      var link = shareLink(r.code);
      var card = el("div", "ol-room" + (r.quick ? " is-quick" : ""));
      card.appendChild(el("p", "ol-room__label", r.quick ? "Quick match" : "Room code"));
      var code = el("p", "ol-room__code", r.code);
      code.setAttribute("aria-label", "Room code " + r.code.split("").join(" "));
      card.appendChild(code);
      card.appendChild(el("p", "ol-room__hint", "Friends open the link, or type the code on the " + title + " page."));

      var share = el("div", "ol-share");
      var copy = el("button", "btn btn--sm ol-share__copy", "Copy link");
      copy.type = "button";
      copy.addEventListener("click", function () {
        copyText(link).then(function () { copy.textContent = "Copied"; }, function () { copy.textContent = "Copy failed"; });
        setTimeout(function () { copy.textContent = "Copy link"; }, 2000);
      });
      share.appendChild(copy);
      var text = "Play " + title + " with me: " + link;
      [["WhatsApp", "https://wa.me/?text=" + encodeURIComponent(text), "ol-share--wa"],
        ["Viber", "viber://forward?text=" + encodeURIComponent(text), "ol-share--viber"]].forEach(function (s) {
        var a = el("a", "btn btn--sm btn--ghost ol-share__app " + s[2], s[0]);
        a.href = s[1];
        a.target = "_blank";
        a.rel = "noopener";
        share.appendChild(a);
      });
      if (navigator.share) {
        var more = el("button", "btn btn--sm btn--ghost ol-share__app", "Share");
        more.type = "button";
        more.addEventListener("click", function () { navigator.share({ title: title, text: "Play " + title + " with me", url: link }).catch(function () { /* closed */ }); });
        share.appendChild(more);
      }
      card.appendChild(share);
      var linkLine = el("p", "ol-link", link);
      card.appendChild(linkLine);
      wrap.appendChild(card);

      // Seats
      var humans = r.seats.filter(function (s) { return s.type === "human" && !s.left; });
      var list = el("ul", "ol-seats");
      list.setAttribute("aria-label", "Players");
      var size = r.max || max;     // the room's size, which may differ from this page's setting
      for (var i = 0; i < size; i++) {
        var s = null;
        for (var j = 0; j < humans.length; j++) if (humans[j].seat === i) s = humans[j];
        var li = el("li", "ol-seat" + (s ? (s.online ? "" : " is-away") : " is-empty"));
        if (s) {
          li.appendChild(avatar("human", i));
          var name = el("span", "ol-seat__name", s.name + (s.seat === r.seat ? " (you)" : ""));
          li.appendChild(name);
          if (s.seat === r.hostSeat) li.appendChild(el("span", "ol-badge", "Host"));
          if (!s.online) li.appendChild(el("span", "ol-badge is-wait", "Reconnecting…"));
          if (r.isHost && s.seat !== r.seat) {
            var kick = el("button", "ol-seat__kick", "Remove");
            kick.type = "button";
            kick.setAttribute("aria-label", "Remove " + s.name);
            kick.addEventListener("click", (function (seat) { return function () { r.kick(seat); }; })(s.seat));
            li.appendChild(kick);
          }
        } else {
          li.appendChild(avatar(cpuFill ? "cpu" : "human", i));
          li.appendChild(el("span", "ol-seat__name", cpuFill ? "Computer" : "Waiting for a player…"));
        }
        list.appendChild(li);
      }
      wrap.appendChild(list);

      if (r.isHost && o.allowCpuFill) {
        var lab = el("label", "check ol-cpu");
        var box2 = el("input");
        box2.type = "checkbox";
        box2.checked = cpuFill;
        box2.addEventListener("change", function () { cpuFill = box2.checked; showRoom(); });
        lab.appendChild(box2);
        lab.appendChild(document.createTextNode(" Fill empty seats with computers"));
        wrap.appendChild(lab);
      }
      if (r.isHost && o.options) {
        var opts = el("div", "ol-options");
        wrap.appendChild(opts);
        getConfig = o.options(opts, r) || null;
      }

      var ready = humans.filter(function (h) { return h.online; }).length;
      var count = ready + (cpuFill ? size - humans.length : 0);
      var hint;
      if (!r.connected) hint = "Reconnecting…";
      else if (r.quick) hint = r.isHost ? "Matched! Starting as soon as everyone is here…" : "Matched! The game starts in a moment…";
      else if (!r.isHost) hint = "Waiting for Player 1 to start the game.";
      else if (count < min) hint = "Waiting for " + (min - count) + (min - count === 1 ? " more player." : " more players.");
      else hint = "Everyone is here. Start when you are ready.";
      wrap.appendChild(el("p", "ol-hint", hint));

      var actions = el("div", "ol-actions");
      if (r.isHost) {
        var start = el("button", "btn ol-start-btn", "Start game");
        start.type = "button";
        start.disabled = !r.connected || count < min;
        start.addEventListener("click", function () {
          doStart(r, cpuFill);
          start.disabled = true;
        });
        actions.appendChild(start);
      }
      var leave = el("button", "btn btn--ghost ol-leave", "Leave room");
      leave.type = "button";
      leave.addEventListener("click", function () {
        var old = room;
        room = null;
        old.leave();
        setUrl(null);
        showStart();
        if (o.onLeave) o.onLeave();
      });
      actions.appendChild(leave);
      wrap.appendChild(actions);
    }

    function hide() { wrap.hidden = true; }

    if (!enabled()) { wrap.appendChild(msgBox(TEXT.off, true, true)); return { el: wrap, room: function () { return null; } }; }
    if (o.code) {
      wrap.appendChild(msgBox("Joining room " + o.code + "…", false));
      busy = true;
      join(o.game, o.code).then(entered, failed);
    } else showStart();

    return {
      el: wrap,
      room: function () { return room; },
      // Back to the waiting room after a game (same room) or to the start.
      show: function () { wrap.hidden = false; if (room && !room.closed) { room.started = false; showRoom(); } else showStart(); },
      showError: function (text, reason) { wrap.hidden = false; showStart(text, reason); },
      leave: function () { if (room) { var r = room; room = null; r.leave(); } setUrl(null); showStart(); },
      hide: hide
    };
  }

  window.Online = {
    endpoint: ENDPOINT,
    enabled: enabled,
    create: create,
    join: join,
    quickMatch: quickMatch,
    modePicker: modePicker,
    lobby: lobby,
    chip: chip,
    avatar: avatar,
    roomFromUrl: roomFromUrl,
    setUrl: setUrl,
    shareLink: shareLink,
    text: TEXT
  };
})();
