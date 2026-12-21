/* Cue sports engine and table for 8-Ball, 9-Ball, Snooker and 3-Cushion Billiards.

   window.Cue gives:
   - table(kind, opts): the table for "pool", "snooker" or "carom": size, ball size,
     cushions (straight rails plus angled pocket jaws) and pockets;
   - simulate(table, balls, shot, opts): plays one shot with a fixed-step physics
     model (480 steps a second, more when balls are fast) and returns what happened:
     the first ball hit, balls pocketed, cushions touched, a cushion after contact,
     the final positions, and (with opts.record) frames to replay smoothly;
   - helpers to rack balls, place the cue ball, cast an aiming ray and re-spot balls;
   - ai: candidate shots (ghost-ball pots, safeties, kicks) scored by simulating
     them with the engine, and a planner that works within a time budget;
   - App(rules): the whole page for a game (seats, table drawing, aiming, spin,
     power, the computer, results), used by js/tools/eight-ball.js and the others.

   Units: metres and seconds. The table centre is (0, 0), x along the length,
   y across (up). Pure functions come first so node can test them. */
(function () {
  "use strict";

  var G = 9.81, HZ = 480, DT = 1 / HZ, REC = 4, FPS = HZ / REC;
  var TAU = Math.PI * 2;

  /* ================================================================================
     Tables
     ================================================================================ */

  var SPECS = {
    // 9 ft pool table: 2.54 m by 1.27 m, 57.15 mm balls.
    pool: { L: 1.27, W: 0.635, R: 0.028575, corner: 2.9, side: 2.3, vmax: 8.4, muS: 0.2, muR: 0.011, drag: 0.12,
      eRail: 0.75, eBall: 0.95, cush: 1.6, wood: 0.085, cloth: "#1f7a4d" },
    // Full-size snooker table: 3.57 m by 1.78 m, 52.5 mm balls, tighter pockets.
    snooker: { L: 1.7845, W: 0.889, R: 0.02625, corner: 2.85, side: 2.25, vmax: 7.6, muS: 0.2, muR: 0.010, drag: 0.11,
      eRail: 0.75, eBall: 0.95, cush: 1.7, wood: 0.1, cloth: "#17703a" },
    // Carom table: 2.84 m by 1.42 m, 61.5 mm balls, no pockets.
    carom: { L: 1.42, W: 0.71, R: 0.03075, corner: 0, side: 0, vmax: 7, muS: 0.2, muR: 0.009, drag: 0.085,
      eRail: 0.75, eBall: 0.94, cush: 1.5, wood: 0.095, cloth: "#2160b0" }
  };

  function norm(x, y) { var d = Math.sqrt(x * x + y * y) || 1; return [x / d, y / d]; }

  function table(kind, opts) {
    opts = opts || {};
    var s = SPECS[kind], L = s.L, W = s.W, R = s.R;
    var t = {
      kind: kind, L: L, W: W, R: R, vmax: s.vmax, muS: s.muS, muR: s.muR, drag: s.drag, eRail: s.eRail, eBall: s.eBall,
      cush: s.cush * R, wood: s.wood, cloth: opts.cloth || s.cloth, segs: [], pockets: [], spots: {}
    };
    var cw = t.cush;
    function seg(ax, ay, bx, by, rail, jaw) { t.segs.push({ ax: ax, ay: ay, bx: bx, by: by, rail: rail, jaw: !!jaw }); }
    if (!s.corner) {
      seg(-L, W, L, W, 0); seg(L, W, L, -W, 1); seg(L, -W, -L, -W, 2); seg(-L, -W, -L, W, 3);
    } else {
      var m = s.corner * R, h = s.side * R;
      seg(-L + m, W, -h, W, 0); seg(h, W, L - m, W, 0);
      seg(L, W - m, L, -W + m, 1);
      seg(-L + m, -W, -h, -W, 2); seg(h, -W, L - m, -W, 2);
      seg(-L, -W + m, -L, W - m, 3);
      // Corner pockets: jaws turn 38.7 degrees from the rail, so the throat narrows a little.
      [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(function (q) {
        var sx = q[0], sy = q[1];
        var d1 = norm(sx * 1.25, sy), d2 = norm(sx, sy * 1.25);
        var l1 = cw / Math.abs(d1[1]), l2 = cw / Math.abs(d2[0]);
        var p1 = [sx * (L - m), sy * W], p2 = [sx * L, sy * (W - m)];
        seg(p1[0], p1[1], p1[0] + d1[0] * l1, p1[1] + d1[1] * l1, sy > 0 ? 0 : 2, true);
        seg(p2[0], p2[1], p2[0] + d2[0] * l2, p2[1] + d2[1] * l2, sx > 0 ? 1 : 3, true);
        var ax = sx / Math.SQRT2, ay = sy / Math.SQRT2, mx = sx * (L - m / 2), my = sy * (W - m / 2);
        t.pockets.push({
          x: mx + ax * 1.1 * R, y: my + ay * 1.1 * R, r: 1.1 * R, mx: mx, my: my, ax: ax, ay: ay, half: m / Math.SQRT2,
          aim: [mx + ax * 0.5 * R, my + ay * 0.5 * R], hole: [mx + ax * 1.6 * R, my + ay * 1.6 * R, 1.78 * R],
          jaws: [p1, p2], ends: [[p1[0] + d1[0] * l1, p1[1] + d1[1] * l1], [p2[0] + d2[0] * l2, p2[1] + d2[1] * l2]],
          back: [sx * (L + cw), sy * (W + cw)], corner: true
        });
      });
      // Side pockets: jaws turn 76 degrees from the rail.
      [1, -1].forEach(function (sy) {
        var d = norm(0.24, sy * 0.97), len = cw / Math.abs(d[1]);
        seg(h, sy * W, h - d[0] * len, sy * W + d[1] * len, sy > 0 ? 0 : 2, true);
        seg(-h, sy * W, -h + d[0] * len, sy * W + d[1] * len, sy > 0 ? 0 : 2, true);
        t.pockets.push({
          x: 0, y: sy * (W + 1.0 * R), r: 1.15 * R, mx: 0, my: sy * W, ax: 0, ay: sy, half: h,
          aim: [0, sy * (W + 0.45 * R)], hole: [0, sy * (W + 1.5 * R), 1.68 * R],
          jaws: [[h, sy * W], [-h, sy * W]], ends: [[h - d[0] * len, sy * W + d[1] * len], [-h + d[0] * len, sy * W + d[1] * len]],
          corner: false
        });
      });
    }
    // Spots and lines.
    if (kind === "snooker") {
      var bx = -L + 0.737 * (L / 1.7845);
      t.baulk = bx;
      t.dR = 0.292 * (L / 1.7845);
      t.spots = {
        yellow: [bx, -t.dR], green: [bx, t.dR], brown: [bx, 0], blue: [0, 0], pink: [L / 2, 0], black: [L - 0.324 * (L / 1.7845), 0]
      };
    } else {
      t.spots = { foot: [L / 2, 0], head: [-L / 2, 0], centre: [0, 0] };
      t.headX = -L / 2;
    }
    return t;
  }

  /* ================================================================================
     Physics
     ================================================================================ */

  // Speed of the cue ball for a power from 0 to 1: finer control at low power.
  function speedOf(t, power) { return t.vmax * Math.pow(Math.max(0, Math.min(1, power)), 1.4); }
  function powerFor(t, v) { return Math.max(0, Math.min(1, Math.pow(Math.max(0, v) / t.vmax, 1 / 1.4))); }

  // shot: { cue: id, angle (radians), power 0..1, sx: side -1..1 (right +), sy: -1 (draw) .. 1 (follow) }
  // opts: { record: true (frames for replay), events: true (hits, for sounds), maxTime: seconds }
  function simulate(t, balls, shot, opts) {
    opts = opts || {};
    var n = balls.length, R = t.R, R2 = 4 * R * R;
    var X = new Float64Array(n), Y = new Float64Array(n), VX = new Float64Array(n), VY = new Float64Array(n);
    var SX = new Float64Array(n), SY = new Float64Array(n), SZ = new Float64Array(n);
    var down = new Uint8Array(n), mov = new Uint8Array(n), ids = [], cue = -1;
    for (var i = 0; i < n; i++) {
      var b = balls[i];
      ids.push(b.id);
      X[i] = b.x; Y[i] = b.y; down[i] = b.down ? 1 : 0;
      if (b.id === shot.cue) cue = i;
    }
    var res = {
      firstHit: null, firstHitT: -1, cueHits: [], pocketed: [], cushions: {}, cueCushions: 0, railAfter: false,
      events: opts.events ? [] : null, frames: null, nFrames: 0, ids: ids, downAt: {}, time: 0, cut: false
    };
    ids.forEach(function (id) { res.cushions[id] = 0; });

    // The stroke: a tip offset of up to half the ball's radius.
    if (cue >= 0 && !down[cue]) {
      var V = speedOf(t, shot.power), dx = Math.cos(shot.angle), dy = Math.sin(shot.angle);
      var ox = shot.sx || 0, oy = shot.sy || 0, ol = Math.sqrt(ox * ox + oy * oy);
      if (ol > 1) { ox /= ol; oy /= ol; }
      VX[cue] = V * dx; VY[cue] = V * dy;
      SX[cue] = 2.5 * 0.5 * oy * V * dx; SY[cue] = 2.5 * 0.5 * oy * V * dy;
      SZ[cue] = 2.5 * 0.5 * ox * V;
      mov[cue] = 1;
    }

    var maxSteps = Math.round((opts.maxTime || 40) * HZ);
    var rec = !!opts.record, frames = null, nf = 0;
    if (rec) {
      frames = new Float32Array(Math.ceil(maxSteps / REC + 2) * n * 2);
      for (i = 0; i < n; i++) { frames[i * 2] = X[i]; frames[i * 2 + 1] = Y[i]; }
      nf = 1;
    }
    var muS = t.muS * G, muR = t.muR * G, drag = t.drag, spinDecay = 1.2, vStop = 0.004;
    var segs = t.segs, pockets = t.pockets, L = t.L, W = t.W, eB = t.eBall, eR = t.eRail;
    var nearX = L - 1.6 * R, nearY = W - 1.6 * R, time = 0, step = 0;

    function ev(k, a, bb, v, extra) {
      if (!res.events) return;
      res.events.push({ t: time, k: k, a: ids[a], b: bb == null ? null : ids[bb], v: v, p: extra });
    }

    function pocketBall(i, p) {
      down[i] = 1; mov[i] = 0;
      VX[i] = VY[i] = SX[i] = SY[i] = SZ[i] = 0;
      res.pocketed.push({ id: ids[i], pocket: p, t: time });
      res.downAt[ids[i]] = time;
      ev("p", i, null, 0, p);
    }

    function substep(h) {
      var i, j, k;
      // Friction, then move.
      for (i = 0; i < n; i++) {
        if (down[i] || !mov[i]) continue;
        var ux = VX[i] - SX[i], uy = VY[i] - SY[i], u = Math.sqrt(ux * ux + uy * uy);
        if (u > 1e-4) {
          var a = muS * h;
          if (3.5 * a >= u) {
            VX[i] -= ux / 3.5; VY[i] -= uy / 3.5;
            SX[i] = VX[i]; SY[i] = VY[i];
          } else {
            var f = a / u;
            VX[i] -= f * ux; VY[i] -= f * uy;
            SX[i] += 2.5 * f * ux; SY[i] += 2.5 * f * uy;
          }
        } else {
          var sp = Math.sqrt(VX[i] * VX[i] + VY[i] * VY[i]), dec = (muR + drag * sp) * h;
          if (sp <= dec || sp < vStop) { VX[i] = VY[i] = SX[i] = SY[i] = 0; mov[i] = 0; }
          else { var g = (sp - dec) / sp; VX[i] *= g; VY[i] *= g; SX[i] = VX[i]; SY[i] = VY[i]; }
        }
        if (SZ[i]) { var dz = spinDecay * h; SZ[i] = Math.abs(SZ[i]) <= dz ? 0 : SZ[i] - (SZ[i] > 0 ? dz : -dz); }
        X[i] += VX[i] * h; Y[i] += VY[i] * h;
      }
      // Cushions and pockets.
      for (i = 0; i < n; i++) {
        if (down[i] || !mov[i]) continue;
        if (Math.abs(X[i]) < nearX && Math.abs(Y[i]) < nearY) continue;
        for (k = 0; k < pockets.length; k++) {
          var pk = pockets[k], px = X[i] - pk.x, py = Y[i] - pk.y;
          if (px * px + py * py < pk.r * pk.r) { pocketBall(i, k); break; }
        }
        if (down[i]) continue;
        for (k = 0; k < segs.length; k++) {
          var sg = segs[k], qx = sg.bx - sg.ax, qy = sg.by - sg.ay, ql = qx * qx + qy * qy;
          var tt = ((X[i] - sg.ax) * qx + (Y[i] - sg.ay) * qy) / ql;
          tt = tt < 0 ? 0 : tt > 1 ? 1 : tt;
          var cx = sg.ax + qx * tt, cy = sg.ay + qy * tt, wx = X[i] - cx, wy = Y[i] - cy, w2 = wx * wx + wy * wy;
          if (w2 >= R * R) continue;
          var wl = Math.sqrt(w2) || 1e-9, cnx = wx / wl, cny = wy / wl;
          X[i] = cx + cnx * R; Y[i] = cy + cny * R;
          var vn = VX[i] * cnx + VY[i] * cny;
          if (vn >= 0) continue;
          var tx = cny, ty = -cnx, vt = VX[i] * tx + VY[i] * ty;
          // Side spin grips the cushion and changes the angle a little.
          var slip = vt + SZ[i], vt2 = vt - 0.12 * slip;
          SZ[i] *= 0.6;
          var vn2 = -eR * vn;
          VX[i] = vn2 * cnx + vt2 * tx; VY[i] = vn2 * cny + vt2 * ty;
          var st = SX[i] * tx + SY[i] * ty, sn = 0.5 * vn2;
          SX[i] = sn * cnx + st * tx; SY[i] = sn * cny + st * ty;
          if (-vn > 0.02) {
            res.cushions[ids[i]]++;
            if (i === cue) res.cueCushions++;
            if (res.firstHit !== null) res.railAfter = true;
            ev("c", i, null, -vn, sg.rail);
          }
        }
        // Safety: a ball can never leave the table.
        if (Math.abs(X[i]) > L + 3 * R || Math.abs(Y[i]) > W + 3 * R) {
          if (pockets.length) {
            var best = 0, bd = 1e9;
            for (k = 0; k < pockets.length; k++) {
              var d0 = (X[i] - pockets[k].x) * (X[i] - pockets[k].x) + (Y[i] - pockets[k].y) * (Y[i] - pockets[k].y);
              if (d0 < bd) { bd = d0; best = k; }
            }
            pocketBall(i, best);
          } else {
            X[i] = Math.max(-L + R, Math.min(L - R, X[i])); Y[i] = Math.max(-W + R, Math.min(W - R, Y[i]));
            VX[i] = -VX[i] * 0.5; VY[i] = -VY[i] * 0.5;
          }
        }
      }
      // Ball against ball: go back to the moment of touching, swap the speed along
      // the line of centres (equal masses), then move on for the rest of the step.
      for (var pass = 0; pass < 4; pass++) {
        var any = false;
        for (i = 0; i < n; i++) {
          if (down[i]) continue;
          for (j = i + 1; j < n; j++) {
            if (down[j] || (!mov[i] && !mov[j])) continue;
            var ddx = X[j] - X[i], ddy = Y[j] - Y[i], d2 = ddx * ddx + ddy * ddy;
            if (d2 >= R2) continue;
            var rvx = VX[j] - VX[i], rvy = VY[j] - VY[i], app = ddx * rvx + ddy * rvy;
            if (app >= 0) continue;
            var A = rvx * rvx + rvy * rvy, B = 2 * app, C = d2 - R2, disc = B * B - 4 * A * C;
            var tb = A > 0 ? (-B - Math.sqrt(Math.max(0, disc))) / (2 * A) : 0;
            if (tb > 0) tb = 0;
            if (tb < -2 * h) tb = -2 * h;
            X[i] += VX[i] * tb; Y[i] += VY[i] * tb; X[j] += VX[j] * tb; Y[j] += VY[j] * tb;
            ddx = X[j] - X[i]; ddy = Y[j] - Y[i];
            var dl = Math.sqrt(ddx * ddx + ddy * ddy) || 1e-9, nx = ddx / dl, ny = ddy / dl;
            var vin = VX[i] * nx + VY[i] * ny, vjn = VX[j] * nx + VY[j] * ny;
            var pin = ((1 - eB) * vin + (1 + eB) * vjn) / 2, pjn = ((1 + eB) * vin + (1 - eB) * vjn) / 2;
            VX[i] += (pin - vin) * nx; VY[i] += (pin - vin) * ny;
            VX[j] += (pjn - vjn) * nx; VY[j] += (pjn - vjn) * ny;
            X[i] -= VX[i] * tb; Y[i] -= VY[i] * tb; X[j] -= VX[j] * tb; Y[j] -= VY[j] * tb;
            mov[i] = mov[j] = 1;
            any = true;
            var hitV = Math.abs(vin - vjn);
            if (i === cue || j === cue) {
              var o = i === cue ? j : i;
              if (res.firstHit === null) { res.firstHit = ids[o]; res.firstHitT = time; }
              res.cueHits.push({ id: ids[o], t: time, cush: res.cueCushions });
            }
            ev("b", i, j, hitV);
          }
        }
        if (!any) break;
      }
      // Leftover overlaps (several balls touching at once): push apart.
      for (i = 0; i < n; i++) {
        if (down[i]) continue;
        for (j = i + 1; j < n; j++) {
          if (down[j] || (!mov[i] && !mov[j])) continue;
          var ex = X[j] - X[i], ey = Y[j] - Y[i], e2 = ex * ex + ey * ey;
          if (e2 >= R2 * 0.999999) continue;
          var el = Math.sqrt(e2) || 1e-9, push = (2 * R - el) / 2 + 1e-7;
          ex /= el; ey /= el;
          X[i] -= ex * push; Y[i] -= ey * push; X[j] += ex * push; Y[j] += ey * push;
        }
      }
    }

    while (step < maxSteps) {
      var vmax = 0, anyMov = false;
      for (i = 0; i < n; i++) {
        if (!mov[i] || down[i]) continue;
        anyMov = true;
        var v2 = VX[i] * VX[i] + VY[i] * VY[i];
        if (v2 > vmax) vmax = v2;
      }
      if (!anyMov) break;
      vmax = Math.sqrt(vmax);
      var sub = Math.max(1, Math.ceil(vmax * DT / (0.45 * R)));
      for (var q = 0; q < sub; q++) substep(DT / sub);
      step++;
      time = step * DT;
      if (opts.probe) opts.probe(X, Y, VX, VY, SX, SY, SZ, down, time);
      if (rec && step % REC === 0) {
        var off = nf * n * 2;
        for (i = 0; i < n; i++) { frames[off + i * 2] = X[i]; frames[off + i * 2 + 1] = Y[i]; }
        nf++;
      }
    }
    if (step >= maxSteps) res.cut = true;
    if (rec) {
      var off2 = nf * n * 2;
      for (i = 0; i < n; i++) { frames[off2 + i * 2] = X[i]; frames[off2 + i * 2 + 1] = Y[i]; }
      nf++;
      res.frames = frames;
      res.nFrames = nf;
    }
    res.time = time;
    res.balls = balls.map(function (b, i) {
      var c = {};
      for (var key in b) if (Object.prototype.hasOwnProperty.call(b, key)) c[key] = b[key];
      c.x = X[i]; c.y = Y[i]; c.down = !!down[i];
      return c;
    });
    return res;
  }

  // Kinetic energy (moving and spinning) of a set of state arrays, for tests.
  function energyOf(vx, vy, sx, sy, sz) {
    return 0.5 * (vx * vx + vy * vy) + 0.2 * (sx * sx + sy * sy + sz * sz);
  }

  /* --- Distance a ball travels for a starting speed (no cushions), for the computer --- */

  var travelCache = {};
  function travelTable(t) {
    var key = t.kind;
    if (travelCache[key]) return travelCache[key];
    var list = [], muS = t.muS * G, muR = t.muR * G;
    for (var k = 0; k <= 48; k++) {
      var v0 = t.vmax * 1.6 * k / 48, vx = v0, s = 0, x = 0, h = 1 / 240;
      for (var it = 0; it < 240 * 60 && vx > 0.004; it++) {
        var u = vx - s;
        if (u > 1e-4) {
          var a = muS * h;
          if (3.5 * a >= u) { vx -= u / 3.5; s = vx; }
          else { vx -= a; s += 2.5 * a; }
        } else {
          var dec = (muR + t.drag * vx) * h;
          vx = vx <= dec ? 0 : vx - dec;
          s = vx;
        }
        x += vx * h;
      }
      list.push([v0, x]);
    }
    travelCache[key] = list;
    return list;
  }
  function distFor(t, v) {
    var l = travelTable(t);
    for (var i = 1; i < l.length; i++) if (l[i][0] >= v) {
      var f = (v - l[i - 1][0]) / (l[i][0] - l[i - 1][0]);
      return l[i - 1][1] + f * (l[i][1] - l[i - 1][1]);
    }
    return l[l.length - 1][1];
  }
  function speedFor(t, d) {
    var l = travelTable(t);
    for (var i = 1; i < l.length; i++) if (l[i][1] >= d) {
      var f = (d - l[i - 1][1]) / (l[i][1] - l[i - 1][1]);
      return l[i - 1][0] + f * (l[i][0] - l[i - 1][0]);
    }
    return l[l.length - 1][0];
  }

  /* ================================================================================
     Helpers: racks, placing, rays
     ================================================================================ */

  // Positions for a rack: "triangle" (rows of 1..5), "diamond" (1,2,3,2,1) or
  // "triangle6" (rows of 1..3). The apex sits at (ax, 0); rows go towards +x.
  function rackSpots(t, shape, ax, rnd) {
    var R = t.R, gap = 0.00025, dx = (2 * R + gap) * Math.sqrt(3) / 2, dy = 2 * R + gap, out = [];
    var rows = shape === "diamond" ? [1, 2, 3, 2, 1] : shape === "triangle6" ? [1, 2, 3] : [1, 2, 3, 4, 5];
    rnd = rnd || Math.random;
    rows.forEach(function (c, r) {
      for (var j = 0; j < c; j++) {
        out.push([ax + r * dx + (rnd() - 0.5) * 0.0002, (j - (c - 1) / 2) * dy + (rnd() - 0.5) * 0.0002]);
      }
    });
    return out;
  }

  function inArea(t, area, x, y) {
    var R = t.R;
    if (Math.abs(x) > t.L - R || Math.abs(y) > t.W - R) return false;
    if (area === "kitchen") return x <= t.headX;
    if (area === "d") return x <= t.baulk && (x - t.baulk) * (x - t.baulk) + y * y <= t.dR * t.dR;
    return true;
  }

  function canPlace(t, balls, id, x, y, area) {
    if (!inArea(t, area, x, y)) return false;
    var R = t.R;
    for (var i = 0; i < balls.length; i++) {
      var b = balls[i];
      if (b.down || b.id === id) continue;
      var dx = b.x - x, dy = b.y - y;
      if (dx * dx + dy * dy < (2 * R + 0.0005) * (2 * R + 0.0005)) return false;
    }
    for (var k = 0; k < t.pockets.length; k++) {
      var p = t.pockets[k], px = x - p.x, py = y - p.y, lim = p.r + R * 1.2;
      if (px * px + py * py < lim * lim) return false;
    }
    return true;
  }

  // The nearest free place to (x, y) inside the area, searching outwards.
  function nearestFree(t, balls, id, x, y, area) {
    if (canPlace(t, balls, id, x, y, area)) return [x, y];
    var R = t.R;
    for (var r = R * 0.5; r < t.L * 2; r += R * 0.5) {
      var n = Math.max(8, Math.round(TAU * r / (R * 0.7)));
      for (var k = 0; k < n; k++) {
        var a = k / n * TAU, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
        if (area === "d" || area === "kitchen") {
          px = Math.min(px, area === "d" ? t.baulk : t.headX);
        }
        if (canPlace(t, balls, id, px, py, area)) return [px, py];
      }
    }
    return [x, y];
  }

  // A spot is free when no ball is on it (for re-spotting).
  function spotFree(t, balls, x, y, skip) {
    var R = t.R;
    for (var i = 0; i < balls.length; i++) {
      var b = balls[i];
      if (b.down || b.id === skip) continue;
      var dx = b.x - x, dy = b.y - y;
      if (dx * dx + dy * dy < (2 * R + 0.0004) * (2 * R + 0.0004)) return false;
    }
    return true;
  }

  // Cast a ball-sized ray from (ox, oy) along angle a. It stops at the first ball
  // (returning where the moving ball's centre is when they touch: the ghost ball),
  // at a pocket, or after `bounces` cushion bounces at the next cushion.
  // opts: { skip: [ids], bounces, maxLen }
  function ray(t, balls, ox, oy, a, opts) {
    opts = opts || {};
    var R = t.R, skip = opts.skip || [], bounces = opts.bounces || 0, maxLen = opts.maxLen || 20;
    var dx = Math.cos(a), dy = Math.sin(a), pts = [[ox, oy]], out = { pts: pts, ball: null, ghost: null, pocket: -1, len: 0 };
    for (var bounce = 0; bounce <= bounces; bounce++) {
      var best = maxLen - out.len, kind = null, hit = null, nrm = null, i;
      for (i = 0; i < balls.length; i++) {
        var b = balls[i];
        if (b.down || skip.indexOf(b.id) >= 0) continue;
        var tt = circleHit(ox, oy, dx, dy, b.x, b.y, 2 * R);
        if (tt !== null && tt < best) { best = tt; kind = "ball"; hit = b; }
      }
      for (i = 0; i < t.pockets.length; i++) {
        var p = t.pockets[i], tp = circleHit(ox, oy, dx, dy, p.x, p.y, p.r);
        if (tp !== null && tp < best) { best = tp; kind = "pocket"; hit = i; }
      }
      for (i = 0; i < t.segs.length; i++) {
        var s = t.segs[i], r = capsuleHit(ox, oy, dx, dy, s, R);
        if (r && r[0] < best) { best = r[0]; kind = "cush"; nrm = [r[1], r[2]]; hit = s; }
      }
      var ex = ox + dx * best, ey = oy + dy * best;
      pts.push([ex, ey]);
      out.len += best;
      if (kind === "ball") { out.ball = hit.id; out.ghost = [ex, ey]; return out; }
      if (kind === "pocket") { out.pocket = hit; return out; }
      if (kind !== "cush") return out;
      out.cushions = (out.cushions || 0) + 1;
      if (bounce === bounces) { out.end = "cushion"; return out; }
      var vn = dx * nrm[0] + dy * nrm[1];
      dx -= 2 * vn * nrm[0]; dy -= 2 * vn * nrm[1];
      ox = ex + nrm[0] * 1e-6; oy = ey + nrm[1] * 1e-6;
    }
    return out;
  }

  function circleHit(ox, oy, dx, dy, cx, cy, r) {
    var fx = ox - cx, fy = oy - cy, b = fx * dx + fy * dy, c = fx * fx + fy * fy - r * r;
    if (c < 0) return b < 0 ? 0 : null;
    var disc = b * b - c;
    if (disc < 0) return null;
    var tt = -b - Math.sqrt(disc);
    return tt >= 0 ? tt : null;
  }

  // A ray against a cushion segment thickened by the ball radius.
  function capsuleHit(ox, oy, dx, dy, s, R) {
    var qx = s.bx - s.ax, qy = s.by - s.ay, ql = Math.sqrt(qx * qx + qy * qy), ux = qx / ql, uy = qy / ql;
    var nx = -uy, ny = ux;
    if ((ox - s.ax) * nx + (oy - s.ay) * ny < 0) { nx = -nx; ny = -ny; }
    var best = null, dn = dx * nx + dy * ny;
    if (dn < -1e-9) {
      var tt = (R - ((ox - s.ax) * nx + (oy - s.ay) * ny)) / dn;
      if (tt >= -1e-9) {
        var hx = ox + dx * tt - s.ax, hy = oy + dy * tt - s.ay, along = hx * ux + hy * uy;
        if (along >= 0 && along <= ql) best = [Math.max(0, tt), nx, ny];
      }
    }
    [[s.ax, s.ay], [s.bx, s.by]].forEach(function (e) {
      var tc = circleHit(ox, oy, dx, dy, e[0], e[1], R);
      if (tc !== null && (!best || tc < best[0])) {
        var hx = ox + dx * tc - e[0], hy = oy + dy * tc - e[1], l = Math.sqrt(hx * hx + hy * hy) || 1;
        best = [tc, hx / l, hy / l];
      }
    });
    return best;
  }

  // Distance from point (px, py) to segment a-b.
  function segDist(px, py, ax, ay, bx, by) {
    var qx = bx - ax, qy = by - ay, ql = qx * qx + qy * qy, tt = ql ? ((px - ax) * qx + (py - ay) * qy) / ql : 0;
    tt = Math.max(0, Math.min(1, tt));
    var cx = ax + qx * tt - px, cy = ay + qy * tt - py;
    return Math.sqrt(cx * cx + cy * cy);
  }

  function byId(balls, id) {
    for (var i = 0; i < balls.length; i++) if (balls[i].id === id) return balls[i];
    return null;
  }

  /* ================================================================================
     The computer player
     ================================================================================ */

  // Seeded random numbers for tests; Math.random otherwise.
  function rng(seed) {
    var s = (seed >>> 0) || 1;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  function gauss(rnd) {
    var u = rnd() || 1e-9, v = rnd();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
  }

  // Direct pots: for each target ball and pocket, the ghost ball and how easy it is.
  function pots(t, balls, cueId, targets) {
    var cue = byId(balls, cueId), out = [], R = t.R;
    if (!cue || cue.down) return out;
    targets.forEach(function (tid) {
      var tb = byId(balls, tid);
      if (!tb || tb.down) return;
      t.pockets.forEach(function (p, pi) {
        var ax = p.aim[0] - tb.x, ay = p.aim[1] - tb.y, dTA = Math.sqrt(ax * ax + ay * ay);
        if (dTA < 1e-6) return;
        ax /= dTA; ay /= dTA;
        // The ball must come in along the pocket's opening, not across it.
        var face = ax * p.ax + ay * p.ay;
        if (face < (p.corner ? 0.35 : 0.42)) return;
        var gx = tb.x - ax * 2 * R, gy = tb.y - ay * 2 * R;
        if (Math.abs(gx) > t.L - R * 0.98 || Math.abs(gy) > t.W - R * 0.98) return;
        var cx = gx - cue.x, cy = gy - cue.y, dCG = Math.sqrt(cx * cx + cy * cy);
        if (dCG < 1e-6) return;
        cx /= dCG; cy /= dCG;
        var cut = cx * ax + cy * ay;
        if (cut < 0.17) return;
        var ang = Math.atan2(cy, cx);
        var r1 = ray(t, balls, cue.x, cue.y, ang, { skip: [cueId] });
        if (r1.ball !== tid) return;
        var r2 = ray(t, balls, tb.x, tb.y, Math.atan2(ay, ax), { skip: [tid, cueId] });
        if (r2.pocket !== pi) return;
        var ease = cut * cut * face / (1 + 0.55 * dCG + 0.9 * dTA);
        out.push({ target: tid, pocket: pi, angle: ang, cut: cut, dCG: dCG, dTA: dTA, ease: ease, ghost: [gx, gy] });
      });
    });
    out.sort(function (a, b) { return b.ease - a.ease; });
    return out;
  }

  function bestEase(t, balls, cueId, targets) {
    var p = pots(t, balls, cueId, targets);
    return p.length ? p[0].ease : 0;
  }

  // The power to pot a ball: enough to reach the pocket with some speed to spare.
  function potPower(t, c, extra) {
    var vObj = speedFor(t, c.dTA + (extra || 0.3));
    var vHit = vObj / Math.max(0.25, c.cut) / ((1 + t.eBall) / 2);
    var v0 = speedFor(t, c.dCG + distFor(t, vHit));
    return powerFor(t, v0);
  }

  // Candidate shots for the planner. opts: { targets, safeties: true, kicks: true, break }
  function candidates(t, balls, cueId, opts) {
    var list = [], cue = byId(balls, cueId), R = t.R;
    if (!cue) return list;
    var ps = pots(t, balls, cueId, opts.targets).slice(0, opts.maxPots || 6);
    ps.forEach(function (c, k) {
      var p0 = potPower(t, c, 0.25);
      var vars = [[1, 0, 0], [1.25, 0, 0.45], [1.15, 0, -0.5], [1.7, 0, 0.2], [0.85, 0, 0]];
      vars.forEach(function (v, vi) {
        list.push({ angle: c.angle, power: Math.min(1, p0 * v[0] + 0.02), sx: v[1], sy: v[2], kind: "pot",
          target: c.target, pocket: c.pocket, pri: c.ease * (1 - vi * 0.12) + (k === 0 ? 0.05 : 0) });
      });
    });
    if (opts.safeties !== false) {
      opts.targets.forEach(function (tid) {
        var tb = byId(balls, tid);
        if (!tb || tb.down) return;
        var dx = tb.x - cue.x, dy = tb.y - cue.y, d = Math.sqrt(dx * dx + dy * dy), base = Math.atan2(dy, dx);
        if (d < 2 * R) return;
        [-0.85, -0.45, 0, 0.45, 0.85].forEach(function (off) {
          var a = base + Math.asin(Math.max(-1, Math.min(1, off * 2 * R / d)));
          var r = ray(t, balls, cue.x, cue.y, a, { skip: [cueId] });
          if (r.ball !== tid) return;
          [0.22, 0.38, 0.6].forEach(function (pw) {
            list.push({ angle: a, power: pw, sx: 0, sy: off === 0 ? -0.3 : 0, kind: "safe", target: tid, pri: 0.05 });
          });
        });
        if (opts.kicks !== false) {
          // One-cushion kicks: aim at the target's mirror image in each rail.
          [[0, t.W - R], [0, -(t.W - R)], [t.L - R, 0], [-(t.L - R), 0]].forEach(function (m) {
            var mx = m[0] ? 2 * m[0] - tb.x : tb.x, my = m[1] ? 2 * m[1] - tb.y : tb.y;
            var a = Math.atan2(my - cue.y, mx - cue.x);
            var r = ray(t, balls, cue.x, cue.y, a, { skip: [cueId], bounces: 1 });
            if (r.ball !== tid) return;
            [0.4, 0.6].forEach(function (pw) {
              list.push({ angle: a, power: pw, sx: 0, sy: 0, kind: "kick", target: tid, pri: 0.03 });
            });
          });
        }
      });
    }
    return list;
  }

  // The planner: simulates candidates in order of promise until the budget runs
  // out, and keeps the best by the game's own score.
  // opts: { table, balls, cue, cands, score(res, cand), maxSims, rnd }
  function Planner(opts) {
    var cands = opts.cands.slice().sort(function (a, b) { return b.pri - a.pri; });
    var i = 0, sims = 0, best = null;
    return {
      run: function (ms) {
        var end = now() + ms;
        while (i < cands.length && sims < opts.maxSims) {
          var c = cands[i++];
          var so = opts.prep ? opts.prep(c) : null;
          var res = simulate(opts.table, opts.balls, { cue: opts.cue, angle: c.angle, power: c.power, sx: c.sx, sy: c.sy }, so || { maxTime: 25 });
          sims++;
          var sc = opts.score(res, c) + (opts.rnd ? opts.rnd() * 0.001 : 0);
          c.score = sc;
          if (!best || sc > best.score) best = c;
          if (now() >= end) break;
        }
        return i >= cands.length || sims >= opts.maxSims;
      },
      best: function () { return best || cands[0] || null; },
      ranked: function () { return cands.slice(0, i).sort(function (a, b) { return b.score - a.score; }); },
      sims: function () { return sims; }
    };
  }

  function now() { return typeof performance !== "undefined" ? performance.now() : Date.now(); }

  // How sure the computer's hand is at each level.
  var LEVELS = [
    { sims: 8, angle: 0.022, power: 0.12, pick: 3, guide: [0.6, 2] },   // Easy
    { sims: 16, angle: 0.008, power: 0.06, pick: 1, guide: [0.32, 1] },  // Medium
    { sims: 30, angle: 0.0028, power: 0.03, pick: 1, guide: [0.14, 0] }  // Hard
  ];

  // Add the level's error to a chosen shot.
  function noisy(shot, level, rnd) {
    var L = LEVELS[level] || LEVELS[1];
    return {
      cue: shot.cue, angle: shot.angle + gauss(rnd) * L.angle,
      power: Math.max(0.03, Math.min(1, shot.power * (1 + gauss(rnd) * L.power))),
      sx: Math.max(-1, Math.min(1, (shot.sx || 0) + gauss(rnd) * L.power)),
      sy: Math.max(-1, Math.min(1, (shot.sy || 0) + gauss(rnd) * L.power))
    };
  }

  // Where to put the cue ball with ball in hand: a spot behind the easiest pot.
  function placeCue(t, balls, cueId, targets, area, rnd) {
    var R = t.R, best = null, cue = byId(balls, cueId);
    var others = balls.filter(function (b) { return b.id !== cueId; });
    function tryAt(x, y) {
      if (!canPlace(t, balls, cueId, x, y, area)) return;
      var test = others.concat([{ id: cueId, x: x, y: y, down: false }]);
      var e = bestEase(t, test, cueId, targets) + rnd() * 0.002;
      if (!best || e > best[2]) best = [x, y, e];
    }
    targets.forEach(function (tid) {
      var tb = byId(balls, tid);
      if (!tb || tb.down) return;
      t.pockets.forEach(function (p) {
        var ax = p.aim[0] - tb.x, ay = p.aim[1] - tb.y, d = Math.sqrt(ax * ax + ay * ay) || 1;
        ax /= d; ay /= d;
        [0.28, 0.5].forEach(function (back) {
          [-0.3, 0, 0.3].forEach(function (tw) {
            var c = Math.cos(tw), s = Math.sin(tw), bx = ax * c - ay * s, by = ax * s + ay * c;
            tryAt(tb.x - bx * (2 * R + back), tb.y - by * (2 * R + back));
          });
        });
      });
    });
    if (area !== "anywhere" || !best) {
      // Search a grid inside the allowed area.
      var x0 = -t.L + R, x1 = area === "kitchen" ? t.headX : area === "d" ? t.baulk : t.L - R;
      var y0 = -t.W + R, y1 = t.W - R;
      if (area === "d") { x0 = t.baulk - t.dR; y0 = -t.dR; y1 = t.dR; }
      for (var gx = 0; gx <= 6; gx++) for (var gy = 0; gy <= 6; gy++) tryAt(x0 + (x1 - x0) * gx / 6, y0 + (y1 - y0) * gy / 6);
    }
    if (best) return [best[0], best[1]];
    var start = area === "d" ? [t.baulk - t.dR / 2, 0] : area === "kitchen" ? [t.headX - 0.2, 0] : [cue ? cue.x : 0, cue ? cue.y : 0];
    return nearestFree(t, balls, cueId, start[0], start[1], area);
  }

  // One turn of the computer: where to put the cue ball (ball in hand) and the
  // shot. Works in slices: step(ms) returns true when done, so a page can keep
  // drawing while it thinks. rules: { targets(st), score(st, res, cand), hand,
  // cands(st, t, level, rnd)?, extraCands(st, t)?, breakShot(st, t, rnd)?, simOpts(c)? }
  function think(t, rules, st, level, rnd, opts) {
    opts = opts || {};
    var L = LEVELS[level] || LEVELS[1], cueId = rules.cueOf(st), balls = st.balls, place = null, shot = null, planner = null;
    var targets = rules.targets(st);
    if (st.hand) {
      place = (rules.place && rules.place(st, t, rnd)) || placeCue(t, balls, cueId, targets, st.hand, rnd);
      balls = balls.map(function (b) { return b.id === cueId ? { id: b.id, x: place[0], y: place[1], down: false } : b; });
    }
    var view = { balls: balls };
    for (var key in st) if (key !== "balls" && Object.prototype.hasOwnProperty.call(st, key)) view[key] = st[key];
    var brk = rules.breakShot ? rules.breakShot(view, t, rnd) : null;
    if (brk) shot = brk;
    else {
      var cands = rules.cands ? rules.cands(view, t, level, rnd) : candidates(t, balls, cueId, { targets: targets });
      if (rules.extraCands) cands = cands.concat(rules.extraCands(view, t));
      if (!cands.length) {
        // Nothing found: hit the nearest target ball full.
        var cb = byId(balls, cueId), near = null, nd = 1e9;
        targets.forEach(function (id) {
          var b = byId(balls, id);
          if (!b || b.down) return;
          var d = Math.hypot(b.x - cb.x, b.y - cb.y);
          if (d < nd) { nd = d; near = b; }
        });
        cands = [{ angle: near ? Math.atan2(near.y - cb.y, near.x - cb.x) : rnd() * TAU, power: 0.45, sx: 0, sy: 0, kind: "safe", pri: 0 }];
      }
      planner = Planner({
        table: t, balls: balls, cue: cueId, cands: cands, rnd: rnd, prep: rules.simOpts,
        maxSims: opts.maxSims || (rules.sims ? rules.sims[level] : L.sims),
        score: function (res, c) { return rules.score(view, res, c); }
      });
    }
    return {
      place: place,
      step: function (ms) {
        if (!planner) return true;
        return planner.run(ms);
      },
      result: function () {
        if (!shot) {
          var ranked = planner.ranked(), pick = ranked[0] || planner.best();
          if (L.pick > 1 && ranked.length > 1) {
            var good = ranked.slice(0, L.pick).filter(function (c) { return c.score > ranked[0].score - 120; });
            pick = good[Math.floor(rnd() * good.length)] || pick;
          }
          shot = noisy({ cue: cueId, angle: pick.angle, power: pick.power, sx: pick.sx, sy: pick.sy }, level, rnd);
          shot.plan = pick;
        } else if (!shot.cue) shot.cue = cueId;
        return { place: place, shot: shot };
      },
      sims: function () { return planner ? planner.sims() : 0; }
    };
  }

  var api = {
    SPECS: SPECS, HZ: HZ, DT: DT, FPS: FPS, LEVELS: LEVELS,
    table: table, simulate: simulate, speedOf: speedOf, powerFor: powerFor, energyOf: energyOf,
    distFor: distFor, speedFor: speedFor, rackSpots: rackSpots, inArea: inArea, canPlace: canPlace,
    nearestFree: nearestFree, spotFree: spotFree, ray: ray, segDist: segDist, byId: byId,
    rng: rng, gauss: gauss,
    ai: { think: think, pots: pots, bestEase: bestEase, potPower: potPower, candidates: candidates, Planner: Planner, noisy: noisy, placeCue: placeCue }
  };

  if (typeof module !== "undefined") { module.exports = api; return; }
  /* ================================================================================
     The page: table drawing, aiming, spin, power, turns and the computer
     ================================================================================ */

  var calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function shade(hex, f) {
    var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    function c(v) { return Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f))); }
    return "rgb(" + c(r) + "," + c(g) + "," + c(b) + ")";
  }

  function App(rules) {
    var form = document.getElementById("cue-game");
    if (!form) return null;
    function $(id) { return document.getElementById(id); }
    var UI = window.GameUI, T = rules.table, R = T.R;
    var canvas = $("cue-canvas"), ctx = canvas.getContext("2d"), stage = $("cue-stage"), playBox = $("cue-play");
    var statusEl = $("cue-status"), playersEl = $("cue-players");
    var panel = $("cue-panel"), panelTitle = $("cue-panel-title"), panelText = $("cue-panel-text"), panelBtn = $("cue-panel-btn");
    var powerEl = $("cue-power"), powerFill = $("cue-power-fill"), spinEl = $("cue-spin"), spinDot = $("cue-spin-dot");
    var newBtn = $("cue-new"), concedeBtn = $("cue-concede"), levelOpt = $("cue-level-opt");
    var KEY = rules.id + "-setup";
    var HX = T.L + T.cush + T.wood, HY = T.W + T.cush + T.wood;

    function sfx(n) { if (window.Sfx) window.Sfx.play(n); }

    /* --- Settings, seats and results ------------------------------------------------ */

    var cfg = null, names = ["Player 1", "Bot 1"], game = null, st = null, gen = 0, firstBreaker = 0;
    var phase = "idle", shots = 0, lastSeat = -1, matchOver = false;
    var aim = { angle: 0, power: 0, sx: 0, sy: 0 }, charging = false, drag = null, pdrag = null;
    var play = null, shotState = null, tweens = [], sinks = [], stick = null, lastSound = { b: 0, c: 0 };
    // Turn timers: time-outs in a row per seat, and seats marked away (a computer plays them).
    var away = [false, false], outs = [0, 0], awayOff = [null, null], turnId = 0, TIMER = rules.timer || 30;

    /* The setup is radio choices (js/game-stage.js shows it before the game):
         cue-seat-0, cue-seat-1   "human" (a person) or "cpu" (a bot) for each seat
         cue-level 0, 1 or 2 (shown only when the computer plays)
         cue-opt   how long the game is; with cue-mode (billiards) it reads "three-10" */
    function radios(name) { return Array.prototype.slice.call(form.querySelectorAll('input[name="' + name + '"]')); }
    function pick(name) { var r = form.querySelector('input[name="' + name + '"]:checked'); return r ? r.value : ""; }
    function choose(name, value) {
      var r = radios(name).filter(function (x) { return x.value === String(value); })[0];
      if (r) { r.checked = true; return true; }
      return false;
    }
    function seatTypes() {
      return [0, 1].map(function (i) { return pick("cue-seat-" + i) === "cpu" ? "cpu" : "human"; });
    }
    function optValue() {
      var mode = pick("cue-mode"), opt = pick("cue-opt");
      return mode ? mode + "-" + opt : opt;
    }

    function readCfg() {
      return {
        types: seatTypes(),
        level: Math.max(0, Math.min(2, parseInt(pick("cue-level"), 10) || 0)),
        opt: optValue()
      };
    }

    function syncSeats() {
      var types = seatTypes(), nm = UI.names(types);
      if (levelOpt) levelOpt.hidden = types.indexOf("cpu") < 0;
      [0, 1].forEach(function (i) {
        var tile = $("cue-seat-" + i);
        if (!tile) return;
        tile.querySelector(".cue-seat__name").textContent = nm[i];
        var av = tile.querySelector(".cue-seat__av");
        av.textContent = "";
        av.appendChild(UI.avatar(types[i], i));
      });
      try { localStorage.setItem(KEY, JSON.stringify({ seats: types, level: pick("cue-level"), opt: optValue() })); } catch (e) { /* private mode */ }
    }

    (function restore() {
      var saved = null;
      try { saved = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { saved = null; }
      if (!saved) return;
      if (Array.isArray(saved.seats)) saved.seats.forEach(function (v, i) { if (v === "human" || v === "cpu") choose("cue-seat-" + i, v); });
      if (["0", "1", "2"].indexOf(saved.level) >= 0) choose("cue-level", saved.level);
      if (saved.opt) {
        var parts = String(saved.opt).split("-");
        if (parts.length === 2 && radios("cue-mode").length) { choose("cue-mode", parts[0]); choose("cue-opt", parts[1]); }
        else choose("cue-opt", saved.opt);
      }
    })();

    var results = UI.results($("cue-results"), { key: rules.id + "-results", col: rules.col || "Score" });
    var th = $("cue-results").querySelector("thead th");
    if (th) th.textContent = rules.unit;
    var emptyEl = $("cue-results").querySelector(".g-results__empty");
    if (emptyEl) emptyEl.textContent = "No " + rules.unit.toLowerCase() + "s finished yet.";

    /* --- Size and the table picture ------------------------------------------------- */

    var view = { vert: false, k: 1, cx: 0, cy: 0, cw: 0, ch: 0, dpr: 1 }, bg = null, sprites = {}, shadowSprite = null;

    function layout() {
      var max = playBox.classList.contains("fx-max");
      var sw = stage.clientWidth, sh = stage.clientHeight, vert, w, h, r;
      if (!sw) return;
      if (max) {
        vert = sh > sw * 1.1;
        r = vert ? HX / HY : HY / HX;
        w = sw; h = w * r;
        if (h > sh) { h = sh; w = h / r; }
      } else {
        vert = window.innerWidth < 700 && window.innerHeight > window.innerWidth * 1.15;
        r = vert ? HX / HY : HY / HX;
        w = sw; h = w * r;
        var cap = vert ? window.innerHeight * 0.8 : Math.max(240, window.innerHeight - 170);
        if (h > cap) { h = cap; w = h / r; }
      }
      w = Math.max(120, Math.floor(w)); h = Math.max(60, Math.floor(h));
      var d = Math.min(window.devicePixelRatio || 1, 3);
      if (w === view.cw && h === view.ch && d === view.dpr && vert === view.vert && bg) return;
      view.cw = w; view.ch = h; view.dpr = d; view.vert = vert;
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";
      canvas.width = Math.round(w * d);
      canvas.height = Math.round(h * d);
      view.k = (vert ? canvas.height : canvas.width) / (2 * HX);
      view.cx = canvas.width / 2;
      view.cy = canvas.height / 2;
      form.classList.toggle("is-vert", vert);
      bg = paintTable();
      sprites = {};
      shadowSprite = null;
      draw();
    }

    function S(x, y) { return view.vert ? [view.cx - y * view.k, view.cy - x * view.k] : [view.cx + x * view.k, view.cy - y * view.k]; }
    function W(px, py) {
      var dx = px - view.cx, dy = py - view.cy;
      return view.vert ? [-dy / view.k, -dx / view.k] : [dx / view.k, -dy / view.k];
    }
    function toTable(g) {
      if (view.vert) g.setTransform(0, -view.k, -view.k, 0, view.cx, view.cy);
      else g.setTransform(view.k, 0, 0, -view.k, view.cx, view.cy);
    }
    function pointer(e) {
      var r = canvas.getBoundingClientRect();
      return W((e.clientX - r.left) * view.dpr, (e.clientY - r.top) * view.dpr);
    }

    function paintTable() {
      var c = document.createElement("canvas");
      c.width = canvas.width;
      c.height = canvas.height;
      var g = c.getContext("2d"), L = T.L, Wd = T.W, cw = T.cush, wd = T.wood, px = 1 / view.k;
      toTable(g);
      // Wooden frame.
      var wg = g.createLinearGradient(-HX, -HY, HX, HY);
      wg.addColorStop(0, "#5b2f17");
      wg.addColorStop(0.45, "#8a4a22");
      wg.addColorStop(0.55, "#7a3f1c");
      wg.addColorStop(1, "#4e2812");
      roundRect(g, -HX, -HY, 2 * HX, 2 * HY, wd * 0.7);
      g.fillStyle = wg;
      g.fill();
      // Grain.
      g.save();
      g.clip();
      g.globalAlpha = 0.09;
      g.strokeStyle = "#2a1408";
      for (var i = 0; i < 26; i++) {
        var yy = -HY + (i + 0.5) * (2 * HY / 26);
        g.lineWidth = (0.6 + (i % 3) * 0.5) * px;
        g.beginPath();
        g.moveTo(-HX, yy);
        g.bezierCurveTo(-HX / 3, yy + wd * 0.08 * ((i % 2) ? 1 : -1), HX / 3, yy - wd * 0.08, HX, yy);
        g.stroke();
      }
      g.restore();
      // Inner edge of the wood.
      g.lineWidth = 2 * px;
      g.strokeStyle = "rgba(0,0,0,0.45)";
      g.strokeRect(-L - cw - px, -Wd - cw - px, 2 * (L + cw + px), 2 * (Wd + cw + px));
      g.strokeStyle = "rgba(255,220,170,0.18)";
      roundRect(g, -HX + px * 1.5, -HY + px * 1.5, 2 * HX - px * 3, 2 * HY - px * 3, wd * 0.62);
      g.stroke();
      // Cushions (a darker cloth), then the bed of the table.
      g.fillStyle = shade(T.cloth, -0.28);
      g.fillRect(-L - cw, -Wd - cw, 2 * (L + cw), 2 * (Wd + cw));
      var cg = g.createRadialGradient(0, 0, Wd * 0.2, 0, 0, L * 1.15);
      cg.addColorStop(0, shade(T.cloth, 0.1));
      cg.addColorStop(1, shade(T.cloth, -0.12));
      g.fillStyle = cg;
      g.fillRect(-L, -Wd, 2 * L, 2 * Wd);
      // Pockets: the cloth runs into the throat, then the hole.
      T.pockets.forEach(function (p) {
        g.beginPath();
        g.moveTo(p.jaws[0][0], p.jaws[0][1]);
        g.lineTo(p.ends[0][0], p.ends[0][1]);
        if (p.back) g.lineTo(p.back[0], p.back[1]);
        g.lineTo(p.ends[1][0], p.ends[1][1]);
        g.lineTo(p.jaws[1][0], p.jaws[1][1]);
        g.closePath();
        g.fillStyle = shade(T.cloth, -0.18);
        g.fill();
      });
      T.pockets.forEach(function (p) {
        var hx = p.hole[0], hy = p.hole[1], hr = p.hole[2];
        g.beginPath();
        g.arc(hx, hy, hr * 1.16, 0, TAU);
        g.fillStyle = "#2b1a0e";
        g.fill();
        var hg = g.createRadialGradient(hx, hy, hr * 0.1, hx, hy, hr);
        hg.addColorStop(0, "#000");
        hg.addColorStop(0.75, "#050505");
        hg.addColorStop(1, "#1d1d1d");
        g.beginPath();
        g.arc(hx, hy, hr, 0, TAU);
        g.fillStyle = hg;
        g.fill();
      });
      // Redraw the cushion noses over the holes so the jaws stay crisp.
      g.save();
      g.beginPath();
      g.rect(-L - cw, -Wd - cw, 2 * (L + cw), 2 * (Wd + cw));
      g.clip();
      T.segs.forEach(function (s) {
        var qx = s.bx - s.ax, qy = s.by - s.ay, ql = Math.sqrt(qx * qx + qy * qy), nx = -qy / ql, ny = qx / ql;
        // The cushion's body lies on the side away from the table centre.
        var mx = (s.ax + s.bx) / 2, my = (s.ay + s.by) / 2;
        if (s.jaw) {
          var pk = nearestPocket(mx, my);
          if ((pk.mx - s.ax) * nx + (pk.my - s.ay) * ny > 0) { nx = -nx; ny = -ny; }
        } else if (mx * nx + my * ny < 0) { nx = -nx; ny = -ny; }
        if (s.jaw) {
          g.beginPath();
          g.moveTo(s.ax, s.ay);
          g.lineTo(s.bx, s.by);
          g.lineTo(s.bx + nx * cw * 0.9, s.by + ny * cw * 0.9);
          g.lineTo(s.ax + nx * cw * 0.9, s.ay + ny * cw * 0.9);
          g.closePath();
          g.fillStyle = shade(T.cloth, -0.28);
          g.fill();
        }
        g.beginPath();
        g.moveTo(s.ax, s.ay);
        g.lineTo(s.bx, s.by);
        g.lineWidth = 1.6 * px;
        g.strokeStyle = "rgba(255,255,255,0.16)";
        g.stroke();
        g.beginPath();
        g.moveTo(s.ax + nx * 2.2 * px, s.ay + ny * 2.2 * px);
        g.lineTo(s.bx + nx * 2.2 * px, s.by + ny * 2.2 * px);
        g.lineWidth = 2.4 * px;
        g.strokeStyle = "rgba(0,0,0,0.16)";
        g.stroke();
      });
      g.restore();
      // Markings.
      g.strokeStyle = "rgba(255,255,255,0.55)";
      g.fillStyle = "rgba(255,255,255,0.75)";
      g.lineWidth = 1.2 * px;
      if (T.kind === "snooker") {
        g.beginPath();
        g.moveTo(T.baulk, -Wd);
        g.lineTo(T.baulk, Wd);
        g.stroke();
        g.beginPath();
        g.arc(T.baulk, 0, T.dR, Math.PI / 2, Math.PI * 1.5);
        g.stroke();
        Object.keys(T.spots).forEach(function (k) {
          var sp = T.spots[k];
          g.beginPath();
          g.arc(sp[0], sp[1], 1.6 * px, 0, TAU);
          g.fill();
        });
      } else {
        if (T.pockets.length) {
          g.save();
          g.setLineDash([5 * px, 6 * px]);
          g.strokeStyle = "rgba(255,255,255,0.22)";
          g.beginPath();
          g.moveTo(T.headX, -Wd);
          g.lineTo(T.headX, Wd);
          g.stroke();
          g.restore();
        }
        [T.spots.foot, T.spots.head, T.spots.centre].forEach(function (sp) {
          g.beginPath();
          g.arc(sp[0], sp[1], 1.6 * px, 0, TAU);
          g.fill();
        });
      }
      // Diamonds on the rails.
      if (T.kind !== "snooker") {
        var dd = T.cush + T.wood * 0.48, ds = T.wood * 0.13;
        var put = function (x, y, alongX) {
          g.beginPath();
          if (alongX) { g.moveTo(x - ds, y); g.lineTo(x, y + ds * 0.55); g.lineTo(x + ds, y); g.lineTo(x, y - ds * 0.55); }
          else { g.moveTo(x, y - ds); g.lineTo(x + ds * 0.55, y); g.lineTo(x, y + ds); g.lineTo(x - ds * 0.55, y); }
          g.closePath();
          g.fillStyle = "#efe2c0";
          g.fill();
        };
        for (var k = 1; k < 8; k++) {
          if (k === 4 && T.pockets.length) continue;
          var xx = -L + k * L / 4;
          put(xx, Wd + dd, true);
          put(xx, -Wd - dd, true);
        }
        for (k = 1; k < 4; k++) {
          var yy2 = -Wd + k * Wd / 2;
          put(L + dd, yy2, false);
          put(-L - dd, yy2, false);
        }
      }
      return c;
    }

    function nearestPocket(x, y) {
      var best = null, bd = 1e9;
      T.pockets.forEach(function (p) { var d = (p.mx - x) * (p.mx - x) + (p.my - y) * (p.my - y); if (d < bd) { bd = d; best = p; } });
      return best;
    }

    function sprite(id) {
      if (sprites[id]) return sprites[id];
      var r = R * view.k, size = Math.ceil(r * 2 + 4), c = document.createElement("canvas");
      c.width = c.height = size;
      var g = c.getContext("2d"), m = size / 2, lk = rules.look(id);
      g.save();
      g.beginPath();
      g.arc(m, m, r, 0, TAU);
      g.clip();
      g.fillStyle = lk.stripe ? "#f6f3ea" : lk.c;
      g.fillRect(0, 0, size, size);
      if (lk.stripe) {
        g.fillStyle = lk.c;
        g.fillRect(0, m - r * 0.52, size, r * 1.04);
      }
      if (lk.dot) {
        g.beginPath();
        g.arc(m + r * 0.28, m - r * 0.2, r * 0.16, 0, TAU);
        g.fillStyle = lk.dot;
        g.fill();
      }
      if (lk.num && r >= 5) {
        g.beginPath();
        g.arc(m, m, r * 0.47, 0, TAU);
        g.fillStyle = "#faf8f0";
        g.fill();
        g.fillStyle = "#151515";
        g.font = "700 " + Math.round(r * (lk.num.length > 1 ? 0.5 : 0.58)) + "px system-ui, sans-serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(lk.num, m, m + r * 0.04);
      }
      var sh = g.createRadialGradient(m - r * 0.38, m - r * 0.42, r * 0.04, m, m, r * 1.02);
      sh.addColorStop(0, "rgba(255,255,255,0.75)");
      sh.addColorStop(0.18, "rgba(255,255,255,0.18)");
      sh.addColorStop(0.55, "rgba(0,0,0,0)");
      sh.addColorStop(1, "rgba(0,0,0,0.45)");
      g.fillStyle = sh;
      g.fillRect(0, 0, size, size);
      g.restore();
      g.beginPath();
      g.arc(m, m, r - 0.25, 0, TAU);
      g.lineWidth = Math.max(0.8, r * 0.05);
      g.strokeStyle = "rgba(0,0,0,0.3)";
      g.stroke();
      sprites[id] = c;
      return c;
    }

    function shadow() {
      if (shadowSprite) return shadowSprite;
      var r = R * view.k * 1.25, size = Math.ceil(r * 2 + 2), c = document.createElement("canvas");
      c.width = c.height = size;
      var g = c.getContext("2d"), m = size / 2, gr = g.createRadialGradient(m, m, r * 0.3, m, m, r);
      gr.addColorStop(0, "rgba(0,0,0,0.42)");
      gr.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, size, size);
      shadowSprite = c;
      return c;
    }

    /* --- Drawing ----------------------------------------------------------------------- */

    function currentBalls() {
      if (!st) return [];
      if (!play) return st.balls.filter(function (b) { return !b.down; }).map(function (b) { return { id: b.id, x: b.x, y: b.y, a: 1, s: 1 }; });
      var res = play.res, n = res.ids.length, f = play.sim * FPS, i0 = Math.min(res.nFrames - 1, Math.floor(f)), i1 = Math.min(res.nFrames - 1, i0 + 1), a = f - i0;
      if (i0 === i1) a = 0;
      var out = [], fr = res.frames;
      for (var i = 0; i < n; i++) {
        var id = res.ids[i], down = res.downAt[id], b0 = shotState.balls[i];
        if (b0.down) continue;
        var x = fr[(i0 * n + i) * 2] * (1 - a) + fr[(i1 * n + i) * 2] * a;
        var y = fr[(i0 * n + i) * 2 + 1] * (1 - a) + fr[(i1 * n + i) * 2 + 1] * a;
        if (down != null && play.sim >= down) {
          var age = (play.sim - down) / 0.22;
          if (age >= 1) continue;
          var pk = T.pockets[pocketOf(res, id)], fd = Math.round(down * FPS), fx = fr[(fd * n + i) * 2], fy = fr[(fd * n + i) * 2 + 1];
          x = fx + (pk.hole[0] - fx) * age;
          y = fy + (pk.hole[1] - fy) * age;
          out.push({ id: id, x: x, y: y, a: 1 - age * 0.8, s: 1 - age * 0.35 });
          continue;
        }
        out.push({ id: id, x: x, y: y, a: 1, s: 1 });
      }
      return out;
    }
    function pocketOf(res, id) {
      for (var i = 0; i < res.pocketed.length; i++) if (res.pocketed[i].id === id) return res.pocketed[i].pocket;
      return 0;
    }

    function cueBall() { return st ? byId(st.balls, rules.cueOf(st)) : null; }
    function seatType(s) { return cfg.types[s] === "cpu" || away[s] ? "cpu" : "human"; }
    function mine() { return !!(st && !st.over && phase === "aim" && seatType(st.turn) === "human"); }

    function draw() {
      if (!bg) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bg, 0, 0);
      if (!st) return;
      var cb = cueBall(), human = mine();
      if (st.hand && cb && (human || phase === "cpu") && !play) drawHandArea();
      var list = currentBalls(), sh = shadow(), r = R * view.k;
      list.forEach(function (b) {
        var p = S(b.x, b.y);
        ctx.globalAlpha = b.a * 0.9;
        ctx.drawImage(sh, p[0] - sh.width / 2 + r * 0.22, p[1] - sh.height / 2 + r * 0.3);
      });
      list.forEach(function (b) {
        var p = S(b.x, b.y), sp = sprite(b.id), sz = sp.width * b.s;
        ctx.globalAlpha = b.a;
        ctx.drawImage(sp, p[0] - sz / 2, p[1] - sz / 2, sz, sz);
      });
      ctx.globalAlpha = 1;
      if (!play && cb && !cb.down) {
        if (human) drawGuide(cb);
        if (st.hand && (human || phase === "cpu")) {
          var q = S(cb.x, cb.y);
          ctx.setLineDash([3 * view.dpr, 3 * view.dpr]);
          ctx.lineWidth = 1.5 * view.dpr;
          ctx.strokeStyle = drag && drag.mode === "place" ? "#ffe082" : "rgba(255,255,255,0.8)";
          ctx.beginPath();
          ctx.arc(q[0], q[1], r * 1.9, 0, TAU);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        if (human || phase === "cpu" || stick) drawStick(cb);
      }
    }

    function drawHandArea() {
      if (st.hand === "anywhere") return;
      toTable(ctx);
      ctx.fillStyle = "rgba(255,255,255,0.07)";
      if (st.hand === "kitchen") ctx.fillRect(-T.L, -T.W, T.L + T.headX, 2 * T.W);
      else if (st.hand === "d") {
        ctx.beginPath();
        ctx.moveTo(T.baulk, -T.dR);
        ctx.arc(T.baulk, 0, T.dR, -Math.PI / 2, -Math.PI * 1.5, true);
        ctx.closePath();
        ctx.fill();
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }

    function line(pts, color, width, dash) {
      ctx.beginPath();
      pts.forEach(function (p, i) { var q = S(p[0], p[1]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
      ctx.setLineDash(dash || []);
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    function drawGuide(cb) {
      var lv = LEVELS[cfg.level] || LEVELS[1], d = view.dpr, cueId = rules.cueOf(st);
      var r = ray(T, st.balls, cb.x, cb.y, aim.angle, { skip: [cueId], bounces: lv.guide[1] });
      var pts = r.pts.slice(), dir = [Math.cos(aim.angle), Math.sin(aim.angle)];
      pts[0] = [cb.x + dir[0] * R, cb.y + dir[1] * R];
      line(pts, "rgba(255,255,255,0.75)", 1.6 * d, [6 * d, 5 * d]);
      var end = r.pts[r.pts.length - 1];
      if (r.ball !== null) {
        var ob = byId(st.balls, r.ball), g = r.ghost, bad = rules.isOn && !rules.isOn(st, r.ball);
        var q = S(g[0], g[1]);
        ctx.beginPath();
        ctx.arc(q[0], q[1], R * view.k, 0, TAU);
        ctx.lineWidth = 1.5 * d;
        ctx.strokeStyle = bad ? "#ff7070" : "rgba(255,255,255,0.85)";
        ctx.stroke();
        var nx = ob.x - g[0], ny = ob.y - g[1], nl = Math.sqrt(nx * nx + ny * ny) || 1;
        nx /= nl; ny /= nl;
        // The ray's last leg may have come off a cushion.
        var a = r.pts[r.pts.length - 2], lx = g[0] - a[0], ly = g[1] - a[1], ll = Math.sqrt(lx * lx + ly * ly) || 1;
        lx /= ll; ly /= ll;
        var cos = Math.max(0, lx * nx + ly * ny), len = lv.guide[0];
        line([[ob.x, ob.y], [ob.x + nx * len * (0.3 + 0.7 * cos), ob.y + ny * len * (0.3 + 0.7 * cos)]], bad ? "#ff7070" : "rgba(255,255,255,0.9)", 1.8 * d);
        // Where the cue ball goes: the tangent line, bent by follow or draw.
        var tx = lx - cos * nx, ty = ly - cos * ny, k = 1.25 * aim.sy * (aim.power > 0 ? 1 : 1);
        var fx = (5 / 7) * tx + (2 / 7) * k * lx, fy = (5 / 7) * ty + (2 / 7) * k * ly, fl = Math.sqrt(fx * fx + fy * fy);
        if (fl > 0.02) line([[g[0], g[1]], [g[0] + fx / fl * len * Math.min(1, 0.3 + fl), g[1] + fy / fl * len * Math.min(1, 0.3 + fl)]], "rgba(140,210,255,0.9)", 1.6 * d, [4 * d, 3 * d]);
      } else if (r.pocket >= 0) {
        var e = S(end[0], end[1]);
        ctx.beginPath();
        ctx.arc(e[0], e[1], R * view.k * 0.9, 0, TAU);
        ctx.strokeStyle = "#ff7070";
        ctx.lineWidth = 1.5 * d;
        ctx.stroke();
      }
    }

    function drawStick(cb) {
      var pw = stick ? stick.pull : aim.power, ang = stick && stick.angle != null ? stick.angle : aim.angle;
      var dx = Math.cos(ang), dy = Math.sin(ang), gap = R + 0.008 + pw * 0.24, len = 1.45;
      var tip = S(cb.x - dx * gap, cb.y - dy * gap), butt = S(cb.x - dx * (gap + len), cb.y - dy * (gap + len));
      var vx = tip[0] - butt[0], vy = tip[1] - butt[1], vl = Math.sqrt(vx * vx + vy * vy) || 1, ux = vx / vl, uy = vy / vl;
      var wTip = Math.max(2.4 * view.dpr, R * view.k * 0.46), wButt = wTip * 2.3;
      function quad(t0, t1, fill) {
        var w0 = wButt + (wTip - wButt) * t0, w1 = wButt + (wTip - wButt) * t1;
        var x0 = butt[0] + vx * t0, y0 = butt[1] + vy * t0, x1 = butt[0] + vx * t1, y1 = butt[1] + vy * t1;
        ctx.beginPath();
        ctx.moveTo(x0 - uy * w0 / 2, y0 + ux * w0 / 2);
        ctx.lineTo(x1 - uy * w1 / 2, y1 + ux * w1 / 2);
        ctx.lineTo(x1 + uy * w1 / 2, y1 - ux * w1 / 2);
        ctx.lineTo(x0 + uy * w0 / 2, y0 - ux * w0 / 2);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
      }
      ctx.save();
      ctx.translate(3 * view.dpr, 5 * view.dpr);
      quad(0, 1, "rgba(0,0,0,0.28)");
      ctx.restore();
      var sg = ctx.createLinearGradient(butt[0] - uy * wButt, butt[1] + ux * wButt, butt[0] + uy * wButt, butt[1] - ux * wButt);
      sg.addColorStop(0, "#c08a4e");
      sg.addColorStop(0.5, "#f0d6a8");
      sg.addColorStop(1, "#b07a42");
      quad(0, 0.3, "#2b1a10");
      quad(0.04, 0.07, "#c9b37a");
      quad(0.3, 0.315, "#d8d8d8");
      quad(0.315, 0.985, sg);
      quad(0.965, 0.985, "#f4f1e6");
      quad(0.985, 1, "#3d6fb0");
    }

    /* --- The loop ------------------------------------------------------------------------ */

    var raf = 0, nudge = 0, lastT = 0;
    function wake() {
      if (raf) return;
      raf = requestAnimationFrame(loop);
      clearTimeout(nudge);
      nudge = setTimeout(function () {
        if (!raf) return;
        cancelAnimationFrame(raf);
        raf = 0;
        loop(performance.now());
      }, 250);
    }

    function loop(t) {
      raf = 0;
      clearTimeout(nudge);
      var dt = lastT ? Math.min(0.1, (t - lastT) / 1000) : 1 / 60, busy = false;
      lastT = t;
      if (play) {
        if (document.hidden) play.sim = play.res.time + 1;
        else play.sim += dt * play.speed;
        sounds();
        if (play.sim >= play.res.time + 0.25) finishShot();
        else busy = true;
      }
      if (tweens.length) { runTweens(t); busy = true; }
      if (charging) {
        aim.power = Math.min(1, aim.power + dt / 1.7);
        setPower(aim.power);
        busy = true;
      }
      draw();
      if (busy) wake();
      else lastT = 0;
    }

    function tween(ms, fn, done) {
      var my = gen;
      tweens.push({ t0: performance.now(), ms: calm ? Math.min(ms, 60) : ms, fn: fn, done: function () { if (my === gen && done) done(); } });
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
    function ease(p) { return 1 - Math.pow(1 - p, 3); }

    function sounds() {
      var evs = play.res.events, now = performance.now();
      while (play.ev < evs.length && evs[play.ev].t <= play.sim) {
        var e = evs[play.ev++];
        if (e.k === "b" && e.v > 0.1 && now - lastSound.b > 40) { lastSound.b = now; sfx("clack"); }
        else if (e.k === "c" && e.v > 0.4 && now - lastSound.c > 110) { lastSound.c = now; sfx("cushion"); }
        else if (e.k === "p") sfx("pocket");
      }
    }

    /* --- Controls: power bar and spin ------------------------------------------------------ */

    function setPower(p) {
      var v = Math.round(p * 100);
      powerFill.style.height = v + "%";
      powerEl.setAttribute("aria-valuenow", String(v));
      powerEl.setAttribute("aria-valuetext", v + "% power");
      powerEl.classList.toggle("is-on", p > 0);
    }
    function setSpin(x, y) {
      var l = Math.sqrt(x * x + y * y);
      if (l > 1) { x /= l; y /= l; }
      if (l < 0.12) x = y = 0;
      aim.sx = x;
      aim.sy = y;
      spinDot.style.left = 50 + x * 36 + "%";
      spinDot.style.top = 50 - y * 36 + "%";
      var words = (y > 0.25 ? "Top spin" : y < -0.25 ? "Back spin" : "") + (Math.abs(x) > 0.25 ? (y > 0.25 || y < -0.25 ? ", " : "") + (x > 0 ? "right side" : "left side") : "");
      spinEl.setAttribute("aria-valuetext", words ? words.charAt(0).toUpperCase() + words.slice(1) : "Centre, no spin");
      draw();
    }

    powerEl.addEventListener("pointerdown", function (e) {
      if (!mine() || e.button > 0) return;
      e.preventDefault();
      pdrag = { id: e.pointerId, y0: e.clientY, h: powerEl.clientHeight };
      try { powerEl.setPointerCapture(e.pointerId); } catch (err) { /* old browser */ }
      aim.power = 0;
      setPower(0);
    });
    powerEl.addEventListener("pointermove", function (e) {
      if (!pdrag || pdrag.id !== e.pointerId) return;
      aim.power = Math.max(0, Math.min(1, (e.clientY - pdrag.y0) / Math.max(60, pdrag.h * 0.85)));
      setPower(aim.power);
      draw();
    });
    function powerUp(e, cancel) {
      if (!pdrag || pdrag.id !== e.pointerId) return;
      pdrag = null;
      if (!cancel && mine() && aim.power > 0.02) shootNow();
      else { aim.power = 0; setPower(0); draw(); }
    }
    powerEl.addEventListener("pointerup", function (e) { powerUp(e, false); });
    powerEl.addEventListener("pointercancel", function (e) { powerUp(e, true); });
    powerEl.addEventListener("keydown", function (e) {
      if (!mine()) return;
      var step = e.shiftKey ? 0.01 : 0.05, used = true;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") aim.power = Math.min(1, aim.power + step);
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft") aim.power = Math.max(0, aim.power - step);
      else if (e.key === "Enter" || e.key === " ") { if (aim.power > 0.02) shootNow(); }
      else if (e.key === "Escape") aim.power = 0;
      else used = false;
      if (used) { e.preventDefault(); setPower(aim.power); draw(); }
    });

    var sdrag = null;
    function spinAt(e) {
      var r = spinEl.getBoundingClientRect();
      setSpin(((e.clientX - r.left) / r.width - 0.5) / 0.36, -((e.clientY - r.top) / r.height - 0.5) / 0.36);
    }
    spinEl.addEventListener("pointerdown", function (e) {
      if (e.button > 0) return;
      e.preventDefault();
      sdrag = e.pointerId;
      try { spinEl.setPointerCapture(e.pointerId); } catch (err) { /* old browser */ }
      spinAt(e);
    });
    spinEl.addEventListener("pointermove", function (e) { if (sdrag === e.pointerId) spinAt(e); });
    spinEl.addEventListener("pointerup", function () { sdrag = null; sfx("tap"); });
    spinEl.addEventListener("pointercancel", function () { sdrag = null; });
    spinEl.addEventListener("keydown", function (e) {
      var s = 0.1, used = true;
      if (e.key === "ArrowLeft") setSpin(aim.sx - s, aim.sy);
      else if (e.key === "ArrowRight") setSpin(aim.sx + s, aim.sy);
      else if (e.key === "ArrowUp") setSpin(aim.sx, aim.sy + s);
      else if (e.key === "ArrowDown") setSpin(aim.sx, aim.sy - s);
      else if (e.key === "Home" || e.key === "0" || e.key === "Escape") setSpin(0, 0);
      else used = false;
      if (used) e.preventDefault();
    });

    /* --- Aiming on the table ------------------------------------------------------------------ */

    function wrap(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }

    canvas.addEventListener("pointerdown", function (e) {
      if (e.button > 0) return;
      if (play) { play.speed = 4; return; }
      if (!mine()) return;
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      var p = pointer(e), cb = cueBall(), dx = p[0] - cb.x, dy = p[1] - cb.y, dist = Math.sqrt(dx * dx + dy * dy);
      var near = Math.max(2.4 * R, 24 * view.dpr / view.k);
      drag = { id: e.pointerId, start: p, moved: false, last: Math.atan2(dy, dx), mode: "aim", off: [cb.x - p[0], cb.y - p[1]] };
      if (st.hand && dist < near) drag.mode = "place";
      else if (dist < near * 0.9) { drag.mode = "pull"; aim.power = 0; }
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* old browser */ }
      draw();
    });

    canvas.addEventListener("pointermove", function (e) {
      if (!drag || drag.id !== e.pointerId || !mine()) return;
      var p = pointer(e), cb = cueBall();
      if (!drag.moved && Math.hypot(p[0] - drag.start[0], p[1] - drag.start[1]) * view.k > 5 * view.dpr) drag.moved = true;
      if (drag.mode === "place") {
        var nx = p[0] + drag.off[0], ny = p[1] + drag.off[1];
        if (canPlace(T, st.balls, cb.id, nx, ny, st.hand)) { cb.x = nx; cb.y = ny; }
        else {
          var f = nearestFree(T, st.balls, cb.id, nx, ny, st.hand);
          if (Math.hypot(f[0] - nx, f[1] - ny) < 4 * R) { cb.x = f[0]; cb.y = f[1]; }
        }
      } else if (drag.mode === "pull") {
        var bx = cb.x - p[0], by = cb.y - p[1], along = bx * Math.cos(aim.angle) + by * Math.sin(aim.angle);
        var full = Math.min(view.cw, view.ch) * view.dpr * 0.42 / view.k;
        aim.power = Math.max(0, Math.min(1, (along - R) / full));
        setPower(aim.power);
      } else if (drag.moved) {
        var a = Math.atan2(p[1] - cb.y, p[0] - cb.x);
        aim.angle = wrap(aim.angle + wrap(a - drag.last));
        drag.last = a;
      }
      draw();
    });

    function endDrag(e, cancel) {
      if (!drag || drag.id !== e.pointerId) return;
      var d = drag;
      drag = null;
      if (!mine()) return;
      if (d.mode === "pull") {
        if (!cancel && aim.power > 0.02) { shootNow(); return; }
        aim.power = 0;
        setPower(0);
      } else if (d.mode === "aim" && !d.moved && !cancel) {
        // A tap aims straight at the spot (or the ball) tapped.
        var cb = cueBall(), p = d.start, tgt = null;
        st.balls.forEach(function (b) { if (!b.down && b.id !== cb.id && Math.hypot(b.x - p[0], b.y - p[1]) < R * 1.6) tgt = b; });
        var tx = tgt ? tgt.x : p[0], ty = tgt ? tgt.y : p[1];
        aim.angle = Math.atan2(ty - cb.y, tx - cb.x);
        sfx("tap");
      } else if (d.mode === "place") sfx("place");
      draw();
    }
    canvas.addEventListener("pointerup", function (e) { endDrag(e, false); });
    canvas.addEventListener("pointercancel", function (e) { endDrag(e, true); });

    canvas.addEventListener("keydown", function (e) {
      if (!mine()) return;
      var k = e.key, fine = e.shiftKey, used = true, cb = cueBall();
      var step = fine ? 0.0015 : 0.015;
      if (/^Arrow/.test(k) && e.altKey && st.hand) {
        var m = fine ? 0.003 : 0.015, sx = k === "ArrowRight" ? 1 : k === "ArrowLeft" ? -1 : 0, sy = k === "ArrowDown" ? 1 : k === "ArrowUp" ? -1 : 0;
        var dx = view.vert ? -sy * m : sx * m, dy = view.vert ? -sx * m : -sy * m;
        if (canPlace(T, st.balls, cb.id, cb.x + dx, cb.y + dy, st.hand)) { cb.x += dx; cb.y += dy; }
      } else if (k === "ArrowRight" || k === "ArrowDown") aim.angle = wrap(aim.angle + step);
      else if (k === "ArrowLeft" || k === "ArrowUp") aim.angle = wrap(aim.angle - step);
      else if (k === " ") {
        if (!e.repeat && !charging) { charging = true; aim.power = 0; wake(); }
      } else if (k === "Enter") { if (aim.power > 0.02) shootNow(); }
      else if (k === "Escape") { charging = false; aim.power = 0; setPower(0); }
      else used = false;
      if (used) { e.preventDefault(); e.stopPropagation(); draw(); }
    });
    canvas.addEventListener("keyup", function (e) {
      if (e.key !== " " || !charging) return;
      e.preventDefault();
      charging = false;
      if (mine() && aim.power > 0.03) shootNow();
    });
    canvas.addEventListener("blur", function () { if (charging) { charging = false; aim.power = 0; setPower(0); draw(); } });

    /* --- Turns ------------------------------------------------------------------------------------ */

    function status(text, cls) {
      statusEl.textContent = text;
      statusEl.className = "g-bar__status g-status cue-status" + (cls ? " " + cls : "");
    }

    // What just happened (a foul, a pot, a choice of group): a short note over the
    // table that fades, so the bar keeps one line.
    var toastEl = document.createElement("p"), toastT = 0, hinted = false;
    toastEl.className = "cue-toast";
    toastEl.setAttribute("aria-live", "polite");
    toastEl.hidden = true;
    stage.appendChild(toastEl);
    function toast(text, ms) {
      clearTimeout(toastT);
      if (!text) { toastEl.hidden = true; return; }
      toastEl.textContent = text;
      toastEl.hidden = false;
      toastEl.classList.remove("is-in");
      void toastEl.offsetWidth;
      toastEl.classList.add("is-in");
      toastT = setTimeout(function () { toastEl.hidden = true; }, ms || Math.min(6000, 2200 + text.length * 40));
    }

    function miniBall(id) {
      var lk = rules.look(id), s = document.createElement("span");
      s.className = "cue-mini" + (lk.stripe ? " is-stripe" : "") + (lk.light ? " is-light" : "");
      s.style.setProperty("--c", lk.c);
      s.textContent = lk.num || "";
      s.setAttribute("aria-hidden", "true");
      return s;
    }

    function renderPlayers() {
      playersEl.textContent = "";
      if (!cfg) return;
      for (var seat = 0; seat < 2; seat++) {
        var info = st ? rules.players(st, seat, game) : { badge: "", balls: [] };
        var el = document.createElement("div");
        el.className = "g-player cue-player";
        el.appendChild(UI.avatar(cfg.types[seat], seat));
        var t = document.createElement("span");
        t.className = "g-player__text";
        var nm = document.createElement("strong");
        nm.textContent = names[seat];
        t.appendChild(nm);
        var badge = document.createElement("span");
        badge.className = "g-player__badge";
        badge.textContent = (away[seat] ? "Away · " : "") + info.badge + (game && game.race > 1 ? (info.badge ? " · " : "") + game.wins[seat] + " of " + game.race : "");
        t.appendChild(badge);
        el.appendChild(t);
        if (info.balls && info.balls.length) {
          var row = document.createElement("span");
          row.className = "cue-balls";
          info.balls.forEach(function (id) { row.appendChild(miniBall(id)); });
          row.setAttribute("aria-label", "Balls left: " + info.balls.join(", "));
          el.appendChild(row);
        }
        if (st && !st.over && st.turn === seat && phase !== "idle") el.classList.add("is-turn");
        if (st && st.over && st.over.winner === seat) el.classList.add("is-winner");
        playersEl.appendChild(el);
      }
      if (rules.extra) {
        var ex = $("cue-extra");
        if (ex) {
          var info2 = st ? rules.extra(st, names) : "";
          ex.textContent = typeof info2 === "string" ? info2 : info2.text;
          if (info2 && info2.balls) info2.balls.forEach(function (id) { ex.appendChild(miniBall(id)); });
        }
      }
      syncConcede();
    }

    function syncConcede() {
      if (!concedeBtn) return;
      concedeBtn.hidden = !(rules.canConcede && st && !st.over && phase === "aim" && seatType(st.turn) === "human" && rules.canConcede(st));
    }

    function defaultAim() {
      var cb = cueBall();
      if (!cb) return;
      var fixed = rules.aimAt && rules.aimAt(st), fb = fixed != null ? byId(st.balls, fixed) : null;
      if (fb) { aim.angle = Math.atan2(fb.y - cb.y, fb.x - cb.x); return; }
      var targets = rules.targets(st), p = pots(T, st.balls, cb.id, targets);
      if (p.length) { aim.angle = p[0].angle; return; }
      var near = null, nd = 1e9;
      targets.forEach(function (id) {
        var b = byId(st.balls, id);
        if (!b || b.down) return;
        var d = Math.hypot(b.x - cb.x, b.y - cb.y);
        if (d < nd) { nd = d; near = b; }
      });
      if (near) aim.angle = Math.atan2(near.y - cb.y, near.x - cb.x);
    }

    function beginTurn(prefix) {
      if (!st || st.over) return;
      var my = gen, type = seatType(st.turn);
      turnId++;
      aim.power = 0;
      charging = false;
      stick = null;
      setPower(0);
      var text = rules.short ? rules.short(st, names) : rules.status(st, names);
      if (prefix) toast(prefix);
      if (type === "cpu") {
        phase = "cpu";
        canvas.classList.remove("is-mine");
        if (cfg.types[st.turn] === "cpu" && rules.cpuConcede && rules.cpuConcede(st)) {
          renderPlayers();
          setTimeout(function () { if (my === gen) concede(); }, 700);
          return;
        }
        status(away[st.turn] ? "Bot plays for " + names[st.turn] : names[st.turn] + " is aiming…", "is-thinking");
        setTimeout(function () { if (my === gen) cpuThink(); }, 260);
        timerOn(true);
      } else {
        phase = "aim";
        canvas.classList.add("is-mine");
        defaultAim();
        setSpin(0, 0);
        status(text);
        // Once a visit: how to shoot, unless something else is being said.
        if (!hinted && !prefix) {
          hinted = true;
          toast((st.hand ? "Drag the cue ball to place it. " : "") + "Drag to aim, then pull Power down and let go.", 5000);
        }
        if (lastSeat !== st.turn) {
          UI.turn(canvas);
          if (!solo() && lastSeat >= 0) sfx("turn");
        }
      }
      lastSeat = st.turn;
      renderPlayers();
      if (type === "human") timerOn(false);
      draw();
    }

    /* --- Turn timer (js/sfx.js draws the ring and the Away bar) ------------------------------ */

    function solo() { return cfg.types.filter(function (t) { return t === "human"; }).length <= 1; }
    function timerOff() { if (window.Sfx && window.Sfx.timer) window.Sfx.timer.stop(); }
    function timerOn(cpu) {
      var X = window.Sfx && window.Sfx.timer;
      if (!X || !st || st.over) return;
      var my = turnId;
      if (cpu) {
        X.start({ seconds: TIMER, cpu: true, onTimeout: function () { if (my === turnId && phase === "cpu") forceShot(); } });
        return;
      }
      var el = playersEl.children[st.turn];
      if (el) {
        var av = el.querySelector(".gav");
        if (av && av.offsetWidth) el.style.setProperty("--fx-tw", av.offsetWidth + "px");
      }
      X.start({ seconds: TIMER, el: el, solo: solo(), onTimeout: function () { if (my === turnId && mine()) timeUp(); } });
    }

    // A person ran out of time: the computer takes an easy, gentle shot for them.
    function timeUp() {
      var seat = st.turn;
      outs[seat]++;
      drag = pdrag = null;
      charging = false;
      if (outs[seat] >= 3) goAway(seat);
      phase = "cpu";
      canvas.classList.remove("is-mine");
      renderPlayers();
      status("Time up: auto shot", "is-thinking");
      cpuThink(0);
    }

    function goAway(seat) {
      away[seat] = true;
      if (window.Sfx && window.Sfx.timer && window.Sfx.timer.away) {
        awayOff[seat] = window.Sfx.timer.away(playBox, names[seat], function () {
          away[seat] = false;
          outs[seat] = 0;
          awayOff[seat] = null;
          renderPlayers();
        });
      }
    }

    function clearAway() {
      awayOff.forEach(function (f) { if (f) f(); });
      away = [false, false];
      outs = [0, 0];
      awayOff = [null, null];
    }

    // The computer's safety limit: if its shot never came, play a soft one now.
    function forceShot() {
      tweens = [];
      var cb = cueBall();
      if (!cb) return;
      if (st.hand && !canPlace(T, st.balls, cb.id, cb.x, cb.y, st.hand)) {
        var f = nearestFree(T, st.balls, cb.id, cb.x, cb.y, st.hand);
        cb.x = f[0]; cb.y = f[1];
      }
      defaultAim();
      fire({ cue: cb.id, angle: aim.angle, power: 0.35, sx: 0, sy: 0 });
    }

    function cpuThink(level) {
      var my = gen, start = performance.now();
      var th = think(T, rules, st, level == null ? cfg.level : level, Math.random);
      (function slice() {
        if (my !== gen) return;
        var done = th.step(18);
        if (!done && performance.now() - start < 650) { setTimeout(slice, 0); return; }
        var plan = th.result(), wait = Math.max(0, 420 - (performance.now() - start));
        setTimeout(function () { if (my === gen) cpuAct(plan); }, wait);
      })();
    }

    function cpuAct(plan) {
      var cb = cueBall(), shot = plan.shot, myTurn = turnId;
      function aimIt() {
        var a0 = aim.angle, d = wrap(shot.angle - a0);
        setSpin(shot.sx || 0, shot.sy || 0);
        tween(Math.min(700, 250 + Math.abs(d) * 300), function (p) { aim.angle = a0 + d * ease(p); }, function () {
          stick = { pull: 0, angle: shot.angle };
          tween(450, function (p) { stick.pull = shot.power * ease(p); setPower(stick.pull); }, function () {
            setTimeout(function () { if (phase === "cpu" && myTurn === turnId) fire(shot); }, 160);
          });
        });
      }
      if (plan.place && cb) {
        var x0 = cb.x, y0 = cb.y, x1 = plan.place[0], y1 = plan.place[1];
        tween(380, function (p) { cb.x = x0 + (x1 - x0) * ease(p); cb.y = y0 + (y1 - y0) * ease(p); }, function () { sfx("place"); aimIt(); });
      } else aimIt();
    }

    function shootNow() {
      var cb = cueBall();
      if (st.hand && !canPlace(T, st.balls, cb.id, cb.x, cb.y, st.hand)) {
        sfx("error");
        toast("The cue ball cannot go there. Drag it to a clear spot" + (st.hand === "kitchen" ? " behind the line." : st.hand === "d" ? " inside the D." : "."));
        aim.power = 0;
        setPower(0);
        return;
      }
      outs[st.turn] = 0;
      fire({ cue: cb.id, angle: aim.angle, power: aim.power, sx: aim.sx, sy: aim.sy });
    }

    function fire(shot) {
      if (!st || st.over) return;
      timerOff();
      turnId++;
      phase = "roll";
      shots++;
      canvas.classList.remove("is-mine");
      UI.endTurn();
      shotState = st;
      var res = simulate(T, st.balls, shot, { record: true, events: true });
      var pull = stick ? stick.pull : shot.power;
      stick = { pull: pull, angle: shot.angle };
      renderPlayers();
      tween(90, function (p) { stick.pull = pull * (1 - p) - 0.02 * p; }, function () {
        sfx("strike");
        stick = null;
        setPower(0);
        play = { res: res, sim: 0, speed: 1.3, ev: 0, shot: shot };
        wake();
      });
    }

    function finishShot() {
      var p = play;
      play = null;
      var out = rules.apply(shotState, p.shot, p.res, names);
      st = out.state;
      shotState = null;
      if (out.foul) sfx("foul");
      var msg = out.msg.join(" ");
      if (st.over) { endRack(msg); return; }
      beginTurn(msg);
    }

    function concede() {
      if (!st || st.over || !rules.concede) return;
      var out = rules.concede(st, names);
      st = out.state;
      endRack(out.msg.join(" "));
    }

    function endRack(msg) {
      timerOff();
      phase = "over";
      stick = null;
      UI.endTurn();
      canvas.classList.remove("is-mine");
      var o = st.over, w = o.winner;
      game.wins[w]++;
      matchOver = game.wins[w] >= game.race;
      results.add({ name: names[w], type: cfg.types[w], seat: w }, null, rules.detail ? rules.detail(st, game) : game.wins.join("-"));
      renderPlayers();
      draw();
      var humans = cfg.types.filter(function (t) { return t === "human"; }).length;
      var kind = cfg.types[w] === "human" ? "win" : humans ? "lose" : "draw";
      if (matchOver && window.Sfx && window.Sfx.result) window.Sfx.result(kind, playBox);
      else sfx(kind === "lose" ? "roundlose" : "roundwin");
      var unit = rules.unit.toLowerCase();
      panelTitle.textContent = matchOver ? names[w] + " wins" + (game.race > 1 ? " the match" : "") + "!" : names[w] + " wins the " + unit + ".";
      panelText.textContent = o.text + (game.race > 1 ? " " + names[0] + " " + game.wins[0] + ", " + names[1] + " " + game.wins[1] + "." : "");
      panelBtn.textContent = matchOver ? "Play again" : "Next " + unit;
      panel.hidden = false;
      toast("");
      status(panelTitle.textContent);
      setTimeout(function () { panelBtn.focus({ preventScroll: true }); }, 60);
    }

    function startMatch() {
      gen++;
      timerOff();
      clearAway();
      tweens = [];
      play = null;
      stick = null;
      cfg = readCfg();
      names = UI.names(cfg.types);
      game = { race: rules.race ? rules.race(cfg.opt) : 1, wins: [0, 0], rack: 0, breaker: firstBreaker, opt: cfg.opt };
      firstBreaker = 1 - firstBreaker;
      matchOver = false;
      shots = 0;
      results.players(cfg.types.map(function (t, i) { return { name: names[i], type: t, seat: i }; }));
      startRack();
    }

    function startRack() {
      gen++;
      panel.hidden = true;
      game.rack++;
      st = rules.newRack(game, Math.random);
      lastSeat = -1;
      phase = "idle";
      sfx("start");
      layout();
      beginTurn();
    }

    function busy() { return !!(game && !matchOver && shots > 0); }

    // Exit: the computer, the shot, the timers and the sounds all stop.
    function stopAll() {
      gen++;
      turnId++;
      timerOff();
      clearAway();
      UI.endTurn();
      tweens = [];
      play = null;
      shotState = null;
      stick = null;
      charging = false;
      drag = pdrag = null;
      phase = "idle";
      panel.hidden = true;
      toast("");
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      clearTimeout(nudge);
      lastT = 0;
      aim.power = 0;
      setPower(0);
      canvas.classList.remove("is-mine");
    }

    // The setup is showing (the table is hidden): nothing runs until Start.
    function reset() {
      stopAll();
      st = null;
      game = null;
      matchOver = false;
      shots = 0;
      lastSeat = -1;
      playersEl.textContent = "";
    }

    newBtn.addEventListener("click", function () {
      var go = function () { syncSeats(); startMatch(); };
      if (window.Sfx && window.Sfx.askThen) window.Sfx.askThen(busy(), "Leave this game and start a new one?", go);
      else go();
    });
    panelBtn.addEventListener("click", function () {
      sfx("tap");
      if (matchOver) startMatch();
      else { game.breaker = 1 - game.breaker; startRack(); }
    });
    if (concedeBtn) concedeBtn.addEventListener("click", function () {
      if (!mine()) return;
      var go = function (ok) { if (ok && mine()) concede(); };
      if (window.Sfx && window.Sfx.ask) window.Sfx.ask("Concede this " + rules.unit.toLowerCase() + "?", "Concede").then(go);
      else go(true);
    });

    // The choices only show in the setup and apply from the next Start.
    ["cue-seat-0", "cue-seat-1", "cue-level", "cue-opt", "cue-mode"].forEach(function (name) {
      radios(name).forEach(function (r) { r.addEventListener("change", syncSeats); });
    });

    window.addEventListener("resize", layout);
    if (window.ResizeObserver) new ResizeObserver(function () { layout(); }).observe(stage);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && play) wake();
      // A hidden page pauses a person's clock; they get a fresh turn time back.
      if (document.hidden) { if (mine()) timerOff(); }
      else if (mine()) timerOn(false);
    });
    if (window.Sfx && window.Sfx.timer) window.Sfx.timer.picker($("cue-timer"), function () { if (mine()) timerOn(false); });

    syncSeats();
    layout();
    var stageCtl = window.GameStage ? window.GameStage.init(form, {
      start: function () { syncSeats(); startMatch(); },
      exit: stopAll,
      busy: busy,
      preview: reset
    }) : null;
    if (!stageCtl) startMatch();
    return { state: function () { return st; }, phase: function () { return phase; }, fire: fire, aim: aim, layout: layout, view: view };
  }

  api.App = App;
  window.Cue = api;
})();
