/* Kitty (Kitti): 2 to 5 players get 9 cards each and arrange them into three
   hands of three. The first hands are compared, then the second, then the
   third ("shows"). Win two shows to win the round. If nobody wins two, it is
   a "kitty": nobody scores and the point carries over to the next round.

   Hands, best first: trial (three of a kind), pure run (straight flush), run
   (straight), colour (flush), pair, top (high card). Ace is high; in runs
   A-K-Q is the best and A-2-3 the second best. */
(function () {
  "use strict";

  var NAMES = ["Top", "Pair", "Colour", "Run", "Pure run", "Trial"];

  // A number that orders three-card hands: category, then the cards that decide ties.
  function score(h) {
    var r = h.map(function (c) { return c.r; }).sort(function (a, b) { return b - a; });
    var flush = h[0].s === h[1].s && h[1].s === h[2].s;
    var run = 0;
    if (r[0] === 14 && r[1] === 13 && r[2] === 12) run = 15;
    else if (r[0] === 14 && r[1] === 3 && r[2] === 2) run = 14;
    else if (r[0] - 1 === r[1] && r[1] - 1 === r[2]) run = r[0];
    var cat, t;
    if (r[0] === r[2]) { cat = 5; t = [r[0], 0, 0]; }
    else if (run && flush) { cat = 4; t = [run, 0, 0]; }
    else if (run) { cat = 3; t = [run, 0, 0]; }
    else if (flush) { cat = 2; t = r; }
    else if (r[0] === r[1] || r[1] === r[2]) { cat = 1; t = r[0] === r[1] ? [r[0], r[2], 0] : [r[1], r[0], 0]; }
    else { cat = 0; t = r; }
    return cat * 4096 + t[0] * 256 + t[1] * 16 + t[2];
  }

  function category(h) { return Math.floor(score(h) / 4096); }

  // How often a hand beats a random three-card hand (0 to 1), from all 22,100 hands.
  var TABLE = null;
  function table() {
    if (TABLE) return TABLE;
    var deck = [];
    ["S", "H", "C", "D"].forEach(function (s) { for (var r = 2; r <= 14; r++) deck.push({ s: s, r: r }); });
    var all = [];
    for (var a = 0; a < 52; a++) for (var b = a + 1; b < 52; b++) for (var c = b + 1; c < 52; c++) all.push(score([deck[a], deck[b], deck[c]]));
    all.sort(function (x, y) { return x - y; });
    TABLE = all;
    return all;
  }
  function strength(sc) {
    var t = table(), lo = 0, hi = t.length;
    while (lo < hi) { var m = (lo + hi) >> 1; if (t[m] < sc) lo = m + 1; else hi = m; }
    var below = lo;
    while (hi < t.length && t[hi] === sc) hi++;
    return (below + (hi - below) / 2) / t.length;
  }

  // Chance to win at least two of three shows against `rivals` other players,
  // treating each show as independent.
  function chance(groups, rivals) {
    var q = groups.map(function (g) { return Math.pow(strength(score(g)), rivals); });
    return q[0] * q[1] + q[0] * q[2] + q[1] * q[2] - 2 * q[0] * q[1] * q[2];
  }

  // Every way to split 9 cards into three groups of three (280 ways).
  function splits(cards) {
    var out = [];
    var rest = cards.slice(1);
    for (var i = 0; i < 8; i++) for (var j = i + 1; j < 8; j++) {
      var g1 = [cards[0], rest[i], rest[j]];
      var left = rest.filter(function (_, k) { return k !== i && k !== j; });
      var r2 = left.slice(1);
      for (var a = 0; a < 5; a++) for (var b = a + 1; b < 5; b++) {
        var g2 = [left[0], r2[a], r2[b]];
        var g3 = r2.filter(function (_, k) { return k !== a && k !== b; });
        out.push([g1, g2, g3]);
      }
    }
    return out;
  }

  // The best arrangement for a computer (or the "Best for me" button), strongest
  // hand first. Easy players pick a reasonable arrangement, not the best.
  function arrange(cards, rivals, easy) {
    var all = splits(cards).map(function (gs) { return { gs: gs, p: chance(gs, rivals) }; });
    all.sort(function (x, y) { return y.p - x.p; });
    var pick = easy ? all[Math.floor(Math.random() * Math.min(all.length, 40))] : all[0];
    return pick.gs.slice().sort(function (x, y) { return score(y) - score(x); }).map(sortGroup);
  }

  function sortGroup(g) { return g.slice().sort(function (a, b) { return b.r - a.r; }); }

  // Finishes a half-made arrangement when a person's time runs out: the cards
  // already in each hand stay there and the rest go where they give the best
  // chance ("Best for me" for the cards left). slots: three lists of placed cards.
  var ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  function complete(cards, slots, rivals) {
    var placed = slots[0].length + slots[1].length + slots[2].length;
    if (placed === 9) return slots.map(sortGroup);
    if (!placed) return arrange(cards, rivals, false);
    var best = null, bestP = -1;
    splits(cards).forEach(function (gs) {
      var p = -1;
      ORDERS.forEach(function (o) {
        for (var s = 0; s < 3; s++) {
          for (var k = 0; k < slots[s].length; k++) if (gs[o[s]].indexOf(slots[s][k]) < 0) return;
        }
        if (p < 0) p = chance(gs, rivals);
        if (p > bestP) { bestP = p; best = o.map(function (i) { return gs[i]; }); }
      });
    });
    // Hands the person had not started: strongest first, as "Best for me" does.
    var open = [0, 1, 2].filter(function (s) { return !slots[s].length; });
    var free = open.map(function (s) { return best[s]; }).sort(function (x, y) { return score(y) - score(x); });
    open.forEach(function (s, i) { best[s] = free[i]; });
    return best.map(sortGroup);
  }

  // Winners of one show: the seat with the best hand, or null on a tie for best.
  function showWinner(hands) {
    var best = -1, who = null;
    hands.forEach(function (h, i) {
      if (!h) return;
      var s = score(h);
      if (s > best) { best = s; who = i; } else if (s === best) who = null;
    });
    return who;
  }

  var api = { score: score, category: category, NAMES: NAMES, strength: strength, chance: chance, splits: splits, arrange: arrange, complete: complete, showWinner: showWinner };
  if (typeof module !== "undefined") { module.exports = api; return; }

  /* --- Page -------------------------------------------------------------------- */

  var $ = function (id) { return document.getElementById(id); };
  if (!$("kt-table") || !window.Cards) return;
  var C = window.Cards;
  var TARGET = 5;                                   // points to win the game

  // The seat setup for playing on this device: "Computer" and "Friends on this
  // device" each remember their own seats.
  var SEAT_SETUPS = {
    cpu: { start: ["human", "cpu", "cpu", "cpu", "off"], storageKey: "kt-seats" },
    local: { start: ["human", "human", "cpu", "off", "off"], storageKey: "kt-seats-local" }
  };
  var seats = null, mode = "cpu";
  function makeSeats(m) {
    var s = SEAT_SETUPS[m] || SEAT_SETUPS.cpu;
    seats = C.setup($("kt-seats"), { max: 5, min: 2, start: s.start, storageKey: s.storageKey });
  }
  makeSeats("cpu");
  var g = null;
  var net = null;                                   // online play: { room, host, map, secs, … }

  function later(fn, ms) {
    var id = g.id;
    setTimeout(function () { if (g && g.id === id) fn(); }, ms);
  }
  function human(i) { return g.types[i] === "human"; }
  function guest() { return !!(net && !net.host); }
  // A good result for the person holding this device (online: only their own seat).
  function good(i) { return net ? i === g.viewer : human(i); }
  function falses() { return g.types.map(function () { return false; }); }

  function showGame() {
    $("kt-modes").hidden = true;
    $("kt-setup").hidden = true;
    $("kt-online").hidden = true;
    $("kt-game").hidden = false;
    $("kt-results").hidden = false;
  }

  // types: given online (by the host); otherwise the seat setup's.
  function newGame(types) {
    types = types || seats.types();
    if (types.length < 2) return;
    var humans = [];
    types.forEach(function (t, i) { if (t === "human") humans.push(i); });
    stopTurnTimer();
    clearAway();
    g = { id: Math.random(), types: types, n: types.length, names: C.names(types), humans: humans,
      points: types.map(function () { return 0; }), history: [], carry: 0, round: 0, viewer: humans.length ? humans[0] : 0,
      turnNo: 0, seatNodes: [], note: "", timeouts: types.map(function () { return 0; }),
      away: types.map(function () { return false; }), awayBars: [] };
    g.off = falses();                               // online: people who lost the connection
    if (net) {
      g.viewer = net.map.indexOf(net.room.seat);
      for (var i = 0; i < g.n; i++) if (human(i) && i !== g.viewer) g.off[i] = !seatOnline(net.map[i]);
    }
    showGame();
    newRound();
    $("kitty").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function newRound() {
    g.round++;
    var deck = C.shuffle(C.deck());
    g.hands = [];
    for (var i = 0; i < g.n; i++) g.hands.push(deck.slice(i * 9, i * 9 + 9).sort(function (a, b) { return C.SUITS.indexOf(a.s) - C.SUITS.indexOf(b.s) || b.r - a.r; }));
    g.groups = g.hands.map(function () { return null; });
    g.show = -1;
    g.wins = g.hands.map(function () { return 0; });
    g.showWinners = [];
    g.phase = "arrange";
    g.note = "";
    g.rev = null;
    g.resume = false;
    $("kt-summary").hidden = true;
    C.sfx("shuffle");
    later(function () { C.sfx("deal"); }, 520);
    // Computers (and people who are away) arrange at once; people take turns
    // (online: everyone at the same time on their own device).
    for (var k = 0; k < g.n; k++) if (!human(k) || g.away[k] || g.off[k]) g.groups[k] = arrange(g.hands[k], g.n - 1, false);
    if (net) { onlineDeal(); return; }
    nextArranger();
  }

  function nextArranger() {
    var i = g.groups.findIndex(function (x, k) { return x === null && human(k) && !g.away[k]; });
    if (i < 0) return startShows();
    g.viewer = i;
    g.turnNo++;
    g.work = { slots: [[], [], []], loose: g.hands[i].slice(), active: 0 };
    var nudge = function () { if (window.Sfx && window.Sfx.turn) window.Sfx.turn({ el: $("kt-done") }); };
    render();
    if (g.humans.length > 1) {
      g.covered = true;
      render();
      C.pass($("kt-game"), g.names[i], "It is " + g.names[i] + "'s turn to arrange. Others, please look away.", function () {
        g.covered = false;
        g.note = "";
        render();
        nudge();
        startTurnTimer(i);
      });
      watchCover(i);
    } else {
      nudge();
      startTurnTimer(i);
    }
  }

  // Online, the host works out the round (g.rev) and sends it; the others take it
  // from the "reveal" message before this runs.
  function startShows() {
    stopTurnTimer();
    if (net) { ringStop(); clearNetTimers(); }
    if (window.Sfx && window.Sfx.endTurn) window.Sfx.endTurn();
    g.work = null;
    if (!guest()) g.rev = plan();
    if (net && net.host) net.room.send({ t: "reveal", r: g.round, rev: revOut() });
    g.phase = "show";
    if (!net) g.viewer = g.humans.length ? g.humans[0] : 0;
    g.show = 0;
    g.step = (g.step || 0) + 1;
    g.showWinners = [];
    g.wins = g.types.map(function () { return 0; });
    beginShow();
  }

  // The whole round from the arrangements: who wins each show (until someone has
  // two), the round's winner, the points after it and the line for the scores.
  function plan() {
    var w = [], wins = g.types.map(function () { return 0; });
    for (var k = 0; k < 3; k++) {
      var x = showWinner(g.groups.map(function (gs) { return gs[k]; }));
      w.push(x);
      if (x !== null) wins[x]++;
      if (wins.some(function (v) { return v >= 2; })) break;
    }
    var win = wins.findIndex(function (v) { return v >= 2; }), p = 1 + g.carry, pts = g.points.slice(), carry = 0;
    if (win >= 0) pts[win] += p; else carry = p;
    return { w: w, win: win, p: p, pts: pts, carry: carry, over: win >= 0 && pts[win] >= TARGET,
      h: { winner: win, pts: p, shows: w.slice(), cats: g.groups.map(function (gs) { return gs.map(category); }) } };
  }

  /* Shows: each player's hand is turned face up in turn, a short pause, then the
     winner is shown and held a moment (Next show or a tap on the table goes on
     sooner; Auto off waits for it). g.step changes at every stage, so a stage's
     timers never fire after it has been skipped. */

  var FLIP_GAP = 350, DECIDE_PAUSE = 800, HOLD = 2500;

  function showLater(fn, ms) {
    var step = g.step;
    later(function () { if (g.step === step && g.phase === "show") fn(); }, ms);
  }
  function autoOn() { try { return localStorage.getItem("kt-auto") !== "off"; } catch (e) { return true; } }

  function beginShow() {
    g.step++;
    g.revealed = 0;                               // how many hands are face up
    g.decided = false;
    g.order = [];                                 // the viewer's hand first, then round the table
    for (var k = 0; k < g.n; k++) g.order.push((g.viewer + k) % g.n);
    render();
    showLater(flipNext, 450);
  }

  function flipNext() {
    g.revealed++;
    g.fresh = [g.order[g.revealed - 1]];
    C.sfx("flip");
    render();
    showLater(g.revealed < g.n ? flipNext : decide, g.revealed < g.n ? FLIP_GAP : DECIDE_PAUSE);
  }

  function decide() {
    if (g.phase !== "show" || g.decided) return;
    g.step++;
    g.fresh = g.order.slice(g.revealed);
    if (g.fresh.length) C.sfx("flip");
    g.revealed = g.n;
    g.decided = true;
    var w = g.rev.w[g.show];
    if (w === undefined) w = null;
    g.showWinners[g.show] = w;
    if (w !== null) g.wins[w]++;
    C.sfx(w === null ? "tap" : good(w) ? "trick" : "lost");
    render();
    // Online, everyone follows the host's pace: the host's "go" moves the others on.
    if (autoOn() && !guest()) showLater(nextShow, HOLD);
  }

  // fromHost: a guest moved on by the host's "go" message.
  function nextShow(fromHost) {
    if (g.phase !== "show" || !g.decided) return;
    if (guest() && fromHost !== true) return;
    var over = g.wins.some(function (x) { return x >= 2; }), last = !(g.show < 2 && !over);
    if (net && net.host) net.room.send({ t: "go", r: g.round, k: last ? -1 : g.show + 1 });
    if (!last) { g.show++; g.note = ""; beginShow(); }
    else { g.step++; endRound(); }
  }

  // Next show button, or a tap on the table: turn the rest over now, or go on.
  // Online only the host can, and it moves everyone.
  function skipShow() {
    if (!g || g.phase !== "show" || guest()) return;
    if (g.decided) nextShow();
    else {
      decide();
      if (net && net.host) net.room.send({ t: "go", r: g.round, k: g.show, d: 1 });
    }
  }

  function showText(k) {
    var w = g.showWinners[k];
    return w === null ? "Show " + (k + 1) + ": a tie, nobody wins" :
      "Show " + (k + 1) + ": " + g.names[w] + " wins with " + article(NAMES[category(g.groups[w][k])]);
  }

  // quiet: a guest catching up after a reload (no sounds).
  function endRound(quiet) {
    g.phase = "done";
    var R = g.rev, winner = R.win, pts = R.p;
    g.points = R.pts.slice();
    g.carry = R.carry;
    if (g.history.length < g.round) g.history.push(R.h);
    render();
    var over = !!R.over;
    var title = winner < 0 ? "Kitty! Nobody won two shows" : over ? "🏆 " + g.names[winner] + " wins the game" : g.names[winner] + " wins the round";
    $("kt-summary-title").textContent = title;
    $("kt-summary-note").textContent = winner < 0
      ? "The points carry over: the next round is worth " + (1 + g.carry) + "."
      : "+" + pts + (pts > 1 ? " points" : " point") + ". First to " + TARGET + " points wins the game.";
    $("kt-next").textContent = guest() ? "Waiting for " + g.names[net.map.indexOf(net.room.hostSeat)] + "…" : over ? "Play again" : "Next round";
    $("kt-next").disabled = guest();
    var list = $("kt-summary-shows");
    list.textContent = "";
    g.showWinners.forEach(function (w, k) {
      var li = document.createElement("li");
      li.className = w === null ? "is-tie" : human(w) ? "is-person" : "";
      li.textContent = showText(k) + ".";
      list.appendChild(li);
    });
    $("kt-summary").hidden = false;
    if (!guest()) $("kt-next").focus({ preventScroll: true });
    if (quiet !== true) {
      if (over) C.result(good(winner) || !g.humans.length ? "win" : "lose", $("kt-table"));
      else C.sfx(winner >= 0 && good(winner) ? "roundwin" : "roundlose");
    }
    g.over = over;
  }

  /* Arranging -------------------------------------------------------------------- */

  // Where a card is on screen now, to glide it to its new place after a redraw.
  function rectOf(card) {
    var el = Array.prototype.find.call(document.querySelectorAll("#kitty .card"), function (e) { return e.getAttribute("aria-label") === C.longName(card); });
    return el ? el.getBoundingClientRect() : null;
  }
  function glideTo(card, from) {
    if (!from || !window.Sfx || !window.Sfx.slide) return;
    var el = Array.prototype.find.call(document.querySelectorAll("#kitty .card"), function (e) { return e.getAttribute("aria-label") === C.longName(card); });
    if (el) window.Sfx.slide(el, from, 260);
  }

  function place(card) {
    var w = g.work, from = rectOf(card);
    var slot = w.slots[w.active].length < 3 ? w.active : w.slots.findIndex(function (s) { return s.length < 3; });
    if (slot < 0) return;
    w.loose = w.loose.filter(function (c) { return c !== card; });
    w.slots[slot].push(card);
    if (w.slots[slot].length === 3) {
      var next = w.slots.findIndex(function (s) { return s.length < 3; });
      if (next >= 0) w.active = next;
    }
    C.sfx("place");
    render();
    glideTo(card, from);
  }

  function unplace(slot, card) {
    var w = g.work, from = rectOf(card);
    w.slots[slot] = w.slots[slot].filter(function (c) { return c !== card; });
    w.loose.push(card);
    w.loose.sort(function (a, b) { return C.SUITS.indexOf(a.s) - C.SUITS.indexOf(b.s) || b.r - a.r; });
    w.active = slot;
    C.sfx("pick");
    render();
    glideTo(card, from);
  }

  // A card dragged from `list` onto a hand slot or back to the loose cards.
  function moveCard(list, from, target) {
    var w = g.work, card = list[from], to = target.dataset.drop;
    var dest = to === "hand" ? w.loose : w.slots[+to.slice(4)];
    if (!dest || dest === list) return render();
    if (dest !== w.loose && dest.length >= 3) {
      // A full hand: swap with its last card.
      var out = dest.pop();
      list.splice(from, 1, out);
    } else list.splice(from, 1);
    dest.push(card);
    if (dest !== w.loose) w.active = w.slots.indexOf(dest);
    render();
  }

  function best() {
    var gs = arrange(g.hands[g.viewer], g.n - 1, false);
    g.work = { slots: gs, loose: [], active: 0 };
    C.sfx("deal");
    render();
  }

  // byPerson: the person pressed Done (not the turn timer).
  function done(byPerson) {
    var w = g.work;
    if (w.loose.length) { C.sfx("error"); return; }
    stopTurnTimer();
    if (byPerson) { g.timeouts[g.viewer] = 0; g.note = ""; }
    g.groups[g.viewer] = w.slots.map(sortGroup);
    g.work = null;
    C.sfx("tap");
    if (net) { ringStop(); netArranged(!byPerson); return; }
    nextArranger();
  }

  /* Turn timers ------------------------------------------------------------------------
     Each person has ARRANGE_SECONDS (Normal speed) to arrange. When time runs out
     the cards left go where "Best for me" would put them and Done is pressed for
     them. Three time-outs in a row and the seat is away: it arranges at once, like
     a computer, until the person taps I'm back. Computers arrange at once, so they
     never keep the table waiting and need no safety timer. */

  var ARRANGE_SECONDS = 90, COVER_WAIT = 60000;
  var clock = null;                               // { seat, id } while a person's time runs

  function timers() { return window.Sfx && window.Sfx.timer; }
  function solo() { return g.humans.length === 1; }

  function startTurnTimer(seat) {
    clock = { seat: seat, id: g.id, turn: g.turnNo };
    runTurnTimer();
  }

  // (Re)starts the countdown for the current clock, e.g. after the page was hidden.
  function runTurnTimer() {
    if (!clock || !timers()) return;
    var my = clock;
    window.Sfx.timer.start({
      seconds: ARRANGE_SECONDS, el: g.seatNodes[my.seat], solo: solo(),
      onTimeout: function () {
        if (clock !== my || !g || g.id !== my.id || g.turnNo !== my.turn) return;
        clock = null;
        turnTimedOut(my.seat);
      }
    });
  }

  function stopTurnTimer() {
    clock = null;
    if (timers()) window.Sfx.timer.stop();
  }

  function turnTimedOut(seat) {
    if (g.phase !== "arrange" || !g.work || g.viewer !== seat) return;
    g.timeouts[seat]++;
    g.note = "Time up: cards arranged for " + g.names[seat] + ".";
    g.work = { slots: complete(g.hands[seat], g.work.slots, g.n - 1), loose: [], active: 0 };
    if (g.timeouts[seat] >= 3) goAway(seat);
    done(false);
  }

  // Pass and play: a cover left up for over a minute counts as one time-out.
  function watchCover(seat) {
    if (!timers() || !window.Sfx.timer.seconds(ARRANGE_SECONDS, solo())) return;
    var turn = g.turnNo;
    later(function () {
      if (g.turnNo !== turn || !g.covered || g.viewer !== seat) return;
      var cover = document.querySelector("#kt-game .pass");
      if (cover) cover.remove();
      g.covered = false;
      turnTimedOut(seat);
    }, COVER_WAIT);
  }

  function goAway(seat) {
    if (g.away[seat] || !timers()) return;
    g.away[seat] = true;
    var id = g.id;
    g.awayBars[seat] = window.Sfx.timer.away($("kt-game"), g.names[seat], function () {
      if (!g || g.id !== id) return;
      g.away[seat] = false;
      g.timeouts[seat] = 0;
      g.awayBars[seat] = null;
      stackAwayBars();
      if (net && net.host) sendReady();
      render();
    });
    stackAwayBars();
  }

  // Several people away: their bars sit one above another.
  function stackAwayBars() {
    Array.prototype.forEach.call($("kt-game").querySelectorAll(".fx-away"), function (b, k) {
      b.style.bottom = (16 + k * 58) + "px";
    });
  }

  function clearAway() {
    if (!g || !g.awayBars) return;
    g.awayBars.forEach(function (remove) { if (remove) remove(); });
    g.awayBars = [];
  }

  document.addEventListener("visibilitychange", function () {
    if (!clock || !timers()) return;
    if (document.hidden) window.Sfx.timer.stop();
    else runTurnTimer();                          // a fresh turn time on return
  });

  /* Drawing ------------------------------------------------------------------------ */

  function cards(list, cls, onClick) {
    var row = document.createElement("div");
    row.className = cls;
    list.forEach(function (c) {
      var el = C.cardEl(c, onClick ? "button" : null);
      if (onClick) el.addEventListener("click", function () { onClick(c); });
      row.appendChild(el);
    });
    return row;
  }

  function render() {
    var n = g.n, arranging = g.phase === "arrange" && g.work;
    $("kt-round").textContent = "Round " + g.round + (g.carry ? " · worth " + (1 + g.carry) : "");

    // Seats.
    var box = $("kt-table-seats"), table = $("kt-table"), small = C.narrow(table), seatEls = [];
    var showing = g.phase === "show" || g.phase === "done";
    var ring = box.querySelector(".fx-timer");    // the turn timer's ring moves to the new seat label
    box.textContent = "";
    for (var i = 0; i < n; i++) {
      var pos = C.place(i, n, g.viewer, [41, 41]), away = g.away[i] || (g.off && g.off[i]);
      var badge = g.phase === "arrange" ? (away ? "Away" : g.groups[i] ? "ready" : human(i) ? "arranging…" : "") :
        g.points[i] + (g.points[i] === 1 ? " pt" : " pts") + (g.wins && g.wins[i] ? " · " + "★".repeat(g.wins[i]) : "") + (away ? " · Away" : "");
      var seat = C.seatEl(g.names[i] + (net && i === g.viewer ? " (you)" : ""), g.types[i], i, badge);
      g.seatNodes[i] = seat;
      if (pos.k === 0) seat.className += " ct-seat--me";
      if ((g.phase === "arrange" && g.viewer === i && arranging) || (g.phase === "show" && g.showWinners[g.show] === i)) seat.className += " is-turn";
      C.seatAt(seat, pos);
      box.appendChild(seat);
      seatEls[i] = Math.abs(pos.x - 50) > 25 ? seat : null;   // left and right players
    }
    var ringSeat = clock ? clock.seat : net && net.ring ? g.viewer : -1;
    if (ring && ringSeat >= 0 && g.seatNodes[ringSeat]) g.seatNodes[ringSeat].appendChild(ring);

    // The centre: show cards round the table, or the three slots while arranging.
    var mid = $("kt-mid");
    mid.textContent = "";
    mid.className = "kt-mid" + (arranging && !g.covered ? " is-arranging" : "");
    $("kt-table").classList.toggle("is-arranging", !!(arranging && !g.covered));
    if (g.phase === "show" || g.phase === "done") {
      var k = g.show, decided = g.showWinners.length > k, win = decided ? g.showWinners[k] : null;
      mid.classList.toggle("is-decided", decided && win !== null);
      for (var j = 0; j < n; j++) {
        var hp = C.place(j, n, g.viewer, n > 4 ? [27, 24] : [25, 23]);
        var spot = document.createElement("div");
        spot.className = "kt-spot" + (win === j ? " is-winner" : "") + (g.fresh && g.fresh.indexOf(j) >= 0 ? " is-new" : "");
        spot.style.left = hp.x + "%";
        spot.style.top = hp.y + "%";
        var grp = g.groups[j][k];
        if (g.phase === "done" || g.order.indexOf(j) < g.revealed) {
          spot.appendChild(cards(grp, "kt-fan"));
          var tag = document.createElement("span");
          tag.className = "kt-tag";
          tag.textContent = NAMES[category(grp)];
          spot.appendChild(tag);
          if (win === j) {
            var crown = document.createElement("span");
            crown.className = "kt-crown";
            crown.setAttribute("aria-hidden", "true");
            crown.textContent = "👑";
            spot.appendChild(crown);
          }
        } else {
          var backs = document.createElement("div");
          backs.className = "kt-fan";
          for (var b = 0; b < 3; b++) backs.appendChild(C.backEl());
          spot.appendChild(backs);
        }
        mid.appendChild(spot);
        if (small && seatEls[j]) C.under(table, seatEls[j], spot);
      }
      g.fresh = null;                             // each hand turns over once
      var label = document.createElement("p");
      if (decided && g.phase === "show") {
        label.className = "kt-banner" + (win === null ? " is-tie" : "");
        label.textContent = showText(k);
      } else {
        label.className = "kt-show-label";
        label.textContent = "Show " + (k + 1) + " of 3";
      }
      mid.appendChild(label);
      if (decided && g.phase === "show") placeBanner(table, label);
    } else if (arranging && !g.covered) {
      var w = g.work;
      w.slots.forEach(function (slot, s) {
        var z = document.createElement("div");
        z.className = "kt-slot" + (w.active === s ? " is-active" : "") + (slot.length === 3 ? " is-full" : "");
        z.setAttribute("role", "button");
        z.tabIndex = 0;
        z.setAttribute("aria-label", "Hand " + (s + 1) + (slot.length ? ": " + slot.map(C.longName).join(", ") : ", empty") + ". Tap to fill this hand next.");
        var head = document.createElement("p");
        head.className = "kt-slot__head";
        head.innerHTML = "<b></b><span></span>";
        head.firstChild.textContent = "Hand " + (s + 1);
        head.lastChild.textContent = slot.length === 3 ? NAMES[category(slot)] : slot.length + " of 3";
        z.appendChild(head);
        var row = cards(slot, "kt-fan kt-fan--slot", function (c) { unplace(s, c); });
        z.dataset.drop = "slot" + s;
        (function (s) {
          C.dragSort(row, {
            onMove: function (from, to) { C.move(w.slots[s], from, to); render(); },
            onDrop: function (from, target) { moveCard(w.slots[s], from, target); }
          });
        })(s);
        for (var e = slot.length; e < 3; e++) {
          var ghost = document.createElement("span");
          ghost.className = "card card--empty";
          row.appendChild(ghost);
        }
        z.appendChild(row);
        z.addEventListener("click", function (ev) { if (ev.target.closest("button.card")) return; w.active = s; C.sfx("tap"); render(); });
        z.addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); w.active = s; render(); } });
        mid.appendChild(z);
      });
    }

    // Your cards while arranging, and the buttons.
    var hand = $("kt-hand");
    var glide = window.Sfx && window.Sfx.flip ? window.Sfx.flip(hand) : function () {};
    hand.textContent = "";
    var tools = $("kt-tools");
    tools.hidden = !(arranging && !g.covered);
    if (arranging && !g.covered) {
      g.work.loose.forEach(function (c) {
        var el = C.cardEl(c, "button");
        el.classList.add("is-legal");
        el.addEventListener("click", function () { place(c); });
        hand.appendChild(el);
      });
      C.fit(hand);
      glide();
      hand.dataset.drop = "hand";
      C.dragSort(hand, {
        onMove: function (from, to) { C.move(g.work.loose, from, to); render(); },
        onDrop: function (from, target) { moveCard(g.work.loose, from, target); }
      });
      var full = !g.work.loose.length;
      $("kt-done").disabled = !full;
      $("kt-chance").textContent = full ? "Win chance about " + Math.round(chance(g.work.slots, n - 1) * 100) + "%" : "";
      if (full) {
        var order = g.work.slots.map(score);
        $("kt-chance").textContent += order[0] < order[1] || order[1] < order[2] ? ". Tip: most players lead with their strongest hand." : "";
      }
    }

    // Status.
    var msg = "";
    if (g.phase === "arrange" && net) {
      var waiting = g.names.filter(function (_, i) { return !g.groups[i]; });
      msg = arranging ? "Tap cards to make three hands of three." + (waiting.length === 1 ? " Everyone else is ready." : "") :
        waiting.length ? "Waiting for " + waiting.join(", ") + "…" : "Everyone is ready.";
    } else if (g.phase === "arrange") {
      var ready = g.names.filter(function (_, i) { return g.groups[i] && i !== g.viewer; });
      msg = arranging && !g.covered ? g.names[g.viewer] + ": tap cards to make three hands of three." +
        (ready.length === g.n - 1 ? " Everyone else is ready." : "") : "Waiting for " + g.names[g.viewer] + "…";
    }
    else if (g.phase === "show") {
      msg = g.showWinners.length > g.show ? showText(g.show) + "." : "Show " + (g.show + 1) + ": turning the cards…";
    } else if (g.phase === "done") msg = "Round over.";
    $("kt-status").textContent = (g.note ? g.note + " " : "") + msg;
    $("kt-new").textContent = net ? "Leave room" : "New game";

    tracker();
    results();
  }

  // The three shows under the table: who won each, with what.
  function tracker() {
    var box = $("kt-shows"), on = g.phase === "show" || g.phase === "done";
    box.hidden = !on;
    if (!on) return;
    var list = $("kt-track");
    list.textContent = "";
    var played = g.phase === "done" ? g.showWinners.length : g.show + 1;
    for (var k = 0; k < 3; k++) {
      var li = document.createElement("li"), w = g.showWinners[k], known = g.showWinners.length > k;
      li.className = (g.phase === "show" && k === g.show ? "is-now" : "") + (known && w !== null && human(w) ? " is-person" : "");
      var text = document.createElement("span");
      text.className = "kt-track__text";
      text.innerHTML = "<b></b><span></span>";
      if (known && w !== null) {
        li.appendChild(C.avatar(g.types[w], w));
        text.firstChild.innerHTML = '<span class="kt-track__show"></span>';
        text.firstChild.firstChild.textContent = "Show " + (k + 1) + " · ";
        text.firstChild.appendChild(document.createTextNode(NAMES[category(g.groups[w][k])]));
        text.lastChild.textContent = g.names[w];
      } else {
        var num = document.createElement("span");
        num.className = "kt-track__n";
        num.textContent = String(k + 1);
        li.appendChild(num);
        text.firstChild.textContent = "Show " + (k + 1);
        text.lastChild.textContent = known ? "Tie" : k < played ? "Turning…" : g.phase === "done" ? "Not needed" : "Waiting";
      }
      li.title = text.firstChild.textContent + ": " + text.lastChild.textContent;
      li.appendChild(text);
      list.appendChild(li);
    }
    var nav = $("kt-shows-nav");
    nav.hidden = g.phase !== "show" || guest();
    var last = g.decided && (g.show === 2 || g.wins.some(function (x) { return x >= 2; }));
    $("kt-nextshow").textContent = !g.decided ? "Show all" : last ? "See result" : "Next show";
    var auto = autoOn();
    $("kt-auto").setAttribute("aria-pressed", auto ? "true" : "false");
  }

  // Puts the banner at the free height nearest the middle of the table, clear of
  // the hands and seat labels (side players sit at mid height on narrow tables).
  function placeBanner(table, banner) {
    var t = table.getBoundingClientRect(), w = banner.offsetWidth, h = banner.offsetHeight;
    if (!t.height || !w) return;
    var left = t.left + (t.width - w) / 2, mid = t.top + t.height / 2, best = null, gap = 6;
    var boxes = Array.prototype.map.call(table.querySelectorAll(".kt-spot, .ct-seat"), function (e) { return e.getBoundingClientRect(); })
      .filter(function (r) { return r.width && r.right > left - gap && r.left < left + w + gap; });
    for (var y = t.top + h / 2 + 4; y <= t.bottom - h / 2 - 4; y += 3) {
      var top = y - h / 2 - gap, bottom = y + h / 2 + gap;
      var clash = boxes.some(function (r) { return r.bottom > top && r.top < bottom; });
      if (!clash && (best === null || Math.abs(y - mid) < Math.abs(best - mid))) best = y;
    }
    if (best !== null) banner.style.top = ((best - t.top) / t.height * 100).toFixed(2) + "%";
  }

  function article(name) { return (/^[AEIOU]/.test(name) ? "an " : "a ") + name.toLowerCase(); }

  function results() {
    var head = $("kt-score-head"), body = $("kt-scores"), foot = $("kt-score-total");
    head.innerHTML = "<th>Round</th>";
    foot.innerHTML = "<th>Points</th>";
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
      th.textContent = "Round " + (r + 1) + (h.winner < 0 ? " (kitty)" : "");
      tr.appendChild(th);
      g.names.forEach(function (_, i) {
        var td = document.createElement("td");
        var shows = h.shows.filter(function (w) { return w === i; }).length;
        td.className = "num " + (h.winner === i ? "is-good" : "");
        td.innerHTML = "<b></b><small></small>";
        td.firstChild.textContent = h.winner === i ? "+" + h.pts : "·";
        td.lastChild.textContent = shows ? "★".repeat(shows) : h.cats[i].map(function (c) { return NAMES[c].split(" ")[0]; }).join(", ");
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    if (!g.history.length) body.innerHTML = '<tr><td colspan="6" class="ct-empty">Each round appears here, with who won the shows.</td></tr>';
    var sc = body.closest(".ct-scroll");
    sc.scrollTop = sc.scrollHeight;
  }

  /* --- Online ----------------------------------------------------------------------
     Players on their own phones share a room (js/online.js). The host's browser deals,
     plays the computers, keeps everyone's 90-second arranging time and works out each
     round; the others only send their finished arrangement.

     Host to one player:  {t:"state", gn, r, map, ty, pts, carry, hist, aw, of, rd, ph,
                           cards (that player's 9 only), left, mine, rev, show, dec, fresh}
                           (a new deal, or the whole game after a reload or a sync request)
     Host to everyone:    {t:"ready", r, rd, aw, of}  who is ready, away or offline
                          {t:"reveal", r, rev}        everyone's hands (only the shows
                                                      played), the winners and the scores
                          {t:"go", r, k, d}           go on to show k (-1: the result);
                                                      d: turn show k over now
     A player to host:    {t:"arranged", r, gs, auto} {t:"back"} {t:"sync"}

     Cards travel as "S14" (suit and rank). Flags (rd, aw, of) are strings like "0110"
     in seat order. map: the room seat of each player at the table. */

  var GRACE = 3000, OFF_GRACE = 10000;
  var lobbyUi = null, picker = null, lobbyTable = 4;

  function code(c) { return c.s + c.r; }
  function codes(list) { return list.map(code); }
  function bits(list) { return list.map(function (x) { return x ? "1" : "0"; }).join(""); }
  function flags(s, n) {
    var out = [];
    for (var i = 0; i < n; i++) out.push(typeof s === "string" && s.charAt(i) === "1");
    return out;
  }
  function decode(s) {
    var m = /^([SHCD])(\d{1,2})$/.exec(String(s));
    var r = m ? +m[2] : 0;
    return r >= 2 && r <= 14 ? { s: m[1], r: r } : null;
  }
  function bySuit(a, b) { return C.SUITS.indexOf(a.s) - C.SUITS.indexOf(b.s) || b.r - a.r; }
  // Three groups of card codes back to cards from `hand` (each card once), or null.
  function groupsFrom(gs, hand) {
    if (!Array.isArray(gs) || gs.length !== 3) return null;
    var used = [], out = [];
    for (var k = 0; k < 3; k++) {
      if (!Array.isArray(gs[k]) || gs[k].length !== 3) return null;
      var grp = [];
      for (var j = 0; j < 3; j++) {
        var c = hand.find(function (x) { return code(x) === String(gs[k][j]); });
        if (!c || used.indexOf(c) >= 0) return null;
        used.push(c);
        grp.push(c);
      }
      out.push(grp);
    }
    return out;
  }

  function seatOnline(seat) {
    var s = net && net.room.seats.find(function (x) { return x.seat === seat && x.type === "human"; });
    return !!(s && s.online && !s.left);
  }

  function clearNetTimers() {
    if (!net) return;
    net.timers.forEach(clearTimeout);
    net.timers = [];
  }

  /* The arranging time online: a ring round your own seat that counts down to the
     host's deadline. It is drawn here (not with Sfx.timer) so each device's own
     timer setting cannot stretch the host's time. */
  function ringStart(ms) {
    ringStop();
    if (!net || !(ms > 0)) return;
    var total = Math.max(ms, net.secs * 1000), r = { end: Date.now() + ms, total: total, warned: false };
    var el = document.createElement("span");
    el.className = "fx-timer";
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = '<svg viewBox="0 0 36 36"><circle class="fx-timer__track" cx="18" cy="18" r="16"/>' +
      '<circle class="fx-timer__bar" cx="18" cy="18" r="16" pathLength="100"/></svg><b class="fx-timer__n"></b>';
    r.el = el;
    net.ring = r;
    var seat = g.seatNodes[g.viewer];
    if (seat) seat.appendChild(el);
    function draw() {
      var left = Math.max(0, r.end - Date.now()), frac = left / r.total;
      el.querySelector(".fx-timer__bar").style.strokeDashoffset = String(100 - frac * 100);
      el.querySelector(".fx-timer__n").textContent = Math.ceil(left / 1000);
      el.classList.toggle("is-low", frac <= 0.25);
      el.classList.toggle("is-out", frac <= 0.1);
      if (frac <= 0.25 && !r.warned) { r.warned = true; C.sfx("hurry"); }
    }
    draw();
    r.tick = setInterval(draw, 250);
    r.to = setTimeout(function () {
      if (!net || net.ring !== r) return;
      ringStop();
      if (window.Sfx && window.Sfx.endTurn) window.Sfx.endTurn();
      C.sfx("timeout");
      localTimeout();
    }, ms);
  }
  function ringStop() {
    if (!net || !net.ring) return;
    clearInterval(net.ring.tick);
    clearTimeout(net.ring.to);
    net.ring.el.remove();
    net.ring = null;
  }

  // My time ran out: the cards left go where "Best for me" would put them.
  function localTimeout() {
    if (!g || g.phase !== "arrange" || !g.work) return;
    var me = g.viewer;
    g.note = "Time up: your cards were arranged for you.";
    g.work = { slots: complete(g.hands[me], g.work.slots, g.n - 1), loose: [], active: 0 };
    if (net.host) {
      g.timeouts[me]++;
      if (g.timeouts[me] >= 3) goAway(me);
    }
    done(false);
  }

  function nudge() { if (window.Sfx && window.Sfx.turn) window.Sfx.turn({ el: $("kt-done") }); }

  /* Host ------------------------------------------------------------------------------ */

  // A new round: each person gets only their own cards; everyone arranges at once.
  function onlineDeal() {
    clearNetTimers();
    ringStop();
    var me = g.viewer;
    g.turnNo++;
    g.deadline = net.secs ? Date.now() + net.secs * 1000 : 0;
    g.work = g.groups[me] ? null : { slots: [[], [], []], loose: g.hands[me].slice(), active: 0 };
    for (var i = 0; i < g.n; i++) if (i !== me && human(i)) net.room.send(stateFor(i, true), net.map[i]);
    if (g.deadline) net.timers.push(setTimeout(hostDeadline, net.secs * 1000 + GRACE));
    render();
    if (g.work) { nudge(); if (g.deadline) ringStart(net.secs * 1000); }
    if (g.groups.every(Boolean)) startShows();
  }

  function stateFor(i, fresh) {
    var d = { t: "state", gn: net.gn, r: g.round, map: net.map,
      ty: g.types.map(function (t) { return t === "human" ? "h" : "c"; }).join(""),
      pts: g.points, carry: g.carry, hist: g.history, aw: bits(g.away), of: bits(g.off), rd: bits(g.groups),
      ph: g.phase, cards: codes(g.hands[i]) };
    if (g.phase === "arrange") {
      if (g.deadline) d.left = Math.max(0, g.deadline - Date.now());
      if (g.groups[i]) d.mine = g.groups[i].map(codes);
    } else {
      d.rev = revOut();
      d.show = g.show;
      d.dec = g.decided ? 1 : 0;
    }
    if (fresh) d.fresh = 1;
    return d;
  }

  // The round for the others: only the hands of the shows that are played.
  function revOut() {
    var R = g.rev, played = R.w.length;
    return { w: R.w, win: R.win, p: R.p, pts: R.pts, carry: R.carry, over: R.over ? 1 : 0, h: R.h,
      gs: g.groups.map(function (gs) { return gs.slice(0, played).map(codes); }) };
  }

  function sendReady() {
    if (!net || !net.host || !g) return;
    net.room.send({ t: "ready", r: g.round, rd: bits(g.groups), aw: bits(g.away), of: bits(g.off) });
  }

  // Someone finished: the shows start when everyone has.
  function afterArranged() {
    if (g.phase !== "arrange") return;
    if (g.groups.every(Boolean)) { startShows(); return; }
    sendReady();
    render();
  }

  function netArranged(auto) {
    if (net.host) { afterArranged(); return; }
    var mine = g.groups[g.viewer];
    g.sent = { r: g.round, gs: mine.map(codes), auto: auto };
    net.room.send({ t: "arranged", r: g.round, gs: g.sent.gs, auto: auto ? 1 : 0 }, "host");
    render();
  }

  function gotArranged(i, d) {
    if (g.phase !== "arrange" || +d.r !== g.round) {
      if (+d.r !== g.round) net.room.send(stateFor(i), net.map[i]);
      return;
    }
    if (g.groups[i]) return;                       // already done for them (time ran out)
    var gs = groupsFrom(d.gs, g.hands[i]);
    if (!gs) { net.room.send(stateFor(i), net.map[i]); return; }
    g.groups[i] = gs.map(sortGroup);
    if (d.auto) { g.timeouts[i]++; if (g.timeouts[i] >= 3) g.away[i] = true; }
    else g.timeouts[i] = 0;
    C.sfx("tap");
    afterArranged();
  }

  // Time is up for everyone (with a little grace for messages on the way): the
  // host arranges for anyone whose cards have not arrived.
  function hostDeadline() {
    if (!g || g.phase !== "arrange") return;
    if (g.work) localTimeout();
    if (g.phase !== "arrange") return;
    var changed = false;
    for (var i = 0; i < g.n; i++) {
      if (g.groups[i] || i === g.viewer) continue;
      g.groups[i] = complete(g.hands[i], [[], [], []], g.n - 1);
      g.timeouts[i]++;
      if (g.timeouts[i] >= 3) g.away[i] = true;
      changed = true;
    }
    if (changed) afterArranged();
  }

  // Players who lose the connection are away: the computer arranges for them
  // (after a short wait, in case it was only a reload) until they come back.
  function hostSeats() {
    if (!g || !net || !net.host) return;
    var changed = false;
    for (var i = 0; i < g.n; i++) {
      if (i === g.viewer || !human(i)) continue;
      var seat = net.map[i], s = net.room.seats.find(function (x) { return x.seat === seat; });
      var off = !seatOnline(seat);
      if (off === !!g.off[i]) continue;
      g.off[i] = off;
      changed = true;
      C.sfx(off ? "leave" : "join");
      if (off && g.phase === "arrange" && !g.groups[i]) (function (i, round, id) {
        net.timers.push(setTimeout(function () {
          if (!g || g.id !== id || g.round !== round || g.phase !== "arrange" || !g.off[i] || g.groups[i]) return;
          g.groups[i] = complete(g.hands[i], [[], [], []], g.n - 1);
          afterArranged();
        }, s && s.left ? 0 : OFF_GRACE));
      })(i, g.round, g.id);
    }
    if (changed) { sendReady(); render(); }
  }

  /* Other players ------------------------------------------------------------------- */

  function askSync(now) {
    if (!net || net.host) return;
    if (!now && Date.now() - net.asked < 4000) return;
    net.asked = Date.now();
    net.room.send({ t: "sync" }, "host");
  }

  function guestGame(d, me) {
    var types = d.ty.split("").map(function (c) { return c === "h" ? "human" : "cpu"; });
    stopTurnTimer();
    clearAway();
    ringStop();
    var humans = [];
    types.forEach(function (t, i) { if (t === "human") humans.push(i); });
    g = { id: Math.random(), gn: d.gn, types: types, n: types.length, names: C.names(types), humans: humans,
      points: types.map(function () { return 0; }), history: [], carry: 0, round: 0, viewer: me,
      turnNo: 0, seatNodes: [], note: "", timeouts: types.map(function () { return 0; }),
      away: types.map(function () { return false; }), awayBars: [], hands: [], groups: [], phase: "wait",
      showWinners: [], wins: types.map(function () { return 0; }), show: -1 };
    g.off = falses();
    net.map = d.map.slice();
    showGame();
  }

  function takeRev(rev) {
    var w = Array.isArray(rev.w) ? rev.w.slice(0, 3).map(function (x) { return x === null || x === undefined ? null : +x; }) : [];
    if (!w.length || !Array.isArray(rev.gs) || rev.gs.length !== g.n || !Array.isArray(rev.pts)) return false;
    var groups = rev.gs.map(function (gs) {
      return (Array.isArray(gs) ? gs : []).slice(0, w.length).map(function (grp) { return (Array.isArray(grp) ? grp : []).map(decode).filter(Boolean); });
    });
    if (groups.some(function (gs) { return gs.length !== w.length || gs.some(function (grp) { return grp.length !== 3; }); })) return false;
    g.groups = groups;
    g.rev = { w: w, win: +rev.win, p: +rev.p || 1, pts: rev.pts.map(Number), carry: +rev.carry || 0, over: !!rev.over, h: rev.h };
    return true;
  }

  function applyState(d) {
    if (!Array.isArray(d.map) || typeof d.ty !== "string" || d.ty.length !== d.map.length || d.map.length < 2 || d.map.length > 5) return;
    var me = d.map.indexOf(net.room.seat);
    if (me < 0) return;
    if (!g || g.gn !== d.gn) guestGame(d, me);
    var hand = (Array.isArray(d.cards) ? d.cards : []).map(decode).filter(Boolean).sort(bySuit);
    if (hand.length !== 9) return;
    if (Array.isArray(d.pts) && d.pts.length === g.n) g.points = d.pts.map(Number);
    g.carry = +d.carry || 0;
    if (Array.isArray(d.hist)) g.history = d.hist;
    g.away = flags(d.aw, g.n);
    g.off = flags(d.of, g.n);
    var ready = flags(d.rd, g.n);
    if (d.ph === "arrange") {
      var same = g.round === +d.r && g.phase === "arrange" && g.hands[me] && codes(g.hands[me]).join() === codes(hand).join();
      if (!same) {
        g.id = Math.random();
        ringStop();
        g.round = +d.r;
        g.hands = [];
        g.hands[me] = hand;
        g.groups = ready.map(function (b) { return b ? true : null; });
        g.rev = null; g.show = -1; g.showWinners = []; g.wins = g.types.map(function () { return 0; });
        g.phase = "arrange"; g.note = ""; g.sent = null; g.resume = false;
        $("kt-summary").hidden = true;
        if (ready[me]) g.groups[me] = (d.mine && groupsFrom(d.mine, hand)) || true;
        g.work = g.groups[me] ? null : { slots: [[], [], []], loose: hand.slice(), active: 0 };
        if (d.fresh) { C.sfx("shuffle"); later(function () { C.sfx("deal"); }, 520); }
        render();
        if (g.work) { nudge(); if (d.left) ringStart(+d.left); }
      } else {
        for (var i = 0; i < g.n; i++) if (i !== me) g.groups[i] = ready[i] ? (g.groups[i] || true) : null;
        if (!ready[me] && g.groups[me] && g.sent && g.sent.r === g.round) {
          net.room.send({ t: "arranged", r: g.round, gs: g.sent.gs, auto: g.sent.auto ? 1 : 0 }, "host");
        } else if (ready[me] && g.work) { g.work = null; g.groups[me] = true; ringStop(); }
        render();
        if (g.work && d.left && !net.ring) ringStart(+d.left);
      }
    } else if ((d.ph === "show" || d.ph === "done") && d.rev) {
      g.id = Math.random();
      ringStop();
      g.round = +d.r;
      g.hands = [];
      g.hands[me] = hand;
      if (!takeRev(d.rev)) return;
      g.work = null;
      g.resume = false;
      $("kt-summary").hidden = true;
      var last = g.rev.w.length - 1, k = Math.max(0, Math.min(last, +d.show || 0));
      g.order = [];
      for (var j = 0; j < g.n; j++) g.order.push((g.viewer + j) % g.n);
      g.step = (g.step || 0) + 1;
      if (d.ph === "done") {
        g.show = last;
        g.showWinners = g.rev.w.slice();
        g.revealed = g.n;
        g.decided = true;
        endRound(true);
      } else {
        g.phase = "show";
        g.show = k;
        g.showWinners = g.rev.w.slice(0, k);
        g.wins = g.types.map(function (_, i) { return g.showWinners.filter(function (x) { return x === i; }).length; });
        beginShow();
        if (d.dec) decide();
      }
    }
    syncAwayBar();
  }

  function applyReady(d) {
    var ready = flags(d.rd, g.n), aw = flags(d.aw, g.n), of = flags(d.of, g.n), me = g.viewer, more = false;
    for (var i = 0; i < g.n; i++) {
      if (i === me) continue;
      if (of[i] !== !!g.off[i]) C.sfx(of[i] ? "leave" : "join");
      if (g.phase === "arrange") {
        if (ready[i] && !g.groups[i]) more = true;
        g.groups[i] = ready[i] ? (g.groups[i] || true) : null;
      }
    }
    if (g.phase === "arrange" && ready[me] && !g.groups[me]) {
      // The host arranged for me (away, or my time ran out while I was offline).
      g.groups[me] = true;
      g.work = null;
      ringStop();
    }
    g.away = aw;
    g.off = of;
    if (more) C.sfx("tap");
    render();
    syncAwayBar();
  }

  function applyReveal(d) {
    if (g.phase !== "arrange") return;
    if (!d.rev || !takeRev(d.rev)) { askSync(true); return; }
    if (g.work) g.note = "Time up: your cards were arranged for you.";
    startShows();
  }

  // The host moved on: catch up to show k (-1: the result), turning it over if d.
  function goTo(k, d) {
    if (g.phase === "arrange") { askSync(); return; }
    if (g.phase !== "show") return;
    var target = k === -1 ? 3 : +k;
    for (var guard = 0; guard < 4 && g.phase === "show" && g.show < target; guard++) {
      if (!g.decided) decide();
      nextShow(true);
    }
    if (g.phase === "show" && d && g.show === target && !g.decided) decide();
  }

  // Away after three time-outs in a row: "I'm back" tells the host.
  function syncAwayBar() {
    if (!guest() || !g) return;
    var on = !!g.away[g.viewer];
    if (on && !net.bar && window.Sfx && window.Sfx.timer) {
      net.bar = window.Sfx.timer.away($("kt-game"), g.names[g.viewer] + " (you)", function () {
        if (!net) return;
        net.bar = null;
        g.away[g.viewer] = false;
        net.room.send({ t: "back" }, "host");
        render();
      });
    } else if (!on && net.bar) { net.bar(); net.bar = null; }
  }

  function onMsg(d, from) {
    if (!net || !d || typeof d !== "object") return;
    if (net.host) {
      if (!g) return;
      var i = net.map.indexOf(from);
      if (i < 0 || !human(i)) return;
      if (d.t === "arranged") gotArranged(i, d);
      else if (d.t === "sync") net.room.send(stateFor(i), from);
      else if (d.t === "back") { g.away[i] = false; g.off[i] = !seatOnline(from); g.timeouts[i] = 0; sendReady(); render(); }
      return;
    }
    if (from !== net.room.hostSeat) return;
    if (d.t === "state") { applyState(d); return; }
    if (!g || g.phase === "wait" || +d.r !== g.round) { askSync(); return; }
    if (d.t === "ready") applyReady(d);
    else if (d.t === "reveal") applyReveal(d);
    else if (d.t === "go") goTo(d.k, d.d);
  }

  /* Rooms ----------------------------------------------------------------------------- */

  function setMode(m) {
    mode = m;
    var on = m === "online";
    $("kt-setup").hidden = on;
    $("kt-online").hidden = !on;
    if (on) { enterLobby(); return; }
    if (lobbyUi && lobbyUi.room()) lobbyUi.leave();
    makeSeats(m);
  }

  function enterLobby(roomCode) {
    if (!window.Online) return;
    if (!lobbyUi) {
      lobbyUi = window.Online.lobby($("kt-online"), {
        game: "kitty", title: "Kitty", minPlayers: 2, maxPlayers: 5, allowCpuFill: true, code: roomCode,
        options: lobbyOptions,
        onStart: startOnline,
        onLeave: function () { $("kt-online").removeAttribute("data-size"); },
        onOffline: function () { if (picker) picker.set("cpu"); setMode("cpu"); },
        onComputer: function () { if (picker) picker.set("cpu"); setMode("cpu"); newGame(); }
      });
    } else lobbyUi.show();
  }

  // The host's settings in the waiting room: how many seats (computers fill the
  // empty ones when that box is ticked) and the arranging time.
  function lobbyOptions(box) {
    var fill = box.parentNode && box.parentNode.querySelector(".ol-cpu input");
    var cpuFill = !fill || fill.checked;
    box.innerHTML = '<div class="field kt-o-size"' + (cpuFill ? "" : " hidden") + '><label for="kt-o-size">Players at the table</label>' +
      '<select id="kt-o-size"><option value="2">2</option><option value="3">3</option><option value="4">4</option><option value="5">5</option></select></div>' +
      '<div class="kt-o-speed"></div>';
    var sel = box.querySelector("select"), wrap = $("kt-online");
    sel.value = String(lobbyTable);
    function mark() { if (cpuFill) wrap.setAttribute("data-size", String(lobbyTable)); else wrap.removeAttribute("data-size"); }
    sel.addEventListener("change", function () { lobbyTable = +sel.value; mark(); });
    mark();
    if (timers()) window.Sfx.timer.picker(box.querySelector(".kt-o-speed"));
    return function () {
      return { secs: timers() ? window.Sfx.timer.seconds(ARRANGE_SECONDS, false) : ARRANGE_SECONDS, size: cpuFill ? lobbyTable : 5 };
    };
  }

  function startOnline(room, config, resumed) {
    endNet();
    config = config || {};
    var secs = config.secs === undefined ? ARRANGE_SECONDS : +config.secs;
    if (!(secs >= 0 && secs <= 600)) secs = ARRANGE_SECONDS;
    net = { room: room, host: room.isHost, secs: Math.round(secs), timers: [], gn: 0, map: [], ring: null, bar: null, asked: 0 };
    if (!room._kitty) {
      room._kitty = true;
      room.on("msg", function (d, from) { if (net && net.room === room) onMsg(d, from); });
      room.on("seats", function () { if (net && net.room === room) hostSeats(); });
      room.on("reconnected", function () {
        if (!net || net.room !== room) return;
        if (net.host && g) { for (var i = 0; i < g.n; i++) if (i !== g.viewer && human(i)) room.send(stateFor(i), net.map[i]); }
        else askSync(true);
      });
      room.on("closed", function (info) { if (net && net.room === room) roomClosed(info); });
    }
    var chip = $("kt-chip");
    chip.textContent = "";
    chip.hidden = false;
    chip.appendChild(window.Online.chip(room));
    $("kt-online").removeAttribute("data-size");
    if (net.host) hostStart(config);
    else {
      g = null;
      waitScreen();
      if (resumed) askSync(true);
    }
  }

  // Who sits at the table: the people in the room and the computers, in seat order.
  // (A host who reloads starts a new game in the same room.)
  function hostStart(config) {
    var humans = net.room.seats.filter(function (s) { return s.type === "human" && !s.left; }).map(function (s) { return s.seat; });
    var size = Math.max(2, Math.min(5, +config.size || 5));
    var cpu = (Array.isArray(config.cpu) ? config.cpu : []).map(Number).filter(function (s) { return humans.indexOf(s) < 0; })
      .sort(function (a, b) { return a - b; }).slice(0, Math.max(0, size - humans.length));
    net.map = humans.concat(cpu).sort(function (a, b) { return a - b; }).slice(0, 5);
    net.gn = 1 + Math.floor(Math.random() * 1e6);
    newGame(net.map.map(function (s) { return humans.indexOf(s) >= 0 ? "human" : "cpu"; }));
  }

  function waitScreen() {
    showGame();
    ["kt-table-seats", "kt-mid", "kt-hand", "kt-round"].forEach(function (id) { $(id).textContent = ""; });
    $("kt-tools").hidden = $("kt-shows").hidden = $("kt-summary").hidden = $("kt-results").hidden = true;
    $("kt-status").textContent = "Waiting for Player 1 to deal…";
    $("kt-new").textContent = "Leave room";
  }

  function endNet() {
    if (!net) return;
    ringStop();
    clearNetTimers();
    if (net.bar) net.bar();
    net = null;
    $("kt-chip").hidden = true;
  }

  function showSetup() {
    stopTurnTimer();
    clearAway();
    if (g) g.id = 0;
    var cover = document.querySelector("#kt-game .pass");
    if (cover) cover.remove();
    $("kt-game").hidden = true;
    $("kt-modes").hidden = false;
    $("kt-setup").hidden = mode === "online";
    $("kt-online").hidden = mode !== "online";
    if (mode === "online" && lobbyUi) lobbyUi.show();
    $("kitty").scrollIntoView({ block: "start" });
  }

  function leaveOnline() {
    var r = net && net.room;
    endNet();
    if (lobbyUi) lobbyUi.leave(); else if (r) r.leave();
    showSetup();
  }

  // The room closed (the host left, the daily limit, …): go on here against the
  // computer with the same scores.
  function roomClosed(info) {
    endNet();
    if (info.reason === "left") return;
    C.sfx("notify");
    if (!g || g.phase === "wait") {
      g = null;
      showSetup();
      if (lobbyUi) lobbyUi.showError(info.text, info.reason);
      return;
    }
    var me = g.viewer;
    mode = "cpu";
    if (picker) picker.set("cpu");
    makeSeats("cpu");
    g.id = Math.random();
    g.types = g.types.map(function (_, i) { return i === me ? "human" : "cpu"; });
    g.names = C.names(g.types);
    g.humans = [me];
    g.away = falses();
    g.off = falses();
    g.timeouts = g.types.map(function () { return 0; });
    g.work = null;
    if (g.phase !== "done") g.phase = "closed";
    g.note = info.text;
    g.resume = true;
    render();
    $("kt-summary-title").textContent = "The room has closed";
    $("kt-summary-note").textContent = info.text + " You can go on here against the computer.";
    $("kt-summary-shows").textContent = "";
    $("kt-next").textContent = "Go on here";
    $("kt-next").disabled = false;
    $("kt-summary").hidden = false;
  }

  $("kt-start").addEventListener("click", function () { newGame(); });
  if (timers()) window.Sfx.timer.picker($("kt-speed"), function () { if (clock) runTurnTimer(); });
  $("kt-best").addEventListener("click", function () { if (g && g.work) best(); });
  $("kt-clear").addEventListener("click", function () {
    if (!g || !g.work) return;
    g.work = { slots: [[], [], []], loose: g.hands[g.viewer].slice(), active: 0 };
    C.sfx("pick");
    render();
  });
  $("kt-done").addEventListener("click", function () { if (g && g.work) done(true); });
  $("kt-next").addEventListener("click", function () {
    if (!g) return;
    if (g.resume) { g.resume = false; if (g.over) newGame(g.types); else newRound(); return; }
    if (guest()) return;
    if (g.over) { if (net) { net.gn++; newGame(g.types); } else newGame(); } else newRound();
  });
  $("kt-nextshow").addEventListener("click", function () { C.sfx("tap"); skipShow(); });
  $("kt-table").addEventListener("click", function (ev) {
    if (!g || g.phase !== "show" || ev.target.closest(".ct-panel, .pass, button")) return;
    skipShow();
  });
  $("kt-auto").addEventListener("click", function () {
    var on = !autoOn();
    try { localStorage.setItem("kt-auto", on ? "on" : "off"); } catch (e) { /* private mode */ }
    C.sfx("toggle");
    if (!g || g.phase !== "show" || guest()) return;
    g.step++;                                     // drop a pending hold; start one if Auto is now on
    if (g.decided) { if (on) showLater(nextShow, HOLD); }
    else showLater(g.revealed < g.n ? flipNext : decide, FLIP_GAP);
    tracker();
  });
  $("kt-new").addEventListener("click", function () {
    var ask = window.Sfx && window.Sfx.askThen ? window.Sfx.askThen : function (on, q, go) { if (!on || window.confirm(q)) go(); };
    if (net) {
      var q = net.host ? "Leave the room? The game ends for everyone." : "Leave the room? The computer plays for you.";
      if (window.Sfx && window.Sfx.ask) window.Sfx.ask(q, "Leave room").then(function (ok) { if (ok && net) leaveOnline(); });
      else if (window.confirm(q)) leaveOnline();
      return;
    }
    var playing = !!(g && g.id && g.round > 1 && !g.over);
    ask(playing, "Leave this game and start a new one?", showSetup);
  });

  // How to play: the computer, friends on this device, or online.
  var roomCode = window.Online ? window.Online.roomFromUrl() : "";
  if (window.Online) {
    picker = window.Online.modePicker($("kt-modes"), {
      game: "kitty",
      value: roomCode ? "online" : "cpu",
      lines: { cpu: "You against 1 to 4 computers.", local: "2 to 5 people take turns on one phone or computer.", online: "Friends join from their own phones with a room code." },
      onChoose: setMode
    });
  }
  if (roomCode) { mode = "online"; $("kt-setup").hidden = true; $("kt-online").hidden = false; enterLobby(roomCode); }
})();
