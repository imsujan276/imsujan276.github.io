/* Marriage (मेरिज): the 21-card rummy game of Nepal, for 2 to 5 players.

   Rules used here (after pagat.com and the common Nepali way of playing):
   - Three packs of 52 (156 cards), no printed jokers. 21 cards each. One card
     is laid face down as the maal (the tiplu); the next card starts the
     discard pile.
   - On a turn: take the top card of the deck or of the discard pile, then
     discard one card. A card taken from the pile cannot be thrown back on the
     same turn.
   - Melds: pure sequence (3 or more in a row, one suit; A-2-3 and Q-K-A, never
     K-A-2), tunnela (three identical cards), trial (3 or 4 of a rank, all
     different suits).
   - To see the maal, show 3 pure sequences or tunnelas (or 7 dublees: pairs of
     identical cards). They are laid down and stay down.
   - Once you have seen the maal, these are jokers (wild): the tiplu, the poplu
     and jhiplu (one rank above and below, same suit), the alter (same rank, the
     other suit of the same colour) and the ordinary jokers (same rank, the
     other colour). A player who has seen the maal cannot take a joker from the
     discard pile.
   - Finish on a later turn: after drawing, every card but one forms melds
     (jokers allowed), and the last card is discarded. A dublee player
     finishes with an 8th dublee.
   - Maal points and the settlement are in score() below. */
(function () {
  "use strict";

  var SUITS = ["S", "H", "C", "D"];
  var SYMBOL = { S: "♠", H: "♥", C: "♣", D: "♦" };
  var RANK = { 11: "J", 12: "Q", 13: "K", 14: "A" };
  var ALTER = { S: "C", C: "S", H: "D", D: "H" };
  var HAND = 21;
  var RESHUFFLES = 2;            // the deck may be rebuilt twice; the third time it runs out, the round is a draw

  function key(c) { return c.s + c.r; }
  function name(c) { return (RANK[c.r] || String(c.r)) + SYMBOL[c.s]; }
  function same(a, b) { return a.s === b.s && a.r === b.r; }
  function up(r) { return r === 14 ? 2 : r + 1; }
  function down(r) { return r === 2 ? 14 : r - 1; }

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

  function fullDeck() {
    var d = [], id = 0;
    for (var k = 0; k < 3; k++) SUITS.forEach(function (s) { for (var r = 2; r <= 14; r++) d.push({ s: s, r: r, id: id++ }); });
    return d;
  }

  /* --- Maal: which cards are jokers once the tiplu is seen ----------------------- */

  function maalKind(c, t) {
    if (!t) return null;
    if (c.r === t.r) return c.s === t.s ? "tiplu" : c.s === ALTER[t.s] ? "alter" : "joker";
    if (c.s === t.s) {
      if (c.r === up(t.r)) return "poplu";
      if (c.r === down(t.r)) return "jhiplu";
    }
    return null;
  }
  function isWild(c, t) { return !!t && maalKind(c, t) !== null; }

  /* --- One group of cards --------------------------------------------------------- */

  // Can these natural ranks (distinct, 2..14) sit in a run of `len` cards? Ace is 1 or 14.
  function seqFits(ranks, len) {
    if (len > 14) return false;
    if (!ranks.length) return true;
    var tries = [ranks];
    if (ranks.indexOf(14) >= 0) tries.push(ranks.map(function (r) { return r === 14 ? 1 : r; }));
    return tries.some(function (rs) {
      var lo = Math.min.apply(null, rs), hi = Math.max.apply(null, rs);
      return hi - lo + 1 <= len;
    });
  }
  function distinct(list) {
    for (var i = 0; i < list.length; i++) if (list.indexOf(list[i]) !== i) return false;
    return true;
  }
  function seqOk(nat, len) {
    if (!nat.every(function (c) { return c.s === nat[0].s; })) return false;
    var rs = nat.map(function (c) { return c.r; });
    return distinct(rs) && seqFits(rs, len);
  }
  function trialOk(nat) {
    return nat.every(function (c) { return c.r === nat[0].r; }) && distinct(nat.map(function (c) { return c.s; }));
  }

  // "tunnela", "pure", "trial", "seq" (with jokers), "jtrial" (with jokers),
  // "joker" (all jokers), "dublee" (two identical cards) or null. `t` is the
  // tiplu for a player who has seen it, otherwise null (no jokers).
  function classify(cards, t) {
    var n = cards.length;
    if (n === 2) return same(cards[0], cards[1]) ? "dublee" : null;
    if (n < 3) return null;
    if (n === 3 && same(cards[0], cards[1]) && same(cards[1], cards[2])) return "tunnela";
    if (seqOk(cards, n)) return "pure";
    if (n <= 4 && trialOk(cards)) return "trial";
    if (!t) return null;
    var nat = cards.filter(function (c) { return !isWild(c, t); });
    if (nat.length === n) return null;
    if (!nat.length) return "joker";
    if (n <= 4 && trialOk(nat)) return "jtrial";
    if (seqOk(nat, n)) return "seq";
    return null;
  }
  var LABEL = {
    tunnela: "Tunnela", pure: "Pure sequence", trial: "Trial", seq: "Sequence with joker",
    jtrial: "Trial with joker", joker: "Joker set", dublee: "Dublee"
  };
  function isPureKind(k) { return k === "pure" || k === "tunnela"; }

  /* --- Counting grids for the searches ------------------------------------------- */
  // cnt[suit 0..3][rank 2..14] = number of copies.

  function grid(cards) {
    var g = [];
    for (var s = 0; s < 4; s++) { g.push([]); for (var r = 0; r <= 14; r++) g[s].push(0); }
    cards.forEach(function (c) { g[SUITS.indexOf(c.s)][c.r]++; });
    return g;
  }
  function gridKey(g, w) {
    var out = "";
    for (var s = 0; s < 4; s++) for (var r = 2; r <= 14; r++) out += g[s][r];
    return out + "|" + w;
  }
  function firstNatural(g) {
    for (var s = 0; s < 4; s++) for (var r = 2; r <= 14; r++) if (g[s][r]) return [s, r];
    return null;
  }

  // Every meld that holds the natural card (s, r), using up to w jokers.
  // Each option: { take: [[s, r], …] (naturals, including the card itself), wild: m }.
  function options(g, s, r, w) {
    var out = [];
    if (g[s][r] >= 3) out.push({ take: [[s, r], [s, r], [s, r]], wild: 0 });
    // Trials: other suits of the same rank, plus jokers, 3 or 4 cards.
    var others = [];
    for (var o = 0; o < 4; o++) if (o !== s && g[o][r]) others.push(o);
    for (var mask = 0; mask < 1 << others.length; mask++) {
      var take = [[s, r]];
      others.forEach(function (o, k) { if (mask & 1 << k) take.push([o, r]); });
      var k = take.length;
      for (var m = Math.max(0, 3 - k); m <= Math.min(w, 4 - k); m++) out.push({ take: take, wild: m });
    }
    // Sequences in suit s that hold this card.
    var spots = r === 14 ? [1, 14] : [r];
    spots.forEach(function (pos) {
      for (var lo = pos; lo >= 1; lo--) {
        var minHi = Math.max(pos, lo + 2), any = false;
        if (minHi > 14) continue;
        for (var hi = minHi; hi <= 14 && hi - lo < 14; hi++) {
          if (!seqWindow(g, s, pos, lo, hi, w, out)) break;
          any = true;
        }
        // Once the window only grows to the left, a too-short supply stays too short.
        if (!any && lo <= pos - 2) break;
      }
    });
    return out;
  }

  // Adds the ways to fill positions lo..hi of suit s (the card itself at pos).
  // Returns false when even the most natural filling needs more than w jokers.
  function seqWindow(g, s, pos, lo, hi, w, out) {
    if (hi > 14) return false;
    var left = g[s].slice(), avail = [], missing = 0;
    left[pos === 1 ? 14 : pos]--;
    for (var p = lo; p <= hi; p++) {
      if (p === pos) continue;
      var rk = p === 1 ? 14 : p;
      if (left[rk] > 0) { left[rk]--; avail.push(rk); } else missing++;
    }
    if (missing > w) return false;
    if (!out) return true;
    var spare = w - missing, own = [s, pos === 1 ? 14 : pos];
    // Any natural in the window may also be left out and covered by a joker.
    (function pick(i, chosen, used) {
      if (i === avail.length) {
        out.push({ take: [own].concat(chosen.map(function (rk) { return [s, rk]; })), wild: missing + used });
        return;
      }
      pick(i + 1, chosen.concat([avail[i]]), used);
      if (used < spare) pick(i + 1, chosen, used + 1);
    })(0, [], 0);
    return true;
  }

  // Results of the searches depend only on the cards, so they are kept between calls.
  var MEMO = { exact: new Map(), loose: new Map() };
  function memoFor(kind) {
    if (MEMO[kind].size > 100000) MEMO[kind] = new Map();
    return MEMO[kind];
  }

  function apply(g, take, sign) { take.forEach(function (t) { g[t[0]][t[1]] += sign; }); }

  // Exact: can all naturals in g and all w jokers be split into melds?
  // Returns a list of melds ({ take, wild }) or null.
  function exact(g, w, memo) {
    var f = firstNatural(g);
    if (!f) return w === 0 ? [] : w >= 3 ? [{ take: [], wild: w }] : null;
    var k = gridKey(g, w);
    if (memo.has(k)) return memo.get(k);
    var res = null, opts = options(g, f[0], f[1], w);
    for (var i = 0; i < opts.length && !res; i++) {
      apply(g, opts[i].take, -1);
      var sub = exact(g, w - opts[i].wild, memo);
      apply(g, opts[i].take, 1);
      if (sub) res = [opts[i]].concat(sub);
    }
    memo.set(k, res);
    return res;
  }

  // Fewest natural cards left out of melds (jokers are never counted).
  // Returns { left, melds }.
  function loose(g, w, memo) {
    var f = firstNatural(g);
    if (!f) return { left: 0, melds: w >= 3 ? [{ take: [], wild: w }] : [] };
    var k = gridKey(g, w);
    if (memo.has(k)) return memo.get(k);
    g[f[0]][f[1]]--;
    var skip = loose(g, w, memo);
    g[f[0]][f[1]]++;
    var best = { left: skip.left + 1, melds: skip.melds };
    var opts = options(g, f[0], f[1], w);
    for (var i = 0; i < opts.length && best.left > 0; i++) {
      apply(g, opts[i].take, -1);
      var sub = loose(g, w - opts[i].wild, memo);
      apply(g, opts[i].take, 1);
      if (sub.left < best.left) best = { left: sub.left, melds: [opts[i]].concat(sub.melds) };
    }
    memo.set(k, best);
    return best;
  }

  // Turns abstract melds back into the player's real cards.
  function realize(melds, cards, t) {
    var pool = {}, wilds = [];
    cards.forEach(function (c) {
      if (isWild(c, t)) wilds.push(c);
      else (pool[key(c)] = pool[key(c)] || []).push(c);
    });
    return melds.map(function (m) {
      var out = m.take.map(function (tk) { return pool[SUITS[tk[0]] + tk[1]].pop(); });
      for (var i = 0; i < m.wild; i++) out.push(wilds.pop());
      return sortGroup(out, t);
    });
  }

  // Puts a meld in reading order: a run low to high with its jokers in the gaps.
  function sortGroup(cards, t) {
    var nat = cards.filter(function (c) { return !isWild(c, t); });
    var wild = cards.filter(function (c) { return isWild(c, t); });
    if (nat.length > 1 && nat.every(function (c) { return c.s === nat[0].s; }) && !same(nat[0], nat[1])) {
      // Ace counts low when that makes the run shorter (A-2-3 rather than …-K-A).
      var span = function (lowAce) {
        var rs = nat.map(function (c) { return c.r === 14 && lowAce ? 1 : c.r; });
        return Math.max.apply(null, rs) - Math.min.apply(null, rs);
      };
      var lowAce = span(true) < span(false);
      var rk = function (c) { return c.r === 14 && lowAce ? 1 : c.r; };
      nat.sort(function (a, b) { return rk(a) - rk(b); });
      var out = [nat[0]];
      for (var i = 1; i < nat.length; i++) {
        for (var gap = rk(nat[i]) - rk(nat[i - 1]) - 1; gap > 0 && wild.length; gap--) out.push(wild.shift());
        out.push(nat[i]);
      }
      return out.concat(wild);
    }
    return nat.concat(wild);
  }

  // Can this hand (after drawing) finish? Every card but one in melds, the
  // last one discarded. `keep` is a card id that may not be discarded.
  // Returns { melds: [[cards]], discard } or null.
  function finishPlan(cards, t, keep) {
    var tried = {};
    for (var i = 0; i < cards.length; i++) {
      var d = cards[i];
      if (d.id === keep) continue;
      var wild = isWild(d, t), tag = wild ? "W" : key(d);
      if (tried[tag]) continue;
      tried[tag] = true;
      var rest = cards.filter(function (c) { return c !== d; });
      var nat = rest.filter(function (c) { return !isWild(c, t); });
      var melds = exact(grid(nat), rest.length - nat.length, memoFor("exact"));
      if (melds) return { melds: realize(melds, rest, t), discard: d };
    }
    return null;
  }

  // Natural cards left out of melds at best (smaller is better) and the melds.
  function bestMelds(cards, t) {
    var nat = cards.filter(function (c) { return !isWild(c, t); });
    var res = loose(grid(nat), cards.length - nat.length, memoFor("loose"));
    return { left: res.left, melds: realize(res.melds, cards, t) };
  }

  /* --- Seeing the maal: pure sequences and tunnelas only, no jokers --------------- */

  // Most pure melds of three (runs of 3 and tunnelas) that fit in the hand at once.
  // Melds never mix suits, so each suit is searched on its own.
  function purePlan(cards) {
    var melds = [];
    SUITS.forEach(function (s) {
      var cnt = [];
      for (var r = 0; r <= 14; r++) cnt.push(0);
      cards.forEach(function (c) { if (c.s === s) cnt[c.r]++; });
      var memo = new Map();
      var best = (function solve() {
        var r = 2;
        while (r <= 14 && !cnt[r]) r++;
        if (r > 14) return [];
        var k = cnt.join("");
        if (memo.has(k)) return memo.get(k);
        cnt[r]--;
        var res = solve();
        cnt[r]++;
        var tryMeld = function (rs) {
          var need = {};
          rs.forEach(function (x) { need[x] = (need[x] || 0) + 1; });
          for (var x in need) if (cnt[x] < need[x]) return;
          rs.forEach(function (x) { cnt[x]--; });
          var sub = solve();
          rs.forEach(function (x) { cnt[x]++; });
          if (sub.length + 1 > res.length) res = [rs].concat(sub);
        };
        tryMeld([r, r, r]);
        if (r <= 12) tryMeld([r, r + 1, r + 2]);
        if (r === 2) tryMeld([14, 2, 3]);
        memo.set(k, res);
        return res;
      })();
      best.forEach(function (rs) { melds.push(rs.map(function (r) { return s + r; })); });
    });
    // Back to real cards.
    var pool = {};
    cards.forEach(function (c) { (pool[key(c)] = pool[key(c)] || []).push(c); });
    return melds.map(function (m) { return sortGroup(m.map(function (k) { return pool[k].pop(); }), null); });
  }

  // Three pure melds to show (tunnelas first: they score), or null.
  function pureShow(cards) {
    var plan = purePlan(cards);
    if (plan.length < 3) return null;
    plan.sort(function (a, b) { return (classify(b, null) === "tunnela") - (classify(a, null) === "tunnela"); });
    return plan.slice(0, 3);
  }

  // Dublees: pairs of identical cards (one pair per card; three packs give at most one pair).
  function dublees(cards) {
    var by = {}, out = [];
    cards.forEach(function (c) { (by[key(c)] = by[key(c)] || []).push(c); });
    Object.keys(by).forEach(function (k) { if (by[k].length >= 2) out.push(by[k].slice(0, 2)); });
    return out;
  }

  /* --- Scoring --------------------------------------------------------------------- */

  var TIPLU = [0, 3, 7], POPLU = [0, 2, 5, 10], ALTERS = [0, 5, 15, 25], MARRIAGE = [0, 10, 30];
  var TUNNELA = { none: 5, joker: 10, poplu: 20, jhiplu: 20, alter: 35, tiplu: 35 };

  // Maal points of one player who has seen the maal: hand and shown cards.
  // Returns { pts, parts: ["Tiplu 3", …] }.
  function maalPoints(hand, shown, t) {
    var parts = [], pts = 0, used = {};
    shown.forEach(function (m) {
      if (classify(m, null) !== "tunnela") return;
      var kind = maalKind(m[0], t) || "none";
      var v = TUNNELA[kind];
      pts += v;
      parts.push("Tunnela " + name(m[0]) + " " + v);
      m.forEach(function (c) { used[c.id] = true; });
    });
    var all = hand.concat([].concat.apply([], shown)).filter(function (c) { return !used[c.id]; });
    var n = { tiplu: 0, poplu: 0, jhiplu: 0, alter: 0 };
    all.forEach(function (c) { var k = maalKind(c, t); if (k in n) n[k]++; });
    var m = Math.min(n.tiplu, n.poplu, n.jhiplu, 2);
    if (m) { pts += MARRIAGE[m]; parts.push((m > 1 ? "2 marriages " : "Marriage ") + MARRIAGE[m]); }
    var add = function (label, table, k) {
      var c = Math.min(k, table.length - 1);
      if (c > 0) { pts += table[c]; parts.push(label + (c > 1 ? " ×" + c : "") + " " + table[c]); }
    };
    add("Tiplu", TIPLU, n.tiplu - m);
    add("Poplu", POPLU, n.poplu - m);
    add("Jhiplu", POPLU, n.jhiplu - m);
    add("Alter", ALTERS, n.alter);
    return { pts: pts, parts: parts };
  }

  // Points for the round. Every player who has seen the maal counts maal
  // points (others count 0). With T the total, n players and S a player's
  // maal: each loser scores n×S − T − w, where w is 3 (seen) or 10 (not seen),
  // plus 5 if the winner finished with dublees. The winner scores what the
  // others lose, so the round adds up to zero.
  function score(st) {
    var n = st.n, t = st.maal, win = st.winner;
    var maal = st.hands.map(function (h, i) { return st.seen[i] ? maalPoints(h, st.shown[i], t) : { pts: 0, parts: [] }; });
    var T = maal.reduce(function (a, m) { return a + m.pts; }, 0);
    var pts = [], total = 0;
    for (var i = 0; i < n; i++) {
      if (i === win) { pts.push(0); continue; }
      var w = (st.seen[i] ? 3 : 10) + (st.mode[win] === "dublee" ? 5 : 0);
      var p = n * maal[i].pts - T - w;
      pts.push(p);
      total += p;
    }
    pts[win] = -total;
    return { pts: pts, maal: maal, total: T };
  }

  /* --- A round ---------------------------------------------------------------------- */

  function newRound(n, dealer) {
    var deck = shuffle(fullDeck()), hands = [];
    for (var i = 0; i < n; i++) hands.push(deck.splice(0, HAND));
    var maal = deck.pop();
    var pile = [deck.pop()];
    var first = (dealer + 1) % n;
    return {
      n: n, dealer: dealer, turn: first, phase: "draw", hands: hands,
      shown: hands.map(function () { return []; }), seen: hands.map(function () { return false; }),
      mode: hands.map(function () { return null; }), seenTurn: hands.map(function () { return -1; }),
      stock: deck, pile: pile, maal: maal, taken: null, turnNo: 0, reshuffles: 0, winner: -1, result: null, last: null
    };
  }

  function tipluFor(st, i) { return st.seen[i] ? st.maal : null; }

  // May player i take the top of the discard pile? { ok, why }
  function canTakePile(st, i) {
    var top = st.pile[st.pile.length - 1];
    if (!top) return { ok: false, why: "The discard pile is empty." };
    if (st.seen[i] && isWild(top, st.maal)) return { ok: false, why: "You have seen the maal, so you cannot take a joker from the pile." };
    if (st.mode[i] === "dublee" && !st.hands[i].some(function (c) { return same(c, top); })) {
      return { ok: false, why: "After showing dublees you may take from the pile only to make your 8th dublee." };
    }
    return { ok: true };
  }

  function draw(st, fromPile) {
    var i = st.turn, c;
    if (fromPile) { c = st.pile.pop(); st.taken = c.id; } else { c = st.stock.pop(); st.taken = null; }
    st.hands[i].push(c);
    st.phase = "act";
    st.last = { who: i, drew: fromPile ? "pile" : "deck", card: c };
    return c;
  }

  // What player i may show now (after drawing, before seeing): { kind, melds } or null.
  function showable(st, i) {
    if (st.seen[i] || st.phase !== "act") return null;
    var h = st.hands[i], p = pureShow(h);
    if (p) return { kind: "melds", melds: p };
    var d = dublees(h);
    if (d.length >= 7) return { kind: "dublee", melds: d.slice(0, 7) };
    return null;
  }

  // Lays the melds down; the player sees the maal.
  function show(st, i, kind, melds) {
    var ids = {};
    melds.forEach(function (m) { m.forEach(function (c) { ids[c.id] = true; }); });
    st.hands[i] = st.hands[i].filter(function (c) { return !ids[c.id]; });
    st.shown[i] = melds.map(function (m) { return m.slice(); });
    st.seen[i] = true;
    st.mode[i] = kind;
    st.seenTurn[i] = st.turnNo;
  }

  // Checks a show the player built: three pure melds, or seven dublees.
  function validShow(kind, melds) {
    if (kind === "melds") return melds.length === 3 && melds.every(function (m) { return isPureKind(classify(m, null)); });
    if (kind === "dublee") return melds.length === 7 && melds.every(function (m) { return classify(m, null) === "dublee"; }) &&
      distinct(melds.map(function (m) { return key(m[0]); }));
    return false;
  }

  // Can the player whose turn it is finish now? { melds, discard } or null.
  function finishable(st, i) {
    if (st.phase !== "act" || !st.seen[i] || st.seenTurn[i] >= st.turnNo) return null;
    var h = st.hands[i];
    if (st.mode[i] === "dublee") {
      var d = dublees(h)[0];
      if (!d) return null;
      var rest = h.filter(function (c) { return d.indexOf(c) < 0; });
      var out = rest.filter(function (c) { return c.id !== st.taken; })[0];
      return { melds: [d], discard: out, dublee: true };
    }
    return finishPlan(h, st.maal, st.taken);
  }

  function finish(st, plan) {
    var i = st.turn;
    st.hands[i] = st.hands[i].filter(function (c) { return c !== plan.discard; });
    st.pile.push(plan.discard);
    st.winner = i;
    st.phase = "over";
    st.finalMelds = plan.melds;
    st.result = score(st);
    return st.result;
  }

  // Throws a card; the turn passes. Handles an empty deck.
  function discard(st, card) {
    var i = st.turn;
    if (card.id === st.taken) throw new Error("Cannot discard the card just taken from the pile");
    st.hands[i] = st.hands[i].filter(function (c) { return c !== card; });
    st.pile.push(card);
    st.last = { who: i, threw: card, drew: st.last && st.last.who === i ? st.last.drew : null };
    st.taken = null;
    st.turnNo++;
    st.turn = (i + 1) % st.n;
    st.phase = "draw";
    if (!st.stock.length) {
      if (st.reshuffles >= RESHUFFLES || st.pile.length < 2) {
        st.phase = "over";
        st.winner = -1;
        st.result = { draw: true, pts: st.hands.map(function () { return 0; }) };
        return "draw";
      }
      var top = st.pile.pop();
      st.stock = shuffle(st.pile);
      st.pile = [top];
      st.reshuffles++;
      return "reshuffle";
    }
    return "next";
  }

  /* --- Computer players ----------------------------------------------------------- */

  // How well a card fits with the others (only plain card links, no jokers).
  function links(c, cards) {
    var v = 0;
    cards.forEach(function (o) {
      if (o === c) return;
      if (same(o, c)) v += 3;
      else if (o.s === c.s) {
        var d = Math.abs(o.r - c.r);
        if (c.r === 14 || o.r === 14) d = Math.min(d, Math.abs((o.r === 14 ? 1 : o.r) - (c.r === 14 ? 1 : c.r)));
        if (d === 1) v += 2;
        else if (d === 2) v += 1;
      }
    });
    return Math.min(v, 6);
  }

  // Value of a hand before seeing the maal: pure melds first, then near-melds.
  function preValue(cards) {
    var plan = purePlan(cards), used = {};
    plan.forEach(function (m) { m.forEach(function (c) { used[c.id] = true; }); });
    var rest = cards.filter(function (c) { return !used[c.id]; });
    var v = Math.min(plan.length, 3) * 40 + Math.max(0, plan.length - 3) * 12;
    rest.forEach(function (c) { v += links(c, rest); });
    return v;
  }

  function dubleeValue(cards) {
    var d = dublees(cards).length;
    return d * 20 + cards.length - new Set(cards.map(key)).size;
  }

  function wantsDublee(st, i) {
    if (st.mode[i]) return st.mode[i] === "dublee";
    var h = st.hands[i], d = dublees(h).length, p = purePlan(h).length;
    return d >= 6 || d >= 5 && p <= 1;
  }

  // Cost of a hand after seeing (lower is better): loose cards, then weak links.
  function seenCost(cards, t) {
    return bestMelds(cards, t).left;
  }

  function pickDiscard(st, i) {
    var h = st.hands[i], t = tipluFor(st, i), best = null, bestCost = Infinity, tried = {};
    var dub = st.mode[i] === "dublee" || !st.seen[i] && wantsDublee(st, i);
    var baseLinks = {};
    h.forEach(function (c) { baseLinks[c.id] = links(c, h); });
    h.forEach(function (c) {
      if (c.id === st.taken) return;
      var tag = key(c);
      if (tried[tag]) return;
      tried[tag] = true;
      var rest = h.filter(function (x) { return x !== c; }), cost;
      if (st.mode[i] === "dublee") {
        // Keep maal (points) and any card that could still pair.
        cost = (maalKind(c, t) ? 5 : 0) - c.r / 100;
      } else if (dub) cost = -dubleeValue(rest) * 10 + baseLinks[c.id] - c.r / 100;
      else if (!st.seen[i]) cost = -preValue(rest) * 10 + baseLinks[c.id] - c.r / 100;
      else {
        cost = seenCost(rest, t) * 100 + (isWild(c, t) ? 500 : 0) + baseLinks[c.id] * 3 - c.r / 100;
      }
      if (cost < bestCost) { bestCost = cost; best = c; }
    });
    return best;
  }

  // Take the top of the pile?
  function wantsPile(st, i) {
    var chk = canTakePile(st, i);
    if (!chk.ok) return false;
    var h = st.hands[i], top = st.pile[st.pile.length - 1], t = tipluFor(st, i);
    if (st.mode[i] === "dublee") return true;              // only allowed when it makes the 8th dublee
    var withTop = h.concat([top]);
    if (!st.seen[i] && wantsDublee(st, i)) {
      var cnt = h.filter(function (c) { return same(c, top); }).length;
      return cnt === 1;
    }
    if (!st.seen[i]) {
      var now = preValue(h), best = -Infinity;
      withTop.forEach(function (c) {
        if (c === top) return;
        best = Math.max(best, preValue(withTop.filter(function (x) { return x !== c; })));
      });
      return best >= now + 8;
    }
    var cur = seenCost(h, t), bestC = Infinity, tried = {};
    withTop.forEach(function (c) {
      if (c === top || tried[key(c)]) return;
      tried[key(c)] = true;
      bestC = Math.min(bestC, seenCost(withTop.filter(function (x) { return x !== c; }), t));
    });
    return bestC < cur;
  }

  // A whole computer turn, in two steps so the page can show each one.
  function aiDraw(st) {
    var i = st.turn;
    return draw(st, wantsPile(st, i));
  }

  // After drawing: show, finish or discard. Returns { action, … }.
  function aiAct(st) {
    var i = st.turn;
    var plan = finishable(st, i);
    if (plan) return { action: "finish", plan: plan };
    var sh = showable(st, i);
    if (sh) show(st, i, sh.kind, sh.melds);
    var card = pickDiscard(st, i);
    return { action: "discard", card: card, showed: sh ? sh.kind : null };
  }

  // A turn for a person whose time ran out: draw from the deck (if they have not
  // drawn yet), then the discard the computer would choose. Never a show or finish.
  function autoTurn(st) {
    if (st.phase === "draw") draw(st, false);
    return pickDiscard(st, st.turn);
  }

  var api = {
    autoTurn: autoTurn, SUITS: SUITS, HAND: HAND, RESHUFFLES: RESHUFFLES, LABEL: LABEL, key: key, name: name, same: same, up: up, down: down,
    fullDeck: fullDeck, shuffle: shuffle, maalKind: maalKind, isWild: isWild, classify: classify, isPureKind: isPureKind,
    finishPlan: finishPlan, bestMelds: bestMelds, purePlan: purePlan, pureShow: pureShow, dublees: dublees,
    maalPoints: maalPoints, score: score, newRound: newRound, tipluFor: tipluFor, canTakePile: canTakePile, draw: draw,
    showable: showable, show: show, validShow: validShow, finishable: finishable, finish: finish, discard: discard,
    pickDiscard: pickDiscard, wantsPile: wantsPile, aiDraw: aiDraw, aiAct: aiAct, sortGroup: sortGroup
  };
  if (typeof module !== "undefined") { module.exports = api; return; }
  /* --- Page -------------------------------------------------------------------- */

  var $ = function (id) { return document.getElementById(id); };
  if (!$("mr-table") || !window.Cards) return;
  var C = window.Cards;
  var T = { draw: 650, act: 850 };            // computer pace, in ms
  var SHORT = {
    tunnela: "Tunnela", pure: "Pure sequence", trial: "Trial", seq: "Joker sequence",
    jtrial: "Joker trial", joker: "Jokers", dublee: "Dublee"
  };
  var TINY = {
    tunnela: "Tunnela", pure: "Pure seq", trial: "Trial", seq: "Joker seq",
    jtrial: "Joker trial", joker: "Jokers", dublee: "Dublee"
  };
  var KIND_NAME = { tiplu: "tiplu", poplu: "poplu", jhiplu: "jhiplu", alter: "alter", joker: "joker" };

  var seats = C.setup($("mr-seats"), {
    max: 5, min: 2, start: ["human", "cpu", "cpu", "off", "off"], storageKey: "mr-seats"
  });
  var g = null;                                // the session
  var st = null;                               // the round (engine state)
  var sortBy = "suit";
  try { sortBy = localStorage.getItem("mr-sort") === "rank" ? "rank" : "suit"; } catch (e) { sortBy = "suit"; }

  var TT = window.Sfx && window.Sfx.timer ? window.Sfx.timer : null;
  var TURN = 30;                               // seconds per turn, draw and discard together (Normal speed)
  if (TT) TT.picker($("mr-speed"), function () { if (g && g.id && !$("mr-game").hidden) arm(); });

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
  function buzzEnd() { if (window.Sfx && window.Sfx.endTurn) window.Sfx.endTurn(); }

  function newGame() {
    var types = seats.types();
    var humans = [];
    types.forEach(function (t, i) { if (t === "human") humans.push(i); });
    stopClock();
    g = {
      id: Math.random(), types: types, names: C.names(types), humans: humans, n: types.length,
      round: 0, totals: types.map(function () { return 0; }), history: [],
      viewer: humans.length ? humans[0] : 0, shown: humans.length <= 1,
      step: 0, tok: 0, strikes: types.map(function () { return 0; }), away: types.map(function () { return false; }), bars: [], tnote: ""
    };
    $("mr-setup").hidden = true;
    $("mr-game").hidden = false;
    $("mr-results").hidden = false;
    startRound();
    $("marriage").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function startRound() {
    g.round++;
    st = newRound(g.n, (g.round + g.n - 2) % g.n);
    g.groups = st.hands.map(function () { return []; });
    g.custom = st.hands.map(function () { return null; });
    g.sel = {};
    g.fresh = null;
    g.note = "";
    $("mr-summary").hidden = true;
    dealSound();
    if (!g.humans.length) g.viewer = 0;
    step();
  }

  // Before a person's turn: with several people at the device, cover the cards.
  function ready(i, go0) {
    var go = function () {
      go0();
      if (window.Sfx && window.Sfx.turn) window.Sfx.turn({ el: document.querySelector("#mr-table-seats .ct-seat--me") || $("mr-hand") });
      clock(i);
    };
    if (g.humans.length <= 1 || (g.viewer === i && g.shown)) { g.viewer = i; g.shown = true; return go(); }
    g.viewer = i;
    g.shown = false;
    g.sel = {};
    render();
    var cover = coverClock(i);
    C.sfx("turn");
    C.pass($("mr-game"), g.names[i], null, function () {
      clearTimeout(cover);
      g.shown = true;
      go();
    });
  }
  function hide() { if (people().length > 1) g.shown = false; }

  /* --- Turn timer ------------------------------------------------------------------
     A person's turn (draw and discard) has a countdown round their seat
     (Sfx.timer). When it runs out the game plays for them: it draws from the deck
     and throws the card the computer would throw (never a show or finish).
     Three timeouts in a row and the seat is away: the computer plays it until
     the person taps I'm back. Computer turns get a quiet safety limit. */

  function stopClock() { if (TT) TT.stop(); }
  function seatOf(i) { return document.querySelector('#mr-table-seats [data-seat="' + i + '"]'); }
  function acted() { if (g && human(g.viewer)) g.strikes[g.viewer] = 0; }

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
      var cover = document.querySelector("#mr-game .pass");
      if (cover) cover.remove();
      timeUp(i);
    }, 60000);
  }

  function timeUp(i) {
    if (st.phase === "over" || st.turn !== i) return;
    g.strikes[i]++;
    say("Time up: auto move for " + g.names[i] + ".");
    if (g.strikes[i] >= 3) goAway(i);
    var card = autoTurn(st);
    doDiscard(i, card);
  }

  // A short note in front of the status line for a few seconds.
  function say(text) {
    var id = g.id;
    g.tnote = text;
    setTimeout(function () {
      if (!g || g.id !== id || g.tnote !== text) return;
      g.tnote = "";
      var el = $("mr-status");
      if (el.textContent.indexOf(text) === 0) el.textContent = el.textContent.slice(text.length).trim();
    }, 4000);
  }

  function goAway(i) {
    g.away[i] = true;
    if (!TT) return;
    var id = g.id;
    g.bars[i] = TT.away($("mr-game"), g.names[i], function () { if (g && g.id === id) back(i); });
  }

  function back(i) {
    if (!g.away[i]) return;
    g.away[i] = false;
    g.strikes[i] = 0;
    g.bars[i] = null;
    // The computer was about to play for them: their own turn starts (or goes on) instead.
    if (g.pending === i && st.phase !== "over") {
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
    g.pending = st.turn;
    g.pendingGo = go;
    setTimeout(go, ms);
    if (TT) TT.start({ seconds: TURN, cpu: true, onTimeout: go });
  }

  // (Re)starts the timer that fits the moment: after a speed change, or when the page shows again.
  function arm() {
    if (!TT || !g || !g.id || !st || st.phase === "over") return;
    if (g.pendingGo) TT.start({ seconds: TURN, cpu: true, onTimeout: g.pendingGo });
    else if (human(st.turn) && g.viewer === st.turn && g.shown) clock(st.turn);
  }

  document.addEventListener("visibilitychange", function () {
    if (!TT || !g || !g.id || $("mr-game").hidden) return;
    if (document.hidden) stopClock(); else arm();
  });

  function step() {
    render();
    if (st.phase === "over") return;
    var i = st.turn;
    if (human(i)) return ready(i, render);
    cpuTurn(function () {
      var top = st.pile[st.pile.length - 1];
      var c = aiDraw(st);
      g.note = g.names[i] + (st.last.drew === "pile" ? " took " + name(c) + " from the pile." : " drew from the deck.");
      C.sfx("pick");
      render();
      if (st.last.drew === "pile") flyPile(null, true, top);
      cpuTurn(function () {
        var act = aiAct(st);
        if (act.action === "finish") return doFinish(act.plan);
        if (act.showed) {
          C.sfx("flip");
          g.note = g.names[i] + (act.showed === "dublee" ? " showed 7 dublees and saw the maal." : " showed 3 sequences and saw the maal.");
          g.showed = true;
        }
        doDiscard(i, act.card);
      }, T.act);
    }, T.draw);
  }

  function doDiscard(i, card) {
    stopClock();
    g.step++;
    var r = discard(st, card);
    C.sfx("discard");
    if (person(i)) { g.sel = {}; g.fresh = null; prune(i, 2); hide(); }
    g.note = (g.showed ? g.note + " " : "") + g.names[i] + " threw " + name(card) + ".";
    g.showed = false;
    if (r === "reshuffle") { g.note = "The deck ran out: the pile was shuffled into a new deck (" + st.reshuffles + " of " + api.RESHUFFLES + ")."; C.sfx("shuffle"); }
    render();
    flyPile(i);
    if (r === "draw") return endRound();
    step();
  }

  function doFinish(plan) {
    var i = st.turn;
    stopClock();
    g.step++;
    finish(st, plan);
    g.groups[i] = plan.melds.map(function (m) { return m.map(function (c) { return c.id; }); });
    g.sel = {};
    g.shown = true;
    render();
    flyPile(i);
    endRound();
  }

  /* Card movement --------------------------------------------------------------- */

  // A card flies to (or from) the discard pile: from a seat, or from the pile to a seat.
  function flyPile(who, toSeat, card) {
    var table = $("mr-table"), pileEl = $("mr-discard");
    if (!pileEl || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var t = table.getBoundingClientRect(), r = pileEl.querySelector(".card") ? pileEl.querySelector(".card").getBoundingClientRect() : pileEl.getBoundingClientRect();
    if (!t.width) return;
    var at = { x: (r.left + r.width / 2 - t.left) / t.width * 100, y: (r.top + r.height / 2 - t.top) / t.height * 100 };
    var seatPos = seatPlace(toSeat ? st.turn : who);
    if (seatPos.k === 0) seatPos.y = 112;
    var c = toSeat ? card : st.pile[st.pile.length - 1];
    if (!c) return;
    var el = C.cardEl(c);
    el.classList.add("mr-flying");
    var from = toSeat ? at : seatPos, to = toSeat ? seatPos : at;
    el.style.left = to.x + "%";
    el.style.top = to.y + "%";
    el.style.transform = "translate(-50%, -50%)";
    table.appendChild(el);
    var top = pileEl.querySelector(".card");
    if (!toSeat && top) top.style.visibility = "hidden";
    C.fly(el, from);
    setTimeout(function () {
      el.remove();
      if (top) top.style.visibility = "";
    }, 430);
  }

  /* Groups in the hand ---------------------------------------------------------- */

  function byId(i) {
    var m = {};
    st.hands[i].forEach(function (c) { m[c.id] = c; });
    return m;
  }
  // Drops cards that left the hand. After a discard or a show, a group left
  // with one card falls apart; a one-card group made by dragging stays.
  function prune(i, min) {
    var m = byId(i);
    g.groups[i] = g.groups[i].map(function (gr) { return gr.filter(function (id) { return m[id]; }); })
      .filter(function (gr) { return gr.length >= (min || 1); });
    Object.keys(g.sel).forEach(function (id) { if (!m[id]) delete g.sel[id]; });
  }
  function selected(i) {
    var m = byId(i);
    return Object.keys(g.sel).map(function (id) { return m[id]; }).filter(Boolean);
  }
  function viewerTiplu() { return tipluFor(st, g.viewer); }

  function sortCards(list) {
    var si = function (c) { return SUITS.indexOf(c.s); };
    return list.slice().sort(sortBy === "rank"
      ? function (a, b) { return a.r - b.r || si(a) - si(b); }
      : function (a, b) { return si(a) - si(b) || a.r - b.r; });
  }

  function groupSel() {
    var i = g.viewer, cards = selected(i);
    if (cards.length < 2) return;
    var ids = cards.map(function (c) { return c.id; });
    g.groups[i] = g.groups[i].map(function (gr) { return gr.filter(function (id) { return ids.indexOf(id) < 0; }); });
    g.groups[i].push(sortGroup(cards, viewerTiplu()).map(function (c) { return c.id; }));
    prune(i);
    g.sel = {};
    C.sfx("tap");
    render();
  }
  function ungroupSel() {
    var i = g.viewer, ids = Object.keys(g.sel).map(Number);
    g.groups[i] = g.groups[i].filter(function (gr) { return !gr.some(function (id) { return ids.indexOf(id) >= 0; }); });
    g.sel = {};
    C.sfx("tap");
    render();
  }
  // Groups the hand the best way the game can find.
  function autoGroup() {
    var i = g.viewer, h = st.hands[i], t = viewerTiplu(), melds;
    if (st.mode[i] === "dublee") melds = dublees(h);
    else if (!t) {
      melds = purePlan(h);
      var used = {};
      melds.forEach(function (m) { m.forEach(function (c) { used[c.id] = true; }); });
      var rest = h.filter(function (c) { return !used[c.id]; });
      melds = melds.concat(bestMelds(rest, null).melds);
      if (melds.length < 3 && dublees(h).length >= 5) melds = dublees(h);
    } else {
      var plan = st.turn === i && st.phase === "act" ? finishable(st, i) : null;
      melds = plan ? plan.melds : bestMelds(h, t).melds;
    }
    g.groups[i] = melds.map(function (m) { return m.map(function (c) { return c.id; }); });
    g.sel = {};
    C.sfx("tap");
    render();
  }

  /* Actions ------------------------------------------------------------------------ */

  function myTurn() { return st.phase !== "over" && st.turn === g.viewer && human(g.viewer) && g.shown; }

  function warn(msg) {
    var el = $("mr-help");
    C.sfx("error");
    el.textContent = msg;
    el.classList.remove("is-warn");
    void el.offsetWidth;
    el.classList.add("is-warn");
  }

  function takeDeck() {
    if (!myTurn() || st.phase !== "draw") return;
    acted();
    var c = draw(st, false);
    g.fresh = c.id;
    g.note = g.names[g.viewer] + " drew from the deck.";
    C.sfx("pick");
    render();
  }
  function takePile() {
    if (!myTurn()) return;
    if (st.phase !== "draw") return warn("You already have your card. Tap a card, then Discard.");
    var chk = canTakePile(st, g.viewer);
    if (!chk.ok) return warn(chk.why);
    acted();
    var top = st.pile[st.pile.length - 1];
    flyPile(null, true, top);
    var c = draw(st, true);
    g.fresh = c.id;
    g.note = g.names[g.viewer] + " took " + name(c) + " from the pile.";
    C.sfx("pick");
    render();
  }
  function discardSel() {
    if (!myTurn() || st.phase !== "act") return;
    var cards = selected(g.viewer);
    if (cards.length !== 1) return warn("Select exactly one card to discard.");
    if (cards[0].id === st.taken) return warn("You took this card from the pile, so you cannot throw it back this turn.");
    acted();
    doDiscard(g.viewer, cards[0]);
  }
  // Show: the player's own groups if they make a valid show, otherwise the best the game finds.
  function showNow() {
    var i = g.viewer;
    if (!myTurn() || st.phase !== "act" || st.seen[i]) return;
    var m = byId(i), mine = g.groups[i].map(function (gr) { return gr.map(function (id) { return m[id]; }); });
    var pure = mine.filter(function (gr) { return isPureKind(classify(gr, null)); }).slice(0, 3);
    var dub = mine.filter(function (gr) { return classify(gr, null) === "dublee"; }).slice(0, 7);
    var auto = showable(st, i);
    if (!auto) return warn("You need 3 pure sequences or tunnelas (or 7 dublees) to see the maal.");
    var kind = auto.kind, melds = auto.melds;
    if (validShow("melds", pure)) { kind = "melds"; melds = pure; }
    else if (validShow("dublee", dub)) { kind = "dublee"; melds = dub; }
    acted();
    show(st, i, kind, melds);
    prune(i, 2);
    g.note = g.names[i] + (kind === "dublee" ? " showed 7 dublees and saw the maal." : " showed 3 sequences and saw the maal.");
    g.showed = true;
    C.sfx("flip");
    render();
  }
  function finishNow() {
    if (!myTurn() || st.phase !== "act") return;
    var plan = finishable(st, g.viewer);
    if (!plan) return warn("Your hand is not complete yet.");
    acted();
    doFinish(plan);
  }

  var finishCache = { k: "", v: null };
  function canFinishNow() {
    if (!myTurn() || st.phase !== "act") return null;
    var k = st.turnNo + ":" + st.hands[g.viewer].map(function (c) { return c.id; }).join(",");
    if (finishCache.k !== k) finishCache = { k: k, v: finishable(st, g.viewer) };
    return finishCache.v;
  }

  function endRound() {
    var res = st.result, i;
    g.shown = true;
    stopClock();
    buzzEnd();
    if (res.draw) {
      g.history.push({ pts: res.pts.slice(), notes: res.pts.map(function () { return "draw"; }) });
    } else {
      for (i = 0; i < g.n; i++) g.totals[i] += res.pts[i];
      g.history.push({
        pts: res.pts.slice(),
        notes: res.pts.map(function (p, k) { return k === st.winner ? "finished" : st.seen[k] ? "maal " + res.maal[k].pts : "not seen"; })
      });
    }
    render();
    $("mr-summary-title").textContent = res.draw ? "Draw: the deck ran out " + (api.RESHUFFLES + 1) + " times"
      : g.names[st.winner] + (st.mode[st.winner] === "dublee" ? " finished with 8 dublees" : " finished");
    $("mr-summary-maal").textContent = "";
    var mw = document.createElement("span");
    mw.className = "mr-sum-maal";
    mw.appendChild(C.cardEl(st.maal));
    var lab = document.createElement("span");
    lab.textContent = "The maal (tiplu) was " + name(st.maal) + ".";
    mw.appendChild(lab);
    $("mr-summary-maal").appendChild(mw);
    var melds = $("mr-summary-melds");
    melds.textContent = "";
    if (!res.draw) {
      st.shown[st.winner].concat(st.finalMelds).forEach(function (m) {
        var f = document.createElement("span");
        f.className = "mr-fan";
        m.forEach(function (c) { f.appendChild(C.cardEl(c)); });
        melds.appendChild(f);
      });
    }
    var list = $("mr-summary-list");
    list.textContent = "";
    for (i = 0; i < g.n; i++) {
      var row = document.createElement("p");
      var p = res.pts[i];
      row.className = "ct-line" + (p < 0 ? " is-bad" : " is-good");
      row.innerHTML = "<span></span><span></span><b></b>";
      row.children[0].textContent = g.names[i];
      row.children[1].textContent = res.draw ? "draw" : (i === st.winner ? "winner, " : "") +
        (st.seen[i] ? "maal " + res.maal[i].pts : "not seen");
      if (!res.draw && res.maal[i].parts.length) row.title = res.maal[i].parts.join(", ");
      row.children[2].textContent = (p > 0 ? "+" : "") + p;
      list.appendChild(row);
    }
    $("mr-summary").hidden = false;
    var kind = res.draw ? "draw" : person(st.winner) || !g.humans.length ? "win" : "lose";
    C.result(kind, $("mr-table"));
    $("mr-next").focus({ preventScroll: true });
  }

  /* Drawing ---------------------------------------------------------------------- */

  function seatBadge(i) {
    var b = st.mode[i] === "dublee" ? "Dublee" : st.seen[i] ? "Seen maal" : "";
    return g.away[i] ? "Away" + (b ? " · " + b : "") : b;
  }

  function render() {
    var n = st.n, i;
    var box = $("mr-table-seats");
    var ring = box.querySelector(".fx-timer");        // the turn timer moves to the new seat label
    box.textContent = "";
    $("mr-table").classList.toggle("is-narrow", C.narrow($("mr-table")));
    for (i = 0; i < n; i++) {
      var pos = seatPlace(i);
      var seat = C.seatEl(g.names[i], g.types[i], i, seatBadge(i), g.names[i] + (st.seen[i] ? ": has seen the maal" : ""));
      seat.className += (pos.k === 0 ? " ct-seat--me" : "") + (st.turn === i && st.phase !== "over" ? " is-turn" : "") + (g.away[i] ? " is-away" : "");
      seat.dataset.seat = i;
      if (ring && g.tSeat === i) seat.appendChild(ring);
      if (pos.k === 0) { seat.style.left = "50%"; seat.style.top = "auto"; seat.style.bottom = "6px"; seat.style.transform = "translateX(-50%)"; }
      else C.seatAt(seat, pos);
      box.appendChild(seat);
    }

    var mine = myTurn(), me = g.viewer, t = viewerTiplu();
    var over = st.phase === "over";

    // Deck, maal and discard pile.
    var deck = $("mr-deck");
    deck.textContent = "";
    deck.appendChild(C.backEl());
    deck.appendChild(tag("Deck " + st.stock.length));
    deck.classList.toggle("is-legal", mine && st.phase === "draw");
    deck.disabled = !(mine && st.phase === "draw");
    deck.setAttribute("aria-label", "Take a card from the deck (" + st.stock.length + " left)");

    var maal = $("mr-maal");
    maal.textContent = "";
    var showMaal = over || (st.seen[me] && (g.shown || !human(me)));
    maal.appendChild(showMaal ? C.cardEl(st.maal) : C.backEl());
    maal.appendChild(tag(showMaal ? "Maal " + name(st.maal) : "Maal"));

    var pile = $("mr-discard"), top = st.pile[st.pile.length - 1];
    pile.textContent = "";
    if (top) pile.appendChild(C.cardEl(top));
    else { var e = document.createElement("span"); e.className = "card card--empty"; pile.appendChild(e); }
    pile.appendChild(tag("Pile " + st.pile.length));
    var pileOk = mine && st.phase === "draw" && canTakePile(st, me).ok;
    pile.classList.toggle("is-legal", pileOk);
    pile.classList.toggle("is-off", mine && st.phase === "draw" && !pileOk);
    pile.disabled = !mine;
    pile.setAttribute("aria-label", top ? "Discard pile: " + C.longName(top) + ". Tap to take it." : "Discard pile, empty");

    // Shown melds of the person at the bottom.
    var shownBox = $("mr-shown");
    shownBox.textContent = "";
    var sh = st.shown[me];
    shownBox.hidden = !sh.length || !g.shown;
    if (sh.length && g.shown) {
      var lbl = document.createElement("span");
      lbl.className = "mr-shown__label";
      lbl.textContent = "Shown";
      shownBox.appendChild(lbl);
      sh.forEach(function (m) {
        var f = document.createElement("span");
        f.className = "mr-fan";
        m.forEach(function (c) { f.appendChild(C.cardEl(c)); });
        shownBox.appendChild(f);
      });
    }

    $("mr-hand").hidden = over;
    if (over) shownBox.hidden = true;
    else drawHand();
    tools(mine);
    help(mine);

    var who = st.phase === "over" ? "Round over." : human(st.turn) ? g.names[st.turn] + "'s turn." : g.names[st.turn] + " is playing…";
    var tail = g.note.indexOf(g.names[st.turn] + " ") === 0 ? "" : human(st.turn) ? " " + g.names[st.turn] + "'s turn." : " " + g.names[st.turn] + " is playing…";
    $("mr-status").textContent = (g.tnote && st.phase !== "over" ? g.tnote + " " : "") + (g.note && st.phase !== "over" ? g.note + tail : who);
    $("mr-round").textContent = "Round " + g.round;
    scores();
  }

  function phone() { return $("mr-hand").clientWidth < 480; }

  // Where a seat sits, in percentages of the table. On a narrow table the
  // others sit on an arc across the top, so the deck and pile fit below them.
  function seatPlace(i) {
    var table = $("mr-table");
    if (!C.narrow(table)) return C.place(i, st.n, g.viewer, [41, 40]);
    var k = (i - g.viewer + st.n) % st.n, m = st.n - 1;
    if (k === 0) return { x: 50, y: 92, k: 0 };
    // Play goes anticlockwise: the next player sits on the right.
    var spots = {
      1: [[50, 12]],
      2: [[80, 14], [20, 14]],
      3: [[85, 34], [50, 12], [15, 34]],
      4: [[85, 38], [80, 12], [20, 12], [15, 38]]
    }[m][k - 1];
    return { x: spots[0], y: spots[1], k: k };
  }

  function tag(text) {
    var s = document.createElement("span");
    s.className = "mr-pile__tag";
    s.textContent = text;
    return s;
  }

  function cardButton(c, t) {
    var el = C.cardEl(c, "button");
    el.dataset.id = c.id;
    if (g.sel[c.id]) el.classList.add("is-sel");
    if (g.fresh === c.id) el.classList.add("is-new");
    var k = maalKind(c, t);
    if (k) {
      el.classList.add("is-maal");
      var star = document.createElement("span");
      star.className = "mr-star";
      star.textContent = "★";
      el.appendChild(star);
      el.setAttribute("aria-label", C.longName(c) + ", " + KIND_NAME[k] + " (joker)");
    }
    el.setAttribute("aria-pressed", g.sel[c.id] ? "true" : "false");
    el.addEventListener("click", function () {
      if (!g.shown) return;
      if (g.sel[c.id]) delete g.sel[c.id]; else g.sel[c.id] = true;
      C.sfx("tap");
      render();
    });
    return el;
  }

  // The hand in rows: groups first (each with its label), then loose cards.
  // Cards overlap just enough to fit in two rows (three on very small screens).
  function drawHand() {
    var hand = $("mr-hand"), me = g.viewer, t = viewerTiplu();
    var glide = window.Sfx && window.Sfx.flip ? window.Sfx.flip(hand) : function () {};
    hand.textContent = "";
    var cards = st.hands[me] || [];
    if (!g.shown) {
      var row = document.createElement("div");
      row.className = "mr-row";
      cards.forEach(function (c, k) { var b = C.backEl(); if (k) b.style.marginLeft = "-34px"; row.appendChild(b); });
      hand.appendChild(row);
      return;
    }
    prune(me);
    var m = byId(me), inGroup = {};
    var items = g.groups[me].map(function (gr) {
      gr.forEach(function (id) { inGroup[id] = true; });
      return { group: true, ids: gr, cards: gr.map(function (id) { return m[id]; }) };
    });
    var loose = sortCards(cards.filter(function (c) { return !inGroup[c.id]; }));
    var order = g.custom[me];
    if (order) {
      // The player's own order (by dragging) stays until they press Sort; new cards go last.
      var at = function (c) { var k = order.indexOf(c.id); return k < 0 ? 1e6 + loose.indexOf(c) : k; };
      loose.sort(function (a, b) { return at(a) - at(b); });
    }
    loose.forEach(function (c) { items.push({ cards: [c] }); });

    var small = phone();
    var probe = C.cardEl({ s: "S", r: 2 });
    hand.appendChild(probe);
    var cw = probe.offsetWidth || 46, room = hand.clientWidth - 8;
    hand.removeChild(probe);
    var GAP = 10, best = null;
    function pack(ov) {
      var rows = [], cur = null, w = 0;
      items.forEach(function (it, k) {
        var iw = it.cards.length * cw + (it.cards.length - 1) * ov;
        var sp = !cur ? 0 : (it.group || items[k - 1].group ? GAP : ov);
        if (cur && w + sp + iw > room) { rows.push(cur); cur = null; w = 0; sp = 0; }
        if (!cur) cur = [];
        cur.push(it);
        w += sp + iw;
      });
      if (cur) rows.push(cur);
      return rows;
    }
    // One row if the cards can still be read, otherwise two (three on tiny screens).
    var tries = [[1, -Math.round(cw * 0.42)], [2, -Math.round(cw * 0.66)], [3, -Math.round(cw * 0.7)]];
    for (var tr = 0; tr < tries.length && !best; tr++) {
      for (var ov = 6; ov >= tries[tr][1]; ov--) {
        var rows = pack(ov);
        if (rows.length <= tries[tr][0]) { best = { ov: ov, rows: rows }; break; }
      }
    }
    if (!best) best = { ov: tries[2][1], rows: pack(tries[2][1]) };
    // Even out the rows (11 and 11 rather than 16 and 5).
    if (best.rows.length > 1) {
      var full = room, total = 0;
      items.forEach(function (it, k) {
        total += it.cards.length * cw + (it.cards.length - 1) * best.ov + (k ? (it.group || items[k - 1].group ? GAP : best.ov) : 0);
      });
      for (room = Math.ceil(total / best.rows.length); room < full; room += 12) {
        var even = pack(best.ov);
        if (even.length <= best.rows.length) { best.rows = even; break; }
      }
      room = full;
    }
    best.rows.forEach(function (r) {
      var rowEl = document.createElement("div");
      rowEl.className = "mr-row";
      r.forEach(function (it, k) {
        var sp = k === 0 ? 0 : (it.group || r[k - 1].group ? GAP : best.ov);
        var holder;
        if (it.group) {
          holder = document.createElement("div");
          var kind = classify(it.cards, t), gi = g.groups[me].indexOf(it.ids);
          holder.className = "mr-group " + (kind ? "is-ok" : "is-bad");
          holder.dataset.drop = "g" + gi;
          var inner = document.createElement("div");
          inner.className = "mr-group__cards";
          inner._ids = it.ids;
          C.dragSort && C.dragSort(inner, {
            onMove: function (from, to) { C.move(g.groups[me][gi], from, to); render(); },
            onDrop: function (k, target) { dropCards(inner._ids[k], target); }
          });
          it.cards.forEach(function (c, j) {
            var b = cardButton(c, t);
            if (j) b.style.marginLeft = best.ov + "px";
            inner.appendChild(b);
          });
          holder.appendChild(inner);
          var lab = document.createElement("span");
          lab.className = "mr-group__label";
          lab.textContent = kind ? (small ? TINY[kind] : SHORT[kind]) : "Not a meld";
          holder.title = kind ? LABEL[kind] : "Not a meld";
          holder.appendChild(lab);
        } else holder = cardButton(it.cards[0], t);
        if (sp) holder.style.marginLeft = sp + "px";
        rowEl.appendChild(holder);
      });
      rowEl._ids = r.filter(function (it) { return !it.group; }).map(function (it) { return it.cards[0].id; });
      C.dragSort && C.dragSort(rowEl, {
        onMove: function (from, to) {
          C.move(rowEl._ids, from, to);
          g.custom[me] = [].concat.apply([], Array.prototype.map.call(hand.querySelectorAll(".mr-row"), function (x) { return x._ids; }));
          render();
        },
        onDrop: function (k, target) { dropCards(rowEl._ids[k], target); }
      });
      hand.appendChild(rowEl);
    });
    glide();
  }

  // A card dragged onto a group, onto "New group" or out of its group. When the
  // dragged card is selected, the other selected cards go with it.
  function dropCards(id, target) {
    var me = g.viewer, zone = target.dataset.drop;
    if (zone === "discard") {
      // Dropped on the discard pile: throw it, if it is this player's discard step.
      var bad = function (msg) { render(); warn(msg); };
      if (!myTurn()) return bad("Wait for your turn to discard.");
      if (st.phase !== "act") return bad("Take a card from the deck or the pile first, then discard.");
      if (id === st.taken) return bad("You took this card from the pile, so you cannot throw it back this turn.");
      var card = byId(me)[id];
      if (card) { acted(); doDiscard(me, card); }
      return;
    }
    var ids = g.sel[id] ? Object.keys(g.sel).map(Number) : [id];
    var dest = zone.charAt(0) === "g" ? g.groups[me][+zone.slice(1)] : null;
    g.groups[me].forEach(function (gr) {
      for (var k = gr.length - 1; k >= 0; k--) if (ids.indexOf(gr[k]) >= 0 && gr !== dest) gr.splice(k, 1);
    });
    if (dest) {
      ids.forEach(function (x) { if (dest.indexOf(x) < 0) dest.push(x); });
      var m = byId(me), sorted = sortGroup(dest.map(function (x) { return m[x]; }), viewerTiplu()).map(function (c) { return c.id; });
      dest.length = 0;
      Array.prototype.push.apply(dest, sorted);
    } else if (zone === "new") g.groups[me].push(ids.slice());
    else if (g.custom[me]) g.custom[me] = g.custom[me].filter(function (x) { return ids.indexOf(x) < 0; }).concat(ids);
    g.groups[me] = g.groups[me].filter(function (gr) { return gr.length; });
    g.sel = {};
    render();
  }

  function tools(mine) {
    var me = g.viewer, sel = g.shown ? selected(me) : [];
    var inGroup = sel.some(function (c) { return g.groups[me].some(function (gr) { return gr.indexOf(c.id) >= 0; }); });
    var on = g.shown && st.phase !== "over";
    $("mr-tools").hidden = !on;
    var small = phone();
    $("mr-sort").textContent = g.custom[me] ? "Sort" : (small ? "" : "Sort: ") + (sortBy === "suit" ? (small ? "By suit" : "suit") : (small ? "By rank" : "rank"));
    $("mr-auto").textContent = small ? "Auto" : "Auto group";
    $("mr-group").hidden = sel.length < 2;
    $("mr-ungroup").hidden = !inGroup;
    var act = mine && st.phase === "act";
    $("mr-discard-btn").hidden = !act;
    $("mr-discard-btn").disabled = !(act && sel.length === 1);
    var sh = act && !st.seen[me] ? showable(st, me) : null;
    $("mr-show").hidden = !sh;
    if (sh) $("mr-show").textContent = sh.kind === "dublee" ? "Show 7 dublees" : small ? "Show 3 seq." : "Show 3 sequences";
    $("mr-finish").hidden = !canFinishNow();
  }

  function help(mine) {
    var el = $("mr-help"), me = g.viewer, msg = "";
    el.classList.remove("is-warn");
    if (st.phase === "over") msg = "Round over. See the points on the table.";
    else if (!g.shown) msg = "";
    else if (mine && st.phase === "draw") {
      msg = "Your turn: tap the deck or the discard pile to take a card.";
      var chk = canTakePile(st, me);
      if (!chk.ok && st.pile.length) msg += " " + chk.why;
    } else if (mine) {
      var sel = selected(me);
      if (canFinishNow()) msg = "Your hand is complete: press Finish!";
      else if (!st.seen[me] && showable(st, me)) msg = "You can see the maal: press " + $("mr-show").textContent + ", then discard.";
      else if (st.seen[me] && st.seenTurn[me] === st.turnNo) msg = "You saw the maal: " + name(st.maal) + ". Cards with ★ are now jokers. Discard a card; you can finish from your next turn.";
      else if (sel.length === 1) msg = "Press Discard to throw " + name(sel[0]) + ".";
      else if (sel.length > 1) msg = selInfo(sel);
      else msg = "Tap a card, then Discard (or drag it onto the pile). " + goal(me);
    } else {
      var s2 = selected(me);
      msg = s2.length > 1 ? selInfo(s2) : "Wait for your turn. Meanwhile, tap cards and press Group to build melds. " + goal(me);
    }
    el.textContent = msg;
  }
  function selInfo(sel) {
    var k = classify(sel, viewerTiplu());
    return sel.length + " cards selected: " + (k ? LABEL[k].toLowerCase() : "not a meld") + ". Press Group to keep them together.";
  }
  function goal(i) {
    if (st.mode[i] === "dublee") return "Goal: an 8th dublee (a pair of identical cards).";
    if (st.seen[i]) return "Goal: every card but one in melds. ★ cards are jokers.";
    return "Goal: 3 pure sequences or tunnelas to see the maal.";
  }

  function scores() {
    var head = $("mr-score-head"), body = $("mr-scores"), foot = $("mr-score-total");
    head.innerHTML = "<th>Round</th>";
    foot.innerHTML = "<th>Total</th>";
    g.names.forEach(function (nm, i) {
      var th = document.createElement("th");
      th.className = "num";
      th.textContent = nm;
      head.appendChild(th);
      var td = document.createElement("td");
      td.className = "num ct-total";
      td.textContent = g.totals[i];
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
        td.firstChild.textContent = (p > 0 ? "+" : "") + p;
        td.lastChild.textContent = h.notes[i];
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    if (!g.history.length) {
      body.innerHTML = '<tr><td colspan="' + (g.n + 1) + '" class="ct-empty">Points appear here after each round.</td></tr>';
    }
    var sc = body.closest(".ct-scroll");
    sc.scrollTop = sc.scrollHeight;
  }

  $("mr-start").addEventListener("click", function () { dropBars(); newGame(); });
  $("mr-next").addEventListener("click", startRound);
  $("mr-deck").addEventListener("click", takeDeck);
  $("mr-discard").addEventListener("click", takePile);
  $("mr-discard-btn").addEventListener("click", discardSel);
  $("mr-show").addEventListener("click", showNow);
  $("mr-finish").addEventListener("click", finishNow);
  $("mr-group").addEventListener("click", groupSel);
  $("mr-ungroup").addEventListener("click", ungroupSel);
  $("mr-auto").addEventListener("click", function () { if (g && g.shown && st.phase !== "over") autoGroup(); });
  $("mr-sort").addEventListener("click", function () {
    if (g && g.custom && g.custom[g.viewer]) g.custom[g.viewer] = null;
    else sortBy = sortBy === "suit" ? "rank" : "suit";
    try { localStorage.setItem("mr-sort", sortBy); } catch (e) { /* private mode */ }
    C.sfx("tap");
    render();
  });
  $("mr-new").addEventListener("click", function () {
    var playing = !!(g && st && st.phase !== "over" && st.turnNo > 0);
    var go = function () {
      if (g) g.id = 0;                    // stops the computer players
      stopClock();
      dropBars();
      buzzEnd();
      $("mr-game").hidden = true;
      $("mr-setup").hidden = false;
      var cover = document.querySelector("#mr-game .pass");
      if (cover) cover.remove();
    };
    if (window.Sfx && window.Sfx.askThen) window.Sfx.askThen(playing, "Leave this game and start a new one?", go);
    else if (!playing || window.confirm("Leave this game and start a new one?")) go();
  });
  window.addEventListener("resize", function () { if (g && st && !$("mr-game").hidden) render(); });
})();
