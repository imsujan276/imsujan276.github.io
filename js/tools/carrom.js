/* Carrom (/games/carrom/): the board game, with a small physics engine.

   Board units are millimetres of a real board: the playing area is 740 mm
   square with the centre at (0, 0), x to the right and y down the screen.
   Seats sit at four positions: 0 bottom, 1 right, 2 top, 3 left (play goes
   anticlockwise). "Local" coordinates are a seat's own view: its baseline at
   the bottom (y = BASE) and forward is -y.

   The engine (physics, rules, computer player) comes first and has no DOM, so
   node can test it; the page code follows. */
(function () {
  "use strict";

  /* --- Sizes (ICF board, rounded) ------------------------------------------------ */

  var H = 370;            // half the playing area
  var FRAME = 52;         // wooden frame drawn round it
  var RC = 15.9, MC = 5.5;      // coin radius (mm) and mass (g)
  var RS = 20.65, MS = 15;      // striker
  var BASE = 252.6;       // striker centre line, from the middle of the board
  var XMAX = 219;         // striker centre may go from -XMAX to XMAX along it
  var PC = 346, PR = 23;  // pocket centres (±PC, ±PC) and capture radius
  var POCKETS = [[PC, PC], [-PC, PC], [-PC, -PC], [PC, -PC]];

  /* --- Physics --------------------------------------------------------------------- */

  var MAXV = 3300;        // striker speed at full power, mm/s
  var DECEL = 950;        // sliding friction, mm/s²
  var E_DISC = 0.9;       // disc on disc restitution
  var E_WALL = 0.72;      // cushion restitution (straight on)
  var WALL_T = 0.94;      // speed kept along the cushion
  var DT = 1 / 240;       // fixed time step
  var STEP_MAX = 3;       // no disc moves more than this per sub-step (mm)

  function disc(id, k, x, y) {
    var s = k === "s";
    return { id: id, k: k, x: x, y: y, vx: 0, vy: 0, r: s ? RS : RC, m: s ? MS : MC, gone: false };
  }

  // Queen in the middle, a ring of 6 touching it and a ring of 12 round that.
  // The white coins make a "Y", as on a real board.
  function rack() {
    var d = [disc(0, "q", 0, 0)], g = 2 * RC + 0.1, id = 1;
    for (var i = 0; i < 6; i++) {
      var a = (-90 + i * 60) * Math.PI / 180, b = a + Math.PI / 6, c = i % 2 ? "b" : "w";
      d.push(disc(id++, c, g * Math.cos(a), g * Math.sin(a)));
      d.push(disc(id++, c, 2 * g * Math.cos(a), 2 * g * Math.sin(a)));
      d.push(disc(id++, i % 2 ? "w" : "b", g * Math.sqrt(3) * Math.cos(b), g * Math.sqrt(3) * Math.sin(b)));
    }
    return d;
  }

  function collide(a, b, ev) {
    var dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r, d2 = dx * dx + dy * dy;
    if (d2 >= rr * rr) return;
    var d = Math.sqrt(d2), nx = 1, ny = 0;
    if (d > 1e-9) { nx = dx / d; ny = dy / d; }
    var ia = 1 / a.m, ib = 1 / b.m, sh = (rr - d) / (ia + ib);
    a.x -= nx * sh * ia; a.y -= ny * sh * ia;
    b.x += nx * sh * ib; b.y += ny * sh * ib;
    var vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (vn < 0) {
      var j = -(1 + E_DISC) * vn / (ia + ib);
      a.vx -= j * ia * nx; a.vy -= j * ia * ny;
      b.vx += j * ib * nx; b.vy += j * ib * ny;
      if (ev) ev.push({ t: "hit", v: -vn, a: a, b: b });
    }
  }

  function wall(a, ev) {
    var L = H - a.r, hit = 0;
    if (a.x > L) { a.x = L; if (a.vx > 0) { hit = a.vx; a.vx = -a.vx * E_WALL; a.vy *= WALL_T; } }
    else if (a.x < -L) { a.x = -L; if (a.vx < 0) { hit = -a.vx; a.vx = -a.vx * E_WALL; a.vy *= WALL_T; } }
    if (a.y > L) { a.y = L; if (a.vy > 0) { hit = Math.max(hit, a.vy); a.vy = -a.vy * E_WALL; a.vx *= WALL_T; } }
    else if (a.y < -L) { a.y = -L; if (a.vy < 0) { hit = Math.max(hit, -a.vy); a.vy = -a.vy * E_WALL; a.vx *= WALL_T; } }
    if (hit && ev) ev.push({ t: "wall", v: hit, a: a });
  }

  function pocket(a, ev) {
    for (var i = 0; i < 4; i++) {
      var p = POCKETS[i], dx = a.x - p[0], dy = a.y - p[1];
      if (dx * dx + dy * dy < PR * PR) {
        a.gone = true;
        a.px = p[0]; a.py = p[1];
        if (ev) ev.push({ t: "pocket", a: a, vx: a.vx, vy: a.vy });
        a.vx = a.vy = 0;
        return;
      }
    }
  }

  // One fixed step of 1/240 s, cut into sub-steps short enough that nothing can
  // pass through anything. Returns false when nothing is moving.
  function step(ds, ev) {
    var i, j, a, n = ds.length, vmax = 0;
    for (i = 0; i < n; i++) {
      a = ds[i];
      if (!a.gone) vmax = Math.max(vmax, a.vx * a.vx + a.vy * a.vy);
    }
    if (!vmax) return false;
    var subs = Math.max(1, Math.ceil(Math.sqrt(vmax) * DT / STEP_MAX)), h = DT / subs, dv = DECEL * h;
    for (var k = 0; k < subs; k++) {
      for (i = 0; i < n; i++) {
        a = ds[i];
        if (a.gone || (!a.vx && !a.vy)) continue;
        var sp = Math.sqrt(a.vx * a.vx + a.vy * a.vy);
        if (sp <= dv) { a.vx = a.vy = 0; continue; }
        var f = (sp - dv) / sp;
        a.vx *= f; a.vy *= f;
        a.x += a.vx * h; a.y += a.vy * h;
      }
      for (var it = 0; it < 2; it++) {
        for (i = 0; i < n; i++) {
          if (ds[i].gone) continue;
          for (j = i + 1; j < n; j++) if (!ds[j].gone) collide(ds[i], ds[j], it ? null : ev);
        }
      }
      for (i = 0; i < n; i++) {
        a = ds[i];
        if (a.gone) continue;
        wall(a, ev);
        pocket(a, ev);
      }
    }
    return true;
  }

  // After a shot: push apart anything still touching too closely (no speeds).
  function settle(ds) {
    for (var it = 0; it < 60; it++) {
      var worst = 0;
      for (var i = 0; i < ds.length; i++) {
        var a = ds[i];
        if (a.gone) continue;
        for (var j = i + 1; j < ds.length; j++) {
          var b = ds[j];
          if (b.gone) continue;
          var dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r, d2 = dx * dx + dy * dy;
          if (d2 >= rr * rr) continue;
          var d = Math.sqrt(d2), nx = 1, ny = 0;
          if (d > 1e-9) { nx = dx / d; ny = dy / d; }
          var pen = rr - d + 0.02, ia = 1 / a.m, ib = 1 / b.m, sh = pen / (ia + ib);
          worst = Math.max(worst, pen);
          a.x -= nx * sh * ia; a.y -= ny * sh * ia;
          b.x += nx * sh * ib; b.y += ny * sh * ib;
        }
      }
      for (var m = 0; m < ds.length; m++) if (!ds[m].gone) { ds[m].vx = ds[m].vy = 0; wall(ds[m], null); }
      if (worst < 0.03) break;
    }
    ds.forEach(function (a) { a.vx = a.vy = 0; });
  }

  function energy(ds) {
    return ds.reduce(function (e, a) { return a.gone ? e : e + 0.5 * a.m * (a.vx * a.vx + a.vy * a.vy); }, 0);
  }

  // Run until everything stops (at most 40 s of board time). Returns steps used.
  function simulate(ds, ev) {
    var n = 0;
    while (n < 240 * 40 && step(ds, ev)) n++;
    if (n >= 240 * 40) ds.forEach(function (a) { a.vx = a.vy = 0; });
    settle(ds);
    return n;
  }

  /* --- Seats and turning the board --------------------------------------------- */

  // A seat's own view to the board, and back.
  function rot(pos, x, y) {
    switch (pos & 3) { case 0: return [x, y]; case 1: return [y, -x]; case 2: return [-x, -y]; default: return [-y, x]; }
  }
  function unrot(pos, x, y) {
    switch (pos & 3) { case 0: return [x, y]; case 1: return [-y, x]; case 2: return [-x, -y]; default: return [y, -x]; }
  }
  // Two players sit opposite each other; four sit all round. Partners (seats 0
  // and 2, seats 1 and 3) sit opposite.
  function posOf(n, seat) { return n === 2 ? seat * 2 : seat; }
  function sideOf(seat) { return seat % 2; }

  function freeAt(coins, pos, x) {
    var p = rot(pos, x, BASE), rr = (RS + RC) * (RS + RC);
    for (var i = 0; i < coins.length; i++) {
      var dx = coins[i].x - p[0], dy = coins[i].y - p[1];
      if (dx * dx + dy * dy < rr) return false;
    }
    return true;
  }

  // The nearest place on the baseline where the striker does not touch a coin.
  function freeX(coins, pos, x0) {
    x0 = Math.max(-XMAX, Math.min(XMAX, x0 || 0));
    for (var d = 0; d <= 2 * XMAX; d += 0.5) {
      if (x0 + d <= XMAX && freeAt(coins, pos, x0 + d)) return x0 + d;
      if (x0 - d >= -XMAX && freeAt(coins, pos, x0 - d)) return x0 - d;
    }
    return null;
  }

  // A free spot as near the centre as possible, for a coin coming back.
  function centreSpot(coins) {
    function free(x, y) {
      for (var i = 0; i < coins.length; i++) {
        var dx = coins[i].x - x, dy = coins[i].y - y;
        if (dx * dx + dy * dy < (2 * RC + 0.2) * (2 * RC + 0.2)) return false;
      }
      return true;
    }
    if (free(0, 0)) return [0, 0];
    for (var r = 4; r < H; r += 4) {
      var steps = Math.max(8, Math.round(2 * Math.PI * r / 6));
      for (var i = 0; i < steps; i++) {
        var a = i / steps * 2 * Math.PI, x = r * Math.cos(a), y = r * Math.sin(a);
        if (Math.abs(x) < H - RC - 60 && Math.abs(y) < H - RC - 60 && free(x, y)) return [x, y];
      }
    }
    return [0, 0];
  }

  // Very rarely coins cover the whole baseline: move those to the centre.
  function clearBase(st, pos) {
    var keep = [], moved = [];
    st.coins.forEach(function (c) {
      var l = unrot(pos, c.x, c.y);
      if (Math.abs(l[1] - BASE) < RS + RC && Math.abs(l[0]) < XMAX + RS + RC) moved.push(c); else keep.push(c);
    });
    moved.forEach(function (c) {
      var p = centreSpot(keep);
      c.x = p[0]; c.y = p[1];
      keep.push(c);
    });
    st.coins = keep;
  }

  /* --- Rules ------------------------------------------------------------------- */

  // A new board. `breaker` is the seat that breaks; that side plays white.
  function newBoard(n, breaker) {
    var me = sideOf(breaker), colour = [];
    colour[me] = "w";
    colour[1 - me] = "b";
    return {
      n: n, coins: rack(), colour: colour, pocketed: { w: 0, b: 0 }, owe: [0, 0],
      queen: "board", queenBy: -1, turn: breaker, shots: 0, nextId: 19, over: null
    };
  }

  function copyState(st) {
    return {
      n: st.n, coins: st.coins.map(function (c) { return disc(c.id, c.k, c.x, c.y); }), colour: st.colour.slice(),
      pocketed: { w: st.pocketed.w, b: st.pocketed.b }, owe: st.owe.slice(), queen: st.queen, queenBy: st.queenBy,
      turn: st.turn, shots: st.shots, nextId: st.nextId, over: st.over
    };
  }

  function count(coins, k) { return coins.reduce(function (n, c) { return n + (c.k === k ? 1 : 0); }, 0); }

  // Apply a finished shot. res: { gone: ["w", "q", …] coins pocketed, foul: the
  // striker went in, coins: the coins left on the board }. Returns { st, out }.
  function resolve(st0, res) {
    var st = copyState(st0);
    st.coins = res.coins.map(function (c) { return disc(c.id, c.k, c.x, c.y); });
    var me = sideOf(st.turn), opp = 1 - me, mc = st.colour[me], oc = st.colour[opp];
    var out = { own: 0, other: 0, queenIn: false, foul: !!res.foul, covered: false, queenBack: false, lastBack: [], paid: [0, 0], again: false, side: me };
    res.gone.forEach(function (k) {
      if (k === mc) out.own++;
      else if (k === oc) out.other++;
      else if (k === "q") out.queenIn = true;
    });
    var back = [], i;
    st.pocketed[oc] += out.other;
    var pending = st.queen === "pending" && st.queenBy === me;
    if (out.foul) {
      for (i = 0; i < out.own; i++) back.push(mc);
      if (out.queenIn || pending) { back.push("q"); st.queen = "board"; st.queenBy = -1; out.queenBack = true; }
      st.owe[me]++;
    } else {
      st.pocketed[mc] += out.own;
      if (pending) {
        if (out.own > 0) { st.queen = "covered"; out.covered = true; }
        else { st.queen = "board"; st.queenBy = -1; back.push("q"); out.queenBack = true; }
      }
      if (out.queenIn) {
        st.queenBy = me;
        if (out.own > 0) { st.queen = "covered"; out.covered = true; }
        else st.queen = "pending";
      }
      out.again = out.own > 0 || st.queen === "pending";
    }
    // The last coin of a colour may not go in before the queen is covered.
    ["w", "b"].forEach(function (c) {
      var left = count(st.coins, c) + back.filter(function (k) { return k === c; }).length;
      if (left === 0 && st.queen !== "covered") {
        back.push(c);
        st.pocketed[c]--;
        out.lastBack.push(c);
        if (c === mc) out.again = false;
      }
    });
    // Penalty coins owed go back as soon as there is one to give.
    [0, 1].forEach(function (s) {
      var c = st.colour[s];
      while (st.owe[s] > 0 && st.pocketed[c] > 0) { st.owe[s]--; st.pocketed[c]--; back.push(c); out.paid[s]++; }
    });
    back.forEach(function (k) {
      var p = centreSpot(st.coins);
      st.coins.push(disc(st.nextId++, k, p[0], p[1]));
    });
    var w = count(st.coins, "w"), b = count(st.coins, "b");
    if (st.queen === "covered" && (w === 0 || b === 0)) {
      var win = count(st.coins, mc) === 0 ? me : opp, lc = st.colour[1 - win];
      var coins = count(st.coins, lc), queen = st.queenBy === win ? 3 : 0;
      st.over = { side: win, coins: coins, queen: queen, points: coins + queen };
    }
    if (!st.over && !out.again) st.turn = (st.turn + 1) % st.n;
    st.shots++;
    return { st: st, out: out };
  }

  /* --- Shots ------------------------------------------------------------------- */

  // The discs for a shot: striker at x on the shooter's baseline, `ang` radians
  // right of straight ahead, power 0 to 1.
  function makeShot(st, x, ang, pw) {
    var pos = posOf(st.n, st.turn), p = rot(pos, x, BASE);
    var v = rot(pos, Math.sin(ang) * pw * MAXV, -Math.cos(ang) * pw * MAXV);
    var ds = st.coins.map(function (c) { return disc(c.id, c.k, c.x, c.y); });
    var s = disc(-1, "s", p[0], p[1]);
    s.vx = v[0]; s.vy = v[1];
    ds.push(s);
    return ds;
  }

  function outcome(ds) {
    return {
      gone: ds.filter(function (d) { return d.gone && d.k !== "s"; }).map(function (d) { return d.k; }),
      foul: ds.some(function (d) { return d.k === "s" && d.gone; }),
      coins: ds.filter(function (d) { return !d.gone && d.k !== "s"; })
    };
  }

  // Where a shot first meets something, in the shooter's view: the striker's
  // centre at contact and the coin it hits (or the cushion it meets).
  function ray(coins, pos, x, ang) {
    var ux = Math.sin(ang), uy = -Math.cos(ang), best = Infinity, hit = null, L = H - RS;
    coins.forEach(function (c) {
      var l = unrot(pos, c.x, c.y), fx = x - l[0], fy = BASE - l[1], rr = RS + RC;
      var b = fx * ux + fy * uy, cc = fx * fx + fy * fy - rr * rr, disc2 = b * b - cc;
      if (disc2 < 0) return;
      var t = -b - Math.sqrt(disc2);
      if (t > 0.01 && t < best) { best = t; hit = { x: l[0], y: l[1], k: c.k }; }
    });
    var tw = Infinity, nx = 0, ny = 0;
    if (ux > 1e-9) { var t1 = (L - x) / ux; if (t1 < tw) { tw = t1; nx = -1; ny = 0; } }
    if (ux < -1e-9) { var t2 = (-L - x) / ux; if (t2 < tw) { tw = t2; nx = 1; ny = 0; } }
    if (uy < -1e-9) { var t3 = (-L - BASE) / uy; if (t3 < tw) { tw = t3; nx = 0; ny = 1; } }
    if (uy > 1e-9) { var t4 = (L - BASE) / uy; if (t4 < tw) { tw = t4; nx = 0; ny = -1; } }
    if (tw < best) return { t: tw, x: x + ux * tw, y: BASE + uy * tw, wall: [nx, ny], ux: ux, uy: uy };
    return { t: best, x: x + ux * best, y: BASE + uy * best, coin: hit, ux: ux, uy: uy };
  }

  /* --- Computer player ----------------------------------------------------------- */

  var LEVEL = [
    { tries: 6, angle: 1.5, power: 0.1, slack: 0.25 },
    { tries: 12, angle: 0.75, power: 0.06, slack: 0 },
    { tries: 22, angle: 0.35, power: 0.03, slack: 0 }
  ];

  function gauss(rnd) {
    var u = 1 - rnd(), v = rnd();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  // Is the straight line from (x1, y1) to (x2, y2) clear of coins (other than `skip`)?
  function clear(loc, x1, y1, x2, y2, gap, skip) {
    var dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy;
    for (var i = 0; i < loc.length; i++) {
      var c = loc[i];
      if (c.id === skip) continue;
      var t = L2 ? ((c.x - x1) * dx + (c.y - y1) * dy) / L2 : 0;
      t = Math.max(0, Math.min(1, t));
      var px = x1 + t * dx - c.x, py = y1 + t * dy - c.y;
      if (px * px + py * py < gap * gap) return false;
    }
    return true;
  }

  // How good a shot's result is for side `me`.
  function score(before, r, me) {
    var after = r.st, out = r.out;
    if (after.over) return after.over.side === me ? 1000 + after.over.points : -1000;
    var mc = before.colour[me], oc = before.colour[1 - me];
    var sc = (after.pocketed[mc] - before.pocketed[mc]) * 10 - (after.pocketed[oc] - before.pocketed[oc]) * 6;
    if (out.foul) sc -= 12;
    if (out.covered) sc += 25;
    else if (after.queen === "pending" && after.queenBy === me) sc += 6;
    if (out.queenBack) sc -= 4;
    if (out.again) sc += 3;
    return sc;
  }

  function tryShot(st, x, ang, pw) {
    var ds = makeShot(st, x, ang, pw);
    simulate(ds, null);
    return resolve(st, outcome(ds));
  }

  // The computer's shot: { x, ang, pw }. For each of its coins and each pocket it
  // finds straight cut shots (ghost-ball aim) from free spots on its baseline,
  // tries the easiest few on a copy of the board, and plays the best, with a
  // little error that depends on the level (0 easy, 1 medium, 2 hard).
  function aiPlan(st, level, rnd) {
    rnd = rnd || Math.random;
    var L = LEVEL[level] || LEVEL[1], me = sideOf(st.turn), pos = posOf(st.n, st.turn), mc = st.colour[me];
    var loc = st.coins.map(function (c) { var p = unrot(pos, c.x, c.y); return { id: c.id, k: c.k, x: p[0], y: p[1] }; });
    var free = [];
    for (var x = -XMAX; x <= XMAX; x += 6) if (freeAt(st.coins, pos, x)) free.push(x);
    if (!free.length) { var fx = freeX(st.coins, pos, 0); free.push(fx === null ? 0 : fx); }
    var best = {};
    loc.forEach(function (t) {
      if (!(t.k === mc || (t.k === "q" && st.queen === "board"))) return;
      POCKETS.forEach(function (p, pi) {
        var ux = p[0] - t.x, uy = p[1] - t.y, dp = Math.sqrt(ux * ux + uy * uy);
        ux /= dp; uy /= dp;
        var gx = t.x - ux * (RS + RC), gy = t.y - uy * (RS + RC);
        if (Math.abs(gx) > H - RS || Math.abs(gy) > H - RS) return;
        if (!clear(loc, t.x, t.y, p[0], p[1], 2 * RC - 1, t.id)) return;
        free.forEach(function (sx) {
          var dx = gx - sx, dy = gy - BASE, ds = Math.sqrt(dx * dx + dy * dy);
          if (dy > -8) return;
          var cos = (dx * ux + dy * uy) / ds;
          if (cos < 0.3) return;
          if (!clear(loc, sx, BASE, gx, gy, RS + RC - 0.5, t.id)) return;
          var cost = ds * 0.5 + dp + (1 - cos) * 520 + (t.k === "q" ? 60 : 0);
          var key = t.id + ":" + pi;
          if (!best[key] || best[key].cost > cost) best[key] = { x: sx, ang: Math.atan2(dx, -dy), ds: ds, dp: dp, cos: cos, cost: cost };
        });
      });
    });
    var cands = Object.keys(best).map(function (k) { return best[k]; }).sort(function (a, b) { return a.cost - b.cost; }).slice(0, L.tries);
    var shots = [];
    cands.forEach(function (c) {
      // Just enough pace for the coin to reach the pocket with a little to spare.
      var ratio = (1 + E_DISC) * MS / (MS + MC), vc = Math.sqrt(2 * DECEL * (c.dp + 70));
      var vi = vc / (ratio * c.cos), v0 = Math.sqrt(vi * vi + 2 * DECEL * c.ds);
      var pw = Math.max(0.1, Math.min(1, v0 / MAXV));
      shots.push({ x: c.x, ang: c.ang, pw: pw, cost: c.cost });
      if (level >= 2) shots.push({ x: c.x, ang: c.ang, pw: Math.min(1, pw * 1.3), cost: c.cost + 5 });
    });
    // A few plain shots too, for when nothing goes in: they are judged the same way.
    for (var i = 0; i < 6; i++) {
      var fxx = free[Math.floor(rnd() * free.length)];
      shots.push({ x: fxx, ang: (rnd() - 0.5) * 1.6, pw: 0.25 + rnd() * 0.45, cost: 900 + i });
    }
    shots.forEach(function (s) {
      s.score = score(st, tryShot(st, s.x, s.ang, s.pw), me);
      if (level >= 2 && s.cost < 900) {
        var a2 = s.ang + gauss(rnd) * L.angle * 1.5 * Math.PI / 180, p2 = s.pw * (1 + gauss(rnd) * L.power);
        s.score = (s.score + score(st, tryShot(st, s.x, a2, Math.max(0.05, Math.min(1, p2))), me)) / 2;
      }
    });
    shots.sort(function (a, b) { return b.score - a.score || a.cost - b.cost; });
    var pick = shots[0];
    if (L.slack && shots.length > 2 && rnd() < L.slack) pick = shots[1 + Math.floor(rnd() * 2)];
    var ang = pick.ang + gauss(rnd) * L.angle * Math.PI / 180;
    var pw = pick.pw * (1 + gauss(rnd) * L.power);
    ang = Math.max(-1.5, Math.min(1.5, ang));
    return { x: pick.x, ang: ang, pw: Math.max(0.05, Math.min(1, pw)), expect: pick.score };
  }

  var api = {
    H: H, FRAME: FRAME, RC: RC, RS: RS, MC: MC, MS: MS, BASE: BASE, XMAX: XMAX, PC: PC, PR: PR, POCKETS: POCKETS,
    MAXV: MAXV, DECEL: DECEL, DT: DT, STEP_MAX: STEP_MAX,
    disc: disc, rack: rack, step: step, settle: settle, simulate: simulate, energy: energy,
    rot: rot, unrot: unrot, posOf: posOf, sideOf: sideOf, freeAt: freeAt, freeX: freeX, centreSpot: centreSpot, clearBase: clearBase,
    newBoard: newBoard, copyState: copyState, count: count, resolve: resolve, makeShot: makeShot, outcome: outcome, ray: ray, aiPlan: aiPlan
  };

  if (typeof module !== "undefined") { module.exports = api; return; }

  /* ================================================================================
     The page
     ================================================================================ */

  var form = document.getElementById("carrom");
  if (!form) return;
  function $(id) { return document.getElementById(id); }

  var canvas = $("cr-canvas"), ctx = canvas.getContext("2d"), boardBox = $("cr-board");
  var statusEl = $("cr-status"), playersEl = $("cr-players"), meterEl = $("cr-power"), meterBar = meterEl.firstElementChild;
  var panel = $("cr-panel"), panelTitle = $("cr-panel-title"), panelText = $("cr-panel-text"), panelBtn = $("cr-panel-btn");
  var modeSel = $("cr-mode"), levelSel = $("cr-level"), targetSel = $("cr-target"), newBtn = $("cr-new");
  var seatSels = [0, 1, 2, 3].map(function (i) { return $("cr-seat-" + i); });
  var UI = window.GameUI;
  var calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var HALF = H + FRAME, TAU = Math.PI * 2;

  function sfx(name) { if (window.Sfx) window.Sfx.play(name); }

  /* --- Settings and seats ---------------------------------------------------------- */

  var cfg = null, names = [], st = null, boardNo = 0, match = null, gen = 0;
  var phase = "idle", strikerX = 0, seatX = {}, aim = { ang: 0, pw: 0.45, on: false }, drag = null;
  var world = null, acc = 0, steps = 0, lastT = 0, anims = [], lastTick = 0, lastFlip = 0;
  var view = { ang: 0, to: 0 }, viewPos = 0, frame = 0;

  // How to play: "cpu" (one person and computers), "local" (friends on this device,
  // any seat a person or a computer) or "online" (see the Online section below).
  var how = "cpu";
  var stage = null;                       // js/game-stage.js: the setup first, the game after Start
  function playing() { return !!(stage && stage.playing()); }

  function seatTypes(n) {
    if (how === "cpu") return [0, 1, 2, 3].slice(0, n).map(function (i) { return i ? "cpu" : "human"; });
    return seatSels.slice(0, n).map(function (s) { return s.value === "human" ? "human" : "cpu"; });
  }

  function readCfg() {
    var n = modeSel.value === "4" ? 4 : 2;
    var target = targetSel.value === "1" ? 0 : parseInt(targetSel.value, 10) || 0;
    return { n: n, types: seatTypes(n), level: parseInt(levelSel.value, 10) || 0, target: target };
  }

  function syncSeats() {
    var n = modeSel.value === "4" ? 4 : 2;
    var types = seatTypes(n);
    var nm = UI.names(types);
    seatSels.forEach(function (s, i) {
      var row = s.closest(".cr-seat");
      row.hidden = i >= n;
      var out = row.querySelector(".cr-seat__name");
      out.textContent = "";
      if (i >= n) return;
      var side = i % 2;
      out.appendChild(UI.avatar(types[i], i));
      var name = document.createElement("strong");
      name.textContent = nm[i];
      out.appendChild(name);
      var coin = document.createElement("small");
      coin.className = "cr-seat__side cr-seat__side--" + (side ? "black" : "white");
      coin.textContent = (side ? "Black" : "White") + (n === 4 ? " · team " + (side + 1) : "");
      out.appendChild(coin);
    });
    syncChoices();
    showMode();
    try { localStorage.setItem("carrom-seats", JSON.stringify({ how: how === "online" ? "cpu" : how, mode: modeSel.value, seats: seatSels.map(function (s) { return s.value; }), level: levelSel.value, target: targetSel.value })); } catch (e) { /* private mode */ }
  }

  // Friends on this device: at least two seats are people.
  // The option cards are radio buttons; the hidden menus behind them hold the values
  // the game reads (and the online room copies), so each choice sets its menu.
  var choiceBoxes = Array.prototype.slice.call(form.querySelectorAll(".g-choices[data-for]"));
  function syncChoices() {
    choiceBoxes.forEach(function (box) {
      var sel = $(box.dataset.for);
      Array.prototype.forEach.call(box.querySelectorAll("input"), function (r) { r.checked = r.value === sel.value; });
    });
  }
  choiceBoxes.forEach(function (box) {
    var sel = $(box.dataset.for);
    box.addEventListener("change", function (e) {
      if (!e.target.matches("input") || sel.value === e.target.value) return;
      sel.value = e.target.value;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    });
  });

  function localSeats() {
    var n = modeSel.value === "4" ? 4 : 2;
    var people = seatSels.slice(0, n).filter(function (s) { return s.value === "human"; }).length;
    if (people < 2) seatSels.forEach(function (s) { s.value = "human"; });
  }

  // Shows the settings that belong to the chosen way to play.
  function showMode() {
    var on = how === "online", inRoom = on && !!(online || (lobbyUi && lobbyUi.room()));
    $("cr-setup").hidden = inRoom;
    $("cr-seats").hidden = how !== "local";
    $("cr-level-field").hidden = on || seatTypes(modeSel.value === "4" ? 4 : 2).indexOf("cpu") < 0;
    $("cr-target-field").hidden = on;
    $("cr-online").hidden = !on || !!online;
    $("cr-start").hidden = on;                            // online, the room's own Start begins the game
    $("cr-results-wrap").hidden = on && !online;
    newBtn.hidden = !!online;
    $("cr-chip").hidden = !online;
    var exitBtn = $("cr-exit");                           // in a room you leave it; offline you end the game
    exitBtn.textContent = online ? "Leave game" : "End game";
    if (online) exitBtn.setAttribute("data-leave-online", ""); else exitBtn.removeAttribute("data-leave-online");
    $("cr-speed").hidden = !!(online && !online.isHost);   // the host's timer counts
    // The setup has two columns: an odd card out takes the whole row, so no half row stays empty.
    var half = ["cr-mode-field", "cr-level-field", "cr-target-field", "cr-speed"].map($).filter(function (el) {
      el.classList.remove("g-opt--wide");
      return !el.hidden && !el.closest("[hidden]");
    });
    if (half.length % 2) half[half.length - 1].classList.add("g-opt--wide");
  }

  (function restore() {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem("carrom-seats") || "null"); } catch (e) { saved = null; }
    if (!saved) return;
    if (saved.how === "cpu" || saved.how === "local") how = saved.how;
    if (saved.mode === "2" || saved.mode === "4") modeSel.value = saved.mode;
    if (Array.isArray(saved.seats)) saved.seats.forEach(function (v, i) { if (seatSels[i] && (v === "human" || v === "cpu")) seatSels[i].value = v; });
    if (["0", "1", "2"].indexOf(saved.level) >= 0) levelSel.value = saved.level;
    if (["1", "15", "25"].indexOf(saved.target) >= 0) targetSel.value = saved.target;
    if (!saved.how) {   // saved before the ways to play: two or more people means this device
      var n = modeSel.value === "4" ? 4 : 2;
      if (seatSels.slice(0, n).filter(function (s) { return s.value === "human"; }).length > 1) how = "local";
    }
  })();

  function sideName(s) {
    var list = [];
    for (var i = s; i < cfg.n; i += 2) list.push(names[i]);
    return list.join(" & ");
  }
  function hasHuman(s) {
    for (var i = s; i < cfg.n; i += 2) if (cfg.types[i] === "human") return true;
    return false;
  }
  function colourName(c) { return c === "w" ? "white" : "black"; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  /* --- Players and status ------------------------------------------------------------ */

  function renderPlayers() {
    var ring = playersEl.querySelector(".fx-timer");  // the turn timer's ring moves to the new chip
    playersEl.textContent = "";
    if (!cfg) return;
    for (var i = 0; i < cfg.n; i++) {
      var side = sideOf(i), c = st ? st.colour[side] : (side ? "b" : "w");
      var badge = cap(colourName(c)) + ", " + (st ? st.pocketed[c] : 0) + " of 9 in";
      if (st && st.queen === "covered" && st.queenBy === side) badge += ", queen";
      if (match && cfg.target) badge += " · " + match.score[side] + " pts";
      if (away[i] || netAway[i]) badge += " · Away";
      var you = online && i === online.seat ? " (you)" : "";
      var el = UI.player({ name: names[i] + you, type: cfg.types[i], seat: i, badge: badge });
      el.classList.add("cr-player", "cr-player--" + c);
      if (st && !st.over && st.turn === i && phase !== "idle") el.classList.add("is-turn");
      if (st && st.over && st.over.side === side) el.classList.add("is-winner");
      playersEl.appendChild(el);
    }
    var rs = clock ? clock.seat : gRing ? gRing.seat : -1;
    if (ring && rs >= 0 && playersEl.children[rs]) playersEl.children[rs].appendChild(ring);
  }

  function status(text, cls) {
    statusEl.textContent = (note ? note + " " : "") + text;
    statusEl.className = "g-bar__status g-status cr-status" + (cls ? " " + cls : "");
  }

  function setMeter(pw, on) {
    var v = Math.round((on ? pw : 0) * 100);
    meterBar.style.width = v + "%";
    meterEl.setAttribute("aria-valuenow", String(v));
    meterEl.setAttribute("aria-valuetext", on ? v + "% power" : "Not aiming");
    meterEl.classList.toggle("is-on", !!on);
  }

  /* --- Canvas size and the board picture ------------------------------------------- */

  var px = 0, dpr = 1, bg = null;

  function resize() {
    var w = Math.round(canvas.clientWidth);
    var d = Math.min(window.devicePixelRatio || 1, 2.5);
    if (!w || (w === px && d === dpr && bg)) return;
    px = w; dpr = d;
    canvas.width = Math.round(w * d);
    canvas.height = Math.round(w * d);
    bg = paintBoard(canvas.width);
    draw();
  }

  // A little deterministic randomness for the wood grain.
  function seeded(n) {
    var s = n;
    return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  }

  function paintBoard(size) {
    var c = document.createElement("canvas");
    c.width = c.height = size;
    var g = c.getContext("2d"), k = size / (2 * HALF), r = seeded(7), i;
    g.setTransform(k, 0, 0, k, size / 2, size / 2);

    // Frame: dark polished wood with grain and rounded corners.
    var fr = g.createLinearGradient(-HALF, -HALF, HALF, HALF);
    fr.addColorStop(0, "#6b3b1c");
    fr.addColorStop(0.5, "#552c13");
    fr.addColorStop(1, "#40200c");
    g.fillStyle = fr;
    roundRect(g, -HALF, -HALF, 2 * HALF, 2 * HALF, 26);
    g.fill();
    g.save();
    roundRect(g, -HALF, -HALF, 2 * HALF, 2 * HALF, 26);
    g.clip();
    g.strokeStyle = "rgba(0,0,0,0.18)";
    g.lineWidth = 1.6;
    for (i = 0; i < 70; i++) {
      var y = -HALF + r() * 2 * HALF;
      g.beginPath();
      g.moveTo(-HALF, y);
      g.bezierCurveTo(-HALF / 3, y + (r() - 0.5) * 14, HALF / 3, y + (r() - 0.5) * 14, HALF, y + (r() - 0.5) * 8);
      g.stroke();
    }
    g.restore();
    // Bevel on the inside edge of the frame.
    g.fillStyle = "rgba(0,0,0,0.35)";
    g.fillRect(-H - 8, -H - 8, 2 * H + 16, 2 * H + 16);
    g.fillStyle = "rgba(255,220,170,0.18)";
    g.fillRect(-H - 5, -H - 5, 2 * H + 10, 2 * H + 10);

    // Playing surface: pale plywood.
    var pl = g.createRadialGradient(0, 0, 40, 0, 0, H * 1.45);
    pl.addColorStop(0, "#f3dcab");
    pl.addColorStop(1, "#dfbd82");
    g.fillStyle = pl;
    g.fillRect(-H, -H, 2 * H, 2 * H);
    g.save();
    g.beginPath();
    g.rect(-H, -H, 2 * H, 2 * H);
    g.clip();
    g.strokeStyle = "rgba(140,90,40,0.07)";
    g.lineWidth = 2;
    for (i = 0; i < 90; i++) {
      var x = -H + r() * 2 * H;
      g.beginPath();
      g.moveTo(x, -H);
      g.bezierCurveTo(x + (r() - 0.5) * 20, -H / 3, x + (r() - 0.5) * 20, H / 3, x + (r() - 0.5) * 12, H);
      g.stroke();
    }
    g.restore();
    // Shadow of the cushion on the surface.
    var sh = 10;
    [[0, -1], [0, 1], [-1, 0], [1, 0]].forEach(function (d) {
      var gr = d[0] ? g.createLinearGradient(d[0] * H, 0, d[0] * (H - sh), 0) : g.createLinearGradient(0, d[1] * H, 0, d[1] * (H - sh));
      gr.addColorStop(0, "rgba(60,30,10,0.28)");
      gr.addColorStop(1, "rgba(60,30,10,0)");
      g.fillStyle = gr;
      if (d[0]) g.fillRect(d[0] > 0 ? H - sh : -H, -H, sh, 2 * H);
      else g.fillRect(-H, d[1] > 0 ? H - sh : -H, 2 * H, sh);
    });

    var ink = "#3b2412", red = "#b3261e";
    g.strokeStyle = ink;
    g.lineCap = "round";

    // Baselines on all four sides: two lines joined by red circles at each end.
    for (var p = 0; p < 4; p++) {
      g.save();
      g.rotate(-p * Math.PI / 2);
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(-XMAX, BASE - RC); g.lineTo(XMAX, BASE - RC);
      g.moveTo(-XMAX, BASE + RC); g.lineTo(XMAX, BASE + RC);
      g.stroke();
      [-XMAX, XMAX].forEach(function (cx) {
        g.beginPath();
        g.arc(cx, BASE, RC, 0, TAU);
        g.fillStyle = red;
        g.fill();
        g.lineWidth = 1.6;
        g.stroke();
        g.beginPath();
        g.arc(cx, BASE, RC - 5, 0, TAU);
        g.strokeStyle = "rgba(255,230,200,0.6)";
        g.lineWidth = 1;
        g.stroke();
        g.strokeStyle = ink;
      });
      g.restore();
    }

    // Arrows from each pocket towards the centre, ending in a small arc.
    for (p = 0; p < 4; p++) {
      g.save();
      g.rotate(p * Math.PI / 2 + Math.PI / 4);
      var a0 = 300, a1 = 135;
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(a0 * Math.SQRT2 * 0.98 - 90, 0);
      g.lineTo(a1, 0);
      g.stroke();
      g.beginPath();
      g.moveTo(a1 + 14, -9); g.lineTo(a1, 0); g.lineTo(a1 + 14, 9);
      g.stroke();
      g.beginPath();
      g.arc(a1 + 20, 0, 26, Math.PI * 0.62, Math.PI * 1.38);
      g.stroke();
      g.restore();
    }

    // Centre: two circles with a star between them.
    g.lineWidth = 1.6;
    g.beginPath(); g.arc(0, 0, 85, 0, TAU); g.stroke();
    g.beginPath(); g.arc(0, 0, 80, 0, TAU); g.lineWidth = 0.8; g.stroke();
    g.save();
    g.strokeStyle = "rgba(179,38,30,0.55)";
    g.lineWidth = 1.2;
    for (i = 0; i < 8; i++) {
      var a = i * Math.PI / 4;
      g.beginPath();
      g.moveTo(Math.cos(a) * 76, Math.sin(a) * 76);
      g.lineTo(Math.cos(a + Math.PI / 8) * 30, Math.sin(a + Math.PI / 8) * 30);
      g.lineTo(Math.cos(a + Math.PI / 4) * 76, Math.sin(a + Math.PI / 4) * 76);
      g.stroke();
    }
    g.restore();
    g.beginPath(); g.arc(0, 0, RC + 0.5, 0, TAU);
    g.fillStyle = red; g.fill(); g.lineWidth = 1.4; g.stroke();

    // Pockets: deep holes with a soft rim.
    POCKETS.forEach(function (q) {
      var hole = g.createRadialGradient(q[0], q[1], 4, q[0], q[1], PR + 3);
      hole.addColorStop(0, "#050302");
      hole.addColorStop(0.8, "#1a0f08");
      hole.addColorStop(1, "#4a2a12");
      g.beginPath();
      g.arc(q[0], q[1], PR + 3, 0, TAU);
      g.fillStyle = hole;
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = "rgba(30,15,5,0.8)";
      g.stroke();
    });
    return c;
  }

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  /* --- Drawing --------------------------------------------------------------------- */

  var LOOK = {
    w: ["#fbf3df", "#e2d2ad", "#b9a57a"],
    b: ["#4a403a", "#2a2320", "#141110"],
    q: ["#f2675d", "#cf2a22", "#8e1610"],
    s: ["#ffffff", "#efe7d6", "#c6b99c"]
  };

  function drawDisc(x, y, r, k, alpha, bad) {
    var c = LOOK[k];
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.beginPath();
    ctx.arc(x + 2.2, y + 3, r, 0, TAU);
    ctx.fillStyle = "rgba(40,20,5,0.3)";
    ctx.fill();
    var gr = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
    gr.addColorStop(0, c[0]);
    gr.addColorStop(0.7, c[1]);
    gr.addColorStop(1, c[2]);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = gr;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.stroke();
    // The rings cut into a carrom coin.
    ctx.beginPath();
    ctx.arc(x, y, r * 0.68, 0, TAU);
    ctx.strokeStyle = k === "b" ? "rgba(255,255,255,0.16)" : k === "s" ? "#1f8f84" : "rgba(80,50,20,0.28)";
    ctx.lineWidth = k === "s" ? 2.4 : 1.2;
    ctx.stroke();
    if (k === "s") {
      ctx.beginPath();
      ctx.arc(x, y, r * 0.38, 0, TAU);
      ctx.strokeStyle = "#c62828";
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, r * 0.12, 0, TAU);
      ctx.fillStyle = "#1f8f84";
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(x, y, r * 0.3, 0, TAU);
      ctx.strokeStyle = k === "b" ? "rgba(255,255,255,0.12)" : "rgba(80,50,20,0.2)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    if (bad) {
      ctx.beginPath();
      ctx.arc(x, y, r + 3, 0, TAU);
      ctx.strokeStyle = "#e53935";
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function shooterPos() { return st ? posOf(cfg.n, st.turn) : 0; }

  function draw() {
    if (!bg) return;
    var size = canvas.width, k = size / (2 * HALF);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.setTransform(k, 0, 0, k, size / 2, size / 2);
    ctx.rotate(view.ang);
    ctx.drawImage(bg, -HALF, -HALF, 2 * HALF, 2 * HALF);
    if (!st) return;
    var pos = shooterPos();

    // The shooter's baseline glows.
    if (!st.over && phase !== "idle") {
      ctx.save();
      ctx.rotate(-pos * Math.PI / 2);
      ctx.fillStyle = "rgba(31,157,107,0.2)";
      roundRect(ctx, -XMAX - RC - 6, BASE - RC - 6, 2 * (XMAX + RC + 6), 2 * RC + 12, RC + 6);
      ctx.fill();
      ctx.restore();
    }

    var now = performance.now();
    anims = anims.filter(function (a) { return now - a.t < 300; });
    anims.forEach(function (a) {
      var t = (now - a.t) / 300;
      drawDisc(a.x + (a.px - a.x) * t, a.y + (a.py - a.y) * t, a.r * (1 - 0.5 * t), a.k, 1 - t);
    });

    var coins = world ? world.filter(function (d) { return !d.gone && d.k !== "s"; }) : st.coins;
    coins.forEach(function (c) { drawDisc(c.x, c.y, c.r || RC, c.k); });

    if (world) {
      var s = world[world.length - 1];
      if (!s.gone) drawDisc(s.x, s.y, RS, "s");
      return;
    }
    if (st.over || phase === "idle" || phase === "wait" || phase === "sync") return;

    ctx.save();
    ctx.rotate(-pos * Math.PI / 2);
    var bad = phase !== "remote" && !freeAt(st.coins, pos, strikerX);
    if (aim.on && !bad) drawAim(pos);
    drawDisc(strikerX, BASE, RS, "s", 1, bad);
    if (phase === "place" && !aim.on) {
      // Arrows either side: the striker slides along the line.
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      [-1, 1].forEach(function (d) {
        ctx.beginPath();
        ctx.moveTo(strikerX + d * (RS + 16), BASE);
        ctx.lineTo(strikerX + d * (RS + 6), BASE - 7);
        ctx.lineTo(strikerX + d * (RS + 6), BASE + 7);
        ctx.closePath();
        ctx.fill();
      });
    }
    ctx.restore();
  }

  function drawAim(pos) {
    var h = ray(st.coins, pos, strikerX, aim.ang);
    var col = aim.pw > 0.8 ? "#e53935" : aim.pw > 0.5 ? "#ffb300" : "#1f9d6b";
    ctx.save();
    // Pull band from the striker to the finger.
    if (drag && drag.mode === "aim" && drag.p) {
      ctx.strokeStyle = "rgba(60,30,10,0.35)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(strikerX, BASE);
      ctx.lineTo(drag.p[0], drag.p[1]);
      ctx.stroke();
    }
    ctx.setLineDash([10, 8]);
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(strikerX + h.ux * RS, BASE + h.uy * RS);
    ctx.lineTo(h.x, h.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(h.x, h.y, RS, 0, TAU);
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = 2;
    ctx.stroke();
    var len = 60 + 130 * aim.pw;
    if (h.coin) {
      var nx = h.coin.x - h.x, ny = h.coin.y - h.y, d = Math.sqrt(nx * nx + ny * ny) || 1;
      nx /= d; ny /= d;
      ctx.strokeStyle = h.coin.k === "q" ? "#ff8a80" : "rgba(255,255,255,0.95)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(h.coin.x + nx * RC, h.coin.y + ny * RC);
      ctx.lineTo(h.coin.x + nx * (RC + len), h.coin.y + ny * (RC + len));
      ctx.stroke();
    } else if (h.wall) {
      var rx = h.ux, ry = h.uy;
      if (h.wall[0]) rx = -rx; else ry = -ry;
      ctx.setLineDash([4, 8]);
      ctx.strokeStyle = "rgba(255,255,255,0.6)";
      ctx.beginPath();
      ctx.moveTo(h.x, h.y);
      ctx.lineTo(h.x + rx * len * 0.7, h.y + ry * len * 0.7);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // Power ring round the striker.
    ctx.beginPath();
    ctx.arc(strikerX, BASE, RS + 7, -Math.PI / 2, -Math.PI / 2 + TAU * aim.pw);
    ctx.strokeStyle = col;
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.stroke();
    ctx.restore();
  }

  /* --- Animation loop ---------------------------------------------------------------- */

  // Frames come from requestAnimationFrame; a timer stands in when the browser
  // holds frames back (a hidden or background tab), so a shot always finishes.
  var raf = 0, nudge = 0;
  function wake() {
    if (raf) return;
    raf = requestAnimationFrame(loop);
    clearTimeout(nudge);
    nudge = setTimeout(function () {
      if (!raf) return;
      cancelAnimationFrame(raf);
      raf = 0;
      loop(performance.now());
    }, 120);
  }

  function loop(t) {
    raf = 0;
    clearTimeout(nudge);
    var dt = lastT ? Math.min(0.1, (t - lastT) / 1000) : DT;
    lastT = t;
    var busy = false;
    // Turn the board towards the person shooting.
    if (view.ang !== view.to) {
      var diff = view.to - view.ang;
      if (calm || Math.abs(diff) < 0.002) view.ang = view.to;
      else { view.ang += diff * Math.min(1, dt * 7); busy = true; }
    }
    if (world) {
      acc += dt;
      // A hidden page online gets few frames: finish the shot at once, so nobody waits.
      if (online && document.hidden) acc = 1e9;
      var moving = true;
      while (acc >= DT && moving) {
        var ev = [];
        moving = step(world, ev);
        steps++;
        acc -= DT;
        handle(ev);
      }
      if (!moving || steps > 240 * 40) finishShot();
      else busy = true;
    }
    if (anims.length) busy = true;
    if (tweens.length) { runTweens(t); busy = true; }
    draw();
    if (busy) wake();
    else lastT = 0;
  }

  var tweens = [];
  function tween(ms, fn, done) {
    var my = gen;
    tweens.push({ t0: performance.now(), ms: ms, fn: fn, done: function () { if (my === gen && done) done(); } });
    wake();
  }
  function runTweens(t) {
    var list = tweens;
    tweens = [];
    list.forEach(function (w) {
      var p = Math.min(1, (t - w.t0) / w.ms);
      w.fn(p);
      if (p < 1) tweens.push(w);
      else w.done();
    });
  }

  function handle(ev) {
    var now = performance.now();
    ev.forEach(function (e) {
      if (e.t === "hit" && e.v > 140 && now - lastTick > 55) { lastTick = now; sfx("clack"); }
      else if (e.t === "wall" && e.v > 380 && now - lastFlip > 140) { lastFlip = now; sfx("cushion"); }
      else if (e.t === "pocket") {
        sfx("pocket");
        if (!calm) anims.push({ t: now, x: e.a.x, y: e.a.y, px: e.a.px, py: e.a.py, r: e.a.r, k: e.a.k });
      }
    });
  }

  /* --- Turns ------------------------------------------------------------------------- */

  function setView(animate) {
    var humans = cfg.types.filter(function (t) { return t === "human"; }).length;
    var pos = shooterPos();
    if (online) pos = posOf(cfg.n, online.seat);         // online: my own baseline at the bottom
    else if (humans === 1) pos = posOf(cfg.n, cfg.types.indexOf("human"));
    else if (humans > 1 && cfg.types[st.turn] !== "human") pos = viewPos;
    else if (!humans) pos = 0;
    viewPos = pos;
    var target = pos * Math.PI / 2;
    // Turn the short way round.
    var d = ((target - view.to) % TAU + TAU) % TAU;
    if (d > Math.PI) d -= TAU;
    view.to += d;
    if (!animate) view.ang = view.to;
    wake();
  }

  function hint() {
    var who = names[st.turn], c = colourName(st.colour[sideOf(st.turn)]), me = online && st.turn === online.seat;
    if (!me && !online && solo() && cfg.types[st.turn] === "human") me = true;
    if (st.queen === "pending" && st.queenBy === sideOf(st.turn)) return (me ? "Your turn" : who) + ": cover the queen (" + c + ").";
    return me ? "Your turn (" + c + ")." : who + "'s turn (" + c + ").";
  }

  function startTurn(fresh) {
    if (!st || st.over) return;
    var pos = shooterPos(), type = cfg.types[st.turn];
    note = "";
    var want = type === "human" && seatX[st.turn] != null ? seatX[st.turn] : 0;
    var x = freeX(st.coins, pos, want);
    if (x === null) { clearBase(st, pos); x = freeX(st.coins, pos, 0); if (x === null) x = 0; }
    strikerX = x;
    aim = { ang: 0, pw: 0.45, on: false };
    drag = null;
    setMeter(0, false);
    setView(true);
    if (online && !known) {               // reloaded: wait for the game from the others
      phase = "sync";
      canvas.classList.remove("is-mine");
      status("Getting the game\u2026", "is-thinking");
      renderPlayers();
      draw();
      return;
    }
    if (online && !online.isHost) { guestTurn(fresh); return; }
    if (online && st.turn !== online.seat && !isCpu(st.turn)) {
      // Another person's turn, on their own phone: the host runs their timer.
      phase = "remote";
      canvas.classList.remove("is-mine");
      status(hint());
    } else if (isCpu(st.turn)) {
      phase = "cpu";
      canvas.classList.remove("is-mine");
      status(names[st.turn] + " is thinking…", "is-thinking");
      startCpuTurn(away[st.turn] || netAway[st.turn] ? 0 : cfg.level);
    } else {
      phase = "place";
      canvas.classList.add("is-mine");
      status(hint());
      tip();
      if (fresh && window.Sfx && window.Sfx.turn) window.Sfx.turn({ el: canvas });
      if (fresh && !solo() && cfg.types.indexOf("human") >= 0) sfx("turn");
    }
    renderPlayers();
    draw();
    if (!isCpu(st.turn)) startTurnTimer(st.turn);
  }

  // How to shoot, once per visit, under the players (the status line stays short).
  var tipped = false;
  function tip() {
    if (tipped) return;
    tipped = true;
    showNote("Slide the striker along your line, pull back from it to aim, and let go to shoot.");
  }

  // The computer's shot for the current cpuTask: slide, aim, then fire. Each
  // step checks the task is still the live one (the safety timer may have fired).
  function cpuShot(level) {
    var task = cpuTask;
    if (!task || phase !== "cpu") return;
    var plan = aiPlan(st, level, Math.random), from = strikerX;
    task.plan = plan;
    var live = function () { return cpuTask === task && phase === "cpu"; };
    tween(calm ? 1 : 380, function (p) { if (live()) strikerX = from + (plan.x - from) * ease(p); }, function () {
      if (!live()) return;
      sfx("place");
      aim = { ang: plan.ang, pw: 0, on: true };
      tween(calm ? 300 : 750, function (p) { if (live()) { aim.pw = plan.pw * ease(p); setMeter(aim.pw, true); } }, function () {
        if (live()) later(cpuFire, 220);
      });
    });
  }

  // Fires the computer's planned shot (planning it now if it has not been).
  function cpuFire() {
    var task = cpuTask;
    if (!task || phase !== "cpu" || !st || st.over) return;
    var plan = task.plan || aiPlan(st, task.level, Math.random), pos = shooterPos();
    cpuTask = null;
    strikerX = plan.x;
    if (!freeAt(st.coins, pos, strikerX)) { var fx = freeX(st.coins, pos, strikerX); strikerX = fx === null ? 0 : fx; }
    if (online) shoot(plan.ang, plan.pw);
    else fire(plan.ang, plan.pw);
  }

  function ease(p) { return 1 - Math.pow(1 - p, 3); }

  // force: a shot the host has already played (online), wherever the striker is.
  function fire(ang, pw, force) {
    if (!force && !freeAt(st.coins, shooterPos(), strikerX)) return;
    stopTurnTimer();
    stopGuestRing();
    cpuTask = null;
    seatX[st.turn] = strikerX;
    world = makeShot(st, strikerX, ang, pw);
    phase = "moving";
    aim.on = false;
    drag = null;
    setMeter(pw, true);
    canvas.classList.remove("is-mine");
    acc = 0; steps = 0; lastT = 0;
    if (window.Sfx && window.Sfx.endTurn) window.Sfx.endTurn();
    sfx("strike");
    status(names[st.turn] + " shoots\u2026", "is-thinking");
    renderPlayers();
    wake();
  }

  function finishShot() {
    settle(world);
    if (online) {
      // Online the host's result counts: snap to its resting places.
      var a = authoritative;
      if (!a) {
        waitOutcome = outcome(world);
        world = null;
        phase = "wait";
        status("Waiting for " + names[online.hostSeat] + "\u2026", "is-thinking");
        waitWatch();
        draw();
        return;
      }
      world = null;
      authoritative = null;
      applyResult({ st: a.next, out: a.out }, a);
      return;
    }
    var r = resolve(st, outcome(world));
    world = null;
    applyResult(r, null);
  }

  // a: the host's message for this shot (online), with the away seats and the next turn's time.
  function applyResult(r, a) {
    var who = names[st.turn], before = st;
    waitOutcome = null;
    if (a && a.away) applyAway(a.away);
    if (a) { ringTotal = a.secs || 0; ringEnd = Date.now() + ringTotal * 1000; }
    st = r.st;
    setMeter(0, false);
    var o = r.out, mc = before.colour[o.side], oc = before.colour[1 - o.side], msg = [];
    if (o.foul) {
      sfx("foul");
      msg.push("Foul!");
      if (o.own) msg.push(o.own + " " + colourName(mc) + " back.");
      if (o.queenBack) msg.push("Queen back.");
      msg.push(o.paid[o.side] ? "Penalty paid." : "Penalty owed.");
    } else {
      if (o.own) msg.push("+" + o.own + " " + colourName(mc) + ".");
      if (o.other) msg.push("+" + o.other + " " + colourName(oc) + " (other side).");
      if (o.covered) { sfx("trick"); msg.push("Queen covered!"); }
      else if (st.queen === "pending" && o.queenIn) msg.push("Queen in!");
      else if (o.queenBack) msg.push("Queen back to the centre.");
      if (o.paid[o.side]) msg.push("Penalty paid.");
    }
    if (o.paid[1 - o.side]) msg.push(cap(colourName(oc)) + " pays a penalty.");
    o.lastBack.forEach(function (c) { msg.push("Last " + colourName(c) + " goes back (queen first)."); });
    if (st.over) { boardOver(msg); return; }
    if (!msg.length) msg.push("Nothing in.");
    var same = st.turn === before.turn;
    startTurn(!same);
    if (!isCpu(st.turn)) status(msg.join(" ") + " " + hint());
    else status(msg.join(" ") + " " + cpuLine(st.turn), "is-thinking");
  }

  function plural(n, c) { return n === 1 ? "a " + c + " coin" : n + " " + c + " coins"; }

  /* --- Boards, matches and results ------------------------------------------------- */

  var results = [];
  try { results = JSON.parse(sessionStorage.getItem("carrom-results") || "[]") || []; } catch (e) { results = []; }

  // quiet: an online sync showing a board that is already over (the score came with it).
  function boardOver(msg, quiet) {
    stopTurnTimer();
    stopGuestRing();
    cpuTask = null;
    phase = "over";
    var o = st.over, win = o.side;
    if (!quiet) {
      match.score[win] += o.points;
      match.boards++;
    }
    var goal = cfg.target, done = !goal || match.score[win] >= goal;
    if (!quiet) recordBoard(o, win);
    if (window.Sfx && window.Sfx.endTurn) window.Sfx.endTurn();
    var detail = o.coins + (o.coins === 1 ? " coin left" : " coins left") + (o.queen ? " + 3 for the queen" : "");
    var title = sideName(win) + (cfg.n === 4 ? " win" : " wins") + " the board";
    panelTitle.textContent = title;
    var text = o.points + (o.points === 1 ? " point" : " points") + " (" + detail + ").";
    if (goal) text += " Score: " + sideName(0) + " " + match.score[0] + ", " + sideName(1) + " " + match.score[1] + ".";
    if (done && goal) text += " " + sideName(win) + " reached " + goal + " and " + (cfg.n === 4 ? "win" : "wins") + " the game!";
    var guest = online && !online.isHost;
    if (guest) text += " Waiting for " + names[online.hostSeat] + " to start " + (done ? "a new game." : "the next board.");
    panelText.textContent = text;
    panelBtn.textContent = done ? "New game" : "Next board";
    panelBtn.hidden = !!guest;
    panel.hidden = false;
    match.over = done;
    if (done) clearAway();
    renderPlayers();
    status(title + (done && goal ? " and the game!" : "!"), "is-over");
    draw();
    if (quiet) return;
    var mySide = online ? sideOf(online.seat) : -1;
    var won = online ? win === mySide : hasHuman(win), lost = online ? win !== mySide : hasHuman(1 - win);
    if (done) {
      var kind = won ? "win" : lost ? "lose" : "draw";
      var R = window.Sfx;
      if (R && R.result) R.result(kind, boardBox);
      else UI.result(kind, boardBox);
    } else sfx(won ? "roundwin" : "roundlose");
    if (!guest) setTimeout(function () { panelBtn.focus({ preventScroll: true }); }, 50);
  }

  function recordBoard(o, win) {
    var row = {
      n: results.length ? results[results.length - 1].n + 1 : 1,
      winner: sideName(win), w: win, points: o.points,
      score: sideName(0) + " " + match.score[0] + ", " + sideName(1) + " " + match.score[1],
      names: [sideName(0), sideName(1)], totals: match.score.slice(), sides: [o.coins, o.queen]
    };
    results.push(row);
    if (results.length > 200) results.shift();
    try { sessionStorage.setItem("carrom-results", JSON.stringify(results)); } catch (e) { /* private mode */ }
    renderResults();
  }

  function nextBoard() {
    panel.hidden = true;
    if (match.over) {
      if (online) {
        gameNo++;
        if (timers()) cfg.speed = window.Sfx.timer.speed();
        online.send({ t: "new", g: gameNo, cfg: cfgMsg() });
        startGame(cfg);
      }
      else startGame();
      sfx("start");
      return;
    }
    boardNo++;
    if (online) online.send({ t: "next", g: gameNo, b: boardNo });
    beginBoard();
  }

  // A new board after the last one (boardNo is already counted).
  function beginBoard() {
    panel.hidden = true;
    st = freshBoard(cfg.n, boardNo % cfg.n);
    seatX = {};
    if (online) firstRing();
    startTurn(true);
    status("Board " + (boardNo + 1) + ". " + (isCpu(st.turn) ? cpuLine(st.turn) : hint()), isCpu(st.turn) ? "is-thinking" : "");
  }

  function renderResults() {
    var body = $("cr-results-body"), empty = $("cr-results-empty"), foot = $("cr-results-foot");
    body.textContent = "";
    results.slice().reverse().forEach(function (g) {
      var tr = document.createElement("tr");
      tr.innerHTML = '<td class="num"></td><td></td><td class="num"></td><td></td>';
      tr.children[0].textContent = g.n;
      tr.children[1].textContent = g.winner;
      tr.children[2].textContent = g.points;
      if (g.names && g.totals) {
        g.names.forEach(function (nm, i) {
          var line = document.createElement("span");
          line.className = "cr-score";
          line.textContent = nm + ": " + g.totals[i];
          tr.children[3].appendChild(line);
        });
      } else tr.children[3].textContent = g.score;
      body.appendChild(tr);
    });
    empty.hidden = results.length > 0;
    $("cr-results-clear").disabled = !results.length;
    // Totals over the session, by side name.
    var tot = {};
    results.forEach(function (g) { tot[g.winner] = (tot[g.winner] || 0) + g.points; });
    var keys = Object.keys(tot);
    foot.textContent = keys.length ? keys.map(function (k) { return k + " " + tot[k]; }).join(", ") : "No points yet";
  }

  $("cr-results-clear").addEventListener("click", function () {
    results = [];
    try { sessionStorage.removeItem("carrom-results"); } catch (e) { /* private mode */ }
    renderResults();
  });

  // Online every phone starts from the same rounded numbers as the host.
  function freshBoard(n, breaker) {
    var b = newBoard(n, breaker);
    return online ? unpack(pack(b), n) : b;
  }

  // c: the settings (online, from the host); offline they come from the page.
  function startGame(c) {
    gen++;
    resetTimers();
    stopGuestRing();
    tweens = [];
    world = null;
    anims = [];
    authoritative = pending = waitOutcome = null;
    panel.hidden = true;
    panelBtn.hidden = false;
    cfg = c || readCfg();
    names = UI.names(cfg.types);
    match = { score: [0, 0], boards: 0, over: false };
    boardNo = 0;
    seatX = {};
    if (online) { seatsAway(); firstRing(); }
    st = freshBoard(cfg.n, 0);
    startTurn(true);
  }

  // Stops everything on the board (going to the online lobby).
  function stopPlay() {
    gen++;
    resetTimers();
    stopGuestRing();
    tweens = [];
    world = null;
    anims = [];
    authoritative = pending = waitOutcome = null;
    panel.hidden = true;
    phase = "idle";
    setMeter(0, false);
  }

  function busy() { return !!(st && match && !match.over && (st.shots > 0 || boardNo > 0)); }

  // The board under the setup: the starting arrangement for the chosen players.
  // Nothing moves, no timer runs and no sound plays until Start.
  function preview() {
    if (online) return;
    stopPlay();
    cfg = readCfg();
    names = UI.names(cfg.types);
    match = null;
    boardNo = 0;
    seatX = {};
    st = newBoard(cfg.n, 0);
    strikerX = freeX(st.coins, shooterPos(), 0) || 0;
    canvas.classList.remove("is-mine");
    $("cr-note").hidden = true;
    setView(false);
    renderPlayers();
    showMode();
    draw();
  }

  newBtn.addEventListener("click", function () {
    var go = function () { startGame(cfg && !online ? cfg : undefined); sfx("start"); };
    if (window.Sfx && window.Sfx.askThen) window.Sfx.askThen(busy(), "Leave this game and start a new one?", go);
    else go();
  });
  panelBtn.addEventListener("click", function () {
    if (online && !online.isHost) return;
    sfx("tap");
    nextBoard();
  });

  [modeSel, levelSel, targetSel].concat(seatSels).forEach(function (s) {
    s.addEventListener("change", function () {
      syncSeats();
      if (how === "online") {
        // The number of players sets the size of the room: a new lobby (no room yet).
        if (s === modeSel && !online && !(lobbyUi && lobbyUi.room())) enterLobby();
        return;
      }
      if (!playing()) { preview(); return; }
      if (s === levelSel && cfg) { cfg.level = parseInt(levelSel.value, 10) || 0; return; }
    });
  });

  /* --- Pointer: slide the striker, pull back to aim ------------------------------------ */

  function toLocal(e) {
    var r = canvas.getBoundingClientRect(), k = r.width / (2 * HALF);
    var x = (e.clientX - r.left - r.width / 2) / k, y = (e.clientY - r.top - r.height / 2) / k;
    var c = Math.cos(view.ang), s = Math.sin(view.ang);
    var wx = x * c + y * s, wy = -x * s + y * c;
    return unrot(shooterPos(), wx, wy);
  }

  function mine() {
    return st && !st.over && (phase === "place" || phase === "aim") && !isCpu(st.turn) && !world &&
      (!online || (st.turn === online.seat && online.connected));
  }

  // A person shoots: their run of time-outs ends.
  function personFire(ang, pw) {
    timeouts[st.turn] = 0;
    if (online) shoot(ang, pw);
    else fire(ang, pw);
  }

  function setAimFrom(p) {
    var vx = strikerX - p[0], vy = BASE - p[1], len = Math.sqrt(vx * vx + vy * vy);
    drag.p = p;
    if (len < 14 || vy > -2) { aim.on = false; setMeter(0, false); return; }
    var ang = Math.atan2(vx, -vy);
    aim.ang = Math.max(-1.5, Math.min(1.5, ang));
    aim.pw = Math.max(0.03, Math.min(1, (len - 14) / 190));
    aim.on = true;
    setMeter(aim.pw, true);
  }

  canvas.addEventListener("pointerdown", function (e) {
    if (!mine() || e.button > 0) return;
    e.preventDefault();
    canvas.focus({ preventScroll: true, focusVisible: false });
    var p = toLocal(e), dx = p[0] - strikerX, dy = p[1] - BASE, near = dx * dx + dy * dy < (RS * 2.4) * (RS * 2.4);
    drag = { id: e.pointerId, start: p, x0: strikerX, mode: near ? "?" : Math.abs(dy) < RS * 2 ? "place" : "aim", p: null };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* not supported */ }
    if (drag.mode === "place") { strikerX = clampX(p[0]); drag.x0 = strikerX; drag.start = p; sfx("place"); }
    else if (drag.mode === "aim") setAimFrom(p);
    aim.on = drag.mode === "aim" && aim.on;
    phase = "place";
    draw();
  });

  function clampX(x) { return Math.max(-XMAX, Math.min(XMAX, x)); }

  canvas.addEventListener("pointermove", function (e) {
    if (!drag || drag.id !== e.pointerId || !mine()) return;
    var p = toLocal(e), dx = p[0] - drag.start[0], dy = p[1] - drag.start[1];
    if (drag.mode === "?") {
      if (dx * dx + dy * dy < 36) return;
      drag.mode = Math.abs(dx) > Math.abs(dy) * 1.1 ? "place" : "aim";
    }
    if (drag.mode === "place") {
      strikerX = clampX(drag.x0 + dx);
      aim.on = false;
    } else setAimFrom(p);
    draw();
  });

  function endDrag(e, cancel) {
    if (!drag || drag.id !== e.pointerId) return;
    var d = drag;
    drag = null;
    if (!mine()) return;
    if (d.mode === "aim" && aim.on && !cancel) {
      if (!freeAt(st.coins, shooterPos(), strikerX)) {
        aim.on = false;
        sfx("error");
        status("The striker is on a coin: move it.");
      } else { personFire(aim.ang, aim.pw); return; }
    } else if (d.mode === "place" || d.mode === "?") {
      if (!freeAt(st.coins, shooterPos(), strikerX)) status("The striker is on a coin: move it.");
      else status("Pull back to aim, let go to shoot.");
    }
    aim.on = false;
    setMeter(0, false);
    draw();
  }
  canvas.addEventListener("pointerup", function (e) { endDrag(e, false); });
  canvas.addEventListener("pointercancel", function (e) { endDrag(e, true); });

  /* --- Keyboard ------------------------------------------------------------------------ */

  canvas.addEventListener("keydown", function (e) {
    if (!mine()) return;
    var k = e.key, fine = e.shiftKey, used = true;
    if (phase === "place") {
      if (k === "ArrowLeft") strikerX = clampX(strikerX - (fine ? 1.5 : 7));
      else if (k === "ArrowRight") strikerX = clampX(strikerX + (fine ? 1.5 : 7));
      else if (k === " " || k === "Enter" || k === "ArrowUp") {
        if (!freeAt(st.coins, shooterPos(), strikerX)) { sfx("error"); status("The striker is on a coin: move it."); }
        else {
          phase = "aim";
          aim.on = true;
          setMeter(aim.pw, true);
          sfx("tap");
          status("Aim ← →, power ↑ ↓, Space shoots.");
        }
      } else used = false;
    } else {
      if (k === "ArrowLeft") aim.ang = Math.max(-1.5, aim.ang - (fine ? 0.005 : 0.026));
      else if (k === "ArrowRight") aim.ang = Math.min(1.5, aim.ang + (fine ? 0.005 : 0.026));
      else if (k === "ArrowUp") aim.pw = Math.min(1, aim.pw + (fine ? 0.01 : 0.05));
      else if (k === "ArrowDown") aim.pw = Math.max(0.03, aim.pw - (fine ? 0.01 : 0.05));
      else if (k === " " || k === "Enter") { e.preventDefault(); personFire(aim.ang, aim.pw); return; }
      else if (k === "Escape") { phase = "place"; aim.on = false; setMeter(0, false); status(hint()); }
      else used = false;
      if (aim.on) setMeter(aim.pw, true);
    }
    if (used) { e.preventDefault(); e.stopPropagation(); draw(); }
  });

  /* --- Turn timers ---------------------------------------------------------------------
     A person has TURN_SECONDS (Normal speed) for a shot. When time runs out the
     game takes the computer's Easy shot for them from their baseline. Three
     time-outs in a row and the seat is away: the computer (Easy) shoots for it
     at its own speed until the person taps I'm back. Computer turns get a safety
     timer that fires their shot if it has not gone (for example, a timer the
     browser held back). The game starts by itself when the page opens, so the
     timers wait until someone first touches the game. */

  var TURN_SECONDS = 30;
  var clock = null;                               // { seat, gen } while a person's time runs
  var cpuTask = null;                             // { gen, level, plan } for the computer's shot
  var armed = false, note = "";
  var timeouts = [0, 0, 0, 0], away = [false, false, false, false], awayBars = [];
  var netAway = [false, false, false, false];     // online: the seat's phone is not connected
  var timerHandle = null;

  function timers() { return window.Sfx && window.Sfx.timer; }
  function isCpu(i) { return cfg.types[i] === "cpu" || away[i] || netAway[i]; }
  function solo() { return cfg.types.filter(function (t) { return t === "human"; }).length === 1; }
  function later(fn, ms) {
    var my = gen;
    setTimeout(function () { if (my === gen) fn(); }, ms);
  }

  function startTurnTimer(seat) {
    clock = { seat: seat, gen: gen };
    runTurnTimer();
  }

  // (Re)starts the countdown for the current clock, e.g. after the page was hidden.
  function runTurnTimer() {
    if (!clock || !armed || !timers()) return;
    var my = clock;
    timerHandle = window.Sfx.timer.start({
      seconds: TURN_SECONDS, el: playersEl.children[my.seat], solo: solo(),
      onTimeout: function () {
        if (clock !== my || my.gen !== gen) return;
        clock = null;
        turnTimedOut(my.seat);
      }
    });
  }

  function stopTurnTimer() {
    clock = null;
    timerHandle = null;
    if (timers()) window.Sfx.timer.stop();
  }

  // A computer's turn (or an auto shot): plan and shoot after a short pause,
  // or at once when the safety timer runs out first.
  function startCpuTurn(level) {
    var task = { gen: gen, level: level, plan: null };
    cpuTask = task;
    clock = null;
    later(function () { if (cpuTask === task) cpuShot(level); }, 420);
    if (timers()) window.Sfx.timer.start({ seconds: TURN_SECONDS, cpu: true, onTimeout: function () { if (cpuTask === task && task.gen === gen) cpuFire(); } });
  }

  function turnTimedOut(seat) {
    if (!st || st.over || st.turn !== seat || world || !(phase === "place" || phase === "aim" || phase === "remote")) return;
    timeouts[seat]++;
    if (timeouts[seat] >= 3) goAway(seat);
    drag = null;
    aim.on = false;
    setMeter(0, false);
    phase = "cpu";
    canvas.classList.remove("is-mine");
    note = "Time up: auto shot.";
    status(names[seat] + " shoots…", "is-thinking");
    renderPlayers();
    startCpuTurn(0);
  }

  function goAway(seat) {
    if (away[seat] || !timers()) return;
    away[seat] = true;
    if (online && seat !== online.seat) return;   // their own phone shows "I'm back"
    var my = gen;
    awayBars[seat] = window.Sfx.timer.away(form, names[seat], function () {
      awayBars[seat] = null;
      stackAwayBars();
      if (my !== gen) return;
      away[seat] = false;
      timeouts[seat] = 0;
      // Their turn, and the computer has not started its shot: they shoot themselves.
      if (st && !st.over && st.turn === seat && phase === "cpu" && cpuTask && !cpuTask.plan) {
        cpuTask = null;
        stopTurnTimer();
        startTurn(true);
      } else renderPlayers();
    });
    stackAwayBars();
  }

  // Several people away: their bars sit one above another.
  function stackAwayBars() {
    Array.prototype.forEach.call(form.querySelectorAll(".fx-away"), function (b, k) {
      b.style.bottom = (16 + k * 58) + "px";
    });
  }

  function clearAway() {
    awayBars.forEach(function (remove) { if (remove) remove(); });
    awayBars = [];
  }

  function resetTimers() {
    stopTurnTimer();
    cpuTask = null;
    clearAway();
    if (myBar) { myBar(); myBar = null; }
    timeouts = [0, 0, 0, 0];
    away = [false, false, false, false];
    netAway = [false, false, false, false];
    note = "";
  }

  ["pointerdown", "keydown"].forEach(function (type) {
    form.addEventListener(type, function () {
      if (armed) return;
      armed = true;
      if (clock) runTurnTimer();
    }, true);
  });

  document.addEventListener("visibilitychange", function () {
    if (online || !clock || !timers()) return;    // online the others are still playing
    if (document.hidden) window.Sfx.timer.stop();
    else runTurnTimer();                          // a fresh turn time on return
  });

  if (timers()) window.Sfx.timer.picker($("cr-speed"), function () { if (clock) runTurnTimer(); });

  /* --- Online ----------------------------------------------------------------------------
     Friends on their own phones share a room (js/online.js). The host's phone runs the
     game: the rules, the computers, the turn timers and the result of every shot. Each
     message costs the daily budget, so there is one per shot and nothing while aiming:
       shooter -> host  {t:"shot", g, b, s, x, angle, power}
       host -> all      {t:"shot", g, b, s, params:{seat, x, angle, power}, result:{st, out, away, secs}}
       host -> all      {t:"next", g, b} the next board, {t:"new", g, cfg} a new game,
                        {t:"turn", g, b, s, away, secs} the turn changed hands without a shot
       guest -> host    {t:"back"} back after time-outs, {t:"sync?"} please send the game
       host -> one      {t:"sync", g, cfg, b, st, m, away, secs} the whole game
     g, b and s (game, board and shot numbers) say which shot a message is about. Every
     phone animates a shot itself from params, then snaps to the host's resting places in
     result.st (floating point can differ a little between phones). secs is the turn time
     that follows; the host runs the timer and the others draw the ring from it. */

  var online = null, lobbyUi = null, picker = null, lobbyN = 0, gameNo = 0, known = true;
  var authoritative = null, pending = null, waitOutcome = null, ringEnd = 0, ringTotal = 0, gRing = null, myBar = null;
  var lastSync = {}, lastAsk = 0, waitTimer = 0, seatSeen = {}, shotTok = 0, noteTimer = 0;

  function r2(v) { return Math.round(v * 100) / 100; }
  function num(v, lo, hi, d) { v = +v; return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; }
  function int(v, lo, hi, d) { v = +v; return isFinite(v) && Math.floor(v) === v && v >= lo && v <= hi ? v : d; }

  // A board in a small form for messages (positions to 0.01 mm), and back.
  function pack(s) {
    return {
      c: s.coins.map(function (c) { return [c.id, c.k, r2(c.x), r2(c.y)]; }), col: s.colour.join(""),
      p: [s.pocketed.w, s.pocketed.b], o: s.owe.slice(), q: s.queen, qb: s.queenBy, t: s.turn, s: s.shots, i: s.nextId,
      ov: s.over ? [s.over.side, s.over.coins, s.over.queen] : 0
    };
  }
  function unpack(d, n) {
    d = d && typeof d === "object" ? d : {};
    var L = H - RC, list = Array.isArray(d.c) ? d.c.slice(0, 40) : [];
    var coins = list.filter(function (c) { return Array.isArray(c) && (c[1] === "w" || c[1] === "b" || c[1] === "q"); })
      .map(function (c) { return disc(int(c[0], 0, 1e6, 0), c[1], num(c[2], -L, L, 0), num(c[3], -L, L, 0)); });
    var p = Array.isArray(d.p) ? d.p : [], o = Array.isArray(d.o) ? d.o : [];
    var ov = Array.isArray(d.ov) ? { side: int(d.ov[0], 0, 1, 0), coins: int(d.ov[1], 0, 9, 0), queen: d.ov[2] === 3 ? 3 : 0 } : null;
    if (ov) ov.points = ov.coins + ov.queen;
    return {
      n: n, coins: coins, colour: d.col === "bw" ? ["b", "w"] : ["w", "b"],
      pocketed: { w: int(p[0], 0, 9, 0), b: int(p[1], 0, 9, 0) }, owe: [int(o[0], 0, 99, 0), int(o[1], 0, 99, 0)],
      queen: ["board", "pending", "covered"].indexOf(d.q) >= 0 ? d.q : "board", queenBy: int(d.qb, -1, 1, -1),
      turn: int(d.t, 0, n - 1, 0), shots: int(d.s, 0, 1e6, 0), nextId: int(d.i, 0, 1e6, 19), over: ov
    };
  }

  function cfgMsg() {
    return { n: cfg.n, cpu: cfg.types.map(function (t, i) { return t === "cpu" ? i : -1; }).filter(function (i) { return i >= 0; }), level: cfg.level, target: cfg.target, speed: cfg.speed };
  }
  function readCfgMsg(c) {
    if (!c || (c.n !== 2 && c.n !== 4)) return null;
    var cpu = Array.isArray(c.cpu) ? c.cpu : [], types = [];
    for (var i = 0; i < c.n; i++) types.push(cpu.indexOf(i) >= 0 ? "cpu" : "human");
    return { n: c.n, types: types, level: int(c.level, 0, 2, 1), target: [0, 15, 25].indexOf(c.target) >= 0 ? c.target : 0, speed: speedOf(c.speed) };
  }

  // The game's settings when the host starts: seats without a person are computers.
  function onlineCfg(config, room) {
    var n = room.max === 4 ? 4 : 2, cpu = Array.isArray(config.cpu) ? config.cpu : [], types = [];
    for (var i = 0; i < n; i++) {
      var person = room.seats.some(function (s) { return s.seat === i && s.type === "human"; });
      types.push(person && cpu.indexOf(i) < 0 ? "human" : "cpu");
    }
    return { n: n, types: types, level: int(+config.level, 0, 2, 1), target: [0, 15, 25].indexOf(+config.target) >= 0 ? +config.target : 0, speed: speedOf(config.speed) };
  }

  // The host's turn timer setting goes with the settings, so the others can draw the
  // first turn's ring of each board without a message.
  function speedOf(v) { return ["auto", "off", "relaxed", "normal", "fast"].indexOf(v) >= 0 ? v : "auto"; }
  function firstRing() {
    var v = cfg.speed, secs = v === "off" || (v === "auto" && solo()) ? 0 : Math.round(TURN_SECONDS * (v === "relaxed" ? 2 : v === "fast" ? 0.5 : 1));
    ringTotal = secs;
    ringEnd = Date.now() + secs * 1000;
  }

  function seatInfo(i) {
    var s = null;
    if (online) online.seats.forEach(function (x) { if (x.seat === i && x.type === "human") s = x; });
    return s;
  }

  // 0 here, 1 away after time-outs (they tap I'm back), 2 not connected.
  function awayCodes() {
    var a = [];
    for (var i = 0; i < cfg.n; i++) a.push(away[i] ? 1 : netAway[i] ? 2 : 0);
    return a;
  }

  // A guest takes the host's away seats; its own "away" gets the I'm back bar.
  function applyAway(codes) {
    if (!online || online.isHost || !Array.isArray(codes)) return;
    for (var i = 0; i < 4; i++) { away[i] = codes[i] === 1; netAway[i] = codes[i] === 2; }
    var me = online.seat;
    if (away[me] && !myBar && timers()) {
      myBar = window.Sfx.timer.away(form, names[me], function () {
        myBar = null;
        stackAwayBars();
        away[me] = false;
        if (online) online.send({ t: "back" }, "host");
        renderPlayers();
      });
      stackAwayBars();
    } else if (!away[me] && myBar) { myBar(); myBar = null; stackAwayBars(); }
  }

  // Seats whose phone is not connected (the computer plays them; not the host's own).
  function seatsAway() {
    if (!online || !cfg) return;
    for (var i = 0; i < 4; i++) {
      var s = seatInfo(i);
      netAway[i] = i < cfg.n && cfg.types[i] === "human" && i !== online.hostSeat && i !== online.seat && (!s || s.left || !s.online);
    }
  }

  function showNote(text, stay) {
    var el = $("cr-note");
    clearTimeout(noteTimer);
    el.textContent = text || "";
    el.hidden = !text;
    if (text && !stay) noteTimer = setTimeout(function () { el.hidden = true; }, 9000);
  }

  // The turn time the host gives the next shooter (0: none, or a computer).
  function nextSecs(s) {
    if (s.over || !timers() || cfg.types[s.turn] === "cpu" || away[s.turn] || netAway[s.turn]) return 0;
    return window.Sfx.timer.seconds(TURN_SECONDS, solo());
  }
  function curSecs() {
    var left = timerHandle ? timerHandle.remaining() : 0;
    return isFinite(left) && left > 0 ? Math.ceil(left / 1000) : 0;
  }

  /* Shots */

  // A shot from this phone: a person here, or (on the host) a computer.
  function shoot(ang, pw) {
    var x = r2(strikerX);
    ang = Math.round(num(ang, -1.5, 1.5, 0) * 1e5) / 1e5;
    pw = Math.round(num(pw, 0.03, 1, 0.45) * 1e4) / 1e4;
    strikerX = x;
    if (online.isHost) { hostShot(st.turn, x, ang, pw); return; }
    pending = { g: gameNo, b: boardNo, s: st.shots, x: x, angle: ang, power: pw };
    authoritative = null;
    online.send({ t: "shot", g: gameNo, b: boardNo, s: st.shots, x: x, angle: ang, power: pw }, "host");
    fire(ang, pw, true);
  }

  // The host plays a shot to the end at once, sends the result, then animates it.
  function hostShot(seat, x, ang, pw) {
    var pos = posOf(cfg.n, seat);
    if (!freeAt(st.coins, pos, x)) { var fx = freeX(st.coins, pos, x); x = fx === null ? 0 : r2(fx); }
    strikerX = x;
    var ds = makeShot(st, x, ang, pw);
    simulate(ds, null);
    var r = resolve(st, outcome(ds)), next = unpack(pack(r.st), cfg.n), secs = nextSecs(next);
    authoritative = { next: next, out: r.out, secs: secs };
    online.send({ t: "shot", g: gameNo, b: boardNo, s: st.shots, params: { seat: seat, x: x, angle: ang, power: pw },
      result: { st: pack(next), out: r.out, away: awayCodes(), secs: secs } });
    fire(ang, pw, true);
  }

  function hostGotShot(d, from) {
    var ok = known && d.g === gameNo && d.b === boardNo && d.s === st.shots && !st.over && !world && from === st.turn &&
      cfg.types[from] === "human" && !netAway[from] && (phase === "place" || phase === "aim" || phase === "remote" || (phase === "cpu" && cpuTask)) &&
      isFinite(+d.x) && isFinite(+d.angle) && isFinite(+d.power);
    if (!ok) { if (!world) sendSync(from); return; }
    cpuTask = null;                      // a late shot still counts if the auto shot has not gone
    stopTurnTimer();
    timeouts[from] = 0;
    away[from] = false;
    hostShot(from, r2(num(d.x, -XMAX, XMAX, 0)), num(d.angle, -1.5, 1.5, 0), num(d.power, 0.03, 1, 0.45));
  }

  function guestGotShot(d) {
    var p = d.params && typeof d.params === "object" ? d.params : {}, res = d.result && typeof d.result === "object" ? d.result : {};
    if (!known || !st || d.g !== gameNo || d.b !== boardNo || d.s !== st.shots) { askSync(); return; }
    var a = { next: unpack(res.st, cfg.n), out: res.out && typeof res.out === "object" ? res.out : {}, away: res.away, secs: num(res.secs, 0, 600, 0) };
    var x = num(p.x, -XMAX, XMAX, 0), ang = num(p.angle, -1.5, 1.5, 0), pw = num(p.power, 0.01, 1, 0.5);
    var same = pending && pending.g === gameNo && pending.b === boardNo && pending.s === st.shots &&
      pending.x === x && pending.angle === ang && pending.power === pw;
    pending = null;
    authoritative = a;
    if (same && phase === "wait") { finishWait(); return; }
    if (same && world) return;           // my own shot, already rolling here
    // Someone else's shot (or the host played another one for me): play it here.
    var tok = ++shotTok, from = strikerX, wasMine = !!world;
    world = null;
    stopGuestRing();
    phase = "remote";
    canvas.classList.remove("is-mine");
    var go = function () { if (tok !== shotTok || !online) return; strikerX = x; fire(ang, pw, true); };
    if (calm || wasMine || Math.abs(from - x) < 1) go();
    else tween(260, function (q) { if (tok === shotTok) { strikerX = from + (x - from) * ease(q); } }, go);
  }

  function finishWait() {
    var a = authoritative;
    authoritative = null;
    clearTimeout(waitTimer);
    applyResult({ st: a.next, out: a.out }, a);
  }

  // My shot finished here before the host's result came: ask again if it is lost.
  function waitWatch() {
    clearTimeout(waitTimer);
    var s0 = st.shots, b0 = boardNo;
    waitTimer = setTimeout(function () { if (online && phase === "wait" && st.shots === s0 && boardNo === b0) askSync(); }, 6000);
  }

  function askSync() {
    if (!online || online.isHost || Date.now() - lastAsk < 2000) return;
    lastAsk = Date.now();
    online.send({ t: "sync?" }, "host");
  }

  /* Turns on a guest's phone: only the display; the host decides. */

  function guestTurn(fresh) {
    var t = st.turn;
    if (t === online.seat && !isCpu(t)) {
      phase = "place";
      canvas.classList.add("is-mine");
      status(hint());
      tip();
      if (fresh && window.Sfx && window.Sfx.turn) window.Sfx.turn({ el: canvas });
      if (fresh) sfx("turn");
    } else {
      phase = "remote";
      canvas.classList.remove("is-mine");
      status(isCpu(t) ? cpuLine(t) : hint(), isCpu(t) ? "is-thinking" : "");
    }
    renderPlayers();
    draw();
    var left = (ringEnd - Date.now()) / 1000;
    guestRing(t, isCpu(t) || left < 1 ? 0 : left, ringTotal);
  }

  function cpuLine(t) {
    if (cfg.types[t] === "cpu" || !online) return names[t] + " is thinking…";
    return t === online.seat ? "Away: a bot shoots for you." : names[t] + " is away: a bot shoots.";
  }

  function stopGuestRing() {
    if (!gRing) return;
    clearInterval(gRing.tick);
    if (gRing.ring) gRing.ring.remove();
    gRing = null;
  }

  // The turn timer's ring on a guest's phone, from the host's time (the host times out).
  function guestRing(seat, secs, total) {
    stopGuestRing();
    if (!secs || !playersEl.children[seat]) return;
    var end = Date.now() + secs * 1000, all = Math.max(secs, total || 0) * 1000, me = seat === online.seat, warned = false;
    var ring = document.createElement("span");
    ring.className = "fx-timer";
    ring.setAttribute("aria-hidden", "true");
    ring.innerHTML = '<svg viewBox="0 0 36 36"><circle class="fx-timer__track" cx="18" cy="18" r="16"/>' +
      '<circle class="fx-timer__bar" cx="18" cy="18" r="16" pathLength="100"/></svg><b class="fx-timer__n"></b>';
    playersEl.children[seat].appendChild(ring);
    var my = gRing = { seat: seat, ring: ring, tick: 0 };
    function tick() {
      if (gRing !== my) return;
      var left = Math.max(0, end - Date.now()), frac = left / all;
      ring.querySelector(".fx-timer__bar").style.strokeDashoffset = String(100 - frac * 100);
      ring.querySelector(".fx-timer__n").textContent = Math.ceil(left / 1000);
      ring.classList.toggle("is-low", frac <= 0.25);
      ring.classList.toggle("is-out", frac <= 0.1);
      if (me && frac <= 0.25 && !warned) { warned = true; sfx("hurry"); }
      if (left) return;
      stopGuestRing();
      if (me && (phase === "place" || phase === "aim") && !world) {
        // Time is up: the host plays the auto shot for me.
        drag = null;
        aim.on = false;
        setMeter(0, false);
        phase = "remote";
        canvas.classList.remove("is-mine");
        sfx("timeout");
        status("Time is up. A bot shoots for you.", "is-thinking");
        draw();
      }
    }
    tick();
    my.tick = setInterval(tick, 250);
  }

  /* The whole game, after a reload or reconnect */

  function syncMsg() {
    var view = world && authoritative ? authoritative.next : st, sc = match.score.slice(), boards = match.boards, over = match.over;
    if (view !== st && view.over) {        // the shot that is rolling ends the board
      sc[view.over.side] += view.over.points;
      boards++;
      over = !cfg.target || sc[view.over.side] >= cfg.target;
    }
    var secs = view !== st ? authoritative.secs || 0 : online.isHost ? curSecs() : 0;
    return { t: "sync", g: gameNo, cfg: cfgMsg(), b: boardNo, st: pack(view), m: [sc[0], sc[1], boards, over ? 1 : 0], away: awayCodes(), secs: secs };
  }

  function sendSync(to) {
    if (!online || !online.isHost || !known || !st) return;
    var now = Date.now();
    if (typeof to === "number") {
      if (now - (lastSync[to] || 0) < 1500) return;   // asked twice (reload and seat back)
      lastSync[to] = now;
    }
    online.send(syncMsg(), to);
  }

  function adopt(d) {
    var c = readCfgMsg(d.cfg);
    if (!c) return false;
    shotTok++;
    clearTimeout(waitTimer);
    gen++;
    resetTimers();
    stopGuestRing();
    tweens = [];
    world = null;
    anims = [];
    authoritative = pending = waitOutcome = null;
    cfg = c;
    names = UI.names(cfg.types);
    gameNo = int(d.g, 0, 1e6, 1);
    boardNo = int(d.b, 0, 1e4, 0);
    st = unpack(d.st, cfg.n);
    var m = Array.isArray(d.m) ? d.m : [];
    match = { score: [int(m[0], 0, 999, 0), int(m[1], 0, 999, 0)], boards: int(m[2], 0, 1e4, 0), over: !!m[3] };
    seatX = {};
    panel.hidden = true;
    panelBtn.hidden = false;
    known = true;
    if (online.isHost) seatsAway(); else applyAway(d.away);
    ringTotal = num(d.secs, 0, 600, 0);
    ringEnd = Date.now() + ringTotal * 1000;
    if (st.over) boardOver([], true);
    else startTurn(false);
    renderPlayers();
    return true;
  }

  function onMsg(d, from) {
    if (!d || typeof d !== "object" || !online || !cfg) return;
    var host = online.isHost, fromHost = from === online.hostSeat;
    if (d.t === "shot") { if (host) hostGotShot(d, from); else if (fromHost) guestGotShot(d); }
    else if (d.t === "sync?") {
      if (host) sendSync(from);
      else if (fromHost && known && st) online.send(syncMsg(), "host");   // the host reloaded: here is the game
    } else if (d.t === "sync") {
      if (host) { if (!known && adopt(d)) online.send(syncMsg()); }
      else if (fromHost) adopt(d);
    } else if (!host && fromHost && d.t === "next") {
      if (d.g !== gameNo || !known) { askSync(); return; }
      shotTok++;
      world = null;
      authoritative = pending = waitOutcome = null;
      stopGuestRing();
      boardNo = int(d.b, 0, 1e4, boardNo + 1);
      beginBoard();
    } else if (!host && fromHost && d.t === "new") {
      var c = readCfgMsg(d.cfg);
      if (!c) return;
      shotTok++;
      gameNo = int(d.g, 0, 1e6, gameNo + 1);
      known = true;
      startGame(c);
      sfx("start");
    } else if (!host && fromHost && d.t === "turn") {
      if (d.g !== gameNo || d.b !== boardNo || !st || d.s !== st.shots) { askSync(); return; }
      applyAway(d.away);
      if (world || phase === "wait" || st.over) { renderPlayers(); return; }
      ringTotal = num(d.secs, 0, 600, 0);
      ringEnd = Date.now() + ringTotal * 1000;
      startTurn(false);
    } else if (host && d.t === "back") hostBack(from);
  }

  // A person tapped I'm back after their time-outs.
  function hostBack(from) {
    if (!away[from] || !st) return;
    away[from] = false;
    timeouts[from] = 0;
    if (!st.over && !world && st.turn === from && phase === "cpu" && cpuTask && !cpuTask.plan && !netAway[from]) {
      cpuTask = null;
      stopTurnTimer();
      startTurn(true);
    }
    renderPlayers();
    online.send({ t: "turn", g: gameNo, b: boardNo, s: st.shots, away: awayCodes(), secs: curSecs() });
  }

  function seatState(i) {
    var s = seatInfo(i);
    return !s || s.left ? "left" : s.online ? "on" : "off";
  }

  // People leaving and coming back: the host lets the computer play their seat.
  function onSeats() {
    if (!online || !cfg || !st) return;
    var before = netAway.slice();
    seatsAway();
    for (var i = 0; i < cfg.n; i++) {
      if (cfg.types[i] !== "human" || i === online.seat) continue;
      var now = seatState(i), was = seatSeen[i] || "on", host = i === online.hostSeat;
      if (now !== was) {
        if (now === "on") { sfx("join"); showNote(names[i] + " is back."); }
        else if (now === "left") { sfx("leave"); showNote(names[i] + " left the room." + (host ? "" : " A bot plays for them.")); }
        else { sfx("notify"); showNote(names[i] + " lost the connection. " + (host ? "Waiting for them to come back…" : "A bot plays for them until they are back.")); }
      }
      seatSeen[i] = now;
    }
    var t = st.turn;
    if (online.isHost) {
      if (known && !st.over && !world && netAway[t] !== before[t]) {
        if (netAway[t] && phase === "remote") { stopTurnTimer(); startTurn(false); }
        else if (!netAway[t] && phase === "cpu" && cpuTask && !cpuTask.plan && !away[t]) { cpuTask = null; stopTurnTimer(); startTurn(true); }
      }
      for (i = 0; i < cfg.n; i++) if (before[i] && !netAway[i]) sendSync(i);   // back: the whole game
    } else if (known && phase === "remote" && !world && netAway[t] !== before[t]) startTurn(false);
    renderPlayers();
  }

  function startOnline(room, config, resumed) {
    online = room;
    how = "online";
    armed = true;
    if (!room._carrom) {
      room._carrom = true;
      room.on("msg", function (d, from) { if (online === room) onMsg(d, from); });
      room.on("seats", function () { if (online === room) onSeats(); });
      room.on("reconnecting", function () { if (online === room) showNote("Reconnecting…", true); });
      room.on("reconnected", function () {
        if (online !== room) return;
        showNote("");
        if (room.isHost) { if (known && st) room.send(syncMsg()); }
        else askSync();
      });
      room.on("closed", function (info) { if (online === room) roomClosed(info); });
    }
    var chip = $("cr-chip");
    chip.textContent = "";
    if (window.Online) chip.appendChild(window.Online.chip(room));
    lastSync = {};
    lastAsk = 0;
    gameNo = 1;
    showNote("");
    var c = onlineCfg(config || {}, room);
    seatSeen = {};
    for (var i = 0; i < c.n; i++) seatSeen[i] = c.types[i] === "human" ? (function (s) { return !s || s.left ? "left" : s.online ? "on" : "off"; })(seatInfo(i)) : "on";
    known = !resumed;
    if (picker) picker.set("online");
    showMode();
    startGame(c);                        // every phone starts the same board; a reload waits for the game
    if (stage) stage.play();
    if (resumed) {
      lastAsk = Date.now();
      room.send({ t: "sync?" }, room.isHost ? "all" : "host");
      // The host reloaded and nobody has the game: start again.
      if (room.isHost) setTimeout(function () { if (online === room && !known) { known = true; startGame(c); room.send(syncMsg()); } }, 4000);
    }
    onSeats();
  }

  function roomClosed(info) {
    var r = online;
    online = null;
    shotTok++;
    stopGuestRing();
    if (myBar) { myBar(); myBar = null; }
    clearTimeout(waitTimer);
    away = [false, false, false, false];
    netAway = [false, false, false, false];
    pending = null;
    if (!r || info.reason === "left") return;
    var wasKnown = known;
    known = true;
    // The game goes on at this device: people's seats take turns here.
    how = "local";
    if (picker) picker.set("local");
    if (cfg) cfg.types.forEach(function (t, i) { if (seatSels[i]) seatSels[i].value = t; });
    modeSel.value = cfg && cfg.n === 4 ? "4" : "2";
    syncSeats();
    panelBtn.hidden = false;
    sfx("notify");
    showNote(info.text + (st && match && !match.over ? " The game goes on here, on this device." : ""), true);
    if (!st || !cfg) { if (stage) stage.setup(); return; }
    names = UI.names(cfg.types);
    if (!wasKnown) { startGame(cfg); return; }
    if (world) authoritative = null;                     // the shot ends here, by this device's rules
    else if (phase === "wait" && waitOutcome) applyResult(resolve(st, waitOutcome), null);
    else if (!st.over) { stopTurnTimer(); cpuTask = null; tweens = []; startTurn(false); }
    renderPlayers();
  }

  function leaveRoom() {
    var r = online;
    online = null;
    if (lobbyUi) lobbyUi.leave(); else if (r) r.leave();
  }

  function enterLobby(code) {
    online = null;
    if (!window.Online) { showMode(); return; }
    var n = modeSel.value === "4" ? 4 : 2;
    if (!lobbyUi || lobbyN !== n || code) {
      lobbyN = n;
      lobbyUi = window.Online.lobby($("cr-online"), {
        game: "carrom", title: "Carrom", minPlayers: n, maxPlayers: n, allowCpuFill: true,
        quick: n === 2,                  // Quick match pairs two people; four would rarely fill
        code: code, options: lobbyOptions, onStart: startOnline,
        onLeave: function () { online = null; showMode(); },
        onOffline: function () { choose("local"); },
        onComputer: function () { choose("cpu"); }
      });
    } else lobbyUi.show();
    showMode();
  }

  // The host chooses the length of the game and the computers' level in the waiting room.
  function lobbyOptions(box) {
    box.innerHTML = '<div class="field-row cr-online-opts">' +
      '<div class="field"><label for="cr-o-target">How long is the game?</label><select id="cr-o-target">' + targetSel.innerHTML + "</select></div>" +
      '<div class="field"><label for="cr-o-level">How good are the bots?</label><select id="cr-o-level">' + levelSel.innerHTML + "</select></div></div>";
    var t = box.querySelector("#cr-o-target"), l = box.querySelector("#cr-o-level");
    t.value = targetSel.value;
    l.value = levelSel.value;
    t.addEventListener("change", function () { targetSel.value = t.value; syncSeats(); });
    l.addEventListener("change", function () { levelSel.value = l.value; syncSeats(); });
    return function () {
      return { n: lobbyN, target: targetSel.value === "1" ? 0 : parseInt(targetSel.value, 10) || 0, level: parseInt(levelSel.value, 10) || 0,
        speed: timers() ? window.Sfx.timer.speed() : "off" };
    };
  }

  // The lobby draws as many seats as this page asked for. Someone who joins a room of
  // another size by its code sees the room's own number of seats.
  function lobbyChanged() {
    if (how !== "online" || online) return;
    var r = lobbyUi && lobbyUi.room();
    $("cr-setup").hidden = !!r;
    var list = $("cr-online").querySelector(".ol-seats");
    if (!r || r.isHost || !r.max || !list || list.children.length === r.max) return;
    while (list.children.length > r.max) list.removeChild(list.lastChild);
    for (var i = list.children.length; i < r.max; i++) {
      var s = null;
      r.seats.forEach(function (x) { if (x.seat === i && x.type === "human" && !x.left) s = x; });
      var li = document.createElement("li"), name = document.createElement("span");
      li.className = "ol-seat" + (s ? (s.online ? "" : " is-away") : " is-empty");
      li.appendChild(window.Online.avatar(s ? "human" : "cpu", i));
      name.className = "ol-seat__name";
      name.textContent = s ? s.name + (s.seat === r.seat ? " (you)" : "") : "Bot";
      li.appendChild(name);
      if (s && s.seat === r.hostSeat) { var b = document.createElement("span"); b.className = "ol-badge"; b.textContent = "Host"; li.appendChild(b); }
      list.appendChild(li);
    }
  }
  if (window.MutationObserver) new MutationObserver(lobbyChanged).observe($("cr-online"), { childList: true, subtree: true });

  // How to play, from the mode cards (or the lobby's "Play on this device" / "Play the computer").
  function choose(m) {
    if (picker) picker.set(m);
    var go = function () {
      if (online || (lobbyUi && lobbyUi.room())) leaveRoom();
      how = m;
      showNote("");
      if (m === "online") { stopPlay(); enterLobby(); preview(); return; }
      if (m === "local") localSeats();
      syncSeats();
      preview();
    };
    var inGame = online ? !!(match && !match.over) : how !== "online" && busy();
    if (!inGame || !window.Sfx || !window.Sfx.ask) { go(); return; }
    window.Sfx.ask(online ? leaveText() : "Leave this game and start a new one?", online ? "Leave room" : "New game").then(function (ok) {
      if (ok) go(); else if (picker) picker.set(how);
    });
  }

  function leaveText() { return online && online.isHost ? "Leave the room? It closes for everyone." : "Leave the room? A bot takes your seat."; }

  /* --- Start --------------------------------------------------------------------------- */

  if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
  window.addEventListener("resize", resize);
  var roomCode = window.Online ? window.Online.roomFromUrl() : "";
  if (window.Online) {
    picker = window.Online.modePicker($("cr-modes"), {
      game: "carrom",
      value: roomCode ? "online" : how,
      labels: { cpu: "You vs bots", local: "Friends on this device", online: "Friends online" },
      lines: { cpu: "Play on your own.", local: "Take turns on this phone or computer.", online: "Each friend plays on their own phone." },
      onChoose: choose
    });
  }
  syncSeats();
  renderResults();

  stage = window.GameStage.init(form, {
    start: function () { syncSeats(); startGame(); sfx("start"); },
    exit: function () {
      if (online || (lobbyUi && lobbyUi.room())) { leaveRoom(); stopPlay(); showNote(""); enterLobby(); }
      else stopPlay();
      if (window.Sfx && window.Sfx.endTurn) window.Sfx.endTurn();
    },
    busy: function () { return online ? !!(match && !match.over) : busy(); },
    preview: preview
  });
  if (roomCode) { how = "online"; enterLobby(roomCode); }
  resize();
})();
