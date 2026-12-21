/* Teen Patti (तीन पत्ती): 2 to 6 players, 3 cards each, played for points only.

   Everyone puts the boot (10 points) in the pot. Players start "blind" (cards
   not looked at). On your turn you may look at your cards, then: chaal (put in
   the stake if blind, twice the stake if seen), double (twice that, and the
   stake doubles), pack (fold), side show (seen players only: compare privately
   with the previous player, who may refuse; the weaker hand packs, a tie packs
   the one who asked) or show (only when two are left; a seen player cannot ask
   a blind one; a tie loses for the one who asked). When the pot reaches the
   limit, or a player puts in their last chips, everyone still in shows.

   Hands, best first: trail (three of a kind), pure sequence (straight flush),
   sequence (run), colour (flush), pair, high card. Ace is high; in sequences
   A-K-Q is the best and A-2-3 the second best. */
(function () {
  "use strict";

  var BOOT = 10, START = 1000, LIMIT = 100 * BOOT, ROUNDS = 10;
  var NAMES = ["High card", "Pair", "Colour", "Sequence", "Pure sequence", "Trail"];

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

  /* --- One round --------------------------------------------------------------- */

  function inCount(r) { return r.inn.filter(Boolean).length; }
  function nextIn(r, i) { for (var k = 1; k <= r.n; k++) { var j = (i + k) % r.n; if (r.inn[j]) return j; } return i; }
  function prevIn(r, i) { for (var k = 1; k <= r.n; k++) { var j = (i - k + r.n) % r.n; if (r.inn[j]) return j; } return i; }

  function pay(r, i, amt) { r.chips[i] -= amt; r.put[i] += amt; r.pot += amt; }

  // Players with fewer chips than the boot sit out. The player after the dealer starts.
  function deal(chips, dealer, deck) {
    var n = chips.length, k = 0;
    var r = { n: n, chips: chips.slice(), hands: [], inn: [], seen: [], put: [], won: [], moves: [], peek: [],
      pot: 0, stake: BOOT, dealer: dealer, over: false, pending: null, result: null };
    for (var i = 0; i < n; i++) {
      var on = chips[i] >= BOOT;
      r.inn.push(on); r.seen.push(false); r.put.push(0); r.won.push(0); r.moves.push(0); r.peek.push(false);
      r.hands.push(on ? deck.slice(k, k += 3) : null);
      if (on) pay(r, i, BOOT);
    }
    r.turn = nextIn(r, dealer);
    return r;
  }

  function cost(r, i) { return r.seen[i] ? 2 * r.stake : r.stake; }

  // What player i may do now.
  function options(r, i) {
    var c = cost(r, i), ch = r.chips[i], two = inCount(r) === 2, prev = prevIn(r, i), other = two ? nextIn(r, i) : -1;
    return {
      see: !r.seen[i], cost: c,
      chaal: Math.min(c, ch), allIn: ch < c,
      dbl: ch >= 2 * c ? 2 * c : 0,
      side: !two && r.seen[i] && r.seen[prev] && ch >= c ? prev : -1,
      show: two && ch >= c && (!r.seen[i] || r.seen[other]) ? c : 0,
      other: other
    };
  }

  function finish(r, winners, reason, shown) {
    var share = Math.floor(r.pot / winners.length), extra = r.pot - share * winners.length;
    winners.forEach(function (w, k) { var a = share + (k === 0 ? extra : 0); r.won[w] += a; r.chips[w] += a; });
    r.over = true;
    r.result = { winners: winners, reason: reason, shown: shown || [], pot: r.pot };
    r.pot = 0;
  }

  // Everyone still in shows; the best hand wins (equal best hands share the pot).
  function showdown(r, reason) {
    var ins = [], best = -1;
    for (var i = 0; i < r.n; i++) if (r.inn[i]) { ins.push(i); best = Math.max(best, score(r.hands[i])); }
    var order = [];
    for (var k = 1; k <= r.n; k++) { var j = (r.turn + k - 1) % r.n; if (r.inn[j] && score(r.hands[j]) === best) order.push(j); }
    finish(r, order, reason, ins);
  }

  // Plays a move for player i: "see", "chaal", "double", "pack", "side" or "show".
  // Returns what happened, or null if the move is not allowed.
  function act(r, i, a) {
    if (r.over || r.pending || r.turn !== i || !r.inn[i]) return null;
    var o = options(r, i), ev = { a: a, who: i, blind: !r.seen[i] };
    if (a === "see") { if (!o.see) return null; r.seen[i] = true; return ev; }
    if (a === "double" && !o.dbl) return null;
    if (a === "side" && o.side < 0) return null;
    if (a === "show" && !o.show) return null;
    if (["pack", "chaal", "double", "side", "show"].indexOf(a) < 0) return null;
    r.moves[i]++;
    if (a === "pack") {
      r.inn[i] = false;
      if (inCount(r) === 1) finish(r, [nextIn(r, i)], "pack");
      else r.turn = nextIn(r, i);
      return ev;
    }
    if (a === "chaal" || a === "double") {
      var amt = a === "double" ? o.dbl : o.chaal;
      if (a === "double") r.stake *= 2;
      pay(r, i, amt);
      ev.amount = amt;
      if (a === "chaal" && o.allIn) { ev.allIn = true; showdown(r, "allin"); r.result.by = i; }
      else if (r.pot >= LIMIT) showdown(r, "limit");
      else r.turn = nextIn(r, i);
      return ev;
    }
    if (a === "side") {
      pay(r, i, o.cost);
      ev.amount = o.cost;
      ev.to = o.side;
      r.pending = { from: i, to: o.side };
      return ev;
    }
    // Show: the one who asks loses a tie.
    pay(r, i, o.show);
    ev.amount = o.show;
    ev.to = o.other;
    var w = score(r.hands[i]) > score(r.hands[o.other]) ? i : o.other;
    finish(r, [w], "show", [i, o.other]);
    return ev;
  }

  // The answer to a side show: on yes the weaker hand packs (a tie packs the one who asked).
  function answer(r, yes) {
    var p = r.pending;
    if (!p) return null;
    r.pending = null;
    var ev = { a: "answer", who: p.to, from: p.from, yes: !!yes };
    if (yes) {
      var loser = score(r.hands[p.from]) > score(r.hands[p.to]) ? p.to : p.from;
      r.inn[loser] = false;
      ev.loser = loser;
    }
    if (r.pot >= LIMIT) { r.turn = nextIn(r, p.from); showdown(r, "limit"); }
    else r.turn = nextIn(r, p.from);
    return ev;
  }

  /* --- Computer players -------------------------------------------------------- */

  // Each round a computer decides how long to stay blind and whether to bluff.
  function mind(rnd) {
    rnd = rnd || Math.random;
    return { blindFor: rnd() < 0.35 ? 0 : 1 + Math.floor(rnd() * 3), bluff: rnd() < 0.07 };
  }

  function decide(r, i, m, rnd) {
    rnd = rnd || Math.random;
    var o = options(r, i), pressure = r.stake / BOOT;
    if (!r.seen[i]) {
      if (r.moves[i] >= m.blindFor || pressure >= 8 || o.allIn || r.pot >= LIMIT * 0.6) return "see";
      if (o.show && r.moves[i] >= 2 && rnd() < 0.3) return "show";
      if (o.dbl && pressure < 4 && rnd() < 0.12) return "double";
      return "chaal";
    }
    var s = strength(score(r.hands[i])), seenOpp = 0, blindOpp = 0;
    for (var j = 0; j < r.n; j++) if (j !== i && r.inn[j]) { if (r.seen[j]) seenOpp++; else blindOpp++; }
    // Seen players still in are likely to hold something; blind ones hold anything.
    var eff = Math.pow(s, Math.max(1, seenOpp * 1.2 + blindOpp * 0.8));
    if (m.bluff) eff = Math.max(eff, 0.6);
    var price = o.chaal / (r.pot + o.chaal), noise = (rnd() - 0.5) * 0.12;
    if (eff + noise < price * 1.2) return o.show && rnd() < 0.3 ? "show" : "pack";
    if (o.show && rnd() < (eff > 0.8 ? 0.25 : 0.5)) return "show";
    if (o.side >= 0 && !m.bluff && s > 0.35 && s < 0.85 && rnd() < 0.35) return "side";
    if (o.dbl && (eff > 0.7 || m.bluff) && r.pot < LIMIT * 0.6 && rnd() < 0.45) return "double";
    return "chaal";
  }

  function accept(r, j, m, rnd) {
    rnd = rnd || Math.random;
    if (m.bluff) return false;
    var s = strength(score(r.hands[j]));
    return s > 0.6 || (s > 0.45 && rnd() < 0.4);
  }

  // A move for a person whose time ran out: a blind player plays chaal (blind);
  // a seen player packs with only a high card, otherwise plays chaal.
  function autoMove(r, i) {
    if (!r.seen[i]) return "chaal";
    return category(r.hands[i]) === 0 ? "pack" : "chaal";
  }

  var api = { autoMove: autoMove, BOOT: BOOT, START: START, LIMIT: LIMIT, ROUNDS: ROUNDS, NAMES: NAMES, score: score, category: category, strength: strength,
    deal: deal, options: options, act: act, answer: answer, mind: mind, decide: decide, accept: accept, inCount: inCount };
  if (typeof module !== "undefined") { module.exports = api; return; }

  /* --- Page -------------------------------------------------------------------- */

  var $ = function (id) { return document.getElementById(id); };
  if (!$("tp-table") || !window.Cards) return;
  var C = window.Cards;
  var T = { play: 850, see: 650, answer: 900 };   // computer pace, in ms

  var seats = C.setup($("tp-seats"), {
    max: 6, min: 2, start: ["human", "cpu", "cpu", "cpu", "off", "off"], storageKey: "tp-seats"
  });
  var g = null;
  var live = false;                               // the game screen is shown and playing
  var TT = window.Sfx && window.Sfx.timer ? window.Sfx.timer : null;
  var TURN = 20;                                  // seconds per turn (Normal speed)
  if (TT) TT.picker($("tp-speed"), function () { if (g && g.id && live) arm(); });

  function later(fn, ms) {
    var id = g.id;
    setTimeout(function () { if (g && g.id === id) fn(); }, ms);
  }
  // A person plays their own seat; an away person's seat is played by the computer.
  function person(i) { return g.types[i] === "human"; }
  function human(i) { return person(i) && !g.away[i]; }
  function people() { return g.humans.filter(function (i) { return !g.away[i]; }); }

  // A new round: the shuffle, then the deal.
  function dealSound() {
    C.sfx("shuffle");
    setTimeout(function () { C.sfx("deal"); }, 480);
  }
  function fmt(n) { return Number(n).toLocaleString("en-US"); }
  function alive(i) { return g.chips[i] >= BOOT; }

  function newGame() {
    var types = seats.types();
    if (types.length < 2) return;
    var humans = [];
    types.forEach(function (t, i) { if (t === "human") humans.push(i); });
    stopClock();
    g = { id: Math.random(), types: types, n: types.length, names: C.names(types), humans: humans,
      chips: types.map(function () { return START; }), history: [], round: 0, dealer: types.length - 1,
      viewer: humans.length ? humans[0] : 0, shown: humans.length <= 1, over: false,
      step: 0, tok: 0, strikes: types.map(function () { return 0; }), away: types.map(function () { return false; }), bars: [], tnote: "" };
    $("tp-results").hidden = false;
    newRound();
  }

  function newRound() {
    g.round++;
    for (var k = 1; k <= g.n; k++) { var d = (g.dealer + k) % g.n; if (alive(d)) { g.dealer = d; break; } }
    g.r = deal(g.chips, g.dealer, C.shuffle(C.deck()));
    g.minds = g.types.map(function () { return mind(); });
    g.fresh = true;
    g.phase = "play";
    g.note = "Boot " + BOOT + " each.";
    $("tp-summary").hidden = true;
    dealSound();
    step();
  }

  // Before a person's turn: with several people at the device, cover the cards
  // and ask for it to be passed.
  function ready(i, note, go0) {
    var go = function () {
      go0();
      if (window.Sfx && window.Sfx.turn) window.Sfx.turn({ el: $("tp-actions") });
      clock(i);
    };
    if (g.humans.length <= 1 || (g.viewer === i && g.shown)) { g.viewer = i; g.shown = true; return go(); }
    g.viewer = i;
    g.shown = false;
    render();
    var cover = coverClock(i);
    C.sfx("turn");
    C.pass($("tp-game"), g.names[i], note, function () {
      clearTimeout(cover);
      g.shown = true;
      go();
    });
  }

  function hide() { if (people().length > 1) g.shown = false; }

  /* --- Turn timer ------------------------------------------------------------------
     A person's turn has a countdown round their seat (Sfx.timer). When it runs
     out the game plays for them (see autoMove; a side show asked of them is
     refused). Three timeouts in a row and the seat is away: the computer plays
     it until the person taps I'm back. Computer turns get a quiet safety limit. */

  function stopClock() { if (TT) TT.stop(); }
  function seatOf(i) { return document.querySelector('#tp-table-seats [data-seat="' + i + '"]'); }

  // The countdown for person i, whose cards are showing.
  function clock(i) {
    if (!TT) return;
    var id = g.id, step = g.step;
    g.tSeat = i;
    TT.start({ seconds: TURN, el: seatOf(i), solo: g.humans.length <= 1, onTimeout: function () {
      if (g && g.id === id && g.step === step) timeUp(i);
    } });
  }

  // The "pass the device" cover counts as one timeout after 60 seconds.
  function coverClock(i) {
    if (!TT || !TT.seconds(TURN, false)) return 0;
    var id = g.id, step = g.step;
    return setTimeout(function () {
      if (!g || g.id !== id || g.step !== step) return;
      var cover = document.querySelector("#tp-game .pass");
      if (cover) cover.remove();
      timeUp(i);
    }, 60000);
  }

  function timeUp(i) {
    var r = g.r;
    if (r.over) return;
    g.strikes[i]++;
    say("Time up: auto move for " + g.names[i] + ".");
    if (g.strikes[i] >= 3) goAway(i);
    if (r.pending && r.pending.to === i) sideAnswer(false, true);
    else if (!r.pending && r.turn === i) move(i, autoMove(r, i), true);
  }

  // A short note in front of the status line for a few seconds.
  function say(text) {
    var id = g.id;
    g.tnote = text;
    setTimeout(function () {
      if (!g || g.id !== id || g.tnote !== text) return;
      g.tnote = "";
      var st = $("tp-status");
      if (st.textContent.indexOf(text) === 0) st.textContent = st.textContent.slice(text.length).trim();
    }, 4000);
  }

  function goAway(i) {
    g.away[i] = true;
    if (!TT) return;
    var id = g.id;
    g.bars[i] = TT.away($("tp-game"), g.names[i], function () { if (g && g.id === id) back(i); });
  }

  function back(i) {
    if (!g.away[i]) return;
    g.away[i] = false;
    g.strikes[i] = 0;
    g.bars[i] = null;
    // The computer was about to play for them: their own turn starts instead.
    if (g.pending === i) {
      g.tok++;
      g.pending = null;
      g.pendingGo = null;
      stopClock();
      step();
    } else render();
  }

  function dropBars() {
    if (!g) return;
    g.bars.forEach(function (rm) { if (rm) rm(); });
    g.bars = [];
  }

  // A computer's move for seat `who` after `ms`, or when the safety limit runs out.
  function cpuTurn(who, fn, ms) {
    var id = g.id, tok = g.tok, done = false;
    var go = function () {
      if (done || !g || g.id !== id || g.tok !== tok) return;
      done = true;
      g.pending = null;
      g.pendingGo = null;
      stopClock();
      fn();
    };
    g.pending = who;
    g.pendingGo = go;
    setTimeout(go, ms);
    if (TT) TT.start({ seconds: TURN, cpu: true, onTimeout: go });
  }

  // (Re)starts the timer that fits the moment: after a speed change, or when the page shows again.
  function arm() {
    var r = g && g.r;
    if (!TT || !g || !g.id || !r || r.over || g.phase === "done") return;
    var who = r.pending ? r.pending.to : r.turn;
    if (g.pendingGo) TT.start({ seconds: TURN, cpu: true, onTimeout: g.pendingGo });
    else if (human(who) && g.viewer === who && g.shown) clock(who);
  }

  document.addEventListener("visibilitychange", function () {
    if (!TT || !g || !g.id || !live) return;
    if (document.hidden) stopClock(); else arm();
  });

  function step() {
    var r = g.r;
    render();
    if (r.over) return endRound();
    if (r.pending) {
      var p = r.pending;
      if (human(p.to)) return ready(p.to, g.names[p.from] + " asks " + g.names[p.to] + " for a side show. Others, please look away.", render);
      cpuTurn(p.to, function () { sideAnswer(accept(r, p.to, g.minds[p.to])); }, T.answer);
      return;
    }
    var i = r.turn;
    if (human(i)) return ready(i, "It is " + g.names[i] + "'s turn. Others, please look away.", render);
    cpuTurn(i, function () { cpuMove(i); }, T.play);
  }

  function cpuMove(i) {
    var a = decide(g.r, i, g.minds[i]);
    if (a === "see") {
      act(g.r, i, "see");
      C.sfx("flip");
      g.note = g.names[i] + " sees their cards.";
      render();
      cpuTurn(i, function () { cpuMove(i); }, T.see);
      return;
    }
    move(i, a);
  }

  // auto: the timer played for a person (their timeouts in a row are kept).
  function move(i, a, auto) {
    var r = g.r, ev = act(r, i, a);
    if (!ev) { C.sfx("error"); return; }
    if (human(i) && !auto) g.strikes[i] = 0;
    if (a !== "see") { stopClock(); g.step++; }
    var nm = g.names[i];
    if (a === "see") {
      C.sfx("flip");
      g.note = nm + " sees their cards.";
      render();
      return;
    }
    if (ev.amount) chipFly(i);
    if (a === "pack") { g.note = nm + " packs."; C.sfx("discard"); }
    else if (a === "chaal") {
      g.note = ev.allIn ? nm + " is all in: everyone shows." : nm + ": chaal " + fmt(ev.amount) + (ev.blind ? " (blind)." : ".");
      C.sfx("chips");
    } else if (a === "double") { g.note = nm + " doubles: " + fmt(ev.amount) + (ev.blind ? " (blind)." : "."); C.sfx("chips"); }
    else if (a === "side") { g.note = nm + " asks " + g.names[ev.to] + " for a side show."; C.sfx("chips"); }
    else if (a === "show") { g.note = nm + " asks for a show."; C.sfx("chips"); }
    if (r.over && r.result.reason === "limit") g.note += " The pot reached the limit: everyone shows.";
    if (person(i)) hide();
    step();
  }

  function sideAnswer(yes, auto) {
    var r = g.r, p = r.pending;
    if (!p) return;
    if (human(p.to) && !auto) g.strikes[p.to] = 0;
    stopClock();
    g.step++;
    var ev = answer(r, yes);
    var a = g.names[p.from], b = g.names[p.to];
    if (yes) {
      g.note = "Side show: " + g.names[ev.loser] + " packs.";
      // With one person at the device, they see the other hand of their side show.
      if (g.humans.length === 1) {
        if (human(p.from)) r.peek[p.to] = true;
        if (human(p.to)) r.peek[p.from] = true;
      }
      C.sfx(person(ev.loser) ? "lost" : "flip");
    } else { g.note = b + " refuses the side show."; C.sfx("tap"); }
    if (r.over && r.result.reason === "limit") g.note += " The pot reached the limit: everyone shows.";
    if (person(p.to)) hide();
    step();
  }

  function article(name) { return (/^[AEIOU]/.test(name) ? "an " : "a ") + name.toLowerCase(); }

  function endRound() {
    var r = g.r, res = r.result;
    stopClock();
    if (window.Sfx && window.Sfx.endTurn) window.Sfx.endTurn();
    g.shown = true;
    g.chips = r.chips.slice();
    var notes = g.names.map(function (_, i) {
      if (!r.hands[i]) return "out";
      if (res.shown.indexOf(i) >= 0) return NAMES[category(r.hands[i])];
      if (!r.inn[i]) return "packed";
      return r.seen[i] ? "seen" : "blind";
    });
    g.history.push({ net: g.names.map(function (_, i) { return r.won[i] - r.put[i]; }), notes: notes, winners: res.winners.slice() });

    var alives = g.names.map(function (_, i) { return i; }).filter(alive);
    g.over = alives.length <= 1 || g.round >= ROUNDS || (g.humans.length > 0 && !g.humans.some(alive));
    var w = res.winners, wn = w.map(function (i) { return g.names[i]; }).join(" and ");
    var title = w.length > 1 ? "Split pot: " + wn : g.names[w[0]] + " wins the pot of " + fmt(res.pot);
    var why;
    if (res.reason === "pack") why = "Everyone else packed.";
    else if (res.reason === "show") {
      var asker = res.shown[0], other = res.shown[1];
      why = score(r.hands[asker]) === score(r.hands[other])
        ? "Show: equal hands, so " + g.names[asker] + " (who asked) loses."
        : "Show: " + article(NAMES[category(r.hands[w[0]])]) + " beats " + article(NAMES[category(r.hands[w[0] === asker ? other : asker])]) + ".";
    } else why = (res.reason === "limit" ? "The pot reached the limit. " : g.names[res.by] + " put in their last chips. ") +
      "Best hand: " + article(NAMES[category(r.hands[w[0]])]) + ".";
    g.phase = "done";
    render();

    var best = Math.max.apply(null, g.chips);
    var tops = g.names.map(function (_, i) { return i; }).filter(function (i) { return g.chips[i] === best; });
    if (g.over) {
      title = tops.length > 1 ? "A tie: " + tops.map(function (i) { return g.names[i]; }).join(" and ") : "🏆 " + g.names[tops[0]] + " wins the game";
      why = (alives.length <= 1 ? "Everyone else is out of chips. " : g.round >= ROUNDS ? "After " + ROUNDS + " rounds. " :
        g.humans.map(function (i) { return g.names[i]; }).join(" and ") + (g.humans.length > 1 ? " are" : " is") + " out of chips. ") + why;
    }
    $("tp-summary-title").textContent = title;
    $("tp-summary-note").textContent = why;
    var list = $("tp-summary-list");
    list.textContent = "";
    var order = g.names.map(function (_, i) { return i; });
    if (g.over) order.sort(function (a, b) { return g.chips[b] - g.chips[a]; });
    order.forEach(function (i) {
      var net = r.won[i] - r.put[i];
      var row = document.createElement("p");
      row.className = "ct-line" + (net > 0 ? " is-good" : net < 0 ? " is-bad" : "");
      row.innerHTML = "<span></span><span></span><b></b>";
      row.children[0].textContent = g.names[i];
      row.children[1].textContent = fmt(g.chips[i]) + (alive(i) ? "" : " (out)");
      row.children[2].textContent = net > 0 ? "+" + fmt(net) : net < 0 ? "-" + fmt(-net) : "0";
      list.appendChild(row);
    });
    $("tp-next").textContent = g.over ? "Play again" : "Next round";
    $("tp-summary").hidden = false;
    $("tp-next").focus({ preventScroll: true });
    if (g.over) C.result(tops.some(person) || !g.humans.length ? "win" : "lose", $("tp-table"));
    else C.sfx(w.some(person) || !g.humans.length ? "roundwin" : "roundlose");
  }

  /* Drawing ------------------------------------------------------------------------ */

  function chipFly(i) {
    var table = $("tp-table"), el = document.createElement("span");
    el.className = "tp-fly";
    el.style.left = "50%";
    el.style.top = "50%";
    table.appendChild(el);
    var from = C.place(i, g.n, g.viewer, [41, 41]);
    if (from.k === 0) from.y = 108;
    C.fly(el, from, 450);
    setTimeout(function () { el.remove(); }, 480);
  }

  // A face-up card; it turns over only the first time it is shown.
  function face(c, who) {
    var el = C.cardEl(c), k = g.round + ":" + who;
    if (!g.up[k]) el.classList.add("is-flip");
    g.upNow[k] = true;
    return el;
  }

  function fan(list, up, who) {
    var row = document.createElement("div");
    row.className = "tp-fan";
    list.forEach(function (c) { row.appendChild(up ? face(c, who) : C.backEl()); });
    return row;
  }

  function badge(i) {
    var r = g.r;
    if (!r.hands[i]) return "out";
    return (g.away[i] ? "Away · " : "") + fmt(r.chips[i]) + " · " + (r.inn[i] ? (r.seen[i] ? "seen" : "blind") : "packed");
  }

  function render() {
    var r = g.r, n = g.n, v = g.viewer;
    $("tp-round").textContent = "Round " + g.round + "/" + ROUNDS;
    var res = r.result, winners = res ? res.winners : [];
    g.up = g.upNow || {};
    g.upNow = {};
    var actor = r.pending ? r.pending.to : r.turn;

    // Seats round the table, with the person holding the device at the bottom.
    var box = $("tp-table-seats"), table = $("tp-table"), small = C.narrow(table), seatEls = [], seatAll = [], seatPos = [];
    var short = !small && table.clientHeight < 300;      // a phone turned sideways
    table.classList.toggle("is-crowded", n > 4);
    var ring = box.querySelector(".fx-timer");        // the turn timer moves to the new seat label
    box.textContent = "";
    for (var i = 0; i < n; i++) {
      var pos = C.place(i, n, v, [41, 41]);
      var seat = C.seatEl(g.names[i], g.types[i], i, badge(i), g.names[i] + ": " + fmt(r.chips[i]) + " chips");
      seat.className += (pos.k === 0 ? " ct-seat--me" : "") + (!r.over && actor === i ? " is-turn" : "") +
        (r.hands[i] && !r.inn[i] ? " is-packed" : "") + (r.over && winners.indexOf(i) >= 0 ? " is-winner" : "") + (g.away[i] ? " is-away" : "");
      seat.dataset.seat = i;
      if (ring && g.tSeat === i) seat.appendChild(ring);
      C.seatAt(seat, pos);
      box.appendChild(seat);
      seatEls[i] = Math.abs(pos.x - 50) > 25 ? seat : null;   // left and right players
      seatAll[i] = seat;
      seatPos[i] = pos;
    }

    // Each other player's cards in front of their seat.
    var mid = $("tp-mid");
    mid.textContent = "";
    for (var j = 0; j < n; j++) {
      if (!r.hands[j]) continue;
      var hp = C.place(j, n, v, n > 4 ? [28, 25] : [26, 24]);
      if (hp.k === 0) continue;
      var up = r.peek[j] || (r.over && res.shown.indexOf(j) >= 0);
      var spot = document.createElement("div");
      spot.className = "tp-spot" + (r.inn[j] || up ? "" : " is-packed") + (r.over && winners.indexOf(j) >= 0 ? " is-winner" : "");
      spot.style.left = hp.x + "%";
      spot.style.top = hp.y + "%";
      spot.appendChild(fan(r.hands[j], up, j));
      var tag = document.createElement("span");
      tag.className = "tp-tag";
      if (up) tag.textContent = NAMES[category(r.hands[j])];
      else { tag.innerHTML = '<i class="tp-dot"></i><span></span>'; tag.lastChild.textContent = fmt(r.put[j]); tag.title = "Put in the pot this round"; }
      spot.appendChild(tag);
      mid.appendChild(spot);
      if (small && seatEls[j]) C.under(table, seatEls[j], spot);
      else if (short) {
        // Little height: cards in a row, beside the left and right players and under the others.
        spot.classList.add("is-row");
        if (seatEls[j]) { spot.style.left = (50 + (seatPos[j].x - 50) * 0.6) + "%"; spot.style.top = seatPos[j].y + "%"; }
        else C.under(table, seatAll[j], spot);
      }
      if (g.fresh) C.fly(spot, { x: 50, y: 50 });
    }

    // The pot.
    var pot = $("tp-pot"), amount = r.over ? res.pot : r.pot;
    var stack = pot.querySelector(".tp-stack");
    stack.textContent = "";
    var count = Math.max(1, Math.min(9, 1 + Math.floor(Math.log2(Math.max(1, amount / BOOT)))));
    for (var k = 0; k < count; k++) stack.appendChild(document.createElement("i"));
    $("tp-pot-amount").textContent = "Pot " + fmt(amount);
    $("tp-pot-stake").textContent = "Stake " + fmt(r.stake);
    $("tp-pot-limit").textContent = " · limit " + fmt(LIMIT);

    // The cards of the person at the bottom.
    var hand = $("tp-hand"), mine = r.hands[v];
    var faceUp = mine && g.shown && (r.seen[v] || r.over || !person(v));
    // While a card is being dragged, the computers' moves leave the hand alone.
    var dragging = document.documentElement.classList.contains("ct-dragging") && hand.querySelector(".is-dragging");
    var glide = !dragging && window.Sfx && window.Sfx.flip ? window.Sfx.flip(hand) : function () {};
    if (!dragging) hand.textContent = "";
    if (mine && !dragging) {
      mine.forEach(function (c) { hand.appendChild(faceUp ? face(c, v) : C.backEl()); });
      hand.classList.toggle("is-packed", !r.inn[v] && !(r.over && res.shown.indexOf(v) >= 0));
      // A person can drag their seen cards into any order.
      if (faceUp && human(v)) C.dragSort(hand, { onMove: function (from, to) { C.move(mine, from, to); render(); } });
      glide();
    }
    var info = $("tp-mine");
    if (!mine) info.textContent = g.names[v] + " is out of chips.";
    else if (!g.shown) info.textContent = "Cards hidden.";
    else if (faceUp) info.textContent = NAMES[category(mine)] + " · beats " + Math.round(strength(score(mine)) * 100) + "% of hands" + (r.inn[v] ? "" : " (packed)");
    else info.textContent = r.inn[v] ? "Blind: your cards are face down." : "Packed.";

    // Buttons.
    var my = !r.over && !r.pending && r.turn === v && human(v) && g.shown && r.inn[v];
    var o = options(r, v);
    $("tp-see").disabled = !my || !o.see;
    $("tp-pack").disabled = !my;
    $("tp-chaal").disabled = !my;
    $("tp-chaal").textContent = (my && o.allIn ? "All in " : "Chaal ") + fmt(my ? o.chaal : cost(r, v));
    $("tp-double").disabled = !my || !o.dbl;
    $("tp-double").textContent = "Double " + fmt(2 * cost(r, v));
    $("tp-side").disabled = !my || o.side < 0;
    $("tp-side").title = o.side >= 0 ? "Compare cards with " + g.names[o.side] + " (costs " + fmt(o.cost) + ")" : "Only between seen players, with three or more left";
    $("tp-show").disabled = !my || !o.show;
    $("tp-show").textContent = "Show " + fmt(cost(r, v));
    $("tp-show").title = "Only when two players are left";

    // A side show asked of the person holding the device.
    var asking = !!(r.pending && r.pending.to === v && human(v) && g.shown);
    $("tp-ask").hidden = !asking;
    if (asking) {
      var from = g.names[r.pending.from];
      $("tp-ask-title").textContent = from + " asks for a side show";
      $("tp-ask-note").textContent = "Compare cards with " + from + "? The weaker hand packs. On a tie, " + from + " packs.";
    }

    // Status.
    // One short line: the last move, or whose turn it is (the seat glows too).
    var you = function (i) { return g.humans.length > 1 ? g.names[i] + ": " : ""; }, msg;
    if (r.over) msg = g.note && g.phase === "done" ? g.note : "Round over.";
    else if (r.pending && human(r.pending.to)) msg = you(r.pending.to) + "side show? Accept or refuse.";
    else if (!r.pending && human(r.turn)) msg = (g.note ? g.note + " " : "") + you(r.turn) + "Your turn.";
    else msg = g.note || g.names[r.pending ? r.pending.to : r.turn] + " is thinking…";
    $("tp-status").textContent = (g.tnote ? g.tnote + " " : "") + msg;

    g.fresh = false;
    results();
  }

  function results() {
    var head = $("tp-score-head"), body = $("tp-scores"), foot = $("tp-score-total");
    head.innerHTML = "<th>Round</th>";
    foot.innerHTML = "<th>Chips</th>";
    g.names.forEach(function (nm, i) {
      var th = document.createElement("th");
      th.className = "num";
      th.textContent = nm;
      head.appendChild(th);
      var td = document.createElement("td");
      td.className = "num ct-total";
      td.textContent = fmt(g.chips[i]);
      foot.appendChild(td);
    });
    body.textContent = "";
    g.history.forEach(function (h, k) {
      var tr = document.createElement("tr");
      var th = document.createElement("th");
      th.textContent = "Round " + (k + 1);
      tr.appendChild(th);
      h.net.forEach(function (p, i) {
        var td = document.createElement("td");
        td.className = "num " + (p > 0 ? "is-good" : p < 0 ? "is-bad" : "");
        td.innerHTML = "<b></b><small></small>";
        td.firstChild.textContent = h.notes[i] === "out" ? "·" : p > 0 ? "+" + fmt(p) : p < 0 ? "-" + fmt(-p) : "0";
        td.lastChild.textContent = h.notes[i];
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    if (!g.history.length) body.innerHTML = '<tr><td colspan="7" class="ct-empty">Each round appears here, with the chips won or lost.</td></tr>';
    var sc = body.closest(".ct-scroll");
    sc.scrollTop = sc.scrollHeight;
  }

  function mineNow() { return g && g.r && !g.r.over && !g.r.pending && g.r.turn === g.viewer && human(g.viewer) && g.shown; }
  [["tp-see", "see"], ["tp-pack", "pack"], ["tp-chaal", "chaal"], ["tp-double", "double"], ["tp-side", "side"], ["tp-show", "show"]].forEach(function (b) {
    $(b[0]).addEventListener("click", function () { if (mineNow()) move(g.viewer, b[1]); });
  });
  ["tp-accept", "tp-refuse"].forEach(function (id) {
    $(id).addEventListener("click", function () {
      var r = g && g.r;
      if (!r || !r.pending || r.pending.to !== g.viewer || !human(g.viewer) || !g.shown || g.phase === "done") return;
      C.sfx("tap");
      sideAnswer(id === "tp-accept");
    });
  });
  $("tp-next").addEventListener("click", function () { if (g.over) { dropBars(); newGame(); } else newRound(); });
  // Back at the setup: a clean, empty table for the next game.
  function preview() {
    live = false;
    $("tp-table-seats").textContent = "";
    $("tp-mid").textContent = "";
    $("tp-hand").textContent = "";
    $("tp-mine").textContent = "";
    $("tp-status").textContent = "";
    $("tp-round").textContent = "";
    $("tp-pot").querySelector(".tp-stack").textContent = "";
    $("tp-pot-amount").textContent = "Pot 0";
    $("tp-pot-stake").textContent = "Stake " + fmt(BOOT);
    $("tp-pot-limit").textContent = " · limit " + fmt(LIMIT);
    $("tp-ask").hidden = $("tp-summary").hidden = true;
    ["tp-see", "tp-pack", "tp-chaal", "tp-double", "tp-side", "tp-show"].forEach(function (id) { $(id).disabled = true; });
  }

  window.GameStage.init($("teen-patti"), {
    start: function () { live = true; dropBars(); newGame(); },
    exit: function () {
      live = false;
      if (g) g.id = 0;                    // stops the computer players
      stopClock();
      dropBars();
      C.leave($("tp-game"));
    },
    busy: function () { return !!(g && g.id && !g.over); },
    preview: preview
  });

  var resizeTimer = 0;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { if (g && g.id && g.r && live) render(); }, 120);
  });
})();
