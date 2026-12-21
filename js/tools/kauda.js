/* Kauda (कौडा): the cowrie-shell game of Tihar, for points only.

   Sixteen shells are thrown. The number that land mouth up decides which of
   four spots on the mat wins, read in fours as players do in Nepal:
     Tiya (3):    3, 7, 11, 15
     Chauka (4):  0, 4, 8, 12, 16
     Panja (5):   1, 5, 9, 13
     Chhakka (6): 2, 6, 10, 14
   Each shell lands mouth up or down with an even chance (crypto.getRandomValues),
   so each spot wins about one throw in four.

   Each round one player is the thrower, in turn. Everyone else may put points
   on one or more spots. Points on the winning spot come back with three times
   as many from the thrower; points on the other spots go to the thrower. If
   the thrower runs out, the winners share what is there. A player with no
   points left is out. The game ends after the set number of rounds, or when
   only one player has points. */
(function () {
  "use strict";

  var SPOTS = [
    { key: "tiya", name: "Tiya", np: "तिया", n: 3 },
    { key: "chauka", name: "Chauka", np: "चौका", n: 4 },
    { key: "panja", name: "Panja", np: "पन्जा", n: 5 },
    { key: "chhakka", name: "Chhakka", np: "छक्का", n: 6 }
  ];
  var SHELLS = 16, START = 100, TIMES = 3;
  var BY_REST = [1, 2, 3, 0];        // count % 4 → spot: 0 Chauka, 1 Panja, 2 Chhakka, 3 Tiya

  function spotFor(count) { return BY_REST[count % 4]; }

  function countsFor(spot) {
    var out = [];
    for (var c = 0; c <= SHELLS; c++) if (spotFor(c) === spot) out.push(c);
    return out;
  }

  // Chance of each spot winning one throw, from the binomial counts (sums to 1).
  function chance(spot) {
    var total = 0, ways = 1;
    for (var c = 0; c <= SHELLS; c++) {
      if (spotFor(c) === spot) total += ways;
      ways = ways * (SHELLS - c) / (c + 1);
    }
    return total / Math.pow(2, SHELLS);
  }

  // Sixteen shells: true = mouth up. Each shell takes one random bit.
  function throwShells(bytes) {
    var b = bytes || randomBytes(SHELLS), out = [];
    for (var i = 0; i < SHELLS; i++) out.push((b[i] & 1) === 1);
    return out;
  }

  function randomBytes(n) {
    var b = new Uint8Array(n);
    crypto.getRandomValues(b);
    return b;
  }

  function randInt(n) {
    var b = new Uint32Array(1);
    crypto.getRandomValues(b);
    return b[0] % n;
  }

  function sum(a) { return a.reduce(function (s, x) { return s + x; }, 0); }

  // Settles one throw. points: everyone's points before the throw. stakes[i]:
  // points player i put on each of the four spots (the thrower's are all 0).
  // Returns { spot, delta[], short } where short is true when the thrower could
  // not give every winner the full amount.
  function settle(points, thrower, stakes, count) {
    var spot = spotFor(count), n = points.length;
    var lose = [], owed = [], delta = [];
    for (var i = 0; i < n; i++) {
      var st = i === thrower ? [0, 0, 0, 0] : stakes[i];
      lose[i] = sum(st) - st[spot];
      owed[i] = st[spot] * TIMES;
      delta[i] = 0;
    }
    var pot = points[thrower] + sum(lose), need = sum(owed), short = need > pot;
    var given = 0;
    for (var k = 0; k < n; k++) {
      if (k === thrower) continue;
      var pay = short ? Math.floor(pot * owed[k] / need) : owed[k];
      given += pay;
      delta[k] = pay - lose[k];
    }
    // Points left over from rounding down go to the winners, one each in turn.
    for (var m = 1; short && given < pot && m < n; m++) {
      var w = (thrower + m) % n;
      if (owed[w]) { delta[w]++; given++; }
    }
    delta[thrower] = sum(lose) - given;
    return { spot: spot, delta: delta, short: short };
  }

  // The next player after `from` who still has points (or -1).
  function nextThrower(points, from) {
    var n = points.length;
    for (var s = 1; s <= n; s++) {
      var i = (from + s) % n;
      if (points[i] > 0) return i;
    }
    return -1;
  }

  function alive(points) { return points.filter(function (p) { return p > 0; }).length; }

  // A computer's choice: usually one spot, sometimes two, with about a tenth of
  // its points (in fives). Chauka has five winning counts, so it is picked a
  // little more often. rnd(n) gives 0..n-1.
  function cpuPick(points, rnd) {
    rnd = rnd || randInt;
    var st = [0, 0, 0, 0];
    if (points <= 0) return st;
    if (rnd(10) === 0) return st;                     // sits this one out
    var share = [6, 8, 10, 12, 15, 20][rnd(6)];
    var amount = Math.max(5, Math.round(points * share / 100 / 5) * 5);
    amount = Math.min(amount, points);
    var weights = [24, 28, 24, 24], first = pickWeighted(weights, rnd);
    if (amount >= 10 && rnd(4) === 0) {
      var second = (first + 1 + rnd(3)) % 4, half = Math.floor(amount / 10) * 5;
      st[first] = amount - half;
      st[second] = half;
    } else st[first] = amount;
    return st;
  }

  function pickWeighted(w, rnd) {
    var r = rnd(sum(w));
    for (var i = 0; i < w.length; i++) { if (r < w[i]) return i; r -= w[i]; }
    return 0;
  }

  // Order of finish: most points first; equal points share a place.
  function standings(points) {
    var order = points.map(function (p, i) { return i; }).sort(function (a, b) { return points[b] - points[a] || a - b; });
    var place = [], last = null, at = 0;
    order.forEach(function (i, k) {
      if (points[i] !== last) { at = k + 1; last = points[i]; }
      place[i] = at;
    });
    return { order: order, place: place };
  }

  var api = {
    SPOTS: SPOTS, SHELLS: SHELLS, START: START, TIMES: TIMES, spotFor: spotFor, countsFor: countsFor, chance: chance,
    throwShells: throwShells, settle: settle, nextThrower: nextThrower, alive: alive, cpuPick: cpuPick, standings: standings, randInt: randInt
  };
  if (typeof module !== "undefined") { module.exports = api; return; }

  /* --- Page -------------------------------------------------------------------- */

  var $ = function (id) { return document.getElementById(id); };
  if (!$("kd-table") || !window.Cards) return;
  var C = window.Cards;
  var calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var CHIPS = [5, 10, 25, 50];

  var seats = C.setup($("kd-seats-setup"), {
    max: 6, min: 2, start: ["human", "cpu", "cpu", "cpu", "off", "off"], storageKey: "kd-seats"
  });

  var g = null, chip = 10;
  var PICK_SECONDS = 20, THROW_SECONDS = 15;

  function later(fn, ms) {
    var id = g.id;
    setTimeout(function () { if (g && g.id === id) fn(); }, calm ? Math.min(ms, 300) : ms);
  }
  // A person plays this seat now (not a computer, and not away).
  function human(i) { return g.types[i] === "human" && !clock.isAway(i); }
  function person(i) { return g.types[i] === "human"; }
  function present() { return g.types.filter(function (t, i) { return t === "human" && !clock.isAway(i); }).length; }
  function short(name) { return name.replace(/^(\w)\w* (\d+)$/, "$1$2"); }
  function pts(n) { return n + (n === 1 ? " pt" : " pts"); }
  function placed(i) { return sum(g.stakes[i]); }
  function turn(el) { if (window.Sfx && Sfx.turn) Sfx.turn({ el: el }); }
  function endTurn() { if (window.Sfx && Sfx.endTurn) Sfx.endTurn(); }

  /* Turn timers (Sfx.timer in js/sfx.js): a ring round the avatar of the person
     whose turn it is. When their time runs out a picker sits the round out and a
     thrower throws; after three time-outs in a row the seat is away and the
     computer plays it until they tap I'm back. Computers get a safety limit. */
  var clock = (function () {
    var T = function () { return window.Sfx && window.Sfx.timer; };
    var id = 0, ring = null, spec = null, strikes = {}, away = {}, bars = {};
    function chipEl() { return $("kd-players").querySelector(".is-turn"); }
    function fit(el) {
      if (!ring || !el) return;
      if (ring.parentNode !== el) el.appendChild(ring);
      var av = el.querySelector(".avatar");
      if (av && av.offsetWidth) {
        el.style.setProperty("--fx-tw", av.offsetWidth + "px");
        ring.style.left = (av.offsetLeft - 5) + "px";
      }
    }
    function run(sp) {
      var t = T();
      id++;
      ring = null;
      spec = sp;
      if (!t) return;
      if (document.hidden) { t.stop(); return; }
      var my = id, el = sp.cpu ? null : chipEl();
      t.start({ seconds: sp.seconds, el: el, solo: sp.solo, cpu: sp.cpu, onTimeout: function () {
        if (my !== id) return;
        ring = null;
        spec = null;
        sp.fire();
      } });
      var rings = el ? el.querySelectorAll(".fx-timer") : [];
      ring = rings.length ? rings[rings.length - 1] : null;
      fit(el);
    }
    function stop() { id++; ring = null; spec = null; if (T()) T().stop(); }
    function restack() {
      Object.keys(bars).forEach(function (k, n) { if (bars[k].el) bars[k].el.style.bottom = (16 + n * 58) + "px"; });
    }
    function goAway(seat, name) {
      var t = T(), host = $("kd-game");
      away[seat] = true;
      if (!t || bars[seat]) return;
      var remove = t.away(host, name, function () {
        delete bars[seat];
        away[seat] = false;
        strikes[seat] = 0;
        restack();
        back(seat);
      });
      var all = host.querySelectorAll(".fx-away");
      bars[seat] = { remove: remove, el: all[all.length - 1] };
      restack();
    }
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) { id++; ring = null; if (T()) T().stop(); }
      else if (spec) run(spec);
    });
    window.addEventListener("resize", function () { fit(chipEl()); });
    return {
      person: function (seat, name, seconds, solo, onTimeout) {
        run({ seconds: seconds, solo: solo, fire: function () {
          strikes[seat] = (strikes[seat] || 0) + 1;
          var gone = strikes[seat] >= 3;
          if (gone) goAway(seat, name);
          onTimeout(gone);
        } });
      },
      cpu: function (seconds, onTimeout) { run({ seconds: seconds, cpu: true, fire: onTimeout }); },
      acted: function (seat) { strikes[seat] = 0; },
      stop: stop,
      attach: function () { fit(chipEl()); },
      isAway: function (seat) { return !!away[seat]; },
      reset: function () {
        stop();
        Object.keys(bars).forEach(function (k) { bars[k].remove(); });
        bars = {};
        strikes = {};
        away = {};
      },
      picker: function (box) { if (box && T()) T().picker(box, function () { if (spec) run(spec); }); }
    };
  })();

  function newGame() {
    var types = seats.types();
    if (types.length < 2) return;
    clock.reset();
    var each = +((document.querySelector("input[name=kd-length]:checked") || {}).value) || 3;
    g = {
      id: Math.random(), types: types, n: types.length, names: C.names(types),
      humans: types.filter(function (t) { return t === "human"; }).length,
      points: types.map(function () { return START; }), round: 0, rounds: types.length * each,
      thrower: types.length - 1, history: [], counts: [], over: false, tok: 0, timeNote: ""
    };
    $("kd-results").hidden = false;
    $("kd-summary").hidden = true;
    $("kd-count").hidden = true;
    restShells();
    nextRound();
  }

  function nextRound() {
    g.round++;
    g.thrower = nextThrower(g.points, g.thrower);
    g.stakes = g.points.map(function () { return [0, 0, 0, 0]; });
    g.last = null;
    g.delta = null;
    g.pickers = [];
    for (var s = 1; s < g.n; s++) {
      var i = (g.thrower + s) % g.n;
      if (g.points[i] > 0) g.pickers.push(i);
    }
    g.pick = -1;
    g.phase = "pick";
    g.picking = -1;
    g.timeNote = "";
    C.sfx("start");
    restShells();
    nextPicker();
  }

  function solo() { return g.humans === 1; }

  function nextPicker() {
    g.pick++;
    if (g.pick >= g.pickers.length) return throwPhase();
    var p = g.pickers[g.pick];
    g.picking = p;
    g.tok++;
    render();
    if (human(p)) { personPicks(p); return; }
    var tok = g.tok, st = cpuPick(g.points[p]);
    var mine = function (fn) { return function () { if (g.tok === tok) fn(); }; };
    var spots = [];
    st.forEach(function (v, k) { if (v) spots.push(k); });
    // Safety: if the computer has not finished in time, its pick goes down at once.
    clock.cpu(PICK_SECONDS, mine(function () {
      g.tok++;
      g.stakes[p] = st.slice();
      if (!spots.length) g.note = g.names[p] + " sits this round out.";
      render();
      nextPicker();
    }));
    later(mine(function () {
      if (!spots.length) { g.note = g.names[p] + " sits this round out."; render(); later(mine(nextPicker), 600); return; }
      // Place the computer's points one spot at a time, with a tick each.
      (function put(k) {
        if (k >= spots.length) { later(mine(nextPicker), 450); return; }
        g.stakes[p][spots[k]] = st[spots[k]];
        C.sfx("chips");
        render();
        later(mine(function () { put(k + 1); }), 380);
      })(0);
    }), 550);
  }

  // A person picks: when time runs out they sit this round out.
  function personPicks(p) {
    if (g.humans > 1) C.sfx("turn");        // friends passing the device: whose go it is
    turn($("kd-mat"));
    var name = g.names[p];
    clock.person(p, name, PICK_SECONDS, solo(), function (gone) {
      if (g.phase !== "pick" || g.picking !== p) return;
      g.stakes[p] = [0, 0, 0, 0];
      g.timeNote = "Time up: " + name + " sits this round out." + (gone ? " " + name + " is away." : "");
      nextPicker();
    });
  }

  // A person throws: when time runs out the shells are thrown for them.
  function personThrows() {
    var p = g.thrower, name = g.names[p];
    if (g.humans > 1) C.sfx("turn");
    $("kd-throw-btn").focus({ preventScroll: true });
    turn($("kd-throw-btn"));
    clock.person(p, name, THROW_SECONDS, solo(), function (gone) {
      if (g.phase !== "throw" || g.thrower !== p) return;
      g.timeNote = "Time up: auto throw for " + name + "." + (gone ? " " + name + " is away." : "");
      doThrow();
    });
  }

  // "I'm back": a person again, with a fresh timer if it is their turn now.
  function back(seat) {
    if (!g || g.over) return;
    if (g.phase === "pick" && g.picking === seat) {
      g.tok++;
      g.stakes[seat] = [0, 0, 0, 0];
      g.note = "";
      render();
      personPicks(seat);
      return;
    }
    if (g.phase === "throw" && g.thrower === seat) {
      g.tok++;
      render();
      personThrows();
      return;
    }
    render();
  }

  function addPoints(spot) {
    if (g.phase !== "pick" || !human(g.picking)) return;
    var p = g.picking, free = g.points[p] - placed(p);
    clock.acted(p);
    g.timeNote = "";
    if (free <= 0) { C.sfx("error"); flash("No points left to place."); return; }
    g.stakes[p][spot] += Math.min(chip, free);
    C.sfx("chips");
    render();
  }

  function clearPicks() {
    if (g.phase !== "pick" || !human(g.picking)) return;
    clock.acted(g.picking);
    g.stakes[g.picking] = [0, 0, 0, 0];
    C.sfx("tap");
    render();
  }

  function donePicking() {
    if (g.phase !== "pick" || !human(g.picking)) return;
    clock.acted(g.picking);
    g.timeNote = "";
    if (!placed(g.picking)) g.note = g.names[g.picking] + " sits this round out.";
    C.sfx("tap");
    nextPicker();
  }

  function throwPhase() {
    g.phase = "throw";
    g.picking = -1;
    g.note = "";
    g.tok++;
    render();
    if (human(g.thrower)) { personThrows(); return; }
    var tok = g.tok, go = function () { if (g.tok === tok) doThrow(); };
    later(go, 800);
    clock.cpu(THROW_SECONDS, go);           // safety: never let the computer stall
  }

  function doThrow() {
    if (g.phase !== "throw") return;
    clock.stop();
    g.phase = "rolling";
    var faces = throwShells();
    var count = faces.filter(Boolean).length;
    render();
    animateThrow(faces, function () { land(faces, count); });
  }

  function land(faces, count) {
    var res = settle(g.points, g.thrower, g.stakes, count);
    for (var i = 0; i < g.n; i++) g.points[i] += res.delta[i];
    g.last = { count: count, spot: res.spot, short: res.short };
    g.delta = res.delta;
    g.counts.push(count);
    g.history.push({ thrower: g.thrower, count: count, spot: res.spot, delta: res.delta.slice(), short: res.short });
    g.phase = "done";
    // The people's side of the round: points won or lost between them.
    var mine = 0;
    for (var h = 0; h < g.n; h++) if (person(h)) mine += res.delta[h];
    C.sfx(mine > 0 ? "roundwin" : mine < 0 ? "roundlose" : "flip");
    g.over = g.round >= g.rounds || alive(g.points) <= 1;
    render();
    if (g.over) later(endGame, 900);
    else if (!present()) later(function () { if (g.phase === "done" && !g.over) nextRound(); }, 2200);
    else $("kd-next").focus({ preventScroll: true });
  }

  function endGame() {
    endTurn();
    clock.stop();
    var st = standings(g.points), top = st.order[0];
    var tied = st.order.filter(function (i) { return st.place[i] === 1; });
    var list = $("kd-summary-list");
    list.textContent = "";
    st.order.forEach(function (i) {
      var line = document.createElement("p");
      line.className = "ct-line" + (st.place[i] === 1 ? " is-good" : g.points[i] === 0 ? " is-bad" : "");
      line.innerHTML = "<span></span><span></span><b></b>";
      line.children[0].textContent = st.place[i] + ". " + g.names[i];
      line.children[1].textContent = g.points[i] === 0 ? "out" : "";
      line.children[2].textContent = pts(g.points[i]);
      list.appendChild(line);
    });
    var why = alive(g.points) <= 1 ? "Only one player has points left." : "All " + g.rounds + " rounds played.";
    $("kd-summary-title").textContent = tied.length > 1
      ? "A tie between " + tied.map(function (i) { return g.names[i]; }).join(" and ")
      : "🏆 " + g.names[top] + " wins with " + pts(g.points[top]);
    $("kd-summary-note").textContent = why;
    $("kd-summary").hidden = false;
    $("kd-again").focus({ preventScroll: true });
    var humanTop = tied.some(person);
    var kind = !g.humans ? "win" : tied.length > 1 && humanTop ? "draw" : humanTop ? "win" : "lose";
    C.result(kind, $("kd-table"));
    render();
  }

  /* Shells ------------------------------------------------------------------------ */

  var shellEls = [];
  function shellEl() {
    var e = document.createElement("span");
    e.className = "kd-shell";
    e.innerHTML = '<svg viewBox="0 0 40 28" aria-hidden="true"><use class="kd-shell__down" href="#kd-shell-down"/><use class="kd-shell__up" href="#kd-shell-up"/></svg>';
    return e;
  }

  // Sixteen spots spread over the throw area: a jittered grid shaped like the
  // area (wide: 6 by 4; square: 5 by 4; tall: 4 by 5), 16 of its cells used.
  function scatter() {
    var box = $("kd-shells"), w = box.clientWidth || 1, h = box.clientHeight || 1, ratio = w / h;
    var cols = ratio > 1.6 ? 6 : ratio > 0.95 ? 5 : 4, rows = cols === 6 ? 4 : cols === 5 ? 4 : 5;
    var cells = [];
    for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) cells.push([c, r]);
    for (var i = cells.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = cells[i]; cells[i] = cells[j]; cells[j] = t; }
    return cells.slice(0, SHELLS).map(function (cell) {
      return {
        x: 9 + (cell[0] + 0.5 + (Math.random() - 0.5) * 0.5) * (82 / cols),
        y: 12 + (cell[1] + 0.5 + (Math.random() - 0.5) * 0.45) * (76 / rows),
        r: Math.round(Math.random() * 360 - 180)
      };
    });
  }

  // Before a throw: the shells in a loose pile in the middle, mouth down.
  function restShells() {
    var box = $("kd-shells");
    box.textContent = "";
    shellEls = [];
    box.classList.remove("is-landed");
    for (var i = 0; i < SHELLS; i++) {
      var e = shellEl(), a = i / SHELLS * Math.PI * 2, rad = i % 2 ? 9 : 4.5;
      e.style.left = (50 + Math.cos(a) * rad * 1.3) + "%";
      e.style.top = (50 + Math.sin(a) * rad * 1.6) + "%";
      e.style.setProperty("--r", (i * 47 % 180 - 90) + "deg");
      box.appendChild(e);
      shellEls.push(e);
    }
    $("kd-count").hidden = true;
  }

  function animateThrow(faces, done) {
    var box = $("kd-shells"), spots = scatter();
    if (calm || !box.animate) {
      C.sfx("throw");
      shellEls.forEach(function (e, i) { place(e, spots[i], faces[i]); });
      setTimeout(done, 150);
      return;
    }
    // Shake in the hands, then fling: each shell tumbles, flipping, to its place.
    box.classList.add("is-shaking");
    C.sfx("shake");
    setTimeout(function () {
      box.classList.remove("is-shaking");
      C.sfx("throw");
      var landed = 0;
      shellEls.forEach(function (e, i) {
        var s = spots[i], fromX = parseFloat(e.style.left), fromY = parseFloat(e.style.top);
        var ms = 650 + Math.random() * 350, spin = (Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 540);
        var midX = (fromX + s.x) / 2 + (Math.random() - 0.5) * 10, midY = Math.min(fromY, s.y) - 10 - Math.random() * 14;
        place(e, s, faces[i]);
        e.classList.add("is-flying");
        var flip = setInterval(function () { e.classList.toggle("is-up"); }, 70 + Math.random() * 50);
        var anim = e.animate([
          { left: fromX + "%", top: fromY + "%", transform: "translate(-50%, -50%) rotate(" + (s.r - spin) + "deg) scale(0.8)" },
          { left: midX + "%", top: midY + "%", transform: "translate(-50%, -50%) rotate(" + (s.r - spin / 3) + "deg) scale(1.25)", offset: 0.45 },
          { left: s.x + "%", top: s.y + "%", transform: "translate(-50%, -50%) rotate(" + (s.r + 8) + "deg) scale(0.96)", offset: 0.85 },
          { left: s.x + "%", top: s.y + "%", transform: "translate(-50%, -50%) rotate(" + s.r + "deg) scale(1)" }
        ], { duration: ms, easing: "cubic-bezier(0.3, 0.7, 0.4, 1)" });
        anim.onfinish = function () {
          clearInterval(flip);
          e.classList.remove("is-flying");
          e.classList.toggle("is-up", faces[i]);
          if (++landed === SHELLS) setTimeout(done, 200);
        };
      });
    }, 520);
  }

  function place(e, s, up) {
    e.style.left = s.x + "%";
    e.style.top = s.y + "%";
    e.style.setProperty("--r", s.r + "deg");
    e.classList.toggle("is-up", up);
  }

  /* Drawing ------------------------------------------------------------------------ */

  var flashTimer = 0, shownChips = {};
  function flash(msg) {
    var st = $("kd-status");
    st.textContent = msg;
    st.classList.remove("is-warn");
    void st.offsetWidth;
    st.classList.add("is-warn");
    clearTimeout(flashTimer);
    flashTimer = setTimeout(function () { st.classList.remove("is-warn"); render(); }, 1600);
  }

  function render() {
    if (!g) return;
    var n = g.n;
    $("kd-round").textContent = "Round " + Math.min(g.round, g.rounds) + "/" + g.rounds;

    // Players.
    var box = $("kd-players");
    box.textContent = "";
    for (var i = 0; i < n; i++) {
      var out = g.points[i] <= 0 && !(g.phase === "done" && g.delta && g.delta[i]);
      var free = g.points[i] - (g.phase === "done" ? 0 : placed(i));
      var badge = out ? "out" : pts(free) + (i === g.thrower ? " · throws" : "") + (clock.isAway(i) ? " · Away" : "");
      var seat = C.seatEl(g.names[i], g.types[i], i, badge, g.names[i]);
      if (i === g.picking || (i === g.thrower && (g.phase === "throw" || g.phase === "rolling"))) seat.className += " is-turn";
      if (i === g.thrower) seat.className += " is-thrower";
      if (out) seat.className += " is-out";
      if (g.phase === "done" && g.delta && g.delta[i]) {
        var d = document.createElement("span");
        d.className = "kd-delta " + (g.delta[i] > 0 ? "is-good" : "is-bad");
        d.textContent = (g.delta[i] > 0 ? "+" : "") + g.delta[i];
        seat.appendChild(d);
      }
      box.appendChild(seat);
    }
    clock.attach();

    // The mat: four spots with the points on them.
    var mat = $("kd-mat"), canPick = g.phase === "pick" && g.picking >= 0 && human(g.picking);
    mat.textContent = "";
    var nowChips = {};
    mat.classList.toggle("is-picking", canPick);
    SPOTS.forEach(function (sp, k) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "kd-spot kd-spot--" + sp.key + (g.last && g.phase === "done" && g.last.spot === k ? " is-win" : "") +
        (g.last && g.phase === "done" && g.last.spot !== k ? " is-lose" : "");
      b.disabled = !canPick;
      var on = [];
      for (var p = 0; p < n; p++) if (g.stakes[p][k]) on.push(p);
      var total = on.reduce(function (s, p) { return s + g.stakes[p][k]; }, 0);
      b.setAttribute("aria-label", sp.name + ", counts " + countsFor(k).join(", ") + (total ? ". " + total + " points placed" : "") + (canPick ? ". Add " + chip + " points" : ""));
      b.innerHTML = '<span class="kd-spot__head"><b class="kd-spot__n"></b><span class="kd-spot__name"><strong></strong><small></small></span></span>' +
        '<span class="kd-spot__counts"></span><span class="kd-spot__chips"></span>';
      b.querySelector(".kd-spot__n").textContent = sp.n;
      b.querySelector("strong").textContent = sp.name;
      b.querySelector("small").textContent = sp.np;
      b.querySelector(".kd-spot__counts").textContent = countsFor(k).join(" · ");
      var chips = b.querySelector(".kd-spot__chips");
      on.slice(0, 4).forEach(function (p) {
        var c = document.createElement("span");
        var key = p + ":" + k + ":" + g.stakes[p][k];
        c.className = "kd-chip" + (shownChips[key] ? "" : " is-new");
        nowChips[key] = true;
        c.style.setProperty("--av", colorOf(p));
        c.title = g.names[p] + ": " + g.stakes[p][k] + " points";
        c.textContent = short(g.names[p]) + " " + g.stakes[p][k];
        chips.appendChild(c);
      });
      if (on.length > 4) {
        var more = document.createElement("span");
        more.className = "kd-chip kd-chip--more";
        more.textContent = "+" + (on.length - 4);
        chips.appendChild(more);
      }
      b.addEventListener("click", function () { addPoints(k); });
      mat.appendChild(b);
    });

    shownChips = nowChips;

    // Count and history.
    var cnt = $("kd-count");
    if (g.last && (g.phase === "done")) {
      cnt.hidden = false;
      cnt.className = "kd-count kd-count--" + SPOTS[g.last.spot].key;
      $("kd-count-n").textContent = g.last.count;
      $("kd-count-label").textContent = "mouth up · " + SPOTS[g.last.spot].name;
      $("kd-shells").classList.add("is-landed");
    }
    var hist = $("kd-history");
    hist.textContent = "";
    g.counts.slice(-10).forEach(function (c) {
      var li = document.createElement("li");
      li.className = "kd-hchip kd-hchip--" + SPOTS[spotFor(c)].key;
      li.textContent = c;
      li.title = c + " mouth up: " + SPOTS[spotFor(c)].name;
      hist.appendChild(li);
    });
    hist.hidden = !g.counts.length;

    // Controls under the table.
    var pickCtl = canPick, throwCtl = g.phase === "throw" && human(g.thrower), nextCtl = g.phase === "done" && !g.over && present() > 0;
    $("kd-pick").hidden = !pickCtl;
    $("kd-throw-btn").hidden = !throwCtl;
    $("kd-next").hidden = !nextCtl;
    $("kd-wait").hidden = pickCtl || throwCtl || nextCtl;
    if (pickCtl) {
      var p0 = g.picking, used = placed(p0), left = g.points[p0] - used;
      $("kd-left").textContent = used ? used + " placed · " + left + " left" : left + " to use";
      $("kd-done").textContent = used ? "Done" : "Sit out";
      Array.prototype.forEach.call(document.querySelectorAll("#kd-chips input"), function (inp) {
        inp.checked = +inp.value === chip;
        inp.disabled = +inp.value > left && +inp.value !== CHIPS[0];
      });
      $("kd-clear").disabled = !used;
    }
    $("kd-throw-btn").textContent = g.humans > 1 ? g.names[g.thrower] + ": throw the shells" : "Throw the shells";
    $("kd-wait").textContent = g.phase === "rolling" ? "The shells are flying…" : g.over ? "Game over." : "";

    // Status.
    var msg;
    if (g.phase === "preview") msg = "";
    else if (g.phase === "pick") {
      var who = g.names[g.picking];
      msg = canPick ? (g.humans > 1 ? who + ": " : "") + "Tap a spot to add " + chip + "." : (g.note || who + " is picking…");
    } else if (g.phase === "throw") msg = human(g.thrower) ? (g.humans > 1 ? g.names[g.thrower] + ": t" : "T") + "hrow the shells." : g.names[g.thrower] + " is throwing…";
    else if (g.phase === "rolling") msg = "Shells in the air…";
    else {
      var L = g.last, sp2 = SPOTS[L.spot];
      var win = [];
      for (var w = 0; w < n; w++) if (w !== g.thrower && g.history.length && g.history[g.history.length - 1].delta[w] > 0) win.push(g.names[w]);
      msg = L.count + " up: " + sp2.name + ". " +
        (win.length ? (win.length > 1 ? win.length + " players win." : win[0] + " wins.") :
          g.stakes.some(function (st) { return sum(st) > 0; }) ? g.names[g.thrower] + " keeps the mat." : "Nothing on the mat.");
    }
    if (g.timeNote) msg = g.timeNote + " " + msg;
    if (!$("kd-status").classList.contains("is-warn")) $("kd-status").textContent = msg;
    if (g.phase !== "pick") g.note = "";
    if (g.phase !== "preview") results();
  }

  var COLORS = ["#4fc3f7", "#ff8a65", "#ba68c8", "#ffd54f", "#81c784"];
  function colorOf(i) { return COLORS[i % COLORS.length]; }

  function results() {
    var head = $("kd-score-head"), body = $("kd-scores"), foot = $("kd-score-total");
    head.innerHTML = "<th>Round</th><th>Throw</th>";
    foot.innerHTML = "<th>Points</th><td></td>";
    g.names.forEach(function (nm, i) {
      var th = document.createElement("th");
      th.className = "num";
      th.textContent = nm;
      head.appendChild(th);
      var td = document.createElement("td");
      td.className = "num ct-total";
      td.textContent = g.points[i];
      foot.appendChild(td);
    });
    body.textContent = "";
    g.history.forEach(function (h, r) {
      var tr = document.createElement("tr");
      var th = document.createElement("th");
      th.textContent = "Round " + (r + 1);
      tr.appendChild(th);
      var tt = document.createElement("td");
      tt.innerHTML = "<b></b><small></small>";
      tt.firstChild.textContent = h.count + " · " + SPOTS[h.spot].name;
      tt.lastChild.textContent = "by " + g.names[h.thrower];
      tr.appendChild(tt);
      g.names.forEach(function (_, i) {
        var td = document.createElement("td");
        var d = h.delta[i];
        td.className = "num" + (d > 0 ? " is-good" : d < 0 ? " is-bad" : "");
        td.textContent = d > 0 ? "+" + d : d < 0 ? String(d) : "·";
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    if (!g.history.length) body.innerHTML = '<tr><td colspan="8" class="ct-empty">Each throw appears here, with the points won and lost.</td></tr>';
    var sc = body.closest(".ct-scroll");
    sc.scrollTop = sc.scrollHeight;
  }

  /* Wiring ----------------------------------------------------------------------- */

  var chipBox = $("kd-chips");
  CHIPS.forEach(function (v) {
    var l = document.createElement("label");
    l.className = "kd-pick__chip";
    l.innerHTML = '<input type="radio" name="kd-chip"><span></span>';
    l.firstChild.value = v;
    l.lastChild.textContent = v;
    l.firstChild.addEventListener("change", function () { chip = v; C.sfx("tap"); render(); });
    chipBox.appendChild(l);
  });

  clock.picker($("kd-speed"));
  $("kd-clear").addEventListener("click", clearPicks);
  $("kd-done").addEventListener("click", donePicking);
  $("kd-throw-btn").addEventListener("click", function () {
    if (!g || g.phase !== "throw" || !human(g.thrower)) return;
    clock.acted(g.thrower);
    g.timeNote = "";
    doThrow();
  });
  $("kd-next").addEventListener("click", function () { if (g && g.phase === "done" && !g.over) nextRound(); });
  $("kd-again").addEventListener("click", newGame);
  // Back at the setup: a quiet, empty game for the next start.
  function preview() {
    var types = seats.types();
    if (g) g.id = 0;
    clearTimeout(flashTimer);
    $("kd-status").classList.remove("is-warn");
    g = {
      id: 0, types: types, n: types.length, names: C.names(types),
      humans: types.filter(function (t) { return t === "human"; }).length,
      points: types.map(function () { return START; }), round: 0, rounds: 0, thrower: types.length - 1,
      history: [], counts: [], stakes: types.map(function () { return [0, 0, 0, 0]; }),
      over: false, tok: 0, timeNote: "", phase: "preview", picking: -1, pickers: [], last: null, delta: null
    };
    $("kd-summary").hidden = true;
    $("kd-count").hidden = true;
    restShells();
    render();
    $("kd-round").textContent = "";
  }

  window.GameStage.init($("kauda"), {
    start: newGame,
    exit: function () {
      if (g) g.id = 0;
      endTurn();
      clock.reset();
      C.leave($("kd-game"));
    },
    busy: function () { return !!(g && g.id && !g.over); },
    preview: preview
  });
})();
