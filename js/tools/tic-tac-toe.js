/* Tic-tac-toe (katti): against the computer at three levels, or two players.
   Hard never loses: it searches every position (minimax). */
(function () {
  "use strict";

  var LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

  function winner(b) {
    for (var i = 0; i < LINES.length; i++) {
      var l = LINES[i];
      if (b[l[0]] && b[l[0]] === b[l[1]] && b[l[0]] === b[l[2]]) return { who: b[l[0]], line: l };
    }
    return b.indexOf("") < 0 ? { who: "draw", line: [] } : null;
  }

  // Best score for `me` to move: +10 win, -10 loss, quicker wins score higher.
  function minimax(b, me, turn, depth) {
    var w = winner(b);
    if (w) return w.who === "draw" ? 0 : (w.who === me ? 10 - depth : depth - 10);
    var best = turn === me ? -Infinity : Infinity;
    for (var i = 0; i < 9; i++) {
      if (b[i]) continue;
      b[i] = turn;
      var v = minimax(b, me, turn === "X" ? "O" : "X", depth + 1);
      b[i] = "";
      best = turn === me ? Math.max(best, v) : Math.min(best, v);
    }
    return best;
  }

  function computerMove(b, me, level) {
    var free = [];
    for (var i = 0; i < 9; i++) if (!b[i]) free.push(i);
    var random = function () { return free[Math.floor(Math.random() * free.length)]; };
    if (level === 0 || (level === 1 && Math.random() < 0.3)) return random();
    var them = me === "X" ? "O" : "X", best = -Infinity, picks = [];
    free.forEach(function (i) {
      b[i] = me;
      var v = minimax(b, me, them, 1);
      b[i] = "";
      if (v > best) { best = v; picks = [i]; } else if (v === best) picks.push(i);
    });
    return picks[Math.floor(Math.random() * picks.length)];
  }

  var api = { winner: winner, computerMove: computerMove };
  if (typeof module !== "undefined") { module.exports = api; return; }

  var $ = function (id) { return document.getElementById(id); };
  var boardEl = $("ttt-board");
  if (!boardEl || !window.GameUI) return;
  var UI = window.GameUI;
  var MARK_COLOR = { X: "#4fc3f7", O: "#f48fc6" };

  var board, turn, over, timer, starter = "X", last = -1, moves = 0, side = {}, order = ["X", "O"], note = "";
  var TURN_SECONDS = 20;
  var cells = [];
  for (var i = 0; i < 9; i++) (function (i) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "ttt-cell";
    b.addEventListener("click", function () { tap(i); });
    boardEl.appendChild(b);
    cells.push(b);
  })(i);

  var results = UI.results($("ttt-results"), { key: "ttt-results", draws: true, col: "Moves" });

  function pick(name) { var r = document.querySelector('input[name="' + name + '"]:checked'); return r ? r.value : ""; }
  function mode() { return pick("ttt-mode") || "x"; }            // x, o or two
  function cpu() { return mode() === "x" ? "O" : mode() === "o" ? "X" : ""; }

  // Turn timers: a person who runs out of time gets an easy move made for them;
  // after three in a row they are away and the computer plays their mark.
  var clock = UI.clock({ host: $("tic-tac-toe"), box: $("ttt-players"), back: back });
  function isCpu(mark) { return mark === cpu() || clock.isAway(mark); }
  function solo() { return mode() !== "two"; }

  // Who plays each mark: { X: { name, type, seat, color }, O: … }. Seat 1 is Player 1.
  function players() {
    var m = mode(), me = m === "o" ? "O" : "X", other = me === "X" ? "O" : "X";
    side = {};
    side[me] = { name: "Player 1", type: "human", seat: 0, color: MARK_COLOR[me] };
    side[other] = m === "two" ? { name: "Player 2", type: "human", seat: 1, color: MARK_COLOR[other] }
      : { name: "Bot 1", type: "cpu", seat: 1, color: MARK_COLOR[other] };
    order = [me, other];
    results.players([side[me], side[other]]);
    $("ttt-level-opt").hidden = m === "two";
  }

  function who(mark) { return side[mark].name + " (" + mark + ")"; }

  function renderPlayers(w) {
    var box = $("ttt-players");
    box.textContent = "";
    order.forEach(function (mark) {
      var p = side[mark], el = UI.player({ name: p.name, type: p.type, seat: p.seat, color: p.color, badge: mark + (clock.isAway(mark) ? " · Away" : "") });
      el.classList.add("ttt-player--" + mark.toLowerCase());
      if (!over && turn === mark) el.classList.add("is-turn");
      if (w && w.who === mark) el.classList.add("is-winner");
      box.appendChild(el);
    });
    clock.attach();
  }

  function render(w) {
    cells.forEach(function (c, i) {
      c.textContent = board[i];
      c.className = "ttt-cell" + (board[i] ? " is-" + board[i].toLowerCase() : "") +
        (w && w.line.indexOf(i) >= 0 ? " is-win" : "") + (i === last && !(w && w.line.length) ? " is-last" : "");
      var off = !!board[i] || over || isCpu(turn);
      c.setAttribute("aria-disabled", off ? "true" : "false");
      c.disabled = over;
      c.setAttribute("aria-label", "Row " + (Math.floor(i / 3) + 1) + ", column " + (i % 3 + 1) + ": " + (board[i] || "empty"));
    });
    boardEl.classList.toggle("is-over", over);
    boardEl.classList.toggle("is-waiting", !over && isCpu(turn));
    renderPlayers(w);
    var msg, st = $("ttt-status"), cls = "";
    if (w && w.who === "draw") { msg = "It's a draw."; cls = "is-over"; }
    else if (w) { msg = side[w.who].name + " wins!"; cls = side[w.who].type === "cpu" ? "is-lost" : "is-over"; }
    else if (isCpu(turn)) { msg = side[turn].name + " is thinking…"; cls = "is-thinking"; }
    else msg = solo() ? "Your turn (" + turn + ")" : side[turn].name + "'s turn (" + turn + ")";
    if (note && !w) msg = note + " " + msg;
    st.textContent = msg;
    st.className = "g-bar__status g-status ttt-status " + cls;
  }

  function finish(w) {
    over = true;
    clock.stop();
    if (w.who === "draw") results.add(null, "Draw", moves);
    else results.add(side[w.who], who(w.who), moves);
    render(w);
    UI.endTurn();
    UI.result(w.who === "draw" ? "draw" : side[w.who].type === "cpu" ? "lose" : "win", boardEl);
  }

  // auto: a move made for a person whose time ran out. Its note stays up until
  // a person plays a move themselves.
  function play(i, auto) {
    clock.stop();
    if (!auto && !isCpu(turn)) note = "";
    board[i] = turn;
    last = i;
    moves++;
    UI.sfx(isCpu(turn) ? "tap" : "place");
    var w = winner(board);
    if (w) { finish(w); return; }
    turn = turn === "X" ? "O" : "X";
    render();
    turnSound();
    nextTurn();
  }

  function nextTurn() {
    if (isCpu(turn)) computer();
    else { UI.turn(boardEl); arm(); }
  }

  // Another person's turn (two players on one device): a short "your go" sound.
  function turnSound() {
    var mark = turn, n = moves;
    if (over || isCpu(mark) || solo()) return;
    setTimeout(function () { if (!over && turn === mark && moves === n) UI.sfx("turn"); }, 260);
  }

  // A seat that is away plays at the easy level, like a timed-out move.
  function computer() {
    clearTimeout(timer);
    var mark = turn, level = mark === cpu() ? +(pick("ttt-level") || 1) : 0;
    var move = function () {
      clearTimeout(timer);
      if (over || turn !== mark || !isCpu(mark)) return;
      play(computerMove(board, mark, level));
    };
    timer = setTimeout(move, 450);
    clock.cpu(TURN_SECONDS, move);          // safety: never let the computer stall
  }

  function arm() {
    var mark = turn, name = side[mark].name;
    clock.person(mark, name, TURN_SECONDS, solo(), function (gone) {
      if (over || turn !== mark) return;
      note = "Time up: auto move." + (gone ? " " + name + " is away." : "");
      play(computerMove(board, mark, 0), true);
    });
  }

  // "I'm back": a person again, with a fresh timer if it is their turn.
  function back(mark) {
    if (over) { render(winner(board)); return; }
    if (turn !== mark) { render(); return; }
    clearTimeout(timer);
    render();
    nextTurn();
  }

  function tap(i) {
    if (over || isCpu(turn)) return;
    if (board[i]) { UI.sfx("error"); return; }
    clock.acted(turn);
    play(i);
  }

  function newGame(swap) {
    clearTimeout(timer);
    clock.reset();
    note = "";
    if (swap) starter = starter === "X" ? "O" : "X";      // take turns to start
    board = ["", "", "", "", "", "", "", "", ""];
    turn = starter;
    over = false;
    last = -1;
    moves = 0;
    players();
    render();
    UI.endTurn();
    UI.sfx("start");
    nextTurn();
  }

  // A game with marks on the board and no result yet would be lost.
  function inProgress() { return !over && moves > 0; }

  $("ttt-new").addEventListener("click", function () {
    if (!inProgress()) { newGame(true); return; }
    UI.ask($("ttt-bar"), "Start a new game? This one will not count.", "Yes, new game", function () { newGame(true); });
  });

  // The empty board under the setup: no turn starts, no timer, no sound.
  function preview() {
    clearTimeout(timer);
    clock.stop();
    note = "";
    board = ["", "", "", "", "", "", "", "", ""];
    turn = starter = "X";
    over = false;
    last = -1;
    moves = 0;
    players();
    render();
  }

  // Players only change in the setup, so the preview follows the choice.
  Array.prototype.forEach.call(document.querySelectorAll('input[name="ttt-mode"]'), function (r) { r.addEventListener("change", preview); });
  clock.picker($("ttt-speed"));

  window.GameStage.init($("tic-tac-toe"), {
    start: function () { starter = "X"; newGame(false); },
    exit: function () { clearTimeout(timer); clock.stop(); over = true; UI.endTurn(); },
    busy: inProgress,
    preview: preview
  });
})();
