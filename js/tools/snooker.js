/* Snooker (/games/snooker/): the rules and what the computer aims for.
   The table, physics, aiming and the page itself come from js/cue.js.

   Rules (simplified): 15 reds (or 6 for a short frame) and the colours yellow 2,
   green 3, brown 4, blue 5, pink 6, black 7. Pot a red (1 point each), then a
   colour; colours come back to their spots while reds remain. The colour you
   are on is the first colour the cue ball hits (that is your nomination). After
   the last red and its colour, the colours go down in order, yellow to black.
   Fouls give the other player the value of the ball on or the ball involved,
   at least 4 and at most 7. No free ball and no miss rule: after a foul the
   other player plays from where the cue ball lies (from the D if it went in).
   The frame ends when the black goes last, or when a player behind by more than
   the points left concedes; a tie gives a re-spotted black. */
(function () {
  "use strict";

  var Cue = typeof module !== "undefined" ? require("../cue.js") : window.Cue;
  if (!Cue) return;

  var T = Cue.table("snooker", { cloth: "#17703a" });
  var NAMES = { 2: "yellow", 3: "green", 4: "brown", 5: "blue", 6: "pink", 7: "black" };
  var COL = { 0: "#f6f3ea", 2: "#f5d018", 3: "#17803e", 4: "#7a4a2a", 5: "#1d55c8", 6: "#f39bbd", 7: "#151515", red: "#c9161f" };

  function isRed(id) { return id > 100; }
  function value(id) { return isRed(id) ? 1 : id; }
  function name(id) { return isRed(id) ? "red" : NAMES[id]; }
  function look(id) { return { c: isRed(id) ? COL.red : COL[id] }; }
  function copy(st) {
    var s = {};
    for (var k in st) if (Object.prototype.hasOwnProperty.call(st, k)) s[k] = st[k];
    s.balls = st.balls.map(function (b) { return { id: b.id, x: b.x, y: b.y, down: b.down }; });
    s.scores = st.scores.slice();
    s.high = st.high.slice();
    return s;
  }
  function reds(balls) { return balls.filter(function (b) { return !b.down && isRed(b.id); }).map(function (b) { return b.id; }); }
  function colours(balls) { return balls.filter(function (b) { return !b.down && b.id >= 2 && b.id <= 7; }).map(function (b) { return b.id; }).sort(); }

  function newRack(game, rnd) {
    var n = game.opt === "6" ? 6 : 15, R = T.R;
    var spots = Cue.rackSpots(T, n === 6 ? "triangle6" : "triangle", T.spots.pink[0] + 2 * R + 0.003, rnd);
    var balls = [{ id: 0, x: T.baulk - T.dR * 0.5, y: -T.dR * 0.45, down: false }];
    for (var c = 2; c <= 7; c++) {
      var sp = T.spots[NAMES[c]];
      balls.push({ id: c, x: sp[0], y: sp[1], down: false });
    }
    spots.forEach(function (p, i) { balls.push({ id: 101 + i, x: p[0], y: p[1], down: false }); });
    return { balls: balls, turn: game.breaker, scores: [0, 0], brk: 0, high: [0, 0], on: "red", hand: "d", isBreak: true, over: null, shots: 0, respot: false, reds0: n };
  }

  function onSet(st) {
    if (st.on === "red") return reds(st.balls);
    if (st.on === "colour") return colours(st.balls);
    return [st.on];
  }
  function onName(st) { return st.on === "red" ? "a red" : st.on === "colour" ? "a colour" : "the " + NAMES[st.on]; }

  // Points still on the table for the player at the table.
  function remaining(st) {
    var r = reds(st.balls).length;
    if (st.on === "red" || st.on === "colour") return r * 8 + 27 + (st.on === "colour" ? 7 : 0);
    return colours(st.balls).reduce(function (a, c) { return a + c; }, 0);
  }

  // Put a colour back: its own spot, else the highest free spot, else as near
  // its own spot as possible towards the top cushion.
  function respot(s, id) {
    var b = Cue.byId(s.balls, id), own = T.spots[NAMES[id]];
    b.down = true;
    var tryAt = function (p) { return Cue.spotFree(T, s.balls, p[0], p[1], id) ? p : null; };
    var at = tryAt(own);
    for (var c = 7; !at && c >= 2; c--) at = tryAt(T.spots[NAMES[c]]);
    for (var dx = T.R * 0.5; !at && dx < 2 * T.L; dx += T.R * 0.5) {
      if (own[0] + dx < T.L - T.R) at = tryAt([own[0] + dx, own[1]]);
      if (!at && own[0] - dx > -T.L + T.R) at = tryAt([own[0] - dx, own[1]]);
    }
    at = at || own;
    b.down = false; b.x = at[0]; b.y = at[1];
  }

  function cueToD(s) {
    var cb = Cue.byId(s.balls, 0), f = Cue.nearestFree(T, s.balls, 0, T.baulk - T.dR * 0.4, 0, "d");
    cb.down = false; cb.x = f[0]; cb.y = f[1];
    s.hand = "d";
  }

  // The frame ends on the scores; a tie brings the black back for one more go.
  function finish(s, names, last) {
    if (s.scores[0] !== s.scores[1]) {
      var w = s.scores[0] > s.scores[1] ? 0 : 1;
      s.over = { winner: w, text: names[w] + " wins " + s.scores[w] + " to " + s.scores[1 - w] + "." };
      return "";
    }
    var b = Cue.byId(s.balls, 7);
    b.down = false; b.x = T.spots.black[0]; b.y = T.spots.black[1];
    s.on = 7;
    s.respot = true;
    s.turn = 1 - last;
    s.brk = 0;
    cueToD(s);
    return "The scores are level, so the black goes back on its spot. " + names[s.turn] + " plays first from the D.";
  }

  function apply(st, shot, res, names) {
    names = names || ["Player 1", "Player 2"];
    var s = copy(st), p = st.turn, o = 1 - p, msg = [];
    res.balls.forEach(function (b) { var m = Cue.byId(s.balls, b.id); m.x = b.x; m.y = b.y; m.down = b.down; });
    var potted = res.pocketed.map(function (e) { return e.id; }), objs = potted.filter(function (id) { return id !== 0; });
    var scratch = potted.indexOf(0) >= 0, first = res.firstHit, set = onSet(st), foul = null, val = 4;
    var nominated = st.on === "colour" && first !== null && !isRed(first) ? first : null;
    var onVal = st.on === "red" ? 1 : st.on === "colour" ? (nominated || 4) : st.on;
    s.isBreak = false;
    s.shots = st.shots + 1;
    if (first === null) { foul = "the cue ball hit nothing"; val = Math.max(val, onVal); }
    else if (set.indexOf(first) < 0) { foul = "the first ball hit was the " + name(first) + ", not " + onName(st); val = Math.max(val, onVal, value(first)); }
    objs.forEach(function (b) {
      var legal = st.on === "red" ? isRed(b) : st.on === "colour" ? b === nominated : b === st.on;
      if (!legal) { foul = foul || "the " + name(b) + " went in"; val = Math.max(val, value(b)); }
    });
    if (scratch) { foul = foul || "the cue ball went in"; val = Math.max(val, onVal); }
    val = Math.min(7, val);
    var keep = false, redsLeft;

    if (foul) {
      s.scores[o] += val;
      msg.push("Foul: " + foul + ". " + val + " points to " + names[o] + ".");
      objs.forEach(function (b) { if (!isRed(b)) respot(s, b); });
      s.turn = o;
      s.brk = 0;
      s.hand = null;
      if (scratch) cueToD(s);
      if (st.on === 7) {
        if (st.respot) { s.over = { winner: o, text: names[o] + " wins on the re-spotted black." }; return { state: s, msg: msg, foul: true, keep: false, val: val }; }
        var b7 = Cue.byId(s.balls, 7);
        if (!b7.down) {
          // A foul with only the black left ends the frame.
          b7.down = true;
          var m2 = finish(s, names, p);
          if (m2) msg.push(m2);
          return { state: s, msg: msg, foul: true, keep: false, val: val };
        }
      }
      redsLeft = reds(s.balls).length;
      if (redsLeft) s.on = "red";
      else if (st.on === "red" || st.on === "colour") s.on = colours(s.balls)[0];
    } else if (objs.length) {
      var pts;
      if (st.on === "red") { pts = objs.length; s.on = "colour"; }
      else if (st.on === "colour") {
        pts = value(nominated);
        respot(s, nominated);
        s.on = reds(s.balls).length ? "red" : 2;
      } else { pts = st.on; s.on = st.on + 1; }
      s.scores[p] += pts;
      s.brk = st.brk + pts;
      s.high[p] = Math.max(s.high[p], s.brk);
      s.hand = null;
      keep = true;
      msg.push(names[p] + " potted " + (objs.length > 1 ? objs.length + " reds" : "the " + name(objs[0])) + " for " + pts + (pts === 1 ? " point." : " points.") + (s.brk > pts ? " Break " + s.brk + "." : ""));
      if (st.on === 7 || s.on === 8) {
        var m3 = st.respot ? (s.over = { winner: p, text: names[p] + " wins on the re-spotted black." }, "") : finish(s, names, p);
        if (m3) msg.push(m3);
        return { state: s, msg: msg, foul: false, keep: false };
      }
    } else {
      s.turn = o;
      s.brk = 0;
      s.hand = null;
      if (st.on === "colour") s.on = reds(s.balls).length ? "red" : 2;
    }
    return { state: s, msg: msg, foul: !!foul, keep: keep, val: foul ? val : 0 };
  }

  function score(st, res) {
    var out = apply(st, null, res), ns = out.state, p = st.turn;
    if (ns.over) return ns.over.winner === p ? 1000 : -1000;
    var ease = ns.over ? 0 : Cue.ai.bestEase(T, ns.balls, 0, onSet(ns));
    if (out.foul) return -80 - 18 * out.val - 120 * ease;
    if (out.keep) return 110 + 12 * (ns.scores[p] - st.scores[p]) + 200 * ease;
    return -210 * ease;
  }

  function place(st) {
    if (!st.isBreak) return null;
    return Cue.nearestFree(T, st.balls, 0, T.baulk - 0.004, -T.dR * 0.45, "d");
  }

  function canConcede(st) { return !st.over && st.scores[1 - st.turn] - st.scores[st.turn] > remaining(st); }

  function concede(st, names) {
    var s = copy(st), p = st.turn, o = 1 - p;
    s.over = { winner: o, text: names[p] + " concedes, " + s.scores[p] + " to " + s.scores[o] + "." };
    return { state: s, msg: [names[p] + " concedes the frame."] };
  }

  function players(st, seat) {
    return { badge: st.scores[seat] + " points" + (st.high[seat] >= 10 ? ", best break " + st.high[seat] : ""), balls: [] };
  }

  function extra(st) {
    var r = reds(st.balls).length;
    return "On: " + (st.on === "red" ? "a red" : st.on === "colour" ? "a colour" : "the " + NAMES[st.on]) + " · Reds left " + r +
      " · Break " + st.brk + " · Points left " + remaining(st);
  }

  function status(st, names) {
    var n = names[st.turn];
    if (st.isBreak) return n + " to break off from the D. Hit a red first.";
    var on = st.on === "colour" ? "a colour (the first colour you hit is your choice)" : onName(st);
    return n + (st.hand ? " plays from the D, on " : " to play ") + on + "." + (canConcede(st) ? " " + n + " needs snookers and can concede." : "");
  }

  // One short line for the game bar: whose shot and the ball on.
  function short(st, names) {
    var n = names[st.turn];
    if (st.isBreak) return n + " to break off";
    return n + (st.hand ? " · from the D" : "") + " · on " + onName(st);
  }

  var rules = {
    id: "snooker", unit: "Frame", kind: "snooker", table: T, look: look,
    newRack: newRack, targets: onSet, apply: apply, score: score, place: place,
    cueOf: function () { return 0; }, players: players, status: status, short: short, extra: extra,
    canConcede: canConcede, concede: concede, remaining: remaining,
    cpuConcede: function (st) { return canConcede(st) && reds(st.balls).length === 0; },
    isOn: function (st, id) { return onSet(st).indexOf(id) >= 0; },
    detail: function (st) { return st.scores[0] + "-" + st.scores[1]; },
    race: function () { return 1; },
    col: "Score"
  };

  if (typeof module !== "undefined") { module.exports = rules; return; }
  if (Cue.App) Cue.App(rules);
})();
