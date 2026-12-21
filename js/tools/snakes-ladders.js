/* Snakes and ladders (साँप सिँढी): 2 to 4 players, each a person or the computer.
   Roll the die and move; a ladder's foot takes you up, a snake's head down.
   A 6 gives another roll. You need the exact number to land on 100. */
(function () {
  "use strict";

  var JUMPS = {
    // ladders
    4: 25, 13: 46, 33: 49, 42: 63, 50: 69, 62: 81, 74: 92,
    // snakes
    27: 5, 40: 3, 43: 18, 54: 31, 66: 45, 76: 58, 89: 53, 99: 41
  };
  var COLORS = ["#2f9e6f", "#e0565b", "#3d7be0", "#e0a028"];

  // Square n (1-100) -> [column, row from the top], rows run back and forth.
  function cell(n) {
    var r = Math.floor((n - 1) / 10), c = (n - 1) % 10;
    if (r % 2) c = 9 - c;
    return [c, 9 - r];
  }

  function move(pos, roll) {
    var to = pos + roll;
    if (to > 100) return { to: pos, stuck: true };
    return { to: JUMPS[to] || to, via: to, jump: JUMPS[to] ? (JUMPS[to] > to ? "ladder" : "snake") : "" };
  }

  var api = { JUMPS: JUMPS, move: move, cell: cell };
  if (typeof module !== "undefined") { module.exports = api; return; }

  var $ = function (id) { return document.getElementById(id); };
  var boardEl = $("sl-board");
  if (!boardEl) return;
  var SVG = "http://www.w3.org/2000/svg";

  // Squares, then snakes and ladders drawn over them.
  var SNAKE_COLORS = ["#2e9d4f", "#d84343", "#7b4fd1", "#e07b1f", "#1f8fa8", "#c2408f", "#5c8a1f", "#b5482d"];

  (function draw() {
    for (var row = 0; row < 10; row++) {
      for (var col = 0; col < 10; col++) {
        var r = 9 - row, num = r * 10 + (r % 2 ? 10 - col : col + 1);
        var sq = document.createElement("div");
        sq.className = "sl-sq" + ((row + col) % 2 ? " sl-sq--alt" : "") + (num === 100 ? " sl-sq--end" : num === 1 ? " sl-sq--start" : "");
        sq.textContent = num;
        boardEl.appendChild(sq);
      }
    }
    var svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("viewBox", "0 0 100 100");
    svg.setAttribute("class", "sl-art");
    svg.setAttribute("aria-hidden", "true");
    var mid = function (n) { var c = cell(n); return [c[0] * 10 + 5, c[1] * 10 + 5]; };
    var el = function (tag, attrs) {
      var e = document.createElementNS(SVG, tag);
      Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
      svg.appendChild(e);
      return e;
    };
    var f = function (v) { return v.toFixed(2); };
    var keys = Object.keys(JUMPS).map(Number);

    // Ladders first: two rails and rungs, each with a dark edge so they stand out.
    keys.filter(function (k) { return JUMPS[k] > k; }).forEach(function (k) {
      var a = mid(k), b = mid(JUMPS[k]);
      var dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy), nx = -dy / len * 2, ny = dx / len * 2;
      var ux = dx / len * 1.5, uy = dy / len * 1.5;      // rails run a little past each square's centre
      var rungs = Math.max(2, Math.round(len / 4.5)), d = "";
      for (var i = 1; i < rungs; i++) {
        var t = i / rungs, x = a[0] + dx * t, y = a[1] + dy * t;
        d += "M" + f(x + nx) + " " + f(y + ny) + "L" + f(x - nx) + " " + f(y - ny);
      }
      var rails = "";
      [1, -1].forEach(function (sgn) {
        rails += "M" + f(a[0] - ux + nx * sgn) + " " + f(a[1] - uy + ny * sgn) + "L" + f(b[0] + ux + nx * sgn) + " " + f(b[1] + uy + ny * sgn);
      });
      el("path", { d: d + rails, "class": "sl-ladder-edge" });
      el("path", { d: d, "class": "sl-rung" });
      el("path", { d: rails, "class": "sl-rail" });
    });

    // Snakes on top: a smooth S-shaped body from the head (a) to the tail (b).
    keys.filter(function (k) { return JUMPS[k] < k; }).forEach(function (k, n) {
      var a = mid(k), b = mid(JUMPS[k]), color = SNAKE_COLORS[n % SNAKE_COLORS.length];
      var sx = b[0] - a[0], sy = b[1] - a[1], len = Math.hypot(sx, sy), px = -sy / len, py = sx / len;
      var waves = Math.max(1.5, Math.round(len / 14) + 0.5), amp = Math.min(3.2, 1.2 + len / 25), pts = [];
      for (var i = 0; i <= 48; i++) {
        var t = i / 48, off = amp * Math.sin(t * waves * 2 * Math.PI) * Math.sin(Math.min(1, t * 4) * Math.PI / 2);
        pts.push([a[0] + sx * t + px * off, a[1] + sy * t + py * off]);
      }
      var d = "M" + pts.map(function (q) { return f(q[0]) + " " + f(q[1]); }).join("L");
      el("path", { d: d, "class": "sl-snake-edge" });
      el("path", { d: d, "class": "sl-snake", stroke: color });
      el("path", { d: d, "class": "sl-snake-belly" });
      // Head, turned along the body, with two eyes and a tongue.
      var hx = pts[0][0], hy = pts[0][1], dirx = pts[2][0] - hx, diry = pts[2][1] - hy, dl = Math.hypot(dirx, diry);
      dirx /= dl; diry /= dl;
      var angle = Math.atan2(-diry, -dirx) * 180 / Math.PI;
      el("path", { d: "M" + f(hx - dirx * 2.6) + " " + f(hy - diry * 2.6) + "l" + f(-dirx * 1.6 - diry * 0.6) + " " + f(-diry * 1.6 + dirx * 0.6) +
        "M" + f(hx - dirx * 2.6) + " " + f(hy - diry * 2.6) + "l" + f(-dirx * 1.6 + diry * 0.6) + " " + f(-diry * 1.6 - dirx * 0.6), "class": "sl-tongue" });
      el("ellipse", { cx: f(hx), cy: f(hy), rx: 2.9, ry: 2.3, transform: "rotate(" + f(angle) + " " + f(hx) + " " + f(hy) + ")", fill: color, "class": "sl-head" });
      [1, -1].forEach(function (sgn) {
        var ex = hx - dirx * 0.9 + -diry * 1.1 * sgn, ey = hy - diry * 0.9 + dirx * 1.1 * sgn;
        el("circle", { cx: f(ex), cy: f(ey), r: 0.75, "class": "sl-eye" });
        el("circle", { cx: f(ex - dirx * 0.2), cy: f(ey - diry * 0.2), r: 0.35, "class": "sl-pupil" });
      });
    });
    boardEl.appendChild(svg);
  })();

  if (!window.GameUI) return;
  var UI = window.GameUI;

  /* --- Seats: Player, Computer or (for seats 3 and 4) Empty ------------------------ */

  var KEY = "sl-seats";
  var types = ["human", "cpu", "off", "off"];
  try {
    var saved = JSON.parse(localStorage.getItem(KEY) || "null");
    if (Array.isArray(saved) && saved.length === 4 && saved[0] !== "off" && saved[1] !== "off") types = saved;
  } catch (e) { /* private mode */ }
  var gameTypes = types.slice();
  var seatRows = [];

  (function seats() {
    var box = $("sl-seats");
    types.forEach(function (t, i) {
      var row = document.createElement("div");
      row.className = "g-seat";
      row.innerHTML = '<div class="g-seat__who"></div><div class="g-choices g-choices--sm" role="radiogroup"></div>';
      row.lastChild.setAttribute("aria-label", "Seat " + (i + 1));
      var opts = [["human", "Person"], ["cpu", "Bot"]];
      if (i >= 2) opts.push(["off", "Nobody"]);
      opts.forEach(function (o) {
        var l = document.createElement("label");
        l.className = "g-choice";
        l.innerHTML = '<input type="radio"><span></span>';
        l.firstChild.name = "sl-seat-" + i;
        l.firstChild.value = o[0];
        l.lastChild.textContent = o[1];
        l.firstChild.addEventListener("change", function () { changeSeat(i, o[0]); });
        row.lastChild.appendChild(l);
      });
      box.appendChild(row);
      seatRows.push(row);
    });
  })();

  function syncSeats() {
    var on = types.filter(function (t) { return t !== "off"; }), nms = UI.names(on), k = 0;
    seatRows.forEach(function (row, i) {
      Array.prototype.forEach.call(row.querySelectorAll("input"), function (inp) { inp.checked = inp.value === types[i]; });
      var whoEl = row.firstChild;
      whoEl.textContent = "";
      var name = document.createElement("strong"), seat = document.createElement("small");
      seat.textContent = "Seat " + (i + 1);
      if (types[i] === "off") name.textContent = "Empty";
      else {
        whoEl.appendChild(UI.avatar(types[i], i, COLORS[i]));
        name.textContent = nms[k++];
      }
      whoEl.appendChild(name);
      whoEl.appendChild(seat);
      row.classList.toggle("is-off", types[i] === "off");
    });
  }

  // Seats only change in the setup, so the preview follows the choice.
  function changeSeat(i, t) {
    types[i] = t;
    try { localStorage.setItem(KEY, JSON.stringify(types)); } catch (e) { /* private mode */ }
    syncSeats();
    preview();
  }

  /* --- The game ------------------------------------------------------------------- */

  var players = [], turn = 0, busy = false, over = false, tokens = [], gen = 0, again = false, turnId = 0, auto = false;
  var results = UI.results($("sl-results"), { key: "sl-results", draws: false, col: "Rolls" });
  var motion = !UI.reduced();
  var TURN_SECONDS = 15;

  // Turn timers: a person who runs out of time has the die rolled for them;
  // after three in a row they are away and the computer rolls for them.
  var clock = UI.clock({ host: $("snakes-ladders"), box: $("sl-players"), back: back });
  function isCpu(p) { return p.cpu || clock.isAway(p.seat); }
  function solo() { return players.filter(function (p) { return !p.cpu; }).length === 1; }
  // "Time up" in front of the status while a timed-out roll plays out.
  function tag() { return auto ? "Time up: auto roll. " : ""; }

  // Players and counters back at the start, with nothing running.
  function reset() {
    gen++;
    clock.reset();
    auto = false;
    gameTypes = types.slice();
    var on = [], nms;
    gameTypes.forEach(function (t, i) { if (t !== "off") on.push({ type: t, seat: i }); });
    nms = UI.names(on.map(function (p) { return p.type; }));
    players = on.map(function (p, k) {
      return { name: nms[k], type: p.type, seat: p.seat, color: COLORS[p.seat], pos: 0, rolls: 0, cpu: p.type === "cpu" };
    });
    results.players(players);
    tokens.forEach(function (t) { t.remove(); });
    tokens = players.map(function (p) {
      var t = document.createElement("span");
      t.className = "sl-token";
      t.style.background = p.color;
      boardEl.appendChild(t);
      return t;
    });
    turn = 0;
    over = false;
    busy = false;
    again = false;
    $("sl-log").textContent = "";
    UI.endTurn();
    die(0);
  }

  function setup() {
    reset();
    render();
    UI.sfx("start");
    next();
  }

  // The board under the setup: counters at the start, no turn, timer or sound.
  function preview() {
    reset();
    clock.stop();
    render();
  }

  function inProgress() { return !over && players.some(function (p) { return p.rolls > 0; }); }

  // Die face: pips on a 3 by 3 grid.
  var PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  function die(n) {
    var el = $("sl-die");
    el.textContent = "";
    el.setAttribute("aria-label", n ? "Die: " + n : "Die: not rolled yet");
    if (!n) { el.textContent = "?"; el.classList.add("is-blank"); return; }
    el.classList.remove("is-blank");
    for (var i = 0; i < 9; i++) {
      var pip = document.createElement("i");
      if (PIPS[n].indexOf(i) < 0) pip.className = "is-off";
      el.appendChild(pip);
    }
  }

  function place() {
    players.forEach(function (p, i) {
      var t = tokens[i];
      t.classList.toggle("is-turn", i === turn && !over);
      if (!p.pos) { t.hidden = true; return; }
      t.hidden = false;
      // Alone on a square: in the middle. Sharing: one corner each.
      var c = cell(p.pos), here = [];
      players.forEach(function (q, j) { if (q.pos === p.pos) here.push(j); });
      var k = here.indexOf(i), dx = 2.1, dy = 2.1;
      if (here.length > 1) { dx = k % 2 ? 4.1 : 0.1; dy = here.length > 2 ? (k < 2 ? 0.1 : 4.1) : (k ? 3.4 : 0.8); }
      t.style.left = (c[0] * 10 + dx) + "%";
      t.style.top = (c[1] * 10 + dy) + "%";
    });
  }

  function render() {
    place();
    var list = $("sl-players");
    list.textContent = "";
    players.forEach(function (p, i) {
      var li = document.createElement("li");
      li.className = "g-player" + (i === turn && !over ? " is-turn" : "") + (over && p.pos === 100 ? " is-winner" : "");
      li.appendChild(UI.avatar(p.type, p.seat, p.color));
      var t = document.createElement("span");
      t.className = "g-player__text";
      t.innerHTML = "<strong></strong><span class=\"g-player__badge\"></span>";
      t.firstChild.textContent = p.name;
      t.lastChild.textContent = (p.pos === 100 ? "Winner" : p.pos ? "Square " + p.pos : "Start") + (clock.isAway(p.seat) ? " · Away" : "");
      li.appendChild(t);
      list.appendChild(li);
    });
    clock.attach();
    var me = players[turn], st = $("sl-status"), btn = $("sl-roll"), bot = isCpu(me);
    btn.textContent = over ? "Play again" : "Roll the die";
    btn.disabled = !over && (busy || bot);
    if (over) return;
    if (busy) return;
    st.className = "g-bar__status g-status sl-status" + (bot ? " is-thinking" : "");
    var mine = solo() ? "Your" : me.name + "'s";
    if (again) st.textContent = bot ? me.name + " rolled a 6: again…" : "A 6! " + mine + " turn again";
    else st.textContent = bot ? me.name + " is rolling…" : mine + " turn";
  }

  function log(text) {
    var p = document.createElement("li");
    p.textContent = text;
    var l = $("sl-log");
    l.insertBefore(p, l.firstChild);
    while (l.children.length > 30) l.removeChild(l.lastChild);
    l.parentNode.scrollTop = 0;
  }

  function later(fn, ms) {
    var g = gen;
    setTimeout(function () { if (g === gen) fn(); }, ms);
  }

  function roll() {
    if (over) { setup(); return; }
    if (busy) return;
    clock.stop();
    turnId++;
    busy = true;
    again = false;
    var p = players[turn], spins = 0, el = $("sl-die");
    $("sl-roll").disabled = true;
    UI.sfx("dice");
    if (motion) el.classList.add("is-rolling");
    var g = gen;
    var spin = setInterval(function () {
      if (g !== gen) { clearInterval(spin); return; }
      die(1 + Math.floor(Math.random() * 6));
      if (++spins < 6) return;
      clearInterval(spin);
      el.classList.remove("is-rolling");
      var buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      var n = 1 + (buf[0] % 6);
      die(n);
      p.rolls++;
      var m = move(p.pos, n), st = $("sl-status");
      st.className = "g-bar__status g-status sl-status";
      st.textContent = tag() + p.name + " rolled " + n;
      if (m.stuck) {
        log(p.name + " rolled " + n + ": needs " + (100 - p.pos) + " to finish" + (auto ? " (time up)" : ""));
        UI.sfx("error");
        later(function () { endTurn(p, n); }, 500);
        return;
      }
      hop(p, p.pos, m, n);
    }, 70);
  }

  // Square by square to where the roll lands, then up the ladder or down the snake.
  function hop(p, from, m, n) {
    var i = players.indexOf(p), t = tokens[i];
    t.classList.add("is-hopping");
    var step = function (k) {
      if (k > m.via) { t.classList.remove("is-hopping"); later(function () { jump(p, m, n); }, motion ? 160 : 60); return; }
      p.pos = k;
      place();
      UI.sfx("step");
      if (t.animate) t.animate([{ transform: "translateY(0) scale(1)" }, { transform: "translateY(-45%) scale(1.15)" }, { transform: "translateY(0) scale(1)" }], { duration: 120, easing: "ease-out" });
      later(function () { step(k + 1); }, 110);
    };
    if (!motion) { p.pos = m.via; place(); UI.sfx("step"); t.classList.remove("is-hopping"); later(function () { jump(p, m, n); }, 200); return; }
    step(from + 1);
  }

  function jump(p, m, n) {
    var text = p.name + " rolled " + n + ": ";
    if (m.jump === "ladder") { UI.sfx("ladder"); text += "ladder! " + m.via + " to " + m.to; }
    else if (m.jump === "snake") { UI.sfx("snake"); text += "snake! " + m.via + " to " + m.to; }
    else text += "to " + m.to;
    p.pos = m.to;
    place();
    if (p.pos === 100) UI.sfx("finish");
    log(text + (auto ? " (time up)" : ""));
    $("sl-status").textContent = tag() + text;
    later(function () { endTurn(p, n); }, m.jump ? 550 : 150);
  }

  function endTurn(p, n) {
    auto = false;
    if (p.pos === 100) {
      over = true;
      busy = false;
      var humans = players.some(function (q) { return !q.cpu; });
      UI.endTurn();
      results.add(p, p.name, p.rolls);
      render();
      UI.result(p.cpu && humans ? "lose" : "win", boardEl);
      var st = $("sl-status");
      st.textContent = p.name + " wins!";
      st.className = "g-bar__status g-status sl-status " + (p.cpu && humans ? "is-lost" : "is-over");
      return;
    }
    if (n !== 6) {
      turn = (turn + 1) % players.length;
      // Another person's go (friends passing the device): a short "your turn" sound.
      if (!isCpu(players[turn]) && !solo()) UI.sfx("turn");
    } else again = true;
    busy = false;
    render();
    next();
  }

  function next() {
    if (over) return;
    var p = players[turn], id = ++turnId;
    var go = function () { if (id === turnId && !busy && !over) roll(); };
    if (isCpu(p)) {
      later(go, again ? 800 : 700);
      clock.cpu(TURN_SECONDS, go);          // safety: never let the computer stall
      return;
    }
    UI.turn(boardEl);
    clock.person(p.seat, p.name, TURN_SECONDS, solo(), function (gone) {
      if (id !== turnId || busy || over) return;
      auto = true;
      if (gone) log(p.name + " is away: a bot rolls for them");
      roll();
    });
  }

  // "I'm back": a person again, with a fresh timer if it is their turn.
  function back(seat) {
    var p = players[turn];
    if (over || busy || !p || p.seat !== seat) { render(); return; }
    turnId++;
    render();
    next();
  }

  $("sl-roll").addEventListener("click", function () {
    if (!over && !busy && !isCpu(players[turn])) clock.acted(players[turn].seat);
    roll();
  });
  $("sl-new").addEventListener("click", function () {
    if (!inProgress()) { setup(); return; }
    UI.ask($("sl-bar"), "Start a new game? This one will not count.", "Yes, new game", setup);
  });
  clock.picker($("sl-speed"));
  syncSeats();

  window.GameStage.init($("snakes-ladders"), {
    start: setup,
    exit: function () { gen++; turnId++; clock.stop(); busy = false; over = true; UI.endTurn(); },
    busy: inProgress,
    preview: preview
  });
})();
