/* Call Break: four players, 13 cards each, spades always trump, 5 rounds.

   Each player calls how many tricks they will win (1 to 8). Players must follow
   the suit led and beat the winning card if they can. A player with none of
   the suit led must play a spade (beating any spade already played, if they
   can); with no spades, any card. Making the call scores the call plus 0.1 for
   each extra trick; falling short scores minus the call. */
(function () {
  "use strict";

  var SUITS = ["S", "H", "C", "D"];
  var SYMBOL = { S: "♠", H: "♥", C: "♣", D: "♦" };
  var RANK = { 11: "J", 12: "Q", 13: "K", 14: "A" };
  var ROUNDS = 5;

  function name(c) { return (RANK[c.r] || String(c.r)) + SYMBOL[c.s]; }

  function deal() {
    var deck = [];
    SUITS.forEach(function (s) { for (var r = 2; r <= 14; r++) deck.push({ s: s, r: r }); });
    var buf = new Uint32Array(1);
    for (var i = deck.length - 1; i > 0; i--) {
      crypto.getRandomValues(buf);
      var j = buf[0] % (i + 1), t = deck[i];
      deck[i] = deck[j];
      deck[j] = t;
    }
    var hands = [[], [], [], []];
    deck.forEach(function (c, k) { hands[k % 4].push(c); });
    return hands.map(sortHand);
  }

  function sortHand(h) {
    return h.slice().sort(function (a, b) { return SUITS.indexOf(a.s) - SUITS.indexOf(b.s) || b.r - a.r; });
  }

  // The card winning a trick so far: [{ card, who }].
  function leader(trick) {
    var best = trick[0];
    trick.forEach(function (p) {
      var c = p.card, b = best.card;
      if (c.s === b.s ? c.r > b.r : c.s === "S") best = p;
    });
    return best;
  }

  function legal(hand, trick) {
    if (!trick.length) return hand.slice();
    var led = trick[0].card.s, top = leader(trick).card;
    var same = hand.filter(function (c) { return c.s === led; });
    if (same.length) {
      // Follow suit, and beat the winning card if it is of that suit and you can.
      if (top.s !== led) return same;
      var higher = same.filter(function (c) { return c.r > top.r; });
      return higher.length ? higher : same;
    }
    var spades = hand.filter(function (c) { return c.s === "S"; });
    if (!spades.length) return hand.slice();
    if (top.s === "S") {
      var over = spades.filter(function (c) { return c.r > top.r; });
      return over.length ? over : hand.slice();
    }
    return spades;
  }

  function score(call, won) { return won >= call ? call + (won - call) / 10 : -call; }

  /* --- Computer players -------------------------------------------------------- */

  function estimate(hand) {
    var by = {};
    SUITS.forEach(function (s) { by[s] = hand.filter(function (c) { return c.s === s; }); });
    var est = 0, spades = by.S.length;
    by.S.forEach(function (c) {
      if (c.r === 14) est += 1;
      else if (c.r === 13) est += spades >= 2 ? 0.9 : 0.4;
      else if (c.r === 12) est += spades >= 3 ? 0.6 : 0.2;
    });
    if (spades > 3) est += (spades - 3) * 0.8;
    ["H", "C", "D"].forEach(function (s) {
      var n = by[s].length;
      by[s].forEach(function (c) {
        if (c.r === 14) est += n <= 5 ? 1 : 0.6;
        else if (c.r === 13) est += n >= 2 && n <= 4 ? 0.7 : 0.2;
      });
      // A short suit lets spare spades win tricks.
      if (n <= 1 && spades >= 3) est += n === 0 ? 0.8 : 0.4;
    });
    return Math.max(1, Math.min(8, Math.round(est)));
  }

  // Highest card of a suit not yet played (to know if a card is sure to win).
  function isBoss(card, seen) {
    for (var r = 14; r > card.r; r--) {
      if (!seen[card.s + r]) return false;
    }
    return true;
  }

  function choose(hand, trick, need, seen) {
    var ok = legal(hand, trick);
    var low = function (list) { return list.slice().sort(function (a, b) { return (a.s === "S") - (b.s === "S") || a.r - b.r; })[0]; };
    if (!trick.length) {
      var bosses = ok.filter(function (c) { return c.s !== "S" && isBoss(c, seen); });
      if (need > 0 && bosses.length) return bosses[0];
      var plain = ok.filter(function (c) { return c.s !== "S"; });
      return low(plain.length ? plain : ok);
    }
    var wins = ok.filter(function (c) { return leader(trick.concat([{ card: c }])).card === c; });
    var last = trick.length === 3;
    if (need > 0 && wins.length) {
      wins.sort(function (a, b) { return (a.s === "S") - (b.s === "S") || a.r - b.r; });
      if (last) return wins[0];
      var sure = wins.filter(function (c) { return isBoss(c, seen) || c.s === "S" && trick[0].card.s !== "S"; });
      if (sure.length) return sure[0];
    }
    return low(ok);
  }

  // A move for a person whose time ran out: their lowest legal card (spades last).
  function autoCard(hand, trick) {
    return legal(hand, trick).sort(function (a, b) { return (a.s === "S") - (b.s === "S") || a.r - b.r; })[0];
  }

  var api = { deal: deal, legal: legal, leader: leader, score: score, estimate: estimate, choose: choose, autoCard: autoCard, name: name };
  if (typeof module !== "undefined") { module.exports = api; return; }

  /* --- Page -------------------------------------------------------------------- */

  var $ = function (id) { return document.getElementById(id); };
  if (!$("cb-table") || !window.Cards) return;
  var C = window.Cards;
  var T = { call: 650, play: 800, trick: 1500 };   // computer pace, in ms

  var seats = C.setup($("cb-seats"), {
    max: 4, min: 4, start: ["human", "cpu", "cpu", "cpu"], storageKey: "cb-seats"
  });
  var g = null;                                   // the game
  var TT = window.Sfx && window.Sfx.timer ? window.Sfx.timer : null;
  var TURN = 20;                                  // seconds per call or card (Normal speed)
  if (TT) TT.picker($("cb-speed"), function () { if (g && g.id && !$("cb-game").hidden) arm(); });

  function later(fn, ms) {
    var id = g.id;
    setTimeout(function () { if (g && g.id === id) fn(); }, ms);
  }

  function newGame() {
    var types = seats.types();
    var humans = [];
    types.forEach(function (t, i) { if (t === "human") humans.push(i); });
    stopClock();
    g = {
      id: Math.random(), types: types, names: C.names(types), humans: humans,
      round: 0, totals: [0, 0, 0, 0], history: [], viewer: humans.length ? humans[0] : 0, shown: humans.length <= 1,
      step: 0, tok: 0, strikes: [0, 0, 0, 0], away: [false, false, false, false], bars: [], note: ""
    };
    $("cb-setup").hidden = true;
    $("cb-game").hidden = false;
    $("cb-results").hidden = false;
    newRound();
    $("call-break").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function newRound() {
    g.round++;
    g.hands = deal();
    g.calls = [null, null, null, null];
    g.won = [0, 0, 0, 0];
    g.trick = [];
    g.last = null;
    g.seen = {};
    g.first = (g.round - 1) % 4;          // the first caller and leader moves round the table
    g.turn = g.first;
    g.phase = "call";
    $("cb-summary").hidden = true;
    dealSound();
    callStep();
  }

  // A person plays their own seat; an away person's seat is played by the computer.
  function person(i) { return g.types[i] === "human"; }
  function human(i) { return person(i) && !g.away[i]; }

  // A new round: the shuffle, then the deal.
  function dealSound() {
    C.sfx("shuffle");
    setTimeout(function () { C.sfx("deal"); }, 480);
  }
  function people() { return g.humans.filter(function (i) { return !g.away[i]; }); }

  // Before a person's turn: with several people at the device, cover the cards
  // and ask for it to be passed.
  function ready(i, go0) {
    var go = function () {
      go0();
      if (window.Sfx && window.Sfx.turn) window.Sfx.turn({ el: document.querySelector("#cb-table-seats .ct-seat--me") });
      clock(i);
    };
    if (g.humans.length <= 1 || (g.viewer === i && g.shown)) { g.viewer = i; g.shown = true; return go(); }
    g.viewer = i;
    g.shown = false;
    render();
    var cover = coverClock(i);
    C.sfx("turn");
    C.pass($("cb-game"), g.names[i], g.phase === "call" ? "It is " + g.names[i] + "'s turn to call. Others, please look away." : null, function () {
      clearTimeout(cover);
      g.shown = true;
      go();
    });
  }

  function hide() { if (people().length > 1) g.shown = false; }

  /* --- Turn timer ------------------------------------------------------------------
     A person's call or card has a countdown round their seat (Sfx.timer). When
     it runs out the game plays for them: the suggested call, or their lowest
     legal card. Three timeouts in a row and the seat is away: the computer plays
     it until the person taps I'm back. Computer turns get a quiet safety limit. */

  function stopClock() { if (TT) TT.stop(); }
  function seatOf(i) { return document.querySelector('#cb-table-seats [data-seat="' + i + '"]'); }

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
      var cover = document.querySelector("#cb-game .pass");
      if (cover) cover.remove();
      timeUp(i);
    }, 60000);
  }

  function timeUp(i) {
    g.strikes[i]++;
    say("Time up: auto " + (g.phase === "call" ? "call" : "card") + " for " + g.names[i] + ".");
    if (g.strikes[i] >= 3) goAway(i);
    if (g.phase === "call") doCall(i, estimate(g.hands[i]));
    else play(i, autoCard(g.hands[i], g.trick), true);
  }

  // A short note in front of the status line for a few seconds.
  function say(text) {
    var id = g.id;
    g.note = text;
    setTimeout(function () {
      if (!g || g.id !== id || g.note !== text) return;
      g.note = "";
      var st = $("cb-status");
      if (st.textContent.indexOf(text) === 0) st.textContent = st.textContent.slice(text.length).trim();
    }, 4000);
  }

  function goAway(i) {
    g.away[i] = true;
    if (!TT) return;
    var id = g.id;
    g.bars[i] = TT.away($("cb-game"), g.names[i], function () { if (g && g.id === id) back(i); });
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
      if (g.phase === "call") callStep(); else playStep();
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
    g.pending = g.turn;
    g.pendingGo = go;
    setTimeout(go, ms);
    if (TT) TT.start({ seconds: TURN, cpu: true, onTimeout: go });
  }

  // (Re)starts the timer that fits the moment: after a speed change, or when the page shows again.
  function arm() {
    if (!TT || !g || !g.id || g.phase === "done") return;
    if (g.pendingGo) TT.start({ seconds: TURN, cpu: true, onTimeout: g.pendingGo });
    else if (human(g.turn) && g.viewer === g.turn && g.shown && (g.phase === "call" || g.trick.length < 4)) clock(g.turn);
  }

  document.addEventListener("visibilitychange", function () {
    if (!TT || !g || !g.id || $("cb-game").hidden) return;
    if (document.hidden) stopClock(); else arm();
  });

  function callStep() {
    render();
    if (g.calls.every(function (c) { return c !== null; })) {
      g.phase = "play";
      g.turn = g.first;
      return playStep();
    }
    if (human(g.turn)) return ready(g.turn, render);
    cpuTurn(function () {
      doCall(g.turn, estimate(g.hands[g.turn]));
    }, T.call);
  }

  // Seat i calls k tricks (a person, a computer, or an auto call).
  function doCall(i, k) {
    stopClock();
    g.step++;
    g.calls[i] = k;
    C.sfx("tap");
    g.turn = (i + 1) % 4;
    if (person(i)) hide();
    callStep();
  }

  function playStep() {
    render();
    if (g.trick.length === 4) {
      var win = leader(g.trick).who;
      g.won[win]++;
      render();
      C.sfx(person(win) ? "trick" : "lost");
      later(function () {
        var pile = $("cb-trick");
        if (pile.dataset.mode !== "live") return next();
        C.gather(Array.prototype.slice.call(pile.children), C.place(win, 4, g.viewer, [41, 41]), next);
        function next() {
          if (!g.trick.length) return;
          g.last = g.trick;
          g.trick = [];
          g.turn = win;
          if (!g.hands[0].length) return endRound();
          playStep();
        }
      }, T.trick);
      return;
    }
    if (human(g.turn)) return ready(g.turn, render);
    cpuTurn(function () {
      var who = g.turn, card = choose(g.hands[who], g.trick, g.calls[who] - g.won[who], g.seen);
      play(who, card);
    }, T.play);
  }

  // auto: the timer played for a person (their timeouts in a row are kept).
  function play(who, card, auto) {
    stopClock();
    g.step++;
    if (human(who) && !auto) g.strikes[who] = 0;
    g.hands[who] = g.hands[who].filter(function (c) { return c !== card; });
    g.trick.push({ card: card, who: who });
    g.seen[card.s + card.r] = true;
    C.sfx("card");
    g.turn = (who + 1) % 4;
    if (person(who)) hide();
    playStep();
  }

  function endRound() {
    var pts = g.calls.map(function (c, i) { return score(c, g.won[i]); });
    pts.forEach(function (p, i) { g.totals[i] = Math.round((g.totals[i] + p) * 10) / 10; });
    g.history.push({ calls: g.calls.slice(), won: g.won.slice(), pts: pts });
    g.phase = "done";
    g.shown = true;
    stopClock();
    if (window.Sfx && window.Sfx.endTurn) window.Sfx.endTurn();
    render();
    var last = g.round >= ROUNDS;
    var best = Math.max.apply(null, g.totals);
    var winners = [0, 1, 2, 3].filter(function (i) { return g.totals[i] === best; });
    $("cb-summary-title").textContent = last
      ? (winners.length > 1 ? "A tie: " + winners.map(function (i) { return g.names[i]; }).join(" and ") : "🏆 " + g.names[winners[0]] + " wins the game")
      : "Round " + g.round + " of " + ROUNDS + " done";
    var list = $("cb-summary-list");
    list.textContent = "";
    [0, 1, 2, 3].forEach(function (i) {
      var row = document.createElement("p");
      row.className = "ct-line" + (pts[i] < 0 ? " is-bad" : " is-good");
      row.innerHTML = "<span></span><span></span><b></b>";
      row.children[0].textContent = g.names[i];
      row.children[1].textContent = "called " + g.calls[i] + ", won " + g.won[i];
      row.children[2].textContent = (pts[i] > 0 ? "+" : "") + fmt(pts[i]);
      list.appendChild(row);
    });
    $("cb-next").textContent = last ? "Play again" : "Next round";
    var humanTop = winners.some(person), humanMade = [0, 1, 2, 3].some(function (i) { return person(i) && pts[i] > 0; });
    if (last) C.result(humanTop || !g.humans.length ? "win" : "lose", $("cb-table"));
    else C.sfx(humanMade || !g.humans.length ? "roundwin" : "roundlose");
    $("cb-summary").hidden = false;
    $("cb-next").focus({ preventScroll: true });
  }

  // A wrong card: say why in the status line for a moment.
  function flash() {
    var st = $("cb-status"), led = g.trick.length ? g.trick[0].card.s : null;
    var has = led && g.hands[g.viewer].some(function (c) { return c.s === led; });
    st.textContent = !led ? "Pick any card." : has ? "Follow suit: play a " + { S: "spade", H: "heart", C: "club", D: "diamond" }[led] + ", higher if you can."
      : "No " + { S: "spades", H: "hearts", C: "clubs", D: "diamonds" }[led] + ": you must play a spade if you have one.";
    st.classList.remove("is-warn");
    void st.offsetWidth;
    st.classList.add("is-warn");
  }

  function fmt(n) { return (Math.round(n * 10) / 10).toString(); }

  /* Drawing ------------------------------------------------------------------- */

  // Badge: tricks won of the call ("1/3"), or "…" while calling.
  function seatBadge(i) {
    var b = g.calls[i] === null ? (g.phase === "call" && g.turn === i ? "…" : "") : g.won[i] + "/" + g.calls[i];
    return g.away[i] ? "Away" + (b ? " · " + b : "") : b;
  }

  function key(c) { return c.s + c.r; }

  function trickCard(p, win, faded) {
    var pos = C.place(p.who, 4, g.viewer, [21, 22]);
    var wrap = document.createElement("div");
    wrap.className = "ct-played" + (p.who === win ? " is-winner" : "") + (faded ? " is-past" : "");
    wrap.dataset.key = key(p.card);
    wrap.style.left = pos.x + "%";
    wrap.style.top = pos.y + "%";
    wrap.appendChild(C.cardEl(p.card));
    var tag = document.createElement("span");
    tag.className = "ct-played__who";
    tag.textContent = g.names[p.who];
    wrap.appendChild(tag);
    return wrap;
  }

  function render() {
    var n = 4;
    // Seats round the table, with the person holding the device at the bottom.
    var box = $("cb-table-seats"), table = $("cb-table"), small = C.narrow(table), seatEls = [];
    var ring = box.querySelector(".fx-timer");        // the turn timer moves to the new seat label
    box.textContent = "";
    for (var i = 0; i < n; i++) {
      var pos = C.place(i, n, g.viewer, [41, 41]);
      var seat = C.seatEl(g.names[i], g.types[i], i, seatBadge(i),
        g.calls[i] === null ? "" : g.names[i] + ": won " + g.won[i] + " of " + g.calls[i] + " called");
      seat.className += (pos.k === 0 ? " ct-seat--me" : "") + (g.turn === i && g.phase !== "done" ? " is-turn" : "") + (g.away[i] ? " is-away" : "");
      seat.dataset.seat = i;
      if (ring && g.tSeat === i) seat.appendChild(ring);
      C.seatAt(seat, pos);
      box.appendChild(seat);
      seatEls[i] = Math.abs(pos.x - 50) > 25 ? seat : null;   // left and right players
    }

    // The trick: cards already on the table stay; a new one flies in from
    // the seat of the player who played it.
    var pile = $("cb-trick");
    var win = g.trick.length === 4 ? leader(g.trick).who : -1;
    var peek = !!(g.peek && g.last), list = peek ? g.last : g.trick, mode = peek ? "peek" : "live";
    var lw = list.length === 4 ? leader(list).who : -1;
    var layout = mode + g.viewer + (small ? "s" : "w");
    if (pile.dataset.layout !== layout) {
      pile.textContent = "";
      pile.dataset.layout = layout;
    }
    pile.dataset.mode = mode;
    var keys = list.map(function (p) { return key(p.card); });
    Array.prototype.slice.call(pile.children).forEach(function (el) {
      if (keys.indexOf(el.dataset.key) < 0) el.remove();
    });
    list.forEach(function (p) {
      var el = pile.querySelector('[data-key="' + key(p.card) + '"]');
      if (!el) {
        el = trickCard(p, lw, peek);
        if (small && seatEls[p.who]) C.under(table, seatEls[p.who], el);
        pile.appendChild(el);
        if (!peek) {
          var from = C.place(p.who, 4, g.viewer, [41, 41]);
          if (from.k === 0) from.y = 112;           // from your hand, below the table
          C.fly(el, from);
        }
      }
      el.classList.toggle("is-winner", p.who === lw);
    });
    $("cb-last").disabled = !g.last || g.phase !== "play";

    // The hand of the person at the bottom.
    var hand = $("cb-hand");
    var glide = window.Sfx && window.Sfx.flip ? window.Sfx.flip(hand) : function () {};
    hand.textContent = "";
    var me = g.viewer, cards = g.hands[me] || [];
    var mine = g.phase === "play" && g.turn === me && human(me) && g.trick.length < 4 && g.shown;
    var ok = mine ? legal(cards, g.trick) : [];
    cards.forEach(function (c) {
      var el;
      if (!g.shown) el = C.backEl();
      else {
        el = C.cardEl(c, "button");
        var can = ok.indexOf(c) >= 0;
        el.disabled = !can;
        if (mine) el.classList.add(can ? "is-legal" : "is-off");
        el.addEventListener("click", function () {
          if (can) play(me, c);
          else if (mine) { C.sfx("error"); flash(); }
        });
      }
      hand.appendChild(el);
    });
    fit(hand, cards.length);
    glide();
    // Drag to sort your hand, or drag a card onto the table to play it.
    if (g.shown && human(me)) C.dragSort(hand, {
      onMove: function (from, to) { C.move(g.hands[me], from, to); render(); },
      onDrop: function (from, target) {
        var c = g.hands[me][from];
        if (target.dataset.drop === "play" && mine && ok.indexOf(c) >= 0) play(me, c);
        else { if (mine) { C.sfx("error"); flash(); } render(); }
      }
    });

    // Calling.
    var calling = g.phase === "call" && g.turn === me && human(me) && g.shown;
    $("cb-call").hidden = !calling;
    if (calling) {
      var est = estimate(cards);
      $("cb-call-title").textContent = g.names[me] + ": how many tricks will you win?";
      $("cb-call-hint").textContent = "Suggested for your cards: " + est + ".";
      Array.prototype.forEach.call($("cb-call-buttons").children, function (b) {
        b.classList.toggle("is-suggested", +b.textContent === est);
      });
    }

    // Status.
    var msg = "", name = g.names[g.turn];
    if (g.phase === "call") msg = calling ? "Make your call." : name + " is calling…";
    else if (g.phase === "play") {
      if (g.peek && g.last) msg = "Last trick: " + g.names[leader(g.last).who] + " won it.";
      else if (g.trick.length === 4) msg = g.names[win] + " wins the trick.";
      else if (human(g.turn)) msg = name + ": " + (g.trick.length ? "play a highlighted card." : "lead any card.");
      else msg = name + " is playing…";
    } else msg = "Round over.";
    $("cb-status").textContent = (g.note ? g.note + " " : "") + msg;
    $("cb-round").textContent = "Round " + Math.min(g.round, ROUNDS) + " of " + ROUNDS;

    scores();
  }

  // Overlap the cards so the whole hand fits on one row.
  function fit(hand, count) {
    var first = hand.firstElementChild;
    if (!first || count < 2) { hand.style.removeProperty("--ov"); return; }
    var w = first.offsetWidth, room = hand.clientWidth - 12, gap = 6;
    // Space between cards (negative = overlap) so that the row just fits.
    var m = Math.min(gap, Math.floor((room - count * w) / (count - 1)));
    hand.style.setProperty("--ov", m + "px");
  }

  function scores() {
    var head = $("cb-score-head"), body = $("cb-scores"), foot = $("cb-score-total");
    head.innerHTML = "<th>Round</th>";
    foot.innerHTML = "<th>Total</th>";
    g.names.forEach(function (nm, i) {
      var th = document.createElement("th");
      th.className = "num";
      th.textContent = nm;
      head.appendChild(th);
      var td = document.createElement("td");
      td.className = "num ct-total";
      td.textContent = fmt(g.totals[i]);
      foot.appendChild(td);
    });
    body.textContent = "";
    g.history.forEach(function (h, r) {
      var tr = document.createElement("tr");
      var th = document.createElement("th");
      th.textContent = "Round " + (r + 1);
      tr.appendChild(th);
      h.pts.forEach(function (p, i) {
        var td = document.createElement("td");
        td.className = "num " + (p < 0 ? "is-bad" : "is-good");
        td.innerHTML = "<b></b><small></small>";
        td.firstChild.textContent = (p > 0 ? "+" : "") + fmt(p);
        td.lastChild.textContent = h.won[i] + " of " + h.calls[i];
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    if (!g.history.length) {
      body.innerHTML = '<tr><td colspan="5" class="ct-empty">Scores appear here after each round.</td></tr>';
    }
    var sc = body.closest(".ct-scroll");
    sc.scrollTop = sc.scrollHeight;
  }

  // Call buttons 1 to 8.
  (function () {
    var box = $("cb-call-buttons");
    for (var k = 1; k <= 8; k++) (function (k) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "btn btn--sm btn--ghost";
      b.textContent = k;
      b.addEventListener("click", function () {
        if (!g || g.phase !== "call" || !human(g.turn) || g.turn !== g.viewer || !g.shown) return;
        g.strikes[g.turn] = 0;
        doCall(g.turn, k);
      });
      box.appendChild(b);
    })(k);
  })();

  $("cb-start").addEventListener("click", function () { dropBars(); newGame(); });
  $("cb-next").addEventListener("click", function () { if (g.round >= ROUNDS) { dropBars(); newGame(); } else newRound(); });
  $("cb-new").addEventListener("click", function () {
    var playing = g && g.id && (g.round > 1 || g.phase === "play") && !(g.phase === "done" && g.round >= ROUNDS);
    var go = function () {
      if (g) g.id = 0;                    // stops the computer players
      stopClock();
      dropBars();
      $("cb-game").hidden = true;
      $("cb-setup").hidden = false;
      $("cb-setup").scrollIntoView({ block: "center" });
      var cover = document.querySelector("#cb-game .pass");
      if (cover) cover.remove();
    };
    if (window.Sfx && window.Sfx.askThen) window.Sfx.askThen(playing, "Leave this game and start a new one?", go);
    else if (!playing || window.confirm("Leave this game and start a new one?")) go();
  });
  $("cb-last").addEventListener("click", function () {
    if (!g.last || g.peek) return;
    g.peek = true;
    render();
    var id = g.id;
    setTimeout(function () { if (g.id === id) { g.peek = false; render(); } }, 2200);
  });
  window.addEventListener("resize", function () { if (g && !$("cb-game").hidden) fit($("cb-hand"), $("cb-hand").children.length); });
})();
