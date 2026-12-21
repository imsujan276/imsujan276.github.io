/* 9-Ball Pool (/games/9-ball-pool/): the rules and what the computer aims for.
   The table, physics, aiming and the page itself come from js/cue.js.

   Rules (WPA style, simplified): balls 1 to 9 in a diamond, the 1 at the front
   and the 9 in the middle. Always hit the lowest numbered ball on the table
   first. Any ball pocketed on a legal shot lets you keep shooting, and the 9
   going in on a legal shot (a combination or on the break too) wins the rack.
   Fouls (cue ball in, no ball hit, wrong ball first, no cushion after the hit
   with nothing pocketed) give the other player ball in hand anywhere; a 9
   pocketed on a foul comes back to its spot. No push out and no three-foul rule.
   Breaks alternate, and a match is a race to 1, 3 or 5 racks. */
(function () {
  "use strict";

  var Cue = typeof module !== "undefined" ? require("../cue.js") : window.Cue;
  if (!Cue) return;

  var T = Cue.table("pool", { cloth: "#1f5aa6" });
  var COLORS = ["#f6f3ea", "#f2c018", "#1d4fc4", "#d62b2b", "#5d2b8f", "#f27b14", "#14804a", "#8c1f24", "#161616", "#f2c018"];

  function look(id) {
    if (id === 0) return { c: COLORS[0] };
    return { c: COLORS[id], stripe: id === 9, num: String(id) };
  }
  function copy(st) {
    var s = {};
    for (var k in st) if (Object.prototype.hasOwnProperty.call(st, k)) s[k] = st[k];
    s.balls = st.balls.map(function (b) { return { id: b.id, x: b.x, y: b.y, down: b.down }; });
    return s;
  }
  function shuffle(a, rnd) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function onTable(balls) { return balls.filter(function (b) { return !b.down && b.id !== 0; }).map(function (b) { return b.id; }).sort(function (a, b) { return a - b; }); }
  function lowest(balls) { return onTable(balls)[0]; }
  function list(ids) {
    if (ids.length === 1) return "the " + ids[0];
    return "the " + ids.slice(0, -1).join(", ") + " and " + ids[ids.length - 1];
  }

  function newRack(game, rnd) {
    var spots = Cue.rackSpots(T, "diamond", T.L / 2, rnd), mid = shuffle([2, 3, 4, 5, 6, 7, 8], rnd);
    var order = [1, mid[0], mid[1], mid[2], 9, mid[3], mid[4], mid[5], mid[6]];
    var balls = [{ id: 0, x: T.headX - 0.02, y: 0, down: false }];
    order.forEach(function (id, i) { balls.push({ id: id, x: spots[i][0], y: spots[i][1], down: false }); });
    return { balls: balls, turn: game.breaker, isBreak: true, hand: "kitchen", over: null, shots: 0, wins: game.wins.slice() };
  }

  function targets(st) { return [lowest(st.balls)]; }

  function apply(st, shot, res, names) {
    names = names || ["Player 1", "Player 2"];
    var s = copy(st), p = st.turn, o = 1 - p, msg = [];
    res.balls.forEach(function (b) { var m = Cue.byId(s.balls, b.id); m.x = b.x; m.y = b.y; m.down = b.down; });
    var low = lowest(st.balls), potted = res.pocketed.map(function (e) { return e.id; });
    var objs = potted.filter(function (id) { return id !== 0; }), scratch = potted.indexOf(0) >= 0, first = res.firstHit, foul = null;
    if (first === null) foul = "the cue ball hit nothing";
    else if (first !== low) foul = "the first ball hit was the " + first + ", not the " + low;
    else if (scratch) foul = "the cue ball went in";
    else if (!st.isBreak && !objs.length && !res.railAfter) foul = "no ball touched a cushion after the hit";
    if (!foul && scratch) foul = "the cue ball went in";
    s.isBreak = false;
    s.shots = st.shots + 1;
    if (objs.length) msg.push(names[p] + " pocketed " + list(objs) + ".");
    if (objs.indexOf(9) >= 0) {
      if (!foul) {
        s.over = { winner: p, text: names[p] + " pocketed the 9" + (st.isBreak ? " on the break." : objs.length > 1 || first !== 9 ? " with a combination." : ".") };
        s.hand = null;
        return { state: s, msg: msg, foul: false, keep: false, potted: objs };
      }
      var spot = Cue.nearestFree(T, s.balls, 9, T.spots.foot[0], 0, "anywhere"), nine = Cue.byId(s.balls, 9);
      nine.down = false; nine.x = spot[0]; nine.y = spot[1];
      msg.push("The 9 goes back on its spot.");
    }
    var keep = !foul && objs.length > 0;
    if (foul) {
      s.turn = o;
      s.hand = "anywhere";
      var cb = Cue.byId(s.balls, 0);
      if (cb.down) {
        var free = Cue.nearestFree(T, s.balls, 0, T.spots.head[0], 0, "anywhere");
        cb.down = false; cb.x = free[0]; cb.y = free[1];
      }
      msg.push("Foul: " + foul + ".");
    } else {
      s.hand = null;
      if (keep) msg.push(names[p] + " shoots again.");
      else s.turn = o;
    }
    return { state: s, msg: msg, foul: !!foul, keep: keep, potted: objs };
  }

  function score(st, res) {
    var out = apply(st, null, res), ns = out.state, p = st.turn;
    if (ns.over) return ns.over.winner === p ? 1000 : -1000;
    var ease = Cue.ai.bestEase(T, ns.balls, 0, targets(ns));
    if (out.foul) return -170 - 40 * ease;
    if (out.keep) return 120 + 15 * out.potted.length + 230 * ease;
    return -240 * ease;
  }

  // Combinations on the 9: the lowest ball knocks the 9 into a pocket.
  function extraCands(st, t) {
    var R = T.R, low = lowest(st.balls), cb = Cue.byId(st.balls, 0), b1 = Cue.byId(st.balls, low), b9 = Cue.byId(st.balls, 9), out = [];
    if (!b1 || !b9 || low === 9 || b9.down) return out;
    T.pockets.forEach(function (p, pi) {
      var ax = p.aim[0] - b9.x, ay = p.aim[1] - b9.y, d9 = Math.hypot(ax, ay);
      ax /= d9; ay /= d9;
      if (ax * p.ax + ay * p.ay < (p.corner ? 0.35 : 0.42)) return;
      var r9 = Cue.ray(T, st.balls, b9.x, b9.y, Math.atan2(ay, ax), { skip: [9, 0] });
      if (r9.pocket !== pi) return;
      var g9x = b9.x - ax * 2 * R, g9y = b9.y - ay * 2 * R, ux = g9x - b1.x, uy = g9y - b1.y, d1 = Math.hypot(ux, uy);
      ux /= d1; uy /= d1;
      if (ux * ax + uy * ay < 0.5) return;
      var r1 = Cue.ray(T, st.balls, b1.x, b1.y, Math.atan2(uy, ux), { skip: [low, 0] });
      if (r1.ball !== 9) return;
      var gx = b1.x - ux * 2 * R, gy = b1.y - uy * 2 * R, vx = gx - cb.x, vy = gy - cb.y, dc = Math.hypot(vx, vy);
      vx /= dc; vy /= dc;
      var cut = vx * ux + vy * uy;
      if (cut < 0.5) return;
      var ang = Math.atan2(vy, vx), r0 = Cue.ray(T, st.balls, cb.x, cb.y, ang, { skip: [0] });
      if (r0.ball !== low) return;
      var pw = Cue.ai.potPower(T, { dTA: d9 + d1 + 0.3, dCG: dc, cut: cut * (ux * ax + uy * ay) }, 0.2);
      [1, 1.3].forEach(function (f) {
        out.push({ angle: ang, power: Math.min(1, pw * f), sx: 0, sy: 0, kind: "combo", target: low, pri: 0.25 * cut });
      });
    });
    return out;
  }

  function breakShot(st, t, rnd) {
    if (!st.isBreak) return null;
    var cb = Cue.byId(st.balls, 0), one = Cue.byId(st.balls, 1);
    return { angle: Math.atan2(one.y - cb.y, one.x - cb.x) + (rnd() - 0.5) * 0.004, power: 0.9 + rnd() * 0.1, sx: 0, sy: -0.15 };
  }
  function place(st, t, rnd) {
    if (!st.isBreak) return null;
    return Cue.nearestFree(T, st.balls, 0, T.headX - 0.01, (rnd() - 0.5) * 0.4, "kitchen");
  }

  function players(st, seat, game) {
    return { badge: game && game.race > 1 ? "" : st.turn === seat && !st.over ? (st.isBreak ? "To break" : "Shooting") : "Waiting", balls: [] };
  }

  function status(st, names) {
    var n = names[st.turn];
    if (st.isBreak) return n + " to break. Hit the 1 first.";
    return n + (st.hand ? " has ball in hand. " : " to shoot. ") + "Hit the " + lowest(st.balls) + " first.";
  }

  // One short line for the game bar: whose shot and the ball to hit first.
  function short(st, names) {
    var n = names[st.turn];
    if (st.isBreak) return n + " to break";
    return n + (st.hand ? " · ball in hand" : "") + " · hit the " + lowest(st.balls);
  }

  var rules = {
    id: "nine-ball", unit: "Rack", kind: "pool", table: T, look: look,
    newRack: newRack, targets: targets, apply: apply, score: score, breakShot: breakShot, place: place, extraCands: extraCands,
    cueOf: function () { return 0; }, players: players, status: status, short: short,
    extra: function (st) { return { text: "On the table:", balls: onTable(st.balls) }; },
    isOn: function (st, id) { return id === lowest(st.balls); },
    race: function (opt) { return parseInt(opt, 10) || 1; },
    col: "Racks"
  };

  if (typeof module !== "undefined") { module.exports = rules; return; }
  if (Cue.App) Cue.App(rules);
})();
