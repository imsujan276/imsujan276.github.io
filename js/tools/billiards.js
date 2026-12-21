/* 3-Cushion Billiards (/games/billiards/): the rules and what the computer aims for.
   The table, physics, aiming and the page itself come from js/cue.js.

   Rules: a table with no pockets and three balls. Seat 1 always strikes the
   white, seat 2 the yellow; the red belongs to nobody. A point is scored when
   your cue ball touches both other balls and touches the cushions at least
   three times before it touches the second ball (cushions before the first ball
   count too). A point keeps your turn. On the break the red must be hit first.
   The first to 5, 10 or 15 points wins. Free game: just touch both balls. */
(function () {
  "use strict";

  var Cue = typeof module !== "undefined" ? require("../cue.js") : window.Cue;
  if (!Cue) return;

  var T = Cue.table("carom", { cloth: "#2160b0" });
  var LOOK = { 0: { c: "#f6f3ea", light: true }, 1: { c: "#f4c418" }, 2: { c: "#cc1f24" } };
  var NAME = ["white", "yellow", "red"];

  function look(id) { return LOOK[id]; }
  function copy(st) {
    var s = {};
    for (var k in st) if (Object.prototype.hasOwnProperty.call(st, k)) s[k] = st[k];
    s.balls = st.balls.map(function (b) { return { id: b.id, x: b.x, y: b.y, down: false }; });
    s.scores = st.scores.slice();
    s.innings = st.innings.slice();
    return s;
  }
  function parse(opt) {
    var m = /^(three|free)-(\d+)$/.exec(opt || "") || [0, "three", "10"];
    return { mode: m[1], target: parseInt(m[2], 10) };
  }
  function cueOf(st) { return st.turn === 0 ? 0 : 1; }

  function newRack(game) {
    var o = parse(game.opt), b = game.breaker, side = 0.1524;
    var balls = [{ id: 0, x: 0, y: 0, down: false }, { id: 1, x: 0, y: 0, down: false }, { id: 2, x: T.spots.foot[0], y: 0, down: false }];
    // The breaker's ball beside the head spot, the other ball on it.
    balls[b].x = T.spots.head[0]; balls[b].y = -side;
    balls[1 - b].x = T.spots.head[0]; balls[1 - b].y = 0;
    return { balls: balls, turn: b, scores: [0, 0], innings: [0, 0], run: 0, best: [0, 0], mode: o.mode, target: o.target, isBreak: true, hand: null, over: null, shots: 0 };
  }

  function targets(st) { var c = cueOf(st); return [0, 1, 2].filter(function (id) { return id !== c; }); }

  // What the cue ball did: both balls? cushions before the second one?
  function judge(st, res) {
    var c = cueOf(st), objs = targets(st), firstAt = {};
    res.cueHits.forEach(function (h) { if (objs.indexOf(h.id) >= 0 && !firstAt[h.id]) firstAt[h.id] = h; });
    var a = firstAt[objs[0]], b = firstAt[objs[1]], both = !!(a && b);
    var second = both ? (a.t > b.t ? a : b) : null;
    var cush = second ? second.cush : res.cueCushions;
    var badBreak = st.isBreak && res.firstHit !== 2;
    var point = both && !badBreak && (st.mode === "free" || cush >= 3);
    return { point: point, both: both, one: !!(a || b), cush: cush, badBreak: badBreak, cue: c };
  }

  function apply(st, shot, res, names) {
    names = names || ["Player 1", "Player 2"];
    var s = copy(st), p = st.turn, o = 1 - p, j = judge(st, res), msg = [];
    res.balls.forEach(function (b) { var m = Cue.byId(s.balls, b.id); m.x = b.x; m.y = b.y; });
    s.isBreak = false;
    s.shots = st.shots + 1;
    if (j.point) {
      s.scores[p]++;
      s.run = st.run + 1;
      s.best[p] = Math.max(st.best[p], s.run);
      msg.push("Point for " + names[p] + (st.mode === "free" ? "." : ": both balls and " + j.cush + " cushions.") + (s.run > 1 ? " Run of " + s.run + "." : ""));
      if (s.scores[p] >= st.target) {
        s.innings[p]++;
        s.over = { winner: p, text: names[p] + " reaches " + st.target + " points, " + s.scores[p] + " to " + s.scores[o] + "." };
      }
      return { state: s, msg: msg, foul: false, keep: !s.over, point: true };
    }
    if (j.badBreak && j.both) msg.push("No point: on the break the red must be hit first.");
    else if (j.both) msg.push("No point: only " + j.cush + (j.cush === 1 ? " cushion" : " cushions") + " before the second ball.");
    else if (j.one) msg.push("No point: the " + NAME[j.cue] + " touched only one ball.");
    else msg.push("No point: the " + NAME[j.cue] + " missed both balls.");
    s.innings[p]++;
    s.turn = o;
    s.run = 0;
    return { state: s, msg: msg, foul: false, keep: false, point: false };
  }

  // The computer searches: shots all round the cue ball at a few speeds and
  // spins, each one simulated, partial credit for near misses.
  function cands(st, t, level, rnd) {
    var list = [], n = level === 2 ? 144 : level === 1 ? 96 : 48;
    var pows = st.mode === "free" ? [0.35, 0.55] : [0.55, 0.72, 0.9];
    var spins = level === 0 ? [[0, 0.3]] : [[0, 0.3], [-0.6, 0.2], [0.6, 0.2]];
    for (var i = 0; i < n; i++) {
      pows.forEach(function (pw) {
        spins.forEach(function (sp) {
          list.push({ angle: (i + rnd() * 0.3) / n * Math.PI * 2, power: pw, sx: sp[0], sy: sp[1], kind: "carom", pri: rnd() });
        });
      });
    }
    // Direct hits on each ball first: half-ball and thin contacts lead most points.
    var cb = Cue.byId(st.balls, cueOf(st));
    targets(st).forEach(function (id) {
      var b = Cue.byId(st.balls, id), d = Math.hypot(b.x - cb.x, b.y - cb.y), base = Math.atan2(b.y - cb.y, b.x - cb.x);
      [-0.75, -0.5, -0.25, 0.25, 0.5, 0.75].forEach(function (off) {
        var a = base + Math.asin(Math.max(-1, Math.min(1, off * 2 * T.R / d)));
        pows.forEach(function (pw) { list.push({ angle: a, power: pw, sx: off > 0 ? -0.5 : 0.5, sy: 0.3, kind: "carom", pri: 1 + rnd() }); });
      });
    });
    list.forEach(function (c) { c.cueIdx = cueOf(st); });
    return list;
  }

  // A probe per simulated shot: how close the cue ball came to the ball it missed.
  function simOpts(c) {
    var info = { first: -1, near: 9 }, R2 = 2 * T.R + 0.0005;
    c.info = info;
    return {
      maxTime: 20,
      probe: function (X, Y) {
        var ci = c.cueIdx;
        for (var k = 0; k < 3; k++) {
          if (k === ci) continue;
          var d = Math.hypot(X[k] - X[ci], Y[k] - Y[ci]);
          if (info.first < 0 && d <= R2) info.first = k;
          else if (info.first >= 0 && k !== info.first && d - 2 * T.R < info.near) info.near = d - 2 * T.R;
        }
      }
    };
  }

  function score(st, res, c) {
    var j = judge(st, res);
    if (j.point) return 1000 - res.time;
    if (j.both) return 220 + 40 * Math.min(2, j.cush);
    if (j.one && c && c.info) return 100 - 200 * Math.min(0.5, c.info.near) + (st.mode === "free" ? 0 : 12 * Math.min(3, res.cueCushions));
    return j.one ? 60 : 0;
  }

  function players(st, seat) {
    return { badge: st.scores[seat] + " of " + st.target + (seat === 0 ? ", white" : ", yellow"), balls: [seat] };
  }

  function status(st, names) {
    var n = names[st.turn], c = NAME[cueOf(st)];
    if (st.isBreak) return n + " to break with the " + c + ". Hit the red first.";
    return n + " to shoot the " + c + (st.mode === "free" ? ": touch both other balls." : ": touch both balls, with 3 cushions before the second.");
  }

  // One short line for the game bar: whose shot, the cue ball and the rule.
  function short(st, names) {
    var n = names[st.turn], c = NAME[cueOf(st)];
    if (st.isBreak) return n + " to break · " + c;
    return n + " · " + c + (st.mode === "free" ? " · both balls" : " · 3 cushions");
  }

  var rules = {
    id: "billiards", unit: "Game", kind: "carom", table: T, look: look,
    newRack: newRack, targets: targets, apply: apply, score: score, cands: cands, judge: judge,
    simOpts: function (c) { c.cueIdx = c.cueIdx == null ? 0 : c.cueIdx; return simOpts(c); },
    cueOf: cueOf, players: players, status: status, short: short,
    extra: function (st) { return "Innings " + Math.max(st.innings[0], st.innings[1]) + " · Run " + st.run + (st.best[0] || st.best[1] ? " · Best run " + Math.max(st.best[0], st.best[1]) : ""); },
    isOn: function () { return true; },
    aimAt: function (st) { return st.isBreak ? 2 : null; },
    detail: function (st) { return st.scores[0] + "-" + st.scores[1]; },
    race: function () { return 1; },
    sims: [40, 140, 320],
    col: "Score"
  };

  if (typeof module !== "undefined") { module.exports = rules; return; }
  if (Cue.App) Cue.App(rules);
})();
