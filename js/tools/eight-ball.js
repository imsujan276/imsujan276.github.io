/* 8-Ball Pool (/games/8-ball-pool/): the rules and what the computer aims for.
   The table, physics, aiming and the page itself come from js/cue.js.

   Rules (WPA style, simplified): the breaker plays from behind the head string
   and the table stays open after the break. The first player to pocket balls of
   one group (and only that group, or that group first) on a legal shot takes it.
   You must hit one of your own balls first (the 8 once your group is gone), and
   after the hit a ball must go in or touch a cushion. Fouls give the other side
   ball in hand anywhere (behind the head string after a scratch on the break).
   Pocket the 8 after your group to win; pocket it early, or with a foul, and you
   lose. The 8 going in on the break is put back on its spot. No called pockets. */
(function () {
  "use strict";

  var Cue = typeof module !== "undefined" ? require("../cue.js") : window.Cue;
  if (!Cue) return;

  var T = Cue.table("pool", { cloth: "#1f7a4d" });
  var COLORS = ["#f6f3ea", "#f2c018", "#1d4fc4", "#d62b2b", "#5d2b8f", "#f27b14", "#14804a", "#8c1f24", "#161616"];

  function look(id) {
    if (id === 0) return { c: COLORS[0] };
    return { c: COLORS[id > 8 ? id - 8 : id], stripe: id > 8, num: String(id) };
  }
  function group(id) { return id >= 1 && id <= 7 ? "solids" : id >= 9 && id <= 15 ? "stripes" : id === 8 ? "eight" : "cue"; }
  function other(g) { return g === "solids" ? "stripes" : "solids"; }
  function left(balls, g) {
    return balls.filter(function (b) { return !b.down && b.id !== 0 && group(b.id) === g; }).map(function (b) { return b.id; });
  }
  function copy(st) {
    var s = {};
    for (var k in st) if (Object.prototype.hasOwnProperty.call(st, k)) s[k] = st[k];
    s.balls = st.balls.map(function (b) { return { id: b.id, x: b.x, y: b.y, down: b.down }; });
    if (st.groups) s.groups = st.groups.slice();
    return s;
  }
  function shuffle(a, rnd) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function list(ids) {
    if (ids.length === 1) return "the " + ids[0];
    return "the " + ids.slice(0, -1).join(", ") + " and " + ids[ids.length - 1];
  }

  function newRack(game, rnd) {
    var spots = Cue.rackSpots(T, "triangle", T.L / 2, rnd);
    // The 8 in the middle, a solid and a stripe in the back corners, the rest mixed.
    var solids = shuffle([1, 2, 3, 4, 5, 6, 7], rnd), stripes = shuffle([9, 10, 11, 12, 13, 14, 15], rnd);
    var order = new Array(15), flip = rnd() < 0.5;
    order[4] = 8;
    order[10] = flip ? solids.pop() : stripes.pop();
    order[14] = flip ? stripes.pop() : solids.pop();
    var rest = shuffle(solids.concat(stripes), rnd), k = 0;
    for (var i = 0; i < 15; i++) if (!order[i]) order[i] = rest[k++];
    var balls = [{ id: 0, x: T.headX - 0.02, y: 0, down: false }];
    order.forEach(function (id, i) { balls.push({ id: id, x: spots[i][0], y: spots[i][1], down: false }); });
    return { balls: balls, turn: game.breaker, isBreak: true, groups: null, hand: "kitchen", over: null, shots: 0 };
  }

  function targets(st) {
    if (st.groups) {
      var mine = left(st.balls, st.groups[st.turn]);
      return mine.length ? mine : [8];
    }
    return st.balls.filter(function (b) { return !b.down && b.id !== 0 && b.id !== 8; }).map(function (b) { return b.id; });
  }

  // A shot's result. names: the two players' names, for the messages.
  function apply(st, shot, res, names) {
    names = names || ["Player 1", "Player 2"];
    var s = copy(st), p = st.turn, o = 1 - p, msg = [];
    res.balls.forEach(function (b) { var m = Cue.byId(s.balls, b.id); m.x = b.x; m.y = b.y; m.down = b.down; });
    var potted = res.pocketed.map(function (e) { return e.id; });
    var objs = potted.filter(function (id) { return id !== 0; });
    var scratch = potted.indexOf(0) >= 0, first = res.firstHit, foul = null;
    var mine = st.groups ? st.groups[p] : null, mineLeft = mine ? left(st.balls, mine).length : -1;

    if (first === null) foul = "the cue ball hit nothing";
    else if (!st.isBreak) {
      if (mine) {
        var want = mineLeft ? mine : "eight";
        if (group(first) !== want) foul = "the first ball hit was the " + first + (want === "eight" ? ", not the 8" : ", not one of the " + mine);
      } else if (first === 8) foul = "the 8 cannot be hit first while the table is open";
    }
    if (!foul && scratch) foul = "the cue ball went in";
    if (!foul && !st.isBreak && !objs.length && !res.railAfter) foul = "no ball touched a cushion after the hit";

    s.isBreak = false;
    s.shots = st.shots + 1;
    if (objs.indexOf(8) >= 0) {
      if (st.isBreak) {
        var spot = Cue.nearestFree(T, s.balls, 8, T.spots.foot[0], 0, "anywhere");
        var e8 = Cue.byId(s.balls, 8);
        e8.down = false; e8.x = spot[0]; e8.y = spot[1];
        objs = objs.filter(function (id) { return id !== 8; });
        msg.push("The 8 went in on the break, so it goes back on its spot.");
      } else {
        var win = !!mine && mineLeft === 0 && !foul;
        var why = win ? names[p] + " pocketed the 8." :
          foul ? names[p] + " pocketed the 8 with a foul (" + foul + ")." :
            names[p] + " pocketed the 8 too early.";
        s.over = { winner: win ? p : o, text: why, left: win ? left(s.balls, other(mine)).length : mine ? left(s.balls, mine).length : 7 };
        s.hand = null;
        return { state: s, msg: [why], foul: !!foul, keep: false, potted: objs };
      }
    }
    if (!foul && !s.groups && objs.length && !st.isBreak) {
      var g = group(objs[0]);
      s.groups = [];
      s.groups[p] = g;
      s.groups[o] = other(g);
      msg.push(names[p] + " takes the " + g + ".");
    }
    var keep = false;
    if (!foul) {
      if (st.isBreak) keep = objs.length > 0;
      else if (s.groups) keep = objs.some(function (id) { return group(id) === s.groups[p]; });
    }
    if (objs.length) msg.unshift(names[p] + " pocketed " + list(objs) + ".");
    if (foul) {
      s.turn = o;
      s.hand = st.isBreak && scratch ? "kitchen" : "anywhere";
      var cb = Cue.byId(s.balls, 0);
      if (cb.down) {
        var at = s.hand === "kitchen" ? [T.headX - 0.02, 0] : T.spots.head;
        var free = Cue.nearestFree(T, s.balls, 0, at[0], at[1], s.hand);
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

  // How good a simulated shot is for the player about to shoot.
  function score(st, res) {
    var out = apply(st, null, res), ns = out.state, p = st.turn;
    if (ns.over) return ns.over.winner === p ? 1000 : -1000;
    if (out.foul) return -160 - 40 * Cue.ai.bestEase(T, ns.balls, 0, targets(ns));
    var ease = Cue.ai.bestEase(T, ns.balls, 0, targets(ns));
    if (out.keep) return 120 + 20 * out.potted.length + 220 * ease;
    return -230 * ease + (ns.groups ? 6 * (left(ns.balls, ns.groups[1 - p]).length - left(ns.balls, ns.groups[p]).length) : 0);
  }

  // The computer's break: from the head string, full on the front ball, hard.
  function breakShot(st, t, rnd) {
    if (!st.isBreak) return null;
    var cb = Cue.byId(st.balls, 0), apex = st.balls.reduce(function (a, b) { return b.id && !b.down && (!a || b.x < a.x) ? b : a; }, null);
    return { angle: Math.atan2(apex.y - cb.y, apex.x - cb.x) + (rnd() - 0.5) * 0.004, power: 0.9 + rnd() * 0.1, sx: 0, sy: -0.15 };
  }
  function place(st, t, rnd) {
    if (!st.isBreak) return null;
    return Cue.nearestFree(T, st.balls, 0, T.headX - 0.01, (rnd() - 0.5) * 0.3, "kitchen");
  }

  function players(st, seat) {
    if (!st.groups) return { badge: st.isBreak ? "To break" : "Open table", balls: [] };
    var g = st.groups[seat], l = left(st.balls, g);
    return { badge: g === "solids" ? "Solids, 1 to 7" : "Stripes, 9 to 15", balls: l.length ? l : [8] };
  }

  function status(st, names) {
    var n = names[st.turn];
    if (st.isBreak) return n + " to break.";
    var g = st.groups ? st.groups[st.turn] : null, l = g ? left(st.balls, g).length : 1;
    var what = !g ? "open table" : l ? g : "the 8 is next";
    return n + (st.hand ? " has ball in hand, " : " to shoot, ") + what + ".";
  }

  // One short line for the game bar: whose shot and what they are on.
  function short(st, names) {
    var n = names[st.turn];
    if (st.isBreak) return n + " to break";
    var g = st.groups ? st.groups[st.turn] : null, l = g ? left(st.balls, g).length : 1;
    return n + (st.hand ? " · ball in hand" : "") + " · " + (!g ? "open table" : l ? g : "the 8");
  }

  var rules = {
    id: "eight-ball", unit: "Rack", kind: "pool", table: T, look: look,
    newRack: newRack, targets: targets, apply: apply, score: score, breakShot: breakShot, place: place,
    cueOf: function () { return 0; }, players: players, status: status, short: short,
    isOn: function (st, id) {
      if (st.isBreak) return true;
      var t = targets(st);
      return t.indexOf(id) >= 0;
    },
    race: function (opt) { return parseInt(opt, 10) || 1; },
    col: "Racks"
  };

  if (typeof module !== "undefined") { module.exports = rules; return; }
  if (Cue.App) Cue.App(rules);
})();
