/* Bagh-Chal (tigers and goats), the traditional board game of Nepal.

   The board has 25 points in a 5 × 5 grid. Lines run across and down
   everywhere, and diagonally from every point whose row + column is even.
   Four tigers start on the corners; 20 goats are put on the board one per turn,
   and only then can goats move. A tiger moves one step along a line, or jumps
   over a goat next to it onto the empty point straight beyond, taking it.
   Tigers win by taking 5 goats; goats win when no tiger can move. */
(function () {
  "use strict";

  var N = 5, GOATS = 20, WIN_TAKEN = 5;
  var EMPTY = 0, GOAT = 1, TIGER = 2;

  // Neighbours of each point along the lines: [step, jump-landing] pairs.
  var LINKS = [];
  (function () {
    for (var i = 0; i < N * N; i++) {
      var r = Math.floor(i / N), c = i % N, list = [];
      var dirs = [[0, 1], [1, 0], [0, -1], [-1, 0]];
      if ((r + c) % 2 === 0) dirs = dirs.concat([[1, 1], [1, -1], [-1, 1], [-1, -1]]);
      dirs.forEach(function (d) {
        var r1 = r + d[0], c1 = c + d[1], r2 = r + 2 * d[0], c2 = c + 2 * d[1];
        if (r1 < 0 || r1 >= N || c1 < 0 || c1 >= N) return;
        list.push([r1 * N + c1, r2 >= 0 && r2 < N && c2 >= 0 && c2 < N ? r2 * N + c2 : -1]);
      });
      LINKS.push(list);
    }
  })();

  function start() {
    var b = [];
    for (var i = 0; i < N * N; i++) b.push(EMPTY);
    [0, 4, 20, 24].forEach(function (i) { b[i] = TIGER; });
    return { b: b, turn: GOAT, placed: 0, taken: 0 };
  }

  function copy(s) { return { b: s.b.slice(), turn: s.turn, placed: s.placed, taken: s.taken }; }

  // Every legal move for the side to play: { from, to, take } (from = -1 to place a goat).
  function moves(s) {
    var out = [], i;
    if (s.turn === GOAT) {
      if (s.placed < GOATS) {
        for (i = 0; i < N * N; i++) if (s.b[i] === EMPTY) out.push({ from: -1, to: i, take: -1 });
        return out;
      }
      for (i = 0; i < N * N; i++) {
        if (s.b[i] !== GOAT) continue;
        LINKS[i].forEach(function (l) { if (s.b[l[0]] === EMPTY) out.push({ from: i, to: l[0], take: -1 }); });
      }
      return out;
    }
    for (i = 0; i < N * N; i++) {
      if (s.b[i] !== TIGER) continue;
      LINKS[i].forEach(function (l) {
        if (s.b[l[0]] === EMPTY) out.push({ from: i, to: l[0], take: -1 });
        else if (s.b[l[0]] === GOAT && l[1] >= 0 && s.b[l[1]] === EMPTY) out.push({ from: i, to: l[1], take: l[0] });
      });
    }
    return out;
  }

  function play(s, m) {
    var n = copy(s);
    if (m.from < 0) { n.b[m.to] = GOAT; n.placed++; }
    else { n.b[m.to] = n.b[m.from]; n.b[m.from] = EMPTY; }
    if (m.take >= 0) { n.b[m.take] = EMPTY; n.taken++; }
    n.turn = s.turn === GOAT ? TIGER : GOAT;
    return n;
  }

  function winner(s) {
    if (s.taken >= WIN_TAKEN) return TIGER;
    if (s.turn === TIGER && !moves(s).length) return GOAT;
    if (s.turn === GOAT && !moves(s).length) return TIGER;   // goats stuck: very rare
    return 0;
  }

  /* --- Computer player ----------------------------------------------------- */

  // Score from the tigers' side: goats taken, tiger freedom, goats in danger.
  function score(s) {
    var w = winner(s);
    if (w === TIGER) return 10000;
    if (w === GOAT) return -10000;
    var free = 0, threats = 0, trapped = 0;
    for (var i = 0; i < N * N; i++) {
      if (s.b[i] !== TIGER) continue;
      var mine = 0;
      LINKS[i].forEach(function (l) {
        if (s.b[l[0]] === EMPTY) mine++;
        else if (s.b[l[0]] === GOAT && l[1] >= 0 && s.b[l[1]] === EMPTY) { mine++; threats++; }
      });
      free += mine;
      if (!mine) trapped++;
    }
    // With the tigers to move, a goat that can be jumped is as good as gone.
    return s.taken * 120 + (s.turn === TIGER && threats ? 100 : 0) + threats * 18 + free * 3 - trapped * 40;
  }

  function search(s, depth, alpha, beta) {
    if (depth === 0 || winner(s)) return score(s);
    var list = order(s, moves(s));
    if (s.turn === TIGER) {
      var best = -Infinity;
      for (var i = 0; i < list.length; i++) {
        best = Math.max(best, search(play(s, list[i]), depth - 1, alpha, beta));
        alpha = Math.max(alpha, best);
        if (alpha >= beta) break;
      }
      return best;
    }
    var low = Infinity;
    for (var j = 0; j < list.length; j++) {
      low = Math.min(low, search(play(s, list[j]), depth - 1, alpha, beta));
      beta = Math.min(beta, low);
      if (alpha >= beta) break;
    }
    return low;
  }

  // Captures first, so the search cuts off sooner.
  function order(s, list) {
    return list.slice().sort(function (a, b) { return (b.take >= 0) - (a.take >= 0); });
  }

  function bestMove(s, level) {
    var list = moves(s);
    if (!list.length) return null;
    var depth = [1, 3, 5][level] || 3;
    // Easy: sometimes just plays any move.
    if (level === 0 && Math.random() < 0.35) return list[Math.floor(Math.random() * list.length)];
    var tiger = s.turn === TIGER, best = null, bestScore = tiger ? -Infinity : Infinity, ties = [];
    order(s, list).forEach(function (m) {
      var v = search(play(s, m), depth - 1, -Infinity, Infinity);
      if (tiger ? v > bestScore : v < bestScore) { bestScore = v; ties = [m]; }
      else if (v === bestScore) ties.push(m);
    });
    best = ties[Math.floor(Math.random() * ties.length)];
    return best;
  }

  var api = { start: start, moves: moves, play: play, winner: winner, bestMove: bestMove, LINKS: LINKS, GOAT: GOAT, TIGER: TIGER };
  if (typeof module !== "undefined") { module.exports = api; return; }

  /* --- Page -------------------------------------------------------------------- */

  var $ = function (id) { return document.getElementById(id); };
  var boardEl = $("bc-board");
  if (!boardEl || !window.GameUI) return;
  var UI = window.GameUI;

  var SVG = "http://www.w3.org/2000/svg";
  var state, history, picked = -1, busy = false, timer = null, last = null, side = {}, note = "";
  var TURN_SECONDS = 20;
  var cells = [];
  var SIDE = {};
  SIDE[GOAT] = { word: "Goats", one: "goat", icon: "🐐", color: "#a5d6a7" };
  SIDE[TIGER] = { word: "Tigers", one: "tiger", icon: "🐯", color: "#ffb74d" };

  var results = UI.results($("bc-results"), { key: "bc-results", draws: false, col: "Moves" });

  function pick(name) { var r = document.querySelector('input[name="' + name + '"]:checked'); return r ? r.value : ""; }
  function mode() { return pick("bc-mode") || "goat"; }        // goat, tiger or two
  function level() { return +(pick("bc-level") || 1); }
  function computerSide() { return mode() === "goat" ? TIGER : mode() === "tiger" ? GOAT : 0; }

  // Turn timers: a person who runs out of time gets an easy move made for them;
  // after three in a row they are away and the computer plays their side.
  var clock = UI.clock({ host: $("baghchal"), box: $("bc-players"), back: back });
  function isCpu(piece) { return piece === computerSide() || clock.isAway(piece); }
  function solo() { return mode() !== "two"; }

  // Who plays each side. Player 1 is always the first person listed.
  function players() {
    var m = mode(), mine = m === "tiger" ? TIGER : GOAT, other = mine === GOAT ? TIGER : GOAT;
    side = {};
    side[mine] = { name: "Player 1", type: "human", seat: 0, color: SIDE[mine].color, piece: mine };
    side[other] = { name: m === "two" ? "Player 2" : "Bot 1", type: m === "two" ? "human" : "cpu", seat: 1, color: SIDE[other].color, piece: other };
    side.order = [mine, other];
    results.players([side[mine], side[other]]);
    $("bc-level-opt").hidden = m === "two";
  }

  function who(piece) { return side[piece].name + " (" + SIDE[piece].word + ")"; }

  // Board drawing: lines once, then a button per point.
  (function draw() {
    var svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("viewBox", "0 0 100 100");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("bc-lines");
    var pos = function (i) { return 10 + (i % N) * 20; };
    var row = function (i) { return 10 + Math.floor(i / N) * 20; };
    LINKS.forEach(function (list, i) {
      list.forEach(function (l) {
        if (l[0] < i) return;
        var line = document.createElementNS(SVG, "line");
        line.setAttribute("x1", pos(i)); line.setAttribute("y1", row(i));
        line.setAttribute("x2", pos(l[0])); line.setAttribute("y2", row(l[0]));
        svg.appendChild(line);
      });
    });
    boardEl.appendChild(svg);
    for (var i = 0; i < N * N; i++) (function (i) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "bc-point";
      b.style.left = pos(i) + "%";
      b.style.top = row(i) + "%";
      b.addEventListener("click", function () { tap(i); });
      boardEl.appendChild(b);
      cells.push(b);
    })(i);
  })();

  function label(i) {
    var r = Math.floor(i / N), c = i % N;
    return "Row " + (r + 1) + ", column " + (c + 1);
  }

  function myTurn() { return !busy && !winner(state) && !isCpu(state.turn); }

  function renderPlayers(w) {
    var box = $("bc-players");
    box.textContent = "";
    side.order.forEach(function (piece) {
      var p = side[piece], el = UI.player({ name: p.name, type: p.type, seat: p.seat, color: p.color, badge: SIDE[piece].icon + " " + SIDE[piece].word + (clock.isAway(piece) ? " · Away" : "") });
      if (!w && state.turn === piece) el.classList.add("is-turn");
      if (w === piece) el.classList.add("is-winner");
      box.appendChild(el);
    });
    clock.attach();
  }

  function render() {
    var legal = moves(state), w = winner(state), mine = myTurn();
    var targets = {}, jumps = {}, prey = {}, movable = {};
    if (mine) legal.forEach(function (m) {
      if (picked >= 0 && m.from === picked) {
        targets[m.to] = true;
        if (m.take >= 0) { jumps[m.to] = true; prey[m.take] = true; }
      }
      if (m.from >= 0) movable[m.from] = true;
    });
    var placing = state.turn === GOAT && state.placed < GOATS;
    cells.forEach(function (b, i) {
      var v = state.b[i];
      b.textContent = v === TIGER ? "🐯" : v === GOAT ? "🐐" : "";
      b.className = "bc-point" + (v === TIGER ? " is-tiger" : v === GOAT ? " is-goat" : "") +
        (i === picked ? " is-picked" : "") + (targets[i] ? " is-target" : "") + (jumps[i] ? " is-jump" : "") +
        (prey[i] ? " is-prey" : "") + (picked < 0 && movable[i] ? " is-movable" : "") +
        (last && last.to === i ? " is-last" : "") + (last && last.from === i ? " is-from" : "") +
        (last && last.take === i ? " is-took" : "") +
        (mine && placing && v === EMPTY ? " is-open" : "");
      b.setAttribute("aria-label", label(i) + ": " + (v === TIGER ? "tiger" : v === GOAT ? "goat" : "empty") +
        (targets[i] ? (jumps[i] ? ", jump here to take a goat" : ", can move here") : ""));
    });
    $("bc-left").textContent = GOATS - state.placed;
    $("bc-taken").textContent = state.taken + "/" + WIN_TAKEN;
    // How many moves the tigers have: the goats try to bring this to zero.
    var t = copy(state);
    t.turn = TIGER;
    $("bc-free").textContent = moves(t).length;
    $("bc-undo").disabled = !history.length || busy || !!w;
    renderPlayers(w);

    var msg, cls = "", turnName = solo() ? "Your turn" : side[state.turn].name;
    if (w) {
      msg = side[w].name + " wins! " + (w === GOAT ? "Tigers trapped." : state.taken >= WIN_TAKEN ? "5 goats taken." : "Goats stuck.");
      cls = side[w].type === "cpu" ? "is-lost" : "is-over";
    } else if (busy) { msg = side[state.turn].name + " is thinking…"; cls = "is-thinking"; }
    else if (placing) msg = turnName + ": place a goat";
    else if (picked >= 0) msg = turnName + ": pick a green dot";
    else msg = turnName + ": move a " + SIDE[state.turn].one;
    if (note && !w) msg = note + " " + msg;
    var st = $("bc-status");
    st.textContent = msg;
    st.className = "g-bar__status g-status bc-status " + cls;
    boardEl.classList.toggle("is-over", !!w);
    boardEl.classList.toggle("is-waiting", busy);
  }

  // auto: a move made for a person whose time ran out. Its note stays up until
  // a person plays a move themselves.
  function go(m, auto) {
    clock.stop();
    if (!auto && !isCpu(state.turn)) note = "";
    history.push(state);
    state = play(state, m);
    picked = -1;
    last = m;
    UI.sfx(m.take >= 0 ? "capture" : m.from < 0 ? "place" : "move");
    var w = winner(state);
    if (w) {
      UI.endTurn();
      results.add(side[w], who(w), history.length);
      setTimeout(function () { UI.result(side[w].type === "cpu" ? "lose" : "win", boardEl); }, 250);
    }
    render();
    // The piece glides from where it was; a taken goat fades away.
    if (window.Sfx && window.Sfx.slide) {
      if (m.from >= 0) window.Sfx.slide(cells[m.to], cells[m.from], 320);
      if (m.take >= 0) window.Sfx.ghost(cells[m.take], "🐐");
    }
    if (!w) {
      var s1 = state;                                         // the other person's go
      if (!solo() && !isCpu(state.turn)) setTimeout(function () { if (state === s1) UI.sfx("turn"); }, 300);
      nextTurn();
    }
  }

  function nextTurn() {
    if (isCpu(state.turn)) think();
    else { UI.turn(boardEl); arm(); }
  }

  // A side that is away plays at the easy level, like a timed-out move.
  function think() {
    busy = true;
    render();
    clearTimeout(timer);
    var s0 = state, lv = state.turn === computerSide() ? level() : 0;
    var move = function () {
      clearTimeout(timer);
      if (!busy || state !== s0) return;
      var m = bestMove(state, lv);
      busy = false;
      if (m) go(m); else render();
    };
    timer = setTimeout(move, 450);
    clock.cpu(TURN_SECONDS, move);          // safety: never let the computer stall
  }

  function arm() {
    var s0 = state, piece = state.turn, name = side[piece].name;
    clock.person(piece, name, TURN_SECONDS, solo(), function (gone) {
      if (state !== s0 || busy || winner(state)) return;
      var m = bestMove(state, 0);
      if (!m) return;
      picked = -1;
      note = "Time up: auto move." + (gone ? " " + name + " is away." : "");
      go(m, true);
    });
  }

  // "I'm back": a person again, with a fresh timer if it is their turn.
  function back(piece) {
    if (winner(state) || state.turn !== piece) { render(); return; }
    clearTimeout(timer);
    busy = false;
    render();
    nextTurn();
  }

  function tap(i) {
    if (!myTurn()) return;
    var legal = moves(state);
    if (state.turn === GOAT && state.placed < GOATS) {
      var put = legal.filter(function (m) { return m.to === i; })[0];
      if (put) { clock.acted(state.turn); go(put); } else UI.sfx("error");
      return;
    }
    var mine = state.turn === GOAT ? GOAT : TIGER;
    if (state.b[i] === mine) {
      if (picked === i) { picked = -1; render(); return; }
      var can = legal.some(function (m) { return m.from === i; });
      UI.sfx(can ? "tap" : "error");
      picked = can ? i : -1;
      render();
      return;
    }
    if (picked >= 0) {
      var m = legal.filter(function (x) { return x.from === picked && x.to === i; })[0];
      if (m) { clock.acted(state.turn); go(m); return; }
      picked = -1;
      render();
    }
    UI.sfx("error");
  }

  function newGame() {
    clearTimeout(timer);
    clock.reset();
    note = "";
    busy = false;
    state = start();
    history = [];
    picked = -1;
    last = null;
    players();
    render();
    UI.endTurn();
    UI.sfx("start");
    nextTurn();
  }

  function inProgress() { return history.length > 0 && !winner(state); }

  $("bc-new").addEventListener("click", function () {
    if (!inProgress()) { newGame(); return; }
    UI.ask($("bc-bar"), "Start a new game? This one will not count.", "Yes, new game", newGame);
  });

  // The starting position under the setup: no turn starts, no timer, no sound.
  function preview() {
    clearTimeout(timer);
    clock.stop();
    note = "";
    busy = false;
    state = start();
    history = [];
    picked = -1;
    last = null;
    players();
    render();
  }

  // Players only change in the setup, so the preview follows the choice.
  Array.prototype.forEach.call(document.querySelectorAll('input[name="bc-mode"]'), function (r) { r.addEventListener("change", preview); });
  $("bc-undo").addEventListener("click", function () {
    if (!history.length || busy || winner(state)) return;
    // Against the computer, take back its move too.
    state = history.pop();
    if (computerSide() && state.turn === computerSide() && history.length) state = history.pop();
    picked = -1;
    last = null;
    note = "";
    clock.acted(state.turn);
    UI.sfx("tap");
    render();
    nextTurn();
  });
  clock.picker($("bc-speed"));

  window.GameStage.init($("baghchal"), {
    start: newGame,
    exit: function () { clearTimeout(timer); clock.stop(); busy = false; UI.endTurn(); },
    busy: inProgress,
    preview: preview
  });
})();
