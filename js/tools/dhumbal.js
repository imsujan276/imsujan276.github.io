/* Dhumbal (also called Jhyap): the Nepali draw-and-discard game, a cousin of
   Yaniv. The rules used here (one common Nepali set):

   - 2 to 6 players, one pack of 52 cards, no jokers. Play goes anticlockwise.
   - Card values: A = 1, 2 to 10 as numbered, J = 11, Q = 12, K = 13.
   - Each player gets 5 cards. The next card is turned face up to start the throw.
   - On your turn, throw one card, a set (2 to 4 cards of the same rank) or a
     run (3 or more cards in a row, all one suit; ace is low, no wrapping
     round K-A). Then pick up one card: the top of the deck, or any one of the
     cards the previous player threw. The rest of that throw is out of play.
   - Show: at the start of your turn, instead of throwing, you may call Show if
     your hand totals 10 or less. Nobody may show on their first turn of a round.
     Everyone turns their cards over.
   - The caller has the lowest total: the caller scores 0 and everyone else
     adds their hand total to their score.
   - Someone has the same total as the caller or less ("Dhumbal!"): the caller
     is caught and adds 25 points; nobody else scores that round. The lowest
     player wins the round (a tie goes to the first of them after the caller).
   - A player whose score goes over 100 is out (exactly 100 stays in). The last
     player left in wins the game. The winner of a round starts the next one.
   - If the deck runs out, the cards already out of play are shuffled to make a
     new deck. */
(function () {
  "use strict";

  var SUITS = ["S", "H", "C", "D"];
  var SYMBOL = { S: "♠", H: "♥", C: "♣", D: "♦" };
  var FACE = { 1: "A", 11: "J", 12: "Q", 13: "K" };
  var HAND = 5, LIMIT = 10, PENALTY = 25, OUT = 100;

  function deck() {
    var d = [];
    SUITS.forEach(function (s) { for (var r = 1; r <= 13; r++) d.push({ s: s, r: r }); });
    return d;
  }

  function rand(n) {
    if (typeof crypto !== "undefined" && crypto.getRandomValues) {
      var buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return buf[0] % n;
    }
    return Math.floor(Math.random() * n);
  }

  function shuffle(list) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = rand(i + 1), t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  }

  function name(c) { return (FACE[c.r] || String(c.r)) + SYMBOL[c.s]; }
  function key(c) { return c.s + c.r; }
  function total(cards) { return cards.reduce(function (t, c) { return t + c.r; }, 0); }
  function sortHand(h) { return h.slice().sort(function (a, b) { return a.r - b.r || SUITS.indexOf(a.s) - SUITS.indexOf(b.s); }); }

  // What a group of cards is as a throw: "single", "set", "run" or null.
  function kind(cards) {
    if (!cards || !cards.length) return null;
    if (cards.length === 1) return "single";
    if (cards.every(function (c) { return c.r === cards[0].r; })) return "set";
    if (cards.length < 3 || !cards.every(function (c) { return c.s === cards[0].s; })) return null;
    var r = cards.map(function (c) { return c.r; }).sort(function (a, b) { return a - b; });
    for (var i = 1; i < r.length; i++) if (r[i] !== r[i - 1] + 1) return null;
    return "run";
  }

  // Every throw a hand can make (each a list of cards).
  function throws(hand) {
    var out = [];
    for (var m = 1; m < (1 << hand.length); m++) {
      var pick = hand.filter(function (_, i) { return m & (1 << i); });
      if (kind(pick)) out.push(pick);
    }
    return out;
  }

  function maxThrow(hand) {
    var best = 0;
    throws(hand).forEach(function (t) { best = Math.max(best, total(t)); });
    return best;
  }

  /* --- A round -------------------------------------------------------------------- */

  // out: [bool] for players already out of the game; first: who starts.
  function newRound(out, first) {
    var n = out.length, d = shuffle(deck());
    var st = {
      n: n, out: out.slice(), hands: [], deck: null, pile: [],
      last: { who: -1, cards: [] }, pending: null, turn: first,
      played: [], known: [], turns: 0
    };
    for (var i = 0; i < n; i++) {
      st.hands.push(out[i] ? [] : sortHand(d.splice(0, HAND)));
      st.played.push(0);
      st.known.push([]);
    }
    st.last.cards = [d.shift()];          // the first face-up card
    st.deck = d;
    return st;
  }

  function nextActive(st, i) {
    for (var k = 1; k <= st.n; k++) { var j = (i + k) % st.n; if (!st.out[j]) return j; }
    return i;
  }

  function active(st) {
    var a = [];
    for (var i = 0; i < st.n; i++) if (!st.out[i]) a.push(i);
    return a;
  }

  function canShow(st, i) {
    return !st.out[i] && !st.pending && st.turn === i && st.played[i] >= 1 && total(st.hands[i]) <= LIMIT;
  }

  function sameCards(a, b) { return a.length === b.length && a.every(function (c) { return b.some(function (d) { return key(c) === key(d); }); }); }
  function without(list, cards) { return list.filter(function (c) { return !cards.some(function (d) { return key(c) === key(d); }); }); }

  // The player whose turn it is throws `cards`.
  function doThrow(st, cards) {
    var i = st.turn, hand = st.hands[i];
    if (st.pending || !kind(cards) || without(hand, cards).length !== hand.length - cards.length) throw new Error("Not a valid throw");
    st.hands[i] = without(hand, cards);
    st.known[i] = without(st.known[i], cards);
    st.pending = { who: i, cards: sortHand(cards) };
  }

  function canDraw(st) { return st.deck.length > 0 || st.pile.length > 0; }

  // Then picks up `card` from the previous throw, or the top of the deck (null).
  // Returns the card picked up.
  function doPick(st, card) {
    var i = st.turn;
    if (!st.pending) throw new Error("Throw first");
    var got;
    if (card) {
      if (!st.last.cards.some(function (c) { return key(c) === key(card); })) throw new Error("Not in the previous throw");
      got = st.last.cards.filter(function (c) { return key(c) === key(card); })[0];
      st.known[i].push(got);
    } else {
      if (!st.deck.length) { st.deck = shuffle(st.pile); st.pile = []; }
      if (!st.deck.length) throw new Error("No cards to draw");
      got = st.deck.shift();
    }
    st.pile = st.pile.concat(without(st.last.cards, [got]));
    st.hands[i] = sortHand(st.hands[i].concat([got]));
    st.last = st.pending;
    st.pending = null;
    st.played[i]++;
    st.turns++;
    st.turn = nextActive(st, i);
    return got;
  }

  // Everyone shows after `caller` calls. Points are what each player adds to
  // their score (null for players already out).
  function settle(st, caller) {
    var totals = st.hands.map(function (h, i) { return st.out[i] ? null : total(h); });
    var mine = totals[caller], winner = caller, best = Infinity;
    for (var k = 1; k < st.n; k++) {
      var j = (caller + k) % st.n;
      if (totals[j] === null) continue;
      if (totals[j] <= mine && totals[j] < best) { best = totals[j]; winner = j; }
    }
    var caught = winner !== caller;
    var points = totals.map(function (t, i) {
      if (t === null) return null;
      if (caught) return i === caller ? PENALTY : 0;
      return i === caller ? 0 : t;
    });
    return { caller: caller, winner: winner, caught: caught, totals: totals, points: points };
  }

  // Adds a round's points to the scores and marks who goes out.
  function addScores(scores, out, points) {
    var s = scores.map(function (v, i) { return points[i] === null ? v : v + points[i]; });
    var o = out.map(function (x, i) { return x || s[i] > OUT; });
    return { scores: s, out: o };
  }

  /* --- Computer players -------------------------------------------------------------
     Throw the throw that leaves the best hand after the best pick-up, judged by
     the hand total less part of the biggest throw it could make next turn (so
     pairs that may become sets are kept). Pick a card from the previous throw
     when it beats the average card from the deck. Call Show when the total is
     low enough and the chance that someone is as low (from the cards still
     unseen) is small. */

  // Cards a computer has not seen: not in its hand, not out of play, not
  // picked up face-up by someone else.
  function unseen(st, i) {
    var gone = st.hands[i].concat(st.pile, st.last.cards, st.pending ? st.pending.cards : []);
    st.known.forEach(function (k, j) { if (j !== i) gone = gone.concat(k); });
    return without(deck(), gone);
  }

  var TUNE = { keep: 0.8, dare: 0.5, step: 0.03 };
  function worth(hand) { return total(hand) - TUNE.keep * maxThrow(hand); }

  function deckWorth(hand, pool) {
    if (!pool.length) return worth(hand);
    var sum = 0;
    pool.forEach(function (c) { sum += worth(hand.concat([c])); });
    return sum / pool.length;
  }

  function cpuThrow(st, i) {
    var hand = st.hands[i], pool = unseen(st, i), best = null, bestV = Infinity;
    throws(hand).forEach(function (t) {
      var rest = without(hand, t);
      var v = canDraw(st) ? deckWorth(rest, pool) : Infinity;
      st.last.cards.forEach(function (c) { v = Math.min(v, worth(rest.concat([c]))); });
      v -= total(t) * 0.001;               // on a tie, throw more points
      if (v < bestV) { bestV = v; best = t; }
    });
    return best;
  }

  function cpuPick(st, i) {
    var hand = st.hands[i], pool = unseen(st, i);
    var best = null, bestV = canDraw(st) ? deckWorth(hand, pool) : Infinity;
    st.last.cards.forEach(function (c) {
      var v = worth(hand.concat([c]));
      if (v < bestV - 0.5) { bestV = v; best = c; }
    });
    if (!best && !canDraw(st)) best = st.last.cards[0];
    return best;
  }

  function fast(n) { return Math.floor(Math.random() * n); }

  // Chance (0 to 1) that someone has the same total as player i or less.
  function risk(st, i, tries) {
    var mine = total(st.hands[i]), base = unseen(st, i), caught = 0;
    tries = tries || 300;
    for (var t = 0; t < tries; t++) {
      var pool = base.slice(), hit = false;
      for (var j = 0; j < st.n && !hit; j++) {
        if (j === i || st.out[j]) continue;
        var sum = total(st.known[j]), u = st.hands[j].length - st.known[j].length;
        // Players keep their low cards, so each unknown card is the lowest of a
        // few random ones (more of them the longer the player has played).
        var tries2 = 1 + Math.min(st.played[j], 3);
        for (var k = 0; k < u && pool.length; k++) {
          var bi = fast(pool.length);
          for (var m = 1; m < tries2; m++) { var x = fast(pool.length); if (pool[x].r < pool[bi].r) bi = x; }
          sum += pool[bi].r;
          pool.splice(bi, 1);
        }
        if (sum <= mine) hit = true;
      }
      if (hit) caught++;
    }
    return caught / tries;
  }

  function cpuShow(st, i) {
    if (!canShow(st, i)) return false;
    if (st.turns > 30 * st.n) return true;      // a very long round: end it
    var dare = Math.min(0.8, TUNE.dare + TUNE.step * Math.max(0, st.played[i] - 3));
    return risk(st, i) <= dare;
  }

  // A throw for a person whose time ran out: their highest single card.
  // (They then draw from the deck; Show is never called for them.)
  function autoThrow(hand) {
    return hand.reduce(function (best, c) { return c.r > best.r || (c.r === best.r && SUITS.indexOf(c.s) < SUITS.indexOf(best.s)) ? c : best; });
  }

  var api = {
    autoThrow: autoThrow, LIMIT: LIMIT, PENALTY: PENALTY, OUT: OUT, HAND: HAND, deck: deck, shuffle: shuffle, name: name, key: key,
    total: total, kind: kind, throws: throws, sortHand: sortHand, newRound: newRound, nextActive: nextActive,
    active: active, canShow: canShow, canDraw: canDraw, doThrow: doThrow, doPick: doPick, settle: settle,
    addScores: addScores, unseen: unseen, cpuThrow: cpuThrow, cpuPick: cpuPick, cpuShow: cpuShow, risk: risk, sameCards: sameCards, TUNE: TUNE
  };
  if (typeof module !== "undefined") { module.exports = api; return; }

  /* --- Page -------------------------------------------------------------------------- */

  var $ = function (id) { return document.getElementById(id); };
  if (!$("dh-table") || !window.Cards) return;
  var C = window.Cards;
  var T = { think: 750, pick: 800, next: 450, reveal: 900, summary: 1700 };   // computer pace, in ms
  var calm = function () { return matchMedia("(prefers-reduced-motion: reduce)").matches; };

  var seats = C.setup($("dh-seats"), {
    max: 6, min: 2, start: ["human", "cpu", "cpu", "cpu", "off", "off"], storageKey: "dh-seats"
  });
  var g = null;
  var TT = window.Sfx && window.Sfx.timer ? window.Sfx.timer : null;
  var TURN = 25;                                  // seconds per turn, throw and pick together (Normal speed)
  if (TT) TT.picker($("dh-speed"), function () { if (g && g.id && !$("dh-game").hidden) arm(); });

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
  function show(c) { return c.r === 1 ? { s: c.s, r: 14 } : c; }        // Cards draws ace as 14
  function list(cards) { return cards.map(name).join(" "); }
  function pts(n) { return n + (n === 1 ? " point" : " points"); }

  function newGame() {
    var types = seats.types();
    if (types.length < 2) return;
    var humans = [];
    types.forEach(function (t, i) { if (t === "human") humans.push(i); });
    stopClock();
    g = {
      id: Math.random(), types: types, n: types.length, names: C.names(types), humans: humans,
      scores: types.map(function () { return 0; }), out: types.map(function () { return false; }),
      history: [], round: 0, first: rand(types.length), viewer: humans.length ? humans[0] : 0, shown: humans.length <= 1,
      step: 0, tok: 0, strikes: types.map(function () { return 0; }), away: types.map(function () { return false; }), bars: [], note: ""
    };
    $("dh-setup").hidden = true;
    $("dh-game").hidden = false;
    $("dh-results").hidden = false;
    $("dh-layer").textContent = "";
    startRound();
    $("dhumbal").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function startRound() {
    g.round++;
    g.st = newRound(g.out, g.first);
    g.phase = "play";
    g.sel = [];
    g.res = null;
    g.msg = "";
    g.fresh = null;
    g.order = [];
    $("dh-summary").hidden = true;
    dealSound();
    step();
  }

  // Before a person's turn: with several people at the device, cover the cards
  // and ask for it to be passed.
  function ready(i) {
    var go = function () {
      g.shown = true;
      render();
      if (window.Sfx && window.Sfx.turn) window.Sfx.turn({ el: document.querySelector("#dh-table-seats .ct-seat--me") });
      clock(i);
    };
    if (g.humans.length <= 1 || (g.viewer === i && g.shown)) { g.viewer = i; return go(); }
    g.viewer = i;
    g.shown = false;
    render();
    var cover = coverClock(i);
    C.sfx("turn");
    C.pass($("dh-game"), g.names[i], null, function () { clearTimeout(cover); go(); });
  }
  function hide() { if (people().length > 1) g.shown = false; }

  /* --- Turn timer ------------------------------------------------------------------
     A person's turn (throw and pick up) has a countdown round their seat
     (Sfx.timer). When it runs out the game plays for them: it throws their
     highest card and draws from the deck (never Show). Three timeouts in a row
     and the seat is away: the computer plays it until the person taps I'm back.
     Computer turns get a quiet safety limit. */

  function stopClock() { if (TT) TT.stop(); }
  function seatOf(i) { return document.querySelector('#dh-table-seats [data-seat="' + i + '"]'); }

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
      var cover = document.querySelector("#dh-game .pass");
      if (cover) cover.remove();
      timeUp(i);
    }, 60000);
  }

  function timeUp(i) {
    var st = g.st;
    if (g.phase !== "play" || st.turn !== i) return;
    g.strikes[i]++;
    say("Time up: auto move for " + g.names[i] + ".");
    if (g.strikes[i] >= 3) goAway(i);
    g.sel = [];
    g.fresh = null;
    if (!st.pending) doThrow(st, [autoThrow(st.hands[i])]);
    finishPick(i, canDraw(st) ? null : st.last.cards[0]);
  }

  // A short note in front of the status line for a few seconds.
  function say(text) {
    var id = g.id;
    g.note = text;
    setTimeout(function () {
      if (!g || g.id !== id || g.note !== text) return;
      g.note = "";
      var el = $("dh-status");
      if (el.textContent.indexOf(text) === 0) el.textContent = el.textContent.slice(text.length).trim();
    }, 4000);
  }

  function goAway(i) {
    g.away[i] = true;
    if (!TT) return;
    var id = g.id;
    g.bars[i] = TT.away($("dh-game"), g.names[i], function () { if (g && g.id === id) back(i); });
  }

  function back(i) {
    if (!g.away[i]) return;
    g.away[i] = false;
    g.strikes[i] = 0;
    g.bars[i] = null;
    // The computer was about to play for them: their own turn starts (or goes on) instead.
    if (g.pending === i && g.phase === "play") {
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

  // A computer's move after `ms`, or when the safety limit runs out, whichever is first.
  function cpuTurn(fn, ms) {
    var id = g.id, tok = g.tok, done = false;
    var go = function () {
      if (done || !g || g.id !== id || g.tok !== tok) return;
      done = true;
      g.pending = null;
      g.pendingGo = null;
      stopClock();
      fn();
    };
    g.pending = g.st.turn;
    g.pendingGo = go;
    setTimeout(go, ms);
    if (TT) TT.start({ seconds: TURN, cpu: true, onTimeout: go });
  }

  // (Re)starts the timer that fits the moment: after a speed change, or when the page shows again.
  function arm() {
    if (!TT || !g || !g.id || g.phase !== "play") return;
    if (g.pendingGo) TT.start({ seconds: TURN, cpu: true, onTimeout: g.pendingGo });
    else if (human(g.st.turn) && g.viewer === g.st.turn && g.shown) clock(g.st.turn);
  }

  document.addEventListener("visibilitychange", function () {
    if (!TT || !g || !g.id || $("dh-game").hidden) return;
    if (document.hidden) stopClock(); else arm();
  });

  function step() {
    var st = g.st, i = st.turn, tick = g.tick = (g.tick || 0) + 1;
    var now = function () { return g.tick === tick && g.st === st && g.phase === "play"; };
    g.sel = [];
    render();
    if (human(i)) return ready(i);
    cpuTurn(function () {
      if (!now()) return;
      if (cpuShow(st, i)) return call(i);
      var t = cpuThrow(st, i);
      doThrow(st, t);
      g.msg = g.names[i] + " throws " + list(t) + ".";
      C.sfx("discard");
      render();
      cpuTurn(function () {
        if (!now()) return;
        var c = cpuPick(st, i);
        g.fresh = null;
        pick(i, c);
        g.msg = g.names[i] + " threw " + list(st.last.cards) + (c ? " and took " + name(c) + "." : " and drew from the deck.");
        render();
        later(function () { if (now()) step(); }, T.next);
      }, T.pick);
    }, T.think);
  }

  // Picks up and shows the card going to the player's seat.
  function pick(i, card) {
    var got = doPick(g.st, card);
    g.fresh = { who: i, key: key(got) };
    g.picked = { who: i, card: card ? got : null };
    C.sfx("pick");
  }

  /* People's actions ---------------------------------------------------------------- */

  function mine() { var st = g.st; return g.phase === "play" && human(st.turn) && st.turn === g.viewer && g.shown; }

  function toggle(c) {
    if (!mine() || g.st.pending) return;
    var k = key(c), at = g.sel.indexOf(k);
    if (at >= 0) g.sel.splice(at, 1); else g.sel.push(k);
    C.sfx("tap");
    render();
  }

  // A player's hand in the order they arranged it; new cards go at the end.
  function ordered(i) {
    var hand = g.st.hands[i] || [], byKey = {};
    hand.forEach(function (c) { byKey[key(c)] = c; });
    var o = (g.order[i] || []).filter(function (k) { return byKey[k]; });
    hand.forEach(function (c) { if (o.indexOf(key(c)) < 0) o.push(key(c)); });
    g.order[i] = o;
    return o.map(function (k) { return byKey[k]; });
  }

  function selected() {
    var hand = g.st.hands[g.viewer];
    return hand.filter(function (c) { return g.sel.indexOf(key(c)) >= 0; });
  }

  function throwSel() {
    if (!mine() || g.st.pending) return;
    var cards = selected();
    if (!kind(cards)) { C.sfx("error"); return; }
    doThrow(g.st, cards);
    g.sel = [];
    g.fresh = null;
    C.sfx("discard");
    render();
    var first = document.querySelector("#dh-layer button.card") || $("dh-deck");
    if (first && !first.disabled) first.focus({ preventScroll: true });
  }

  function dropThrow(c) {
    var st = g.st;
    if (!mine()) { render(true); return flash(g.phase === "play" ? "Wait for your turn." : "The round is over."); }
    if (st.pending) { render(true); return flash("Pick up a card first: the deck or the last throw."); }
    var sel = selected(), k = key(c), cards;
    if (g.sel.indexOf(k) >= 0) cards = sel;
    else cards = kind(sel.concat([c])) ? sel.concat([c]) : [c];
    if (!kind(cards)) { render(true); return flash("Not valid: throw one card, a set or a run of 3+."); }
    g.sel = cards.map(key);
    throwSel();
  }

  // A short warning in the status line.
  function flash(msg) {
    var st = $("dh-status");
    C.sfx("error");
    st.textContent = msg;
    st.classList.remove("is-warn");
    void st.offsetWidth;
    st.classList.add("is-warn");
  }

  // Drag the deck or a card of the last throw down to your hand to pick it up
  // (a tap works too).
  function pickDrag(el, card) {
    el.addEventListener("pointerdown", function (e) {
      if (e.button > 0 || !g || !mine() || !g.st.pending || (!card && !canDraw(g.st))) return;
      var sx = e.clientX, sy = e.clientY, on = false, id = e.pointerId;
      var over = function (ev) {
        var r = document.querySelector("#dhumbal .dh-bottom").getBoundingClientRect();
        return ev.clientY >= r.top - 10 && ev.clientY <= r.bottom + 10 && ev.clientX >= r.left && ev.clientX <= r.right;
      };
      var move = function (ev) {
        if (ev.pointerId !== id) return;
        var dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (!on) {
          if (Math.abs(dx) < 7 && Math.abs(dy) < 7) return;
          on = true;
          el.classList.add("is-dragging");
          C.sfx("tap");
        }
        ev.preventDefault();
        el.style.translate = dx + "px " + dy + "px";
        $("dh-hand").classList.toggle("is-drop", over(ev));
      };
      var up = function (ev) {
        if (ev.pointerId !== id) return;
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
        $("dh-hand").classList.remove("is-drop");
        if (!on) return;
        el.classList.remove("is-dragging");
        el.style.translate = "";
        var stop = function (x) { x.stopImmediatePropagation(); x.preventDefault(); };
        document.addEventListener("click", stop, true);
        setTimeout(function () { document.removeEventListener("click", stop, true); }, 60);
        if (ev.type === "pointerup" && over(ev)) humanPick(card);
      };
      window.addEventListener("pointermove", move, { passive: false });
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
    });
  }

  function humanPick(card) {
    if (!mine() || !g.st.pending) return;
    if (!card && !canDraw(g.st)) { C.sfx("error"); return; }
    g.strikes[g.viewer] = 0;
    finishPick(g.viewer, card);
  }

  // The end of a person's turn (their own pick, or an auto move).
  function finishPick(i, card) {
    stopClock();
    g.step++;
    pick(i, card);
    g.msg = g.names[i] + " threw " + list(g.st.last.cards) + (card ? " and took " + name(card) + "." : " and drew from the deck.");
    if (window.Sfx && window.Sfx.endTurn) window.Sfx.endTurn();
    var next = g.st.turn;
    if (g.humans.length > 1 && next !== i) {
      // Let the player see the card they picked for a moment, then hide it.
      render();
      var st = g.st, tick = g.tick;
      later(function () { if (g.st === st && g.tick === tick && g.phase === "play") { hide(); step(); } }, human(next) ? 900 : 0);
      return;
    }
    step();
  }

  /* Show ------------------------------------------------------------------------------ */

  function call(i) {
    var st = g.st;
    stopClock();
    g.step++;
    if (human(i)) g.strikes[i] = 0;
    g.res = settle(st, i);
    g.phase = "reveal";
    g.revealed = false;
    g.fresh = null;
    g.msg = g.names[i] + " calls Show with " + total(st.hands[i]) + "!";
    g.shown = true;
    C.sfx("tap");
    render();
    var round = g.round;
    later(function () {
      if (g.round !== round || g.phase !== "reveal") return;
      g.revealed = true;
      C.sfx("flip");
      var r = g.res;
      g.msg = r.caught ? "Dhumbal! " + g.names[r.winner] + " has " + r.totals[r.winner] + ", so " + g.names[i] + " is caught."
        : g.names[i] + " has the lowest total and wins the round.";
      render();
      if (r.caught) C.sfx("lost");
      later(function () { if (g.round === round && g.phase === "reveal") endRound(); }, T.summary);
    }, T.reveal);
  }

  function endRound() {
    var r = g.res, wasOut = g.out.slice();
    var a = addScores(g.scores, g.out, r.points);
    g.scores = a.scores;
    g.out = a.out;
    g.history.push({ res: r, out: g.out.slice() });
    g.first = r.winner;
    g.phase = "done";
    var left = active({ n: g.n, out: g.out });
    var peopleLeft = g.humans.filter(function (i) { return !g.out[i]; });
    var over = left.length <= 1 || (g.humans.length > 0 && !peopleLeft.length);
    var champ = -1;
    if (over) left.concat(left.length ? [] : [r.winner]).forEach(function (i) { if (champ < 0 || g.scores[i] < g.scores[champ]) champ = i; });
    g.over = over;
    render();

    $("dh-summary-title").textContent = over ? "🏆 " + g.names[champ] + " wins the game"
      : r.caught ? "Dhumbal! " + g.names[r.caller] + " is caught" : g.names[r.winner] + " wins the round";
    var box = $("dh-summary-list");
    box.textContent = "";
    for (var i = 0; i < g.n; i++) {
      if (wasOut[i]) continue;
      var row = document.createElement("p");
      var p = r.points[i];
      row.className = "ct-line" + (i === r.winner ? " is-good" : p ? " is-bad" : "");
      row.innerHTML = "<span></span><span></span><b></b>";
      row.children[0].textContent = g.names[i] + (i === r.caller ? " (Show)" : "");
      row.children[1].textContent = "hand " + r.totals[i] + (g.out[i] ? " · out" : "");
      row.children[2].textContent = "+" + p;
      box.appendChild(row);
    }
    $("dh-summary-note").textContent = over ? "Final scores are in the table below."
      : r.caught ? "The caller adds " + PENALTY + " points; nobody else scores." : "Everyone else adds their hand total. Over " + OUT + " points is out.";
    $("dh-next").textContent = over ? "Play again" : "Next round";
    $("dh-summary").hidden = false;
    $("dh-next").focus({ preventScroll: true });
    if (over) {
      if (window.Sfx && window.Sfx.endTurn) window.Sfx.endTurn();
      C.result(person(champ) || !g.humans.length ? "win" : "lose", $("dh-table"));
    } else C.sfx(person(r.winner) || !g.humans.length ? "roundwin" : "roundlose");
  }

  /* Drawing ------------------------------------------------------------------------- */

  function size() {
    var layer = $("dh-layer"), cs = getComputedStyle(layer), t = $("dh-table");
    return { w: t.clientWidth || 1, h: t.clientHeight || 1, cw: parseFloat(cs.getPropertyValue("--cw")) || 50, ch: parseFloat(cs.getPropertyValue("--ch")) || 70, small: C.narrow(t) };
  }
  // On small tables the deck and the throw sit in a row at a height where no
  // seat label is in the way (it depends on the number of players).
  var ROW = { 2: 50, 3: 60, 4: 29, 5: 41, 6: 50 };
  function deckPos() { return size().small ? { x: 19, y: ROW[g.n] } : { x: 34, y: 50 }; }
  function zoneBase(sz) { return sz.small ? { x: 61, y: ROW[g.n] } : { x: 60, y: 47 }; }

  // Where card i of m sits: zone "a" (the throw that can be picked from) or "b"
  // (the throw just made, on top of it and a little lower).
  function zonePos(zone, i, m) {
    var sz = size(), b = zoneBase(sz), gap = sz.cw * 0.8;
    var x = b.x / 100 * sz.w + (i - (m - 1) / 2) * gap, y = b.y / 100 * sz.h;
    if (zone === "b") { x += sz.cw * 0.3; y += sz.ch * 0.55; }
    return { x: x / sz.w * 100, y: y / sz.h * 100 };
  }

  function seatPos(i) {
    var p = C.place(i, g.n, g.viewer, [41, 41]);
    if (p.k === 0) p.y = 112;                     // the hand, below the table
    return p;
  }

  function moveTo(el, pos) { el.style.left = pos.x.toFixed(2) + "%"; el.style.top = pos.y.toFixed(2) + "%"; }

  // A card flying away to a seat (picked up) or fading out (out of play).
  function away(el, to) {
    if (calm() || !el.animate) { el.remove(); return; }
    var frames = to ? [{}, { left: to.x + "%", top: to.y + "%", opacity: 0.2, transform: "translate(-50%, -50%) scale(0.7)" }]
      : [{}, { opacity: 0, transform: "translate(-50%, -50%) scale(0.85)" }];
    el.animate(frames, { duration: 420, easing: "cubic-bezier(0.55, 0, 0.7, 0.4)", fill: "forwards" });
    el.style.pointerEvents = "none";
    setTimeout(function () { el.remove(); }, 440);
  }

  function drawLayer(still) {
    var st = g.st, layer = $("dh-layer"), want = [];
    var playing = g.phase === "play";
    var canPick = playing && mine() && !!st.pending;
    if (playing) {
      st.last.cards.forEach(function (c, i) { want.push({ c: c, zone: "a", pos: zonePos("a", i, st.last.cards.length), pick: canPick }); });
      if (st.pending) st.pending.cards.forEach(function (c, i) { want.push({ c: c, zone: "b", pos: zonePos("b", i, st.pending.cards.length) }); });
    }
    var keys = want.map(function (w) { return key(w.c); });
    Array.prototype.slice.call(layer.querySelectorAll(".dh-card:not(.is-going)")).forEach(function (el) {
      if (keys.indexOf(el.dataset.key) >= 0) return;
      var picked = g.picked && g.picked.card && key(g.picked.card) === el.dataset.key;
      el.classList.add("is-going");
      away(el, picked && !still ? seatPos(g.picked.who) : null);
    });
    want.forEach(function (w, n) {
      var k = key(w.c), el = layer.querySelector('.dh-card:not(.is-going)[data-key="' + k + '"]');
      var isNew = !el;
      if (isNew) {
        el = document.createElement("div");
        el.className = "dh-card";
        el.dataset.key = k;
        layer.appendChild(el);
      }
      var old = { x: parseFloat(el.style.left), y: parseFloat(el.style.top) };
      var sig = w.zone + (w.pick ? "p" : "");
      if (el.dataset.sig !== sig) {
        el.dataset.sig = sig;
        el.textContent = "";
        var card = C.cardEl(show(w.c), w.pick ? "button" : null);
        if (w.pick) {
          card.classList.add("is-legal");
          card.setAttribute("aria-label", "Pick up " + card.getAttribute("aria-label"));
          card.addEventListener("click", function () { humanPick(w.c); });
          pickDrag(card, w.c);
        }
        el.appendChild(card);
      }
      el.style.zIndex = (w.zone === "b" ? 20 : 1) + n;
      moveTo(el, w.pos);
      if (still) return;
      if (isNew) C.fly(el, w.zone === "b" ? seatPos(st.pending.who) : deckPos());
      else if (Math.abs(old.x - w.pos.x) > 0.5 || Math.abs(old.y - w.pos.y) > 0.5) C.fly(el, old, 380);
    });

    // A card drawn from the deck: a card back flies to the player.
    if (g.picked && !g.picked.card && !still) {
      var back = C.backEl();
      var fly = document.createElement("div");
      fly.className = "dh-card dh-card--drawn is-going";
      fly.appendChild(back);
      moveTo(fly, deckPos());
      layer.appendChild(fly);
      away(fly, seatPos(g.picked.who));
    }
    g.picked = null;

    // Label over the throw, and the deck.
    var label = $("dh-label");
    label.hidden = !playing;
    if (playing) {
      var lp = zonePos("a", 0, 1), sz = size();
      lp.y -= (sz.ch / 2 + 14) / sz.h * 100;
      moveTo(label, lp);
      label.textContent = st.last.who < 0 ? "First card" : g.names[st.last.who] + " threw";
    }
    var deckEl = $("dh-deck");
    deckEl.hidden = !playing;
    moveTo(deckEl, deckPos());
    deckEl.disabled = !(canPick && canDraw(st));
    deckEl.classList.toggle("is-legal", canPick && canDraw(st));
    $("dh-deck-count").textContent = st.deck.length;
    deckEl.setAttribute("aria-label", "Deck, " + st.deck.length + " cards" + (canPick ? ". Tap to draw the top card" : ""));
  }

  function drawSpots() {
    var box = $("dh-spots"), table = $("dh-table"), r = g.res;
    box.textContent = "";
    if (g.phase === "play" || !r) return;
    var small = C.narrow(table), seatEls = box.parentNode.querySelectorAll("#dh-table-seats .ct-seat");
    for (var i = 0; i < g.n; i++) {
      if (r.totals[i] === null) continue;
      var hp = C.place(i, g.n, g.viewer, g.n > 4 ? [27, 24] : [25, 23]);
      var spot = document.createElement("div");
      spot.className = "dh-spot" + (g.revealed && i === r.winner ? " is-winner" : "") + (i === r.caller ? " is-caller" : "");
      spot.style.left = hp.x + "%";
      spot.style.top = hp.y + "%";
      var fan = document.createElement("div");
      fan.className = "dh-fan";
      g.st.hands[i].forEach(function (c) { fan.appendChild(g.revealed || i === r.caller ? C.cardEl(show(c)) : C.backEl()); });
      spot.appendChild(fan);
      var tag = document.createElement("span");
      tag.className = "dh-tag";
      tag.textContent = (g.revealed || i === r.caller ? String(r.totals[i]) : "?") + (i === r.caller ? " · Show" : "");
      spot.appendChild(tag);
      box.appendChild(spot);
      var seat = seatEls[i];
      if (small && seat && Math.abs(hp.x - 50) > 15) C.under(table, seat, spot);
    }
  }

  function render(still) {
    var st = g.st, n = g.n, me = g.viewer;
    $("dh-round").textContent = "Round " + g.round;

    // Seats, with the person holding the device at the bottom.
    var box = $("dh-table-seats");
    var ring = box.querySelector(".fx-timer");        // the turn timer moves to the new seat label
    box.textContent = "";
    for (var i = 0; i < n; i++) {
      var pos = C.place(i, n, me, [41, 41]);
      var badge = g.out[i] && g.phase !== "done" ? "out · " + g.scores[i] : (g.out[i] ? "out · " : st.hands[i].length + (st.hands[i].length === 1 ? " card · " : " cards · ")) + g.scores[i];
      if (g.away[i]) badge = "Away · " + badge;
      var seat = C.seatEl(g.names[i], g.types[i], i, badge, g.names[i] + ": " + st.hands[i].length + " cards, score " + g.scores[i]);
      seat.className += (pos.k === 0 ? " ct-seat--me" : "") + (st.turn === i && g.phase === "play" ? " is-turn" : "") + (g.out[i] ? " is-out" : "") + (g.away[i] ? " is-away" : "");
      seat.dataset.seat = i;
      if (ring && g.tSeat === i) seat.appendChild(ring);
      C.seatAt(seat, pos);
      box.appendChild(seat);
    }
    drawLayer(still);
    drawSpots();

    // The hand of the person at the bottom.
    var hand = $("dh-hand"), cards = ordered(me), act = mine() && !st.pending;
    var faceUp = g.shown || g.phase !== "play";
    // Cards glide to their new places when the hand changes (not for a tap
    // that only selects a card), and a new hand is dealt in.
    var sig = me + (faceUp ? "u" : "d") + cards.map(key).join();
    var glide = !still && hand.dataset.sig !== sig && window.Sfx && window.Sfx.flip ? window.Sfx.flip(hand) : function () {};
    hand.dataset.sig = sig;
    hand.textContent = "";
    cards.forEach(function (c) {
      var el;
      if (!faceUp) el = C.backEl();
      else if (act) {
        el = C.cardEl(show(c), "button");
        el.classList.add("is-legal");
        var on = g.sel.indexOf(key(c)) >= 0;
        if (on) el.classList.add("is-sel");
        el.setAttribute("aria-pressed", on ? "true" : "false");
        el.addEventListener("click", function () { toggle(c); });
      } else el = C.cardEl(show(c));
      if (faceUp && g.fresh && g.fresh.who === me && g.fresh.key === key(c)) el.classList.add("is-new");
      hand.appendChild(el);
    });
    fit(hand, cards.length);
    glide();
    // Drag cards to put them in any order (to line up sets and runs), or
    // drop a card on the table to throw it (with the selected cards, if they
    // make a set or a run together).
    if (faceUp && C.dragSort) C.dragSort(hand, {
      onMove: function (from, to) {
        var o = ordered(me).map(key);
        C.move(o, from, to);
        g.order[me] = o;
        render(true);
      },
      onDrop: function (from, target) {
        var c = ordered(me)[from];
        if (target.dataset.drop !== "play" || !c) return render(true);
        dropThrow(c);
      }
    });

    // Total, Show and Throw.
    var sel = act ? selected() : [], kd = kind(sel), tot = total(cards);
    $("dh-total").hidden = !faceUp || g.out[me];
    $("dh-total-num").textContent = tot;
    var note = "";
    if (act && tot <= LIMIT && !canShow(st, me)) note = "Show from your second turn";
    else if (act && tot > LIMIT) note = "Show at " + LIMIT + " or less";
    $("dh-total-note").textContent = note;
    $("dh-show").hidden = !(act && canShow(st, me));
    var thr = $("dh-throw");
    thr.hidden = !act;
    thr.disabled = !kd;
    thr.textContent = !sel.length ? "Throw" : kd ? "Throw " + (sel.length > 3 ? sel.length + " cards" : list(sortHand(sel))) : "Throw";
    thr.setAttribute("aria-label", kd ? "Throw " + sel.map(function (c) { return C.longName(show(c)); }).join(", ") : "Throw: select cards first");

    // Status.
    var msg = "", who = g.names[st.turn];
    if (g.phase === "play") {
      if (mine() && !st.pending) msg = sel.length && !kd ? "Not valid: throw one card, a set or a run of 3+."
        : sel.length ? who + ": tap Throw, or change your cards." : who + ": select cards to throw" + (canShow(st, me) ? ", or call Show." : ".");
      else if (mine()) msg = who + ": pick up a card from the deck or from " + (st.last.who < 0 ? "the first card." : g.names[st.last.who] + "'s throw.");
      else if (human(st.turn)) msg = "Waiting for " + who + "…";
      else msg = g.msg || who + " is playing…";
    } else msg = g.msg;
    var status = $("dh-status");
    status.textContent = (g.note && !(sel.length && !kd) ? g.note + " " : "") + msg;
    status.classList.toggle("is-warn", !!(sel.length && !kd));

    scores();
  }

  // Overlap the cards so the whole hand fits on one row.
  function fit(hand, count) {
    if (C.fit) return C.fit(hand);
    var first = hand.firstElementChild;
    if (!first || count < 2) { hand.style.removeProperty("--ov"); return; }
    var w = first.offsetWidth, room = hand.clientWidth - 12, gap = 8;
    hand.style.setProperty("--ov", Math.min(gap, Math.floor((room - count * w) / (count - 1))) + "px");
  }

  function scores() {
    var head = $("dh-score-head"), body = $("dh-scores"), foot = $("dh-score-total");
    head.innerHTML = "<th>Round</th>";
    foot.innerHTML = "<th>Score</th>";
    g.names.forEach(function (nm, i) {
      var th = document.createElement("th");
      th.className = "num";
      th.textContent = nm;
      head.appendChild(th);
      var td = document.createElement("td");
      td.className = "num " + (g.out[i] ? "is-out" : "ct-total");
      td.textContent = g.scores[i] + (g.out[i] ? " out" : "");
      foot.appendChild(td);
    });
    body.textContent = "";
    g.history.forEach(function (h, rn) {
      var tr = document.createElement("tr"), r = h.res;
      var th = document.createElement("th");
      th.textContent = "Round " + (rn + 1);
      tr.appendChild(th);
      r.points.forEach(function (p, i) {
        var td = document.createElement("td");
        td.innerHTML = "<b></b><small></small>";
        if (p === null) { td.className = "num"; td.firstChild.textContent = "·"; td.lastChild.textContent = "out"; }
        else {
          td.className = "num " + (i === r.winner ? "is-good" : p ? "is-bad" : "");
          td.firstChild.textContent = "+" + p;
          td.lastChild.textContent = i === r.caller ? (r.caught ? "caught" : "Show") : "hand " + r.totals[i];
        }
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    if (!g.history.length) body.innerHTML = '<tr><td colspan="7" class="ct-empty">Scores appear here after each round. Over ' + OUT + " points is out.</td></tr>";
    var sc = body.closest(".ct-scroll");
    sc.scrollTop = sc.scrollHeight;
  }

  $("dh-start").addEventListener("click", function () { dropBars(); newGame(); });
  $("dh-throw").addEventListener("click", throwSel);
  $("dh-show").addEventListener("click", function () { if (mine() && canShow(g.st, g.viewer)) call(g.viewer); });
  $("dh-deck").addEventListener("click", function () { humanPick(null); });
  pickDrag($("dh-deck"), null);
  $("dh-next").addEventListener("click", function () {
    if (!g || g.phase !== "done") return;
    if (g.over) { dropBars(); newGame(); } else startRound();
  });
  $("dh-new").addEventListener("click", function () {
    var playing = !!(g && g.id && !g.over && (g.round > 1 || g.st.turns > 0));
    var go = function () {
      if (g) g.id = 0;                    // stops the computer players
      stopClock();
      dropBars();
      if (window.Sfx && window.Sfx.endTurn) window.Sfx.endTurn();
      $("dh-game").hidden = true;
      $("dh-setup").hidden = false;
      var cover = document.querySelector("#dh-game .pass");
      if (cover) cover.remove();
    };
    if (window.Sfx && window.Sfx.askThen) window.Sfx.askThen(playing, "Leave this game and start a new one?", go);
    else if (!playing || window.confirm("Leave this game and start a new one?")) go();
  });
  window.addEventListener("resize", function () { if (g && g.id && !$("dh-game").hidden) render(true); });
})();
