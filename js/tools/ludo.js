/* Ludo: 2 to 4 players, each colour seat a player, the computer or off.
   A 6 brings a token out and gives another roll; three 6s in a row lose the
   turn. Landing on an opponent sends it home to base and gives a bonus roll,
   except on the safe squares (the start squares and the stars). Tokens go
   once round the board, up their own lane and need an exact roll to get home. */
(function () {
  "use strict";

  var COLORS = ["Red", "Green", "Yellow", "Blue"];
  var START = [0, 13, 26, 39];               // each seat's start square on the track
  var SAFE = [0, 8, 13, 21, 26, 34, 39, 47]; // start squares and stars
  var LAST = 50;                             // last track step before the lane
  var HOME = 56;                             // 51 to 55 are the lane, 56 is home

  // The 52 track squares as [row, column] on a 15 x 15 grid, clockwise from
  // Red's start square.
  var TRACK = (function () {
    var t = [], i;
    for (i = 1; i <= 5; i++) t.push([6, i]);
    for (i = 5; i >= 0; i--) t.push([i, 6]);
    t.push([0, 7]);
    for (i = 0; i <= 5; i++) t.push([i, 8]);
    for (i = 9; i <= 14; i++) t.push([6, i]);
    t.push([7, 14]);
    for (i = 14; i >= 9; i--) t.push([8, i]);
    for (i = 9; i <= 14; i++) t.push([i, 8]);
    t.push([14, 7]);
    for (i = 14; i >= 9; i--) t.push([i, 6]);
    for (i = 5; i >= 0; i--) t.push([8, i]);
    t.push([7, 0]);
    t.push([6, 0]);
    return t;
  })();

  // Each seat's lane of five squares, from the edge towards the middle.
  var LANES = [0, 1, 2, 3].map(function (seat) {
    var out = [];
    for (var i = 1; i <= 5; i++) out.push([[7, i], [i, 7], [7, 14 - i], [14 - i, 7]][seat]);
    return out;
  });
  var BASE = [[0, 0], [0, 9], [9, 9], [9, 0]];                    // top-left cell of each base
  var SPOTS = [[1.9, 1.9], [1.9, 4.1], [4.1, 1.9], [4.1, 4.1]];   // token centres inside a base
  var GOAL = [[7.5, 6.55], [6.55, 7.5], [7.5, 8.45], [8.45, 7.5]]; // home triangles, centres

  // Track square (0 to 51) a token is on, or -1 in base, lane or home.
  function abs(seat, p) { return p >= 0 && p <= LAST ? (p + START[seat]) % 52 : -1; }
  function isSafe(a) { return SAFE.indexOf(a) >= 0; }

  // Where a token is drawn: [row, column] of its centre, in cells.
  function spot(seat, token, p) {
    if (p < 0) return [BASE[seat][0] + SPOTS[token][0], BASE[seat][1] + SPOTS[token][1]];
    if (p >= HOME) return GOAL[seat].slice();
    var c = p <= LAST ? TRACK[abs(seat, p)] : LANES[seat][p - LAST - 1];
    return [c[0] + 0.5, c[1] + 0.5];
  }

  function done(s, seat) {
    for (var t = 0; t < 4; t++) if (s.pos[seat][t] !== HOME) return false;
    return true;
  }

  // Next seat that is playing and has not finished, after `from`.
  function nextSeat(s, from) {
    for (var k = 1; k <= 4; k++) {
      var q = (from + k) % 4;
      if (s.on[q] && s.places.indexOf(q) < 0) return q;
    }
    return -1;
  }

  // on: four booleans, one per seat (Red, Green, Yellow, Blue).
  function newGame(on) {
    var s = { on: on.slice(), pos: [], turn: -1, sixes: 0, places: [], over: false };
    for (var i = 0; i < 4; i++) s.pos.push([-1, -1, -1, -1]);
    s.turn = nextSeat(s, 3);
    return s;
  }

  function legalMoves(s, seat, roll) {
    var moves = [];
    s.pos[seat].forEach(function (p, t) {
      var to;
      if (p < 0) { if (roll !== 6) return; to = 0; }
      else { to = p + roll; if (to > HOME) return; }
      moves.push({ token: t, from: p, to: to });
    });
    return moves;
  }

  // Moves that lead to different results (tokens on the same step are alike).
  function distinct(moves) {
    var seen = {};
    return moves.filter(function (m) { return seen[m.from] ? false : (seen[m.from] = true); });
  }

  // Opponents' tokens a move to step `to` would capture.
  function victims(s, seat, to) {
    var out = [], a = abs(seat, to);
    if (a < 0 || isSafe(a)) return out;
    for (var q = 0; q < 4; q++) {
      if (q === seat || !s.on[q]) continue;
      for (var t = 0; t < 4; t++) if (abs(q, s.pos[q][t]) === a) out.push({ seat: q, token: t, from: s.pos[q][t] });
    }
    return out;
  }

  // A roll for the seat whose turn it is.
  function roll(s, n) {
    s.sixes = n === 6 ? s.sixes + 1 : 0;
    if (s.sixes >= 3) return { forfeit: true, moves: [] };
    return { forfeit: false, moves: legalMoves(s, s.turn, n) };
  }

  function applyMove(s, seat, mv) {
    var path = [], q;
    if (mv.from < 0) path.push(0);
    else for (q = mv.from + 1; q <= mv.to; q++) path.push(q);
    var caught = victims(s, seat, mv.to);
    caught.forEach(function (c) { s.pos[c.seat][c.token] = -1; });
    s.pos[seat][mv.token] = mv.to;
    return { path: path, captured: caught, home: mv.to === HOME, finished: mv.to === HOME && done(s, seat) };
  }

  // After a roll (and its move, if any): bonus roll or the next seat.
  function endTurn(s, n, res, forfeit) {
    var seat = s.turn, again = !forfeit && (n === 6 || !!(res && (res.captured.length || res.home)));
    if (res && res.finished) {
      s.places.push(seat);
      again = false;
      var left = [];
      for (var q = 0; q < 4; q++) if (s.on[q] && s.places.indexOf(q) < 0) left.push(q);
      if (left.length <= 1) {
        s.places = s.places.concat(left);
        s.over = true;
        s.turn = -1;
        return { again: false, over: true };
      }
    }
    if (!again) { s.sixes = 0; s.turn = nextSeat(s, seat); }
    return { again: again, over: false };
  }

  // How far a seat has got, to rank the players left when a game is ended early.
  function progress(s, seat) {
    return s.pos[seat].reduce(function (a, p) { return a + (p < 0 ? 0 : p + 1); }, 0);
  }

  function endEarly(s) {
    var left = [];
    for (var q = 0; q < 4; q++) if (s.on[q] && s.places.indexOf(q) < 0) left.push(q);
    left.sort(function (a, b) { return progress(s, b) - progress(s, a) || a - b; });
    s.places = s.places.concat(left);
    s.over = true;
    s.turn = -1;
  }

  // Opponent tokens that could reach track square a with one roll.
  function threats(s, seat, a) {
    var n = 0;
    for (var q = 0; q < 4; q++) {
      if (q === seat || !s.on[q]) continue;
      for (var t = 0; t < 4; t++) {
        var p = s.pos[q][t];
        if (p < 0 || p > LAST) continue;
        var d = (a - abs(q, p) + 52) % 52;
        if (d >= 1 && d <= 6 && p + d <= LAST) n++;
      }
    }
    return n;
  }

  // The computer: capture, then get home, then escape danger, then bring a
  // token out on a 6, then move the furthest token, avoiding squares that an
  // opponent can reach with one roll.
  function chooseMove(s, seat, n, moves) {
    var best = null, bestScore = -Infinity;
    distinct(moves).forEach(function (mv) {
      var sc = 0, caught = victims(s, seat, mv.to);
      var from = abs(seat, mv.from), to = abs(seat, mv.to);
      if (caught.length) sc += 1000 + caught.reduce(function (a, c) { return a + c.from * 2; }, 0);
      if (mv.to === HOME) sc += 800;
      else if (mv.to > LAST) sc += 250;
      // Danger after the move, with any captured tokens back in base.
      caught.forEach(function (c) { s.pos[c.seat][c.token] = -1; });
      var before = from >= 0 && !isSafe(from) ? threats(s, seat, from) : 0;
      var after = to >= 0 && !isSafe(to) ? threats(s, seat, to) : 0;
      caught.forEach(function (c) { s.pos[c.seat][c.token] = c.from; });
      if (before && !after) sc += 400 + mv.from;
      if (mv.from < 0) sc += 300;
      if (after) sc -= 350 + 20 * after;
      if (to >= 0 && isSafe(to)) sc += 120;
      sc += Math.max(mv.from, 0);
      if (sc > bestScore) { bestScore = sc; best = mv; }
    });
    return best;
  }

  var api = {
    COLORS: COLORS, START: START, SAFE: SAFE, LAST: LAST, HOME: HOME, TRACK: TRACK, LANES: LANES,
    abs: abs, isSafe: isSafe, spot: spot, newGame: newGame, legalMoves: legalMoves, distinct: distinct,
    victims: victims, roll: roll, applyMove: applyMove, endTurn: endTurn, endEarly: endEarly,
    threats: threats, chooseMove: chooseMove, nextSeat: nextSeat
  };
  if (typeof module !== "undefined") { module.exports = api; return; }

  /* The page ------------------------------------------------------------- */

  var $ = function (id) { return document.getElementById(id); };
  var form = $("ludo"), boardEl = $("ludo-board"), playEl = $("ludo-play");
  var stage = null;                               // GameStage: the setup, or the game screen
  if (!boardEl) return;

  var HOP = 120, CPU_ROLL = 750, CPU_MOVE = 700, AUTO = 600, PASS = 1300;
  var FACES = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  var STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 5.8 6.4.9-4.6 4.5 1.1 6.4L12 17.4l-5.7 3 1.1-6.4L2.8 9.5l6.4-.9z"/></svg>';

  var sfx = function (name) { if (window.Sfx) window.Sfx.play(name); };
  var G = null, cheered = false, kinds = [], names = [], phase = "setup", pending = null, gen = 0, games = [];
  var away = [false, false, false, false];        // people a computer plays for (see Turn timers)
  var cells = {}, bases = [], tokens = [], goal, dieNow = 0, gameNo = 0, recorded = -1;
  // What the game waits for next (see Online): {k: "roll"}, {k: "rolled", n, kk},
  // {k: "pick", n, kk}, {k: "pass", n, f}, {k: "after", n, c, h, f} or {k: "over"}.
  // kk is the token already chosen for the roll (a computer's or the only move).
  var step = { k: "roll" }, planned = null;
  var mode = "cpu", rot = 0;                      // how to play: "cpu", "local" or "online"
  var presets = { cpu: ["human", "cpu", "cpu", "cpu"], local: ["human", "off", "human", "off"] };

  function el(tag, cls, parent) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  }
  function area(e, r, c, span) {
    e.style.gridArea = (r + 1) + " / " + (c + 1) + (span ? " / span " + span + " / span " + span : "");
  }

  // The board: four bases, the track, the lanes and the home triangles.
  BASE.forEach(function (b, seat) {
    var d = el("div", "ludo-base s" + seat, boardEl), yard = el("div", "ludo-yard", d);
    area(d, b[0], b[1], 6);
    SPOTS.forEach(function () { el("span", "ludo-spot", yard); });
    bases.push(d);
  });
  TRACK.forEach(function (c, i) {
    var d = el("div", "ludo-cell", boardEl), seat = START.indexOf(i);
    if (seat >= 0) d.className += " is-start s" + seat;
    else if (isSafe(i)) { d.className += " is-star"; d.innerHTML = STAR; }
    area(d, c[0], c[1]);
    cells[c.join()] = d;
  });
  LANES.forEach(function (lane, seat) {
    lane.forEach(function (c) {
      var d = el("div", "ludo-cell is-lane s" + seat, boardEl);
      area(d, c[0], c[1]);
      cells[c.join()] = d;
    });
  });
  goal = el("div", "ludo-goal", boardEl);
  area(goal, 6, 6, 3);
  [0, 1, 2, 3].forEach(function (seat) { el("span", "ludo-goal__tri s" + seat, goal); });
  var layer = el("div", "ludo-tokens", boardEl);
  for (var seat = 0; seat < 4; seat++) {
    for (var t = 0; t < 4; t++) {
      var b = el("button", "ludo-token s" + seat, layer);
      b.type = "button";
      b.dataset.seat = seat;
      b.dataset.token = t;
      b.tabIndex = -1;
      tokens.push(b);
    }
  }
  function tokenEl(seat, t) { return tokens[seat * 4 + t]; }

  // Online, each device sees the board turned so its own colour sits at the bottom left.
  var ROT = [-90, 180, 90, 0];
  function turnBoard(deg) {
    rot = deg || 0;
    boardEl.style.setProperty("--rot", rot + "deg");
    boardEl.classList.toggle("is-turned", !!rot);
  }

  // Timers belong to one game; starting another cancels them.
  function later(fn, ms) {
    var g = gen;
    setTimeout(function () { if (g === gen) fn(); }, ms);
  }

  function rnd() {
    var buf = new Uint32Array(1);
    do { crypto.getRandomValues(buf); } while (buf[0] >= 4294967292); // 4294967292 = 6 * 715827882
    return 1 + (buf[0] % 6);
  }

  /* Seats and names ------------------------------------------------------ */

  // Each colour's choice: "human" (a person), "cpu" or "off" (nobody).
  function seatVal(i) { var r = form.querySelector('input[name="ludo-seat-' + i + '"]:checked'); return r ? r.value : "off"; }
  function readSeats() {
    kinds = [0, 1, 2, 3].map(seatVal);
    var h = 0, c = 0;
    names = kinds.map(function (k) { return k === "human" ? "Player " + (++h) : k === "cpu" ? "Bot " + (++c) : ""; });
  }
  function setSeats(list) {
    list.forEach(function (k, i) {
      var r = form.querySelector('input[name="ludo-seat-' + i + '"][value="' + k + '"]');
      if (r) r.checked = true;
    });
  }

  function dot(seat) {
    var d = document.createElement("span");
    d.className = "ludo-dot s" + seat;
    d.setAttribute("aria-hidden", "true");
    return d;
  }
  function withDot(seat, text, parent) {
    parent.appendChild(dot(seat));
    parent.appendChild(document.createTextNode(text));
  }

  function setupPreview() {
    readSeats();
    var count = 0;
    kinds.forEach(function (k, i) {
      $("ludo-name-" + i).textContent = names[i] || "Not playing";
      form.querySelector(".ludo-seat.s" + i).classList.toggle("is-off", k === "off");
      if (k !== "off") count++;
    });
    $("ludo-start").disabled = count < 2;
    $("ludo-setup-note").textContent = count < 2 ? "Choose a person or a bot for at least 2 colours." : count + " players. Any mix of people and bots works.";
    if (phase === "setup") {
      if (mode === "online") kinds = ["human", "human", "human", "human"];   // the room decides
      G = null;
      render();
    }
  }

  /* Drawing -------------------------------------------------------------- */

  function place(e, y, x, size) {
    e.style.setProperty("--y", y.toFixed(3));
    e.style.setProperty("--x", x.toFixed(3));
    e.style.setProperty("--s", size.toFixed(3));
  }

  // Put every token where the game says, spreading out tokens that share a square.
  function layout() {
    var groups = {}, order = [];
    tokens.forEach(function (e) {
      var s = +e.dataset.seat, t = +e.dataset.token;
      if (kinds[s] === "off") { e.hidden = true; return; }
      e.hidden = false;
      var p = G ? G.pos[s][t] : -1, c = spot(s, t, p), k = p >= HOME ? "goal" + s : c.join();
      if (!groups[k]) { groups[k] = { c: c, list: [], goal: p >= HOME }; order.push(k); }
      groups[k].list.push(e);
    });
    order.forEach(function (k) {
      var g = groups[k], n = g.list.length, cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
      var size = g.goal ? 0.46 : n === 1 ? 0.78 : Math.min(0.6, 1.1 / cols);
      var step = g.goal ? 0.34 : n === 1 ? 0 : Math.min(0.34, 0.78 / cols);
      g.list.forEach(function (e, i) {
        var col = i % cols, row = Math.floor(i / cols);
        place(e, g.c[0] + (row - (rows - 1) / 2) * step, g.c[1] + (col - (cols - 1) / 2) * step, size);
      });
    });
  }

  function label(seat, t) {
    var p = G ? G.pos[seat][t] : -1;
    return names[seat] + " token " + (t + 1) + ": " + (p < 0 ? "in base" : p >= HOME ? "home" : p > LAST ? "in the home lane" : "on the track");
  }

  function render(keep) {
    if (!keep) layout();
    var turn = G && !G.over ? G.turn : -1, lobby = phase === "setup" && mode === "online";
    var myRoll = phase === "roll" && turn >= 0 && mine(turn);
    bases.forEach(function (b, s) {
      b.classList.toggle("is-off", kinds[s] === "off");
      b.classList.toggle("is-turn", s === turn);
      b.classList.toggle("is-you", isMe(s));
    });
    tokens.forEach(function (e) { e.setAttribute("aria-label", label(+e.dataset.seat, +e.dataset.token)); });
    form.classList.toggle("is-setup", phase === "setup");
    form.classList.toggle("is-playing", turn >= 0);
    form.classList.toggle("is-online", !!online || stayed);
    $("ludo-offline").hidden = lobby;
    $("ludo-speed").hidden = lobby;                // online, the room has its own timer choice
    $("ludo-start").hidden = lobby;                // online, the room's Start begins the game
    $("ludo-online-opt").hidden = !lobby;
    $("ludo-end").hidden = !(G && !G.over && G.places.length) || isGuest();
    var exitBtn = $("ludo-exit");             // online it leaves the room; offline it ends the game
    exitBtn.textContent = online ? "Leave game" : "End game";
    exitBtn.toggleAttribute("data-leave-online", !!online);
    $("ludo-chip").hidden = !online;
    var rollBtn = $("ludo-roll");
    rollBtn.textContent = phase === "over" ? "Play again" : "Roll";
    rollBtn.disabled = phase === "setup" || !(myRoll || (phase === "over" && !isGuest()));
    $("ludo-die").disabled = !myRoll;
    $("ludo-die").className = "ludo-die" + (turn >= 0 ? " s" + turn : "") + (myRoll ? " is-ready" : "");
    players();
  }

  function players() {
    var list = $("ludo-players");
    list.textContent = "";
    if (!G) {
      kinds.forEach(function (k, q) {
        if (k === "off" || !names[q]) return;
        var row = el("li", "s" + q, list);
        withDot(q, names[q], el("span", "ludo-pname", row));
        el("b", "", row).textContent = "0/4 home";
      });
      return;
    }
    for (var s = 0; s < 4; s++) {
      if (!G.on[s]) continue;
      var li = el("li", "s" + s + (s === G.turn && !G.over ? " is-turn" : ""), list), name = el("span", "ludo-pname", li);
      withDot(s, names[s] + (isMe(s) ? " (you)" : ""), name);
      var home = G.pos[s].filter(function (p) { return p === HOME; }).length, at = G.places.indexOf(s);
      el("b", "", li).textContent = at >= 0 ? ordinal(at + 1) + " place" : (away[s] ? "Away · " : "") + home + "/4 home";
    }
  }

  function ordinal(n) { return n + (["th", "st", "nd", "rd"][n] || "th"); }

  function status(seat, text) {
    var s = $("ludo-status");
    s.textContent = "";
    if (note && seat >= 0) text = note + " " + text;
    if (seat >= 0) withDot(seat, text, s);
    else s.textContent = text;
  }

  // A line above the board for things like "The host left".
  function message(text) {
    var m = $("ludo-msg"), sm = $("ludo-setup-msg"), inSetup = !(stage && stage.playing());
    m.textContent = inSetup ? "" : text || "";
    m.hidden = inSetup || !text;
    sm.textContent = inSetup ? text || "" : "";
    sm.hidden = !inSetup || !text;
  }

  // "You" for the person at this device (online, or one person against computers).
  function you(seat) { return isMe(seat) || (!online && !stayed && solo() && kinds[seat] === "human"); }
  function who(seat) { return you(seat) ? "You" : names[seat]; }
  function rollText(seat) { return you(seat) ? "Your roll" : names[seat] + (mine(seat) ? ": your roll" : " to roll"); }

  function log(text, key) {
    var l = $("ludo-log"), li = document.createElement("li");
    li.textContent = text;
    if (key) li.className = "is-key";
    l.insertBefore(li, l.firstChild);
    while (l.children.length > 200) l.removeChild(l.lastChild);
    $("ludo-log-wrap").hidden = false;
  }

  function face(n, rolling) {
    var d = $("ludo-die");
    d.textContent = "";
    if (!rolling) dieNow = n || 0;
    var pips = n ? FACES[n] : [];
    for (var i = 0; i < 9; i++) el("span", pips.indexOf(i) >= 0 ? "on" : "", d);
    d.classList.toggle("is-rolling", !!rolling);
    d.setAttribute("aria-label", n ? "Die: " + n : "Die");
  }

  /* Playing -------------------------------------------------------------- */

  // A new game for kinds and names (already set).
  function beginGame() {
    gen++;
    resetTimers();
    G = newGame(kinds.map(function (k) { return k !== "off"; }));
    cheered = false;
    pending = null;
    planned = null;
    announced = null;
    step = { k: "roll" };
    message("");
    $("ludo-log").textContent = "";
    $("ludo-log-wrap").hidden = true;
    face(0);
    log("New game: " + names.filter(Boolean).join(", ") + ".");
    phase = "turn";
    render();
  }

  // On a phone, bring the board into view.
  function toBoard() {
    if (window.innerWidth > 860) return;
    var r = boardEl.getBoundingClientRect();
    if (r.top < 60 || r.bottom > window.innerHeight) $("ludo-status").scrollIntoView({ block: "start", behavior: "smooth" });
  }

  function startGame() {
    if (mode === "online") return;
    readSeats();
    if (kinds.filter(function (k) { return k !== "off"; }).length < 2) return;
    gameNo++;
    stayed = false;
    turnBoard(0);
    sfx("start");
    beginGame();
    beginTurn();
  }

  function toSetup() {
    gen++;
    resetTimers();
    G = null;
    phase = "setup";
    stayed = false;
    turnBoard(0);
    message("");
    face(0);
    status(-1, "");
    unmark();
    pending = null;
    setupPreview();
  }

  // left: ms of turn time left (from the host), for the ring on a guest's screen.
  function beginTurn(left) {
    var s = G.turn;
    step = { k: "roll" };
    if (note && noteSeat !== s) note = "";
    if (isGuest()) { guestTurn(s, left); return; }
    if (isCpu(s)) {
      phase = "cpu";
      lastTurn = s;
      status(s, names[s] + " is rolling…");
      render();
      cpuStep(doRoll, CPU_ROLL);
    } else {
      phase = "roll";
      status(s, rollText(s));
      render();
      if (mine(s)) {
        if (window.Sfx && window.Sfx.turn) window.Sfx.turn({ el: document.getElementById("ludo-roll") });
        if (!solo() && s !== lastTurn) sfx("turn");   // another person's turn, not a bonus roll
      }
      lastTurn = s;
      startTurnTimer(s, "roll");
    }
  }

  // A person rolls (button or die). Online guests ask the host to roll.
  function personRoll() {
    if (phase !== "roll" || !mine(G.turn)) return;
    timeouts[G.turn] = 0;
    note = "";
    if (isGuest()) {
      online.send({ t: "roll" }, "host");
      phase = "asked";
      status(G.turn, "Rolling…");
      render();
      return;
    }
    doRoll(false);
  }

  // The token to announce with a roll: the computer's choice or the only move.
  function plan(s, n) {
    if (n === 6 && G.sixes >= 2) return null;
    var lm = legalMoves(G, s, n), d = distinct(lm);
    if (!d.length) return null;
    if (isCpu(s)) return chooseMove(G, s, n, lm).token;
    return d.length === 1 ? d[0].token : null;
  }

  // A small check of the position, sent with each roll so a guest notices if it is out of step.
  function hash() {
    var h = G.turn * 7 + G.sixes;
    for (var s = 0; s < 4; s++) for (var t = 0; t < 4; t++) h = (h * 31 + G.pos[s][t] + 2) % 999983;
    return h;
  }

  // auto: the turn timer rolled for a person. value: the host's roll (online guests).
  function doRoll(auto, value) {
    if (!G || G.over) return;
    if (!value && phase !== "roll" && phase !== "cpu") return;
    stopTurnTimer();
    stopRing();
    var s = G.turn, n = value || rnd(), spins = 0, g = gen;
    announced = null;
    if (isHost()) {
      planned = announced = plan(s, n);
      var m = { t: "roll", e: ++ev, s: s, v: n, h: hash() };
      if (planned !== null) m.k = planned;
      if (auto === true) m.a = 1;
      toAll(m);
    }
    step = { k: "rolled", n: n, kk: planned, a: auto === true ? 1 : 0 };
    phase = "rolling";
    render();
    sfx("dice");
    var spin = setInterval(function () {
      if (g !== gen) { clearInterval(spin); return; }
      face(1 + Math.floor(Math.random() * 6), true);
      if (++spins < 6) return;
      clearInterval(spin);
      face(n);
      afterRoll(s, n, auto === true);
    }, 70);
  }

  function afterRoll(s, n, auto) {
    var out = roll(G, n);
    if (out.forfeit) {
      planned = null;
      step = { k: "pass", n: n, f: 1 };
      log(names[s] + " rolled three 6s in a row and lost the turn.", true);
      status(s, who(s) + " rolled a third 6: turn over");
      phase = "wait";
      render();
      later(function () { finish(n, null, true); }, PASS);
      return;
    }
    if (!out.moves.length) {
      planned = null;
      step = { k: "pass", n: n };
      log(names[s] + " rolled " + n + ": no move.");
      status(s, who(s) + " rolled " + n + ": no move" + (n === 6 ? ", roll again" : ""));
      phase = "wait";
      render();
      later(function () { finish(n, null, false); }, PASS);
      return;
    }
    var kk = planned;
    planned = null;
    offer(s, n, out.moves, auto, kk);
  }

  function findMove(moves, token) {
    for (var i = 0; i < moves.length; i++) if (moves[i].token === token) return moves[i];
    return null;
  }

  // After a roll with moves: the computer or the only move goes by itself, else a person picks.
  // kk: the token already chosen (announced by the host); left: turn time left for the ring.
  function offer(s, n, all, auto, kk, left) {
    var moves = distinct(all), cpu = isCpu(s);
    if (kk === null && !isGuest() && (cpu || moves.length === 1)) kk = cpu ? chooseMove(G, s, n, all).token : moves[0].token;
    var mv = kk === null ? null : findMove(all, kk);
    if (kk !== null && !mv) { if (isGuest()) { askSync(); return; } kk = null; }
    if (mv) {
      step = { k: "pick", n: n, kk: kk, a: auto ? 1 : 0 };
      phase = "wait";
      var go = function () { move(s, n, mv); };
      if (cpu) {
        status(s, names[s] + " rolled " + n + " and is moving…");
        render();
        if (isGuest()) later(go, CPU_MOVE); else cpuStep(go, CPU_MOVE);
      } else {
        pending = { seat: s, roll: n, moves: all, auto: auto };
        render();
        if (mine(s)) mark(all);
        status(s, who(s) + " rolled " + n + ": one move");
        later(go, AUTO);
      }
      return;
    }
    step = { k: "pick", n: n, kk: null, a: auto ? 1 : 0 };
    pending = { seat: s, roll: n, moves: all, auto: auto };
    if (mine(s) && !(isGuest() && away[s])) {
      phase = "pick";
      render();
      mark(all);
      status(s, who(s) + " rolled " + n + ": tap a token");
    } else {
      phase = isGuest() ? "wait" : "pick";      // the host waits for the other device's pick
      render();
      status(s, names[s] + " rolled " + n + ": choosing…");
    }
    if (isGuest()) { ring(s, left); pump(); } else startTurnTimer(s, "pick");
  }

  // Highlight the tokens that can move.
  function mark(moves) {
    moves.forEach(function (m) {
      var e = tokenEl(pending.seat, m.token);
      e.classList.add("is-movable");
      e.tabIndex = 0;
    });
    var first = moves.length ? tokenEl(pending.seat, moves[0].token) : null;
    if (first && document.activeElement && document.activeElement.id === "ludo-roll") first.focus({ preventScroll: true });
  }
  function unmark() {
    tokens.forEach(function (e) { e.classList.remove("is-movable"); e.tabIndex = -1; });
    target(null);
  }

  // Outline the square a token would land on.
  function target(mv) {
    var old = boardEl.querySelector(".is-target");
    if (old) old.classList.remove("is-target");
    if (!mv) return;
    var c = spot(pending.seat, mv.token, mv.to), e = mv.to >= HOME ? goal : cells[Math.floor(c[0]) + "," + Math.floor(c[1])];
    if (e) e.classList.add("is-target");
  }

  function moveFor(seat, t) {
    if (!pending || seat !== pending.seat) return null;
    for (var i = 0; i < pending.moves.length; i++) if (pending.moves[i].token === t) return pending.moves[i];
    return null;
  }

  function pick(mv) {
    if (phase !== "pick" || !mv || !mine(pending.seat)) return;
    timeouts[pending.seat] = 0;
    note = "";
    if (isGuest()) {
      online.send({ t: "pick", k: mv.token }, "host");
      phase = "sent";
      unmark();
      stopRing();
      status(pending.seat, "Moving…");
      render();
      return;
    }
    move(pending.seat, pending.roll, mv);
  }

  // auto: the turn timer chose the move (told to the other devices).
  function move(s, n, mv, auto) {
    stopTurnTimer();
    stopRing();
    phase = "moving";
    unmark();
    pending = null;
    if (isHost()) {
      if (announced !== mv.token) {
        var m = { t: "move", e: ++ev, s: s, k: mv.token };
        if (auto) m.a = 1;
        toAll(m);
      }
      announced = null;
    }
    var res = applyMove(G, s, mv), e = tokenEl(s, mv.token), i = 0;
    step = { k: "after", n: n, c: res.captured.length, h: res.home ? 1 : 0, f: res.finished ? 1 : 0 };
    status(s, names[s] + " is moving…");
    render(true); // tokens stay put until the hops are done
    e.classList.add("is-hopping");
    (function hop() {
      if (i >= res.path.length) {
        e.classList.remove("is-hopping");
        res.captured.forEach(function (c) { tokenEl(c.seat, c.token).classList.add("is-sent"); });
        if (res.captured.length) sfx("capture");
        else if (res.home) sfx("finish");
        layout();
        later(function () {
          res.captured.forEach(function (c) { tokenEl(c.seat, c.token).classList.remove("is-sent"); });
        }, 600);
        report(s, n, mv, res);
        later(function () { finish(n, res, false); }, res.captured.length ? 650 : 250);
        return;
      }
      var c = spot(s, mv.token, res.path[i++]);
      place(e, c[0], c[1], 0.78);
      sfx(mv.from < 0 ? "enter" : "step");
      later(hop, HOP);
    })();
  }

  function report(s, n, mv, res) {
    var byWhom = {};
    res.captured.forEach(function (c) { byWhom[c.seat] = (byWhom[c.seat] || 0) + 1; });
    Object.keys(byWhom).forEach(function (q) {
      log(names[s] + " captured " + names[q] + (byWhom[q] > 1 ? " (" + byWhom[q] + " tokens)" : "") + ".", true);
    });
    if (res.home) log(names[s] + " got a token home.", true);
    else if (mv.from < 0) log(names[s] + " rolled 6 and brought a token out.");
    else if (!res.captured.length) log(names[s] + " rolled " + n + " and moved.");
  }

  function finish(n, res, forfeit) {
    var s = G.turn, r = endTurn(G, n, res, forfeit);
    if (res && res.finished) {
      log(names[s] + " finished in " + ordinal(G.places.indexOf(s) + 1) + " place!", true);
      if (G.places[0] === s && !cheered) cheer();
    }
    if (r.over) { gameOver(); return; }
    if (r.again) log(names[s] + " rolls again.");
    beginTurn();
  }

  // A fanfare when a player wins, a sad tune when the computer beats a lone player.
  // Online: a fanfare for the winner's device, the sad tune for the others.
  function cheer() {
    var w = G.places[0];
    cheered = true;
    var board = document.getElementById("ludo-board");
    var fx = function (kind) {
      if (window.Sfx && window.Sfx.result) window.Sfx.result(kind, board);
      else sfx(kind);
    };
    if (online || stayed) fx(w === myCol ? "win" : "lose");
    else if (kinds[w] === "human") fx("win");
    else if (kinds.filter(function (k) { return k === "human"; }).length === 1) fx("lose");
  }

  function gameOver() {
    stopTurnTimer();
    stopRing();
    clearAway();
    if (window.Sfx && window.Sfx.endTurn) window.Sfx.endTurn();
    phase = "over";
    step = { k: "over" };
    pending = null;
    unmark();
    var w = G.places[0];
    status(w, (you(w) ? "You win!" : names[w] + " wins!") + (isGuest() ? " Next game: " + hostName() + "." : ""));
    if (!cheered) cheer();
    if (recorded !== gameNo) {
      recorded = gameNo;
      games.push({ places: G.places.slice(), names: names.slice() });
    }
    results();
    render();
  }

  function endGame() {
    if (!G || G.over || isGuest()) return;
    gen++;
    endEarly(G);
    log("Game ended. The rest are placed by how far their tokens got.", true);
    gameOver();
    if (isHost()) toAll(syncMsg(true));
  }

  function results() {
    var body = $("ludo-results-body");
    body.textContent = "";
    for (var g = games.length - 1; g >= 0; g--) {
      var tr = el("tr", "", body);
      el("td", "num", tr).textContent = g + 1;
      for (var p = 0; p < 4; p++) {
        var td = el("td", "", tr), s = games[g].places[p];
        if (s !== undefined) withDot(s, games[g].names[s], td);
        else td.textContent = "";
      }
    }
    $("ludo-results").hidden = !games.length;
  }

  /* Turn timers -----------------------------------------------------------
     A person has TURN_SECONDS (Normal speed) to roll, and again to pick a token.
     When time runs out the game rolls for them, or moves the token the computer
     would choose. A roll and its pick count as one time-out. Three in a row and
     the seat is away: the computer plays it at its own speed until the person
     taps I'm back. Computer turns get a safety timer that forces the next step
     if it has not happened (for example, a timer the browser held back).
     Online, all of this runs on the host's device only; a guest draws the ring
     for the current player from the host's turn time (see ring()). */

  var TURN_SECONDS = 15;
  var clock = null;                               // { seat, kind: "roll" or "pick" } while a person's time runs
  var clockRun = null;                            // the running Sfx timer, for the time left
  var cpuTask = null;                             // the computer's next step, run once
  var timeouts = [0, 0, 0, 0], awayBars = [], note = "", noteSeat = -1, lastTurn = -1;
  var awayWhy = ["", "", "", ""];                 // online: "timeout", "offline" or "left"

  function timers() { return window.Sfx && window.Sfx.timer; }
  function isCpu(s) { return kinds[s] === "cpu" || away[s]; }
  function solo() { return kinds.filter(function (k) { return k === "human"; }).length === 1; }
  function yard(s) { return bases[s].querySelector(".ludo-yard"); }

  function startTurnTimer(seat, kind) {
    clock = { seat: seat, kind: kind, gen: gen };
    runTurnTimer();
  }

  // (Re)starts the countdown for the current clock, e.g. after the page was hidden.
  function runTurnTimer() {
    if (!clock || !timers()) return;
    var my = clock;
    clockRun = window.Sfx.timer.start({
      seconds: TURN_SECONDS, el: yard(my.seat), solo: solo(),
      onTimeout: function () {
        if (clock !== my || my.gen !== gen) return;
        clock = null;
        turnTimedOut(my.seat, my.kind);
      }
    });
  }

  function stopTurnTimer() {
    clock = null;
    clockRun = null;
    if (timers()) window.Sfx.timer.stop();
  }

  // Runs fn after ms like later(), or when the safety timer runs out first; never twice.
  function cpuStep(fn, ms) {
    var task = { gen: gen };
    cpuTask = task;
    var run = function () {
      if (cpuTask !== task || task.gen !== gen) return;
      cpuTask = null;
      stopTurnTimer();
      fn();
    };
    later(run, ms);
    clock = null;
    if (timers()) window.Sfx.timer.start({ seconds: TURN_SECONDS, cpu: true, onTimeout: run });
  }

  function turnTimedOut(s, kind) {
    if (!G || G.over || G.turn !== s) return;
    if (kind === "roll") {
      if (phase !== "roll") return;
      countTimeout(s, "Time up: auto roll for " + names[s] + ".");
      doRoll(true);
    } else {
      if (phase !== "pick" || !pending) return;
      if (!pending.auto) countTimeout(s, "Time up: auto move for " + names[s] + ".");
      else note = "Time up: auto move for " + names[s] + ".";
      move(s, pending.roll, chooseMove(G, s, pending.roll, pending.moves), true);
    }
  }

  function countTimeout(s, text) {
    timeouts[s]++;
    note = text;
    noteSeat = s;
    log(text);
    if (timeouts[s] >= 3) goAway(s, "timeout");
  }

  // why (online): "timeout", "offline" (the connection dropped) or "left" (left the room).
  function goAway(s, why) {
    if (away[s] || (!timers() && !online)) return;
    away[s] = true;
    awayWhy[s] = why || "timeout";
    log(names[s] + (why === "offline" ? " lost the connection." : why === "left" ? " left the room." : " is away.") + " A bot plays for them.", true);
    if (isHost()) toAll({ t: "away", s: s, on: 1, w: awayWhy[s] });
    if (mine(s) && timers()) {
      var g = gen;
      awayBars[s] = window.Sfx.timer.away(playEl, names[s], function () {
        awayBars[s] = null;
        stackAwayBars();
        if (g === gen) comeBack(s);
      });
      stackAwayBars();
    }
    render();
  }

  function comeBack(s) {
    if (!away[s]) return;
    away[s] = false;
    awayWhy[s] = "";
    timeouts[s] = 0;
    log(names[s] + " is back.");
    if (awayBars[s]) { awayBars[s](); awayBars[s] = null; stackAwayBars(); }
    if (isHost()) toAll({ t: "away", s: s, on: 0 });
    // Their turn, and the computer has not rolled yet: they roll themselves.
    if (G && !G.over && G.turn === s && phase === "cpu") {
      cpuTask = null;
      stopTurnTimer();
      beginTurn();
    } else render();
  }

  // Several people away: their bars sit one above another.
  function stackAwayBars() {
    Array.prototype.forEach.call(playEl.querySelectorAll(".fx-away"), function (b, k) {
      b.style.bottom = (16 + k * 58) + "px";
    });
  }

  function clearAway() {
    awayBars.forEach(function (remove) { if (remove) remove(); });
    awayBars = [];
    myAway(false);
  }

  function resetTimers() {
    stopTurnTimer();
    stopRing();
    cpuTask = null;
    clearAway();
    timeouts = [0, 0, 0, 0];
    away = [false, false, false, false];
    awayWhy = ["", "", "", ""];
    note = "";
    noteSeat = -1;
    lastTurn = -1;
  }

  document.addEventListener("visibilitychange", function () {
    if (!clock || !timers() || online) return;    // online the host keeps everyone's time
    if (document.hidden) window.Sfx.timer.stop();
    else runTurnTimer();                          // a fresh turn time on return
  });

  /* Online ----------------------------------------------------------------
     Up to four phones share a room (js/online.js). The host's device runs the
     game: it rolls the die for everyone, plays the computers, keeps the turn
     timers and checks every pick. Room seats get colours in seat order (two
     players get Red and Yellow, opposite each other). Messages (data):
       guest to host  {t:"roll"}            roll for me (only on my turn)
                      {t:"pick", k}         move my token k
                      {t:"back"}            I'm back (after being away)
                      {t:"sync?"}           send me the whole game
       host to all    {t:"roll", e, s, v, k?, a?, h}  seat s rolled v; k: the token
                      that then moves by itself (a computer's choice or the only
                      move); a: the timer rolled; h: a check of the position
                      {t:"move", e, s, k, a?}   seat s moves token k
                      {t:"away", s, on, w}  seat s is away (w: why) or back
                      {t:"sync", ...}       the whole game (start, rematch, reload, end)
     e numbers the rolls and moves, so a guest notices one it missed and asks
     for the whole game. Each device plays the same animation and sounds. */

  var online = null, lobbyUi = null, picker = null, myCol = -1;
  var col = [-1, -1, -1, -1], seatOf = [-1, -1, -1, -1];   // room seat to colour, colour to room seat
  var ev = 0, known = false, inbox = [], asked = 0, announced = null, ts = 0;
  var ringT = null, myBar = null, people = 0, stayed = false;   // stayed: an online game goes on here

  function isGuest() { return !!online && !online.isHost; }
  function isHost() { return !!online && online.isHost; }
  function mine(s) { return !online || s === myCol; }       // a person at this device plays s
  // Host: to everyone else, but only while someone else is connected. A player who
  // comes back asks for the whole game, so nothing is lost (and the budget is kept).
  function toAll(m) {
    var others = online.seats.some(function (x) { return x.type === "human" && x.seat !== online.seat && x.online && !x.left; });
    if (others) online.send(m);
  }
  function isMe(s) { return (!!online || stayed) && s === myCol; }   // "You" in the texts
  function hostName() { var c = online ? col[online.hostSeat] : -1; return c >= 0 ? names[c] : "The host"; }
  function seatInfo(seat) {
    if (!online) return null;
    for (var i = 0; i < online.seats.length; i++) if (online.seats[i].seat === seat) return online.seats[i];
    return null;
  }

  // The ring on a guest's screen: the host's turn time, counted here (no messages).
  function ring(s, left) {
    stopRing();
    if (!ts || s < 0 || kinds[s] !== "human" || away[s]) return;
    var total = ts * 1000, started = Date.now() - (left > 0 && left < total ? total - left : 0), warned = false;
    var r = document.createElement("span");
    r.className = "fx-timer";
    r.setAttribute("aria-hidden", "true");
    r.innerHTML = '<svg viewBox="0 0 36 36"><circle class="fx-timer__track" cx="18" cy="18" r="16"/>' +
      '<circle class="fx-timer__bar" cx="18" cy="18" r="16" pathLength="100"/></svg><b class="fx-timer__n"></b>';
    yard(s).appendChild(r);
    var t = { el: r, left: function () { return Math.max(0, total - (Date.now() - started)); } };
    function draw() {
      var lft = t.left(), frac = lft / total;
      r.querySelector(".fx-timer__bar").style.strokeDashoffset = String(100 - frac * 100);
      r.querySelector(".fx-timer__n").textContent = Math.ceil(lft / 1000);
      r.classList.toggle("is-low", frac <= 0.25);
      r.classList.toggle("is-out", frac <= 0.1);
      if (s === myCol && frac <= 0.25 && !warned) { warned = true; sfx("hurry"); }
      if (!lft) clearInterval(t.tick);
    }
    draw();
    t.tick = setInterval(draw, 250);
    ringT = t;
  }
  function stopRing() {
    if (!ringT) return;
    clearInterval(ringT.tick);
    ringT.el.remove();
    ringT = null;
  }

  // This guest is away (timed out three times): "I'm back" tells the host.
  function myAway(on) {
    if (on && !myBar && timers() && isGuest()) {
      myBar = window.Sfx.timer.away(playEl, names[myCol] + " (you)", function () {
        myBar = null;
        stackAwayBars();
        if (isGuest()) online.send({ t: "back" }, "host");
      });
      stackAwayBars();
    } else if (!on && myBar) {
      myBar();
      myBar = null;
      stackAwayBars();
    }
  }

  function syncMsg(end) {
    var d = {
      t: "sync", e: ev, g: gameNo, col: col, nm: names, ts: ts, d: dieNow, st: step,
      kd: kinds.map(function (k) { return k.charAt(0); }).join(""),
      pos: G.pos, tu: G.turn, sx: G.sixes, pl: G.places, ov: G.over ? 1 : 0,
      aw: away.map(function (a) { return a ? 1 : 0; })
    };
    var left = clockRun && clock ? clockRun.remaining() : ringT ? ringT.left() : 0;
    if (isFinite(left) && left > 0) d.r = Math.round(left);
    if (end) d.end = 1;
    return d;
  }

  // Take the whole game from a sync message (a guest from the host; a host that was
  // reloaded from a guest).
  function adopt(d) {
    if (!d || !Array.isArray(d.pos) || d.pos.length !== 4 || !Array.isArray(d.col) || !Array.isArray(d.nm)) return false;
    var KIND = { h: "human", c: "cpu", o: "off" }, fresh = +d.g !== gameNo || !G;
    gen++;
    stopTurnTimer();
    stopRing();
    cpuTask = null;
    unmark();
    pending = null;
    planned = null;
    announced = null;
    if (fresh) {
      resetTimers();
      cheered = false;
      $("ludo-log").textContent = "";
      $("ludo-log-wrap").hidden = true;
    }
    gameNo = +d.g || 1;
    col = [0, 1, 2, 3].map(function (i) { var c = +d.col[i]; return c >= 0 && c <= 3 ? c : -1; });
    seatOf = [-1, -1, -1, -1];
    col.forEach(function (c, seat) { if (c >= 0) seatOf[c] = seat; });
    myCol = online && online.seat >= 0 && online.seat < 4 ? col[online.seat] : -1;
    kinds = [0, 1, 2, 3].map(function (i) { return KIND[String(d.kd || "").charAt(i)] || "off"; });
    names = [0, 1, 2, 3].map(function (i) { return String(d.nm[i] || "").slice(0, 30); });
    G = {
      on: kinds.map(function (k) { return k !== "off"; }),
      pos: d.pos.map(function (r) { return [0, 1, 2, 3].map(function (t) { var p = +(r && r[t]); return p >= -1 && p <= HOME ? p : -1; }); }),
      turn: +d.tu, sixes: +d.sx || 0, places: (Array.isArray(d.pl) ? d.pl : []).map(Number), over: !!d.ov
    };
    away = [0, 1, 2, 3].map(function (i) { return !!(d.aw && d.aw[i]); });
    if (isHost() && myCol >= 0) away[myCol] = false;   // the host is here
    ts = +d.ts || 0;
    ev = +d.e || 0;
    known = true;
    asked = 0;
    inbox = inbox.filter(function (x) { return x.e > ev; });
    if (inbox.length && inbox[0].e !== ev + 1) inbox = [];
    turnBoard(myCol >= 0 ? ROT[myCol] : 0);
    face(+d.d || 0);
    message("");
    if (fresh) {
      log((ev ? "Back in the game: " : "New game: ") + names.filter(Boolean).join(", ") + ".");
      if (gameNo > 1 && !ev) sfx("start");
      toBoard();
    }
    if (isGuest()) myAway(away[myCol]);
    phase = "turn";
    render();
    resume(d.st && typeof d.st === "object" ? d.st : { k: "roll" }, +d.r || 0, d.end);
    return true;
  }

  // Go on from a step: after a sync, or on this device after the room closed.
  function resume(st, left, end) {
    var s = G.turn, n = +st.n || 0, kk = st.kk === null || st.kk === undefined ? null : +st.kk;
    if (G.over || st.k === "over" || s < 0) {
      G.over = true;
      G.turn = -1;
      if (end) log("Game ended. The rest are placed by how far their tokens got.", true);
      if (!end) cheered = true;                    // no fanfare for a game that ended before
      gameOver();
      return;
    }
    if (isHost()) announced = kk;                  // the guests know that token already
    if (st.k === "rolled" && n) { planned = kk; afterRoll(s, n, !!st.a); return; }
    if (st.k === "pick" && n) { offer(s, n, legalMoves(G, s, n), !!st.a, kk, left); return; }
    if ((st.k === "pass" || st.k === "after") && n) {
      phase = "wait";
      step = st;
      render();
      var res = st.k === "after" ? { captured: new Array(+st.c || 0), home: !!st.h, finished: !!st.f } : null;
      later(function () { finish(n, res, !!st.f && !res); }, 400);
      return;
    }
    beginTurn(left);
  }

  // A guest's turn: its own seat rolls with the button, other seats wait for the host.
  function guestTurn(s, left) {
    if (s === myCol && !away[s]) {
      phase = "roll";
      status(s, rollText(s));
      render();
      if (window.Sfx && window.Sfx.turn) window.Sfx.turn({ el: document.getElementById("ludo-roll") });
      if (s !== lastTurn) sfx("turn");
    } else {
      phase = "cpu";
      status(s, isCpu(s) ? names[s] + " is rolling…" : rollText(s));
      render();
    }
    lastTurn = s;
    ring(s, left);
    pump();
  }

  function askSync(now) {
    if (!isGuest() || (!now && Date.now() - asked < 4000)) return;
    asked = Date.now();
    online.send({ t: "sync?" }, "host");
  }

  // A roll or move from the host, in order.
  function onEvent(d) {
    if (!known) return;
    var want = ev + inbox.length + 1;
    if (+d.e < want) return;                       // already seen
    if (+d.e > want) { inbox = []; askSync(); return; }   // one went missing
    inbox.push(d);
    pump();
  }

  // Plays the next event once this device has caught up with the one before.
  function pump() {
    if (!isGuest() || !known || !inbox.length || !G) return;
    var d = inbox[0], waitPick = step.k === "pick" && step.kk === null;
    if (d.t === "roll" && step.k === "roll") {
      inbox.shift();
      if (+d.s !== G.turn || +d.h !== hash() || !(+d.v >= 1 && +d.v <= 6)) { inbox = []; askSync(); return; }
      ev = +d.e;
      if (d.a) { note = "Time up: auto roll for " + names[G.turn] + "."; noteSeat = G.turn; log(note); }
      planned = d.k === undefined ? null : +d.k;
      doRoll(!!d.a, +d.v);
    } else if (d.t === "move" && waitPick) {
      inbox.shift();
      var mv = +d.s === G.turn ? findMove(legalMoves(G, G.turn, step.n), +d.k) : null;
      if (!mv) { inbox = []; askSync(); return; }
      ev = +d.e;
      if (d.a) { note = "Time up: auto move for " + names[G.turn] + "."; noteSeat = G.turn; log(note); }
      move(G.turn, step.n, mv);
    } else if (step.k === "roll" || waitPick || step.k === "over") {
      inbox = [];                                  // waiting for something else: out of step
      askSync();
    }
  }

  // The away line from the host.
  function awayView(s, on, why) {
    if (!(s >= 0 && s <= 3) || !G) return;
    var was = away[s];
    away[s] = on;
    if (on && !was) log(names[s] + (why === "offline" ? " lost the connection." : why === "left" ? " left the room." : " is away.") + " A bot plays for them.", true);
    if (!on && was) log(names[s] + " is back.");
    if (s === myCol) {
      myAway(on && why === "timeout");
      if (on && phase === "roll") phase = "cpu";
      else if (on && phase === "pick") { unmark(); phase = "wait"; }
      else if (!on && !G.over && G.turn === s && step.k === "roll" && phase === "cpu" && !inbox.length) { stopRing(); beginTurn(); return; }
    }
    if (on && s === G.turn) stopRing();
    render();
  }

  function onMsg(d, from) {
    if (!d || typeof d !== "object" || !online) return;
    if (online.isHost) {
      var c = from >= 0 && from < 4 ? col[from] : -1;
      if (d.t === "sync?") { if (known && G) online.send(syncMsg(), from); return; }
      if (d.t === "sync") {                        // this page was reloaded: take the game back
        if (!known && adopt(d)) { markAbsent(); toAll(syncMsg()); }
        return;
      }
      if (!known || !G || G.over || c < 0) return;
      if (d.t === "roll") {
        if (phase === "roll" && G.turn === c) { timeouts[c] = 0; note = ""; doRoll(false); }
      } else if (d.t === "pick") {
        var mv = phase === "pick" && pending && pending.seat === c ? moveFor(c, +d.k) : null;
        if (mv) { timeouts[c] = 0; note = ""; move(c, pending.roll, mv); }
      } else if (d.t === "back") {
        if (away[c] && awayWhy[c] === "timeout") comeBack(c);
      }
      return;
    }
    if (from !== online.hostSeat) return;
    if (d.t === "sync") adopt(d);
    else if (d.t === "sync?") { if (known && G) online.send(syncMsg(), "host"); }
    else if (d.t === "away") awayView(+d.s, !!d.on, String(d.w || ""));
    else if (d.t === "roll" || d.t === "move") onEvent(d);
  }

  // Host: people who dropped out are played by the computer until they come back.
  function markAbsent(quiet) {
    if (!isHost() || !G) return;
    for (var c = 0; c < 4; c++) {
      if (kinds[c] !== "human" || c === myCol) continue;
      var info = seatInfo(seatOf[c]), why = !info || info.left ? "left" : !info.online ? "offline" : "";
      if (why && !away[c]) {
        if (quiet) { away[c] = true; awayWhy[c] = why; } else if (!G.over) seatGone(c, why);
      } else if (why === "left") awayWhy[c] = "left";
      else if (!why && away[c] && awayWhy[c] === "offline") comeBack(c);
    }
  }

  function seatGone(s, why) {
    goAway(s, why);
    if (G.turn !== s) return;
    if (phase === "roll") { stopTurnTimer(); beginTurn(); }
    else if (phase === "pick" && pending) move(s, pending.roll, chooseMove(G, s, pending.roll, pending.moves));
  }

  function onSeats() {
    if (!online) return;
    var n = online.seats.filter(function (s) { return s.type === "human" && s.online; }).length;
    if (G && phase !== "setup") {
      if (n < people) sfx("leave"); else if (n > people) sfx("join");
    }
    people = n;
    markAbsent(false);
  }

  function lobbyOptions(box) {
    if (timers()) window.Sfx.timer.picker(box);
    return function () { return {}; };
  }

  function startOnline(room, config, resumed) {
    online = room;
    mode = "online";
    if (picker) picker.set("online");
    if (!room._ludo) {
      room._ludo = true;
      room.on("msg", function (d, from) { if (online === room) onMsg(d, from); });
      room.on("seats", function () { if (online === room) onSeats(); });
      room.on("reconnected", function () {
        if (online !== room) return;
        if (room.isHost) { if (known && G) room.send(syncMsg()); }
        else askSync(true);
      });
      room.on("closed", function (info) { if (online === room) roomClosed(info); });
    }
    var chip = $("ludo-chip");
    chip.textContent = "";
    if (window.Online) chip.appendChild(window.Online.chip(room));
    people = room.seats.filter(function (s) { return s.type === "human" && s.online; }).length;
    known = false;
    inbox = [];
    ev = 0;
    gen++;
    resetTimers();
    G = null;
    phase = "turn";
    message("");
    face(0);
    if (stage && !stage.playing()) stage.play();
    if (room.isHost && !resumed) { hostNewGame(1); return; }
    status(-1, room.isHost ? "Getting the game back…" : "Starting the game…");
    render();
    if (room.isHost) {
      room.send({ t: "sync?" });                   // a guest has the game: ask for it
      setTimeout(function () { if (online === room && !known) hostNewGame(gameNo + 1); }, 6000);
    } else {
      if (resumed) askSync(true);
      setTimeout(function () { if (online === room && !known) askSync(true); }, 3000);
    }
  }

  // Host: a new game for the people (and computers) in the room.
  function hostNewGame(g) {
    var list = online.seats.filter(function (s) { return s.seat >= 0 && s.seat < 4; })
      .sort(function (a, b) { return a.seat - b.seat; });
    var colours = list.length === 2 ? [0, 2] : [0, 1, 2, 3];
    col = [-1, -1, -1, -1];
    seatOf = [-1, -1, -1, -1];
    kinds = ["off", "off", "off", "off"];
    names = ["", "", "", ""];
    list.forEach(function (p, i) {
      var c = colours[i];
      col[p.seat] = c;
      seatOf[c] = p.seat;
      kinds[c] = p.type === "cpu" ? "cpu" : "human";
      names[c] = p.name;
    });
    myCol = col[online.seat];
    ts = timers() ? window.Sfx.timer.seconds(TURN_SECONDS, solo()) : 0;
    gameNo = g;
    ev = 0;
    known = true;
    turnBoard(myCol >= 0 ? ROT[myCol] : 0);
    if (g > 1) sfx("start");
    beginGame();
    markAbsent(true);
    beginTurn();
    toAll(syncMsg());
  }

  function roomClosed(info) {
    online = null;
    known = false;
    inbox = [];
    stopRing();
    myAway(false);
    if (info.reason === "left") return;
    sfx("notify");
    if (!G || phase === "setup") { if (stage && stage.playing()) stage.setup(); else toSetup(); message(info.text); return; }
    goOffline(info.text);
  }

  // The room closed during a game: it goes on at this device, the computer plays the others.
  function goOffline(text) {
    var st = step;
    gen++;
    stopTurnTimer();
    cpuTask = null;
    unmark();
    pending = null;
    planned = null;
    for (var c = 0; c < 4; c++) if (kinds[c] === "human" && c !== myCol) kinds[c] = "cpu";
    clearAway();
    away = [false, false, false, false];
    awayWhy = ["", "", "", ""];
    timeouts = [0, 0, 0, 0];
    mode = "cpu";
    stayed = true;
    if (picker) picker.set("cpu");
    message(text + (G.over ? "" : " Bots now play for the others."));
    if (G.over) { phase = "over"; render(); return; }
    phase = "turn";
    render();
    resume(st, 0);
  }

  function leaveRoom() {
    var r = online;
    online = null;
    known = false;
    inbox = [];
    stopRing();
    myAway(false);
    $("ludo-chip").textContent = "";
    if (lobbyUi) lobbyUi.leave(); else if (r) r.leave();
  }

  function enterLobby(code) {
    if (!window.Online) return;
    if (!lobbyUi) {
      lobbyUi = window.Online.lobby($("ludo-online"), {
        game: "ludo", title: "Ludo", minPlayers: 2, maxPlayers: 4, allowCpuFill: true, code: code,
        options: lobbyOptions,
        onStart: startOnline,
        onLeave: function () { online = null; },
        onOffline: function () { chooseMode("local"); },
        onComputer: function () { chooseMode("cpu"); startGame(); if (stage) stage.play(); }
      });
    } else lobbyUi.show();
  }

  // How to play: computers, friends on this device, or online.
  function chooseMode(m) {
    if (online || (lobbyUi && lobbyUi.room())) leaveRoom();
    if (mode !== "online") presets[mode] = [0, 1, 2, 3].map(seatVal);
    mode = m;
    if (picker) picker.set(m);
    if (m !== "online") setSeats(presets[m]);
    toSetup();
    if (m === "online") enterLobby();
  }

  /* Events --------------------------------------------------------------- */

  $("ludo-roll").addEventListener("click", function () {
    if (phase === "over" && isHost()) hostNewGame(gameNo + 1);
    else if (phase === "setup" || phase === "over") { if (!online) startGame(); }
    else if (phase === "roll") personRoll();
  });
  $("ludo-die").addEventListener("click", function () { if (phase === "roll") personRoll(); });
  $("ludo-end").addEventListener("click", endGame);
  Array.prototype.forEach.call(form.querySelectorAll('input[name^="ludo-seat-"]'), function (r) { r.addEventListener("change", setupPreview); });

  // A tap on a token, or anywhere on its square or in its base, moves it.
  boardEl.addEventListener("click", function (evt) {
    var tok = evt.target.closest(".ludo-token");
    if (phase === "roll" && tok) { sfx("error"); return; }
    if (phase !== "pick" || !pending || !mine(pending.seat)) return;
    if (tok && tok.classList.contains("is-movable")) { pick(moveFor(+tok.dataset.seat, +tok.dataset.token)); return; }
    // The square under the tap, on a board that may be turned round.
    var r = boardEl.getBoundingClientRect(), a = -rot * Math.PI / 180;
    var fx = (evt.clientX - r.left) / r.width - 0.5, fy = (evt.clientY - r.top) / r.height - 0.5;
    var x = fx * Math.cos(a) - fy * Math.sin(a), y = fx * Math.sin(a) + fy * Math.cos(a);
    var cc = Math.floor((x + 0.5) * 15), row = Math.floor((y + 0.5) * 15);
    var s = pending.seat, b = BASE[s];
    for (var k = 0; k < pending.moves.length; k++) {
      var m = pending.moves[k];
      if (m.from < 0 ? row >= b[0] && row < b[0] + 6 && cc >= b[1] && cc < b[1] + 6 : (function () {
        var c = spot(s, m.token, m.from);
        return Math.floor(c[0]) === row && Math.floor(c[1]) === cc;
      })()) { pick(m); return; }
    }
    if (tok) sfx("error");
  });
  layer.addEventListener("pointerover", function (ev) {
    var tok = ev.target.closest(".ludo-token.is-movable");
    if (tok && phase === "pick") target(moveFor(+tok.dataset.seat, +tok.dataset.token));
  });
  layer.addEventListener("pointerout", function () { if (phase === "pick") target(null); });
  layer.addEventListener("focusin", function (ev) {
    var tok = ev.target.closest(".ludo-token.is-movable");
    if (tok && phase === "pick") target(moveFor(+tok.dataset.seat, +tok.dataset.token));
  });

  if (timers()) window.Sfx.timer.picker($("ludo-speed"), function () { if (clock) runTurnTimer(); });
  face(0);

  var roomCode = window.Online ? window.Online.roomFromUrl() : "";
  if (window.Online) {
    picker = window.Online.modePicker($("ludo-modes"), {
      game: "ludo",
      value: roomCode ? "online" : "cpu",
      lines: { cpu: "You against up to three bots.", local: "Friends take turns on this phone or computer.", online: "Friends play on their own phones with a room code." },
      onChoose: chooseMode
    });
  }
  if (roomCode) mode = "online";

  // The setup first, with the board as a preview; the game screen after Start.
  stage = window.GameStage.init(form, {
    start: startGame,
    // Leaving: online, the room is left; offline, the game stops here.
    exit: function () {
      if (online || (lobbyUi && lobbyUi.room())) leaveRoom();
      gen++;
      resetTimers();
      stopRing();
      unmark();
      if (window.Sfx && window.Sfx.endTurn) window.Sfx.endTurn();
      if (stayed) { stayed = false; mode = "cpu"; if (picker) picker.set("cpu"); setSeats(presets.cpu); }
    },
    busy: function () { return !!online || !!(G && !G.over); },
    preview: toSetup
  });
  if (roomCode) enterLobby(roomCode);
})();
