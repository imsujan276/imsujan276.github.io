/* Chess: against the computer at three levels, or two players on one device.

   The engine uses a 0x88 board: square = rank * 16 + file, so a1 = 0, h1 = 7,
   a8 = 112, and any square with (sq & 0x88) set is off the board. Pieces are
   1 to 6 (pawn, knight, bishop, rook, queen, king), plus 8 for black.
   A move is one number: from | to << 7 | promotion << 14 | flags << 17.
   The computer searches with alpha-beta (iterative deepening to a time limit,
   transposition table, move ordering, quiescence search) and scores positions
   by material and piece-square tables. */
(function () {
  "use strict";

  /* --- Engine ------------------------------------------------------------------ */

  var PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6, BLACK = 8;
  var F_EP = 1, F_CASTLE = 2, F_DOUBLE = 4;
  var N_OFF = [-33, -31, -18, -14, 14, 18, 31, 33];
  var B_OFF = [-17, -15, 15, 17];
  var R_OFF = [-16, -1, 1, 16];
  var K_OFF = [-17, -16, -15, -1, 1, 15, 16, 17];
  var START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  var FILES = "abcdefgh", LETTERS = " pnbrqk", SAN_LETTERS = " PNBRQK";

  // Hash keys from a fixed seed, two 32-bit halves per key.
  var seed = 0x2545f491;
  function rnd() { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; }
  var Z1 = new Int32Array(16 * 128), Z2 = new Int32Array(16 * 128);
  var ZC1 = new Int32Array(16), ZC2 = new Int32Array(16), ZE1 = new Int32Array(8), ZE2 = new Int32Array(8);
  var zi;
  for (zi = 0; zi < Z1.length; zi++) { Z1[zi] = rnd(); Z2[zi] = rnd(); }
  for (zi = 0; zi < 16; zi++) { ZC1[zi] = rnd(); ZC2[zi] = rnd(); }
  for (zi = 0; zi < 8; zi++) { ZE1[zi] = rnd(); ZE2[zi] = rnd(); }
  var ZS1 = rnd(), ZS2 = rnd();

  // Castling rights: 1 white short, 2 white long, 4 black short, 8 black long.
  // A move from or to one of these squares takes away the rights it touches.
  var CM = new Int32Array(128);
  for (zi = 0; zi < 128; zi++) CM[zi] = 15;
  CM[0] = 13; CM[4] = 12; CM[7] = 14; CM[112] = 7; CM[116] = 3; CM[119] = 11;

  function Position() {
    this.b = new Int8Array(128);
    this.side = 0; this.castle = 0; this.ep = -1; this.half = 0; this.full = 1;
    this.k = [0, 0]; this.h1 = 0; this.h2 = 0; this.n = 0;
    this.uM = []; this.uCap = []; this.uCastle = []; this.uEp = []; this.uHalf = []; this.uH1 = []; this.uH2 = [];
    this.keys1 = [0]; this.keys2 = [0];
  }

  function onBoard(s) { return !(s & 0x88); }
  function sqName(sq) { return FILES[sq & 7] + ((sq >> 4) + 1); }

  // An en passant square only counts when a pawn of the side to move could take on it.
  function epOk(b, e, side) {
    var pp = side | PAWN, a = side ? e + 15 : e - 17, c = side ? e + 17 : e - 15;
    return (onBoard(a) && b[a] === pp) || (onBoard(c) && b[c] === pp);
  }

  function rehash(p) {
    var h1 = 0, h2 = 0;
    for (var sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      if (p.b[sq]) { h1 ^= Z1[p.b[sq] * 128 + sq]; h2 ^= Z2[p.b[sq] * 128 + sq]; }
    }
    h1 ^= ZC1[p.castle]; h2 ^= ZC2[p.castle];
    if (p.ep >= 0) { h1 ^= ZE1[p.ep & 7]; h2 ^= ZE2[p.ep & 7]; }
    if (p.side) { h1 ^= ZS1; h2 ^= ZS2; }
    p.h1 = h1; p.h2 = h2;
    p.keys1[p.n] = h1; p.keys2[p.n] = h2;
  }

  function fromFen(fen) {
    var p = new Position(), parts = (fen || START).trim().split(/\s+/), rows = parts[0].split("/");
    for (var i = 0; i < 8; i++) {
      var rank = 7 - i, f = 0, row = rows[i] || "";
      for (var j = 0; j < row.length; j++) {
        var ch = row[j];
        if (ch >= "1" && ch <= "8") { f += +ch; continue; }
        var lower = ch.toLowerCase(), t = LETTERS.indexOf(lower), pc = t | (ch === lower ? BLACK : 0), sq = rank * 16 + f;
        p.b[sq] = pc;
        if (t === KING) p.k[pc >> 3] = sq;
        f++;
      }
    }
    p.side = parts[1] === "b" ? BLACK : 0;
    var c = parts[2] || "-";
    p.castle = (c.indexOf("K") >= 0 ? 1 : 0) | (c.indexOf("Q") >= 0 ? 2 : 0) | (c.indexOf("k") >= 0 ? 4 : 0) | (c.indexOf("q") >= 0 ? 8 : 0);
    if (parts[3] && parts[3] !== "-") {
      var e = (parts[3].charCodeAt(0) - 97) + (parts[3].charCodeAt(1) - 49) * 16;
      if (epOk(p.b, e, p.side)) p.ep = e;
    }
    p.half = +parts[4] || 0;
    p.full = +parts[5] || 1;
    rehash(p);
    return p;
  }

  function toFen(p) {
    var out = [];
    for (var r = 7; r >= 0; r--) {
      var row = "", empty = 0;
      for (var f = 0; f < 8; f++) {
        var pc = p.b[r * 16 + f];
        if (!pc) { empty++; continue; }
        if (empty) { row += empty; empty = 0; }
        var l = LETTERS[pc & 7];
        row += pc & BLACK ? l : l.toUpperCase();
      }
      out.push(row + (empty || ""));
    }
    var c = (p.castle & 1 ? "K" : "") + (p.castle & 2 ? "Q" : "") + (p.castle & 4 ? "k" : "") + (p.castle & 8 ? "q" : "");
    return out.join("/") + " " + (p.side ? "b" : "w") + " " + (c || "-") + " " + (p.ep >= 0 ? sqName(p.ep) : "-") + " " + p.half + " " + p.full;
  }

  // Is square sq attacked by side `by` (0 or 8)?
  function attacked(b, sq, by) {
    var s, i, d, pc;
    if (by) {
      s = sq + 15; if (onBoard(s) && b[s] === (BLACK | PAWN)) return true;
      s = sq + 17; if (onBoard(s) && b[s] === (BLACK | PAWN)) return true;
    } else {
      s = sq - 15; if (onBoard(s) && b[s] === PAWN) return true;
      s = sq - 17; if (onBoard(s) && b[s] === PAWN) return true;
    }
    var kn = by | KNIGHT, kg = by | KING, bi = by | BISHOP, ro = by | ROOK, qu = by | QUEEN;
    for (i = 0; i < 8; i++) {
      s = sq + N_OFF[i]; if (onBoard(s) && b[s] === kn) return true;
      s = sq + K_OFF[i]; if (onBoard(s) && b[s] === kg) return true;
    }
    for (i = 0; i < 4; i++) {
      d = B_OFF[i]; s = sq + d;
      while (onBoard(s)) { pc = b[s]; if (pc) { if (pc === bi || pc === qu) return true; break; } s += d; }
      d = R_OFF[i]; s = sq + d;
      while (onBoard(s)) { pc = b[s]; if (pc) { if (pc === ro || pc === qu) return true; break; } s += d; }
    }
    return false;
  }

  function inCheck(p) { return attacked(p.b, p.k[p.side >> 3], p.side ^ BLACK); }

  function addPromo(list, from, to, capsOnly) {
    var base = from | to << 7;
    list.push(base | QUEEN << 14);
    if (!capsOnly) list.push(base | KNIGHT << 14, base | ROOK << 14, base | BISHOP << 14);
  }

  // Moves that follow the way the pieces move, not yet checked for leaving the king
  // in check. capsOnly: captures and queen promotions only (for the quiet search).
  function genMoves(p, list, capsOnly) {
    var b = p.b, us = p.side, them = us ^ BLACK, sq, pc, t, to, i, d, x, offs;
    for (sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      pc = b[sq];
      if (!pc || (pc & BLACK) !== us) continue;
      t = pc & 7;
      if (t === PAWN) {
        var dir = us ? -16 : 16;
        to = sq + dir;
        var last = (to >> 4) === (us ? 0 : 7);
        if (!b[to]) {
          if (last) addPromo(list, sq, to, capsOnly);
          else if (!capsOnly) {
            list.push(sq | to << 7);
            if ((sq >> 4) === (us ? 6 : 1) && !b[to + dir]) list.push(sq | (to + dir) << 7 | F_DOUBLE << 17);
          }
        }
        for (i = -1; i <= 1; i += 2) {
          x = to + i;
          if (x & 0x88) continue;
          if (b[x] && (b[x] & BLACK) === them) { if (last) addPromo(list, sq, x, capsOnly); else list.push(sq | x << 7); }
          else if (x === p.ep) list.push(sq | x << 7 | F_EP << 17);
        }
      } else if (t === KNIGHT || t === KING) {
        offs = t === KNIGHT ? N_OFF : K_OFF;
        for (i = 0; i < 8; i++) {
          to = sq + offs[i];
          if (to & 0x88) continue;
          x = b[to];
          if (!x) { if (!capsOnly) list.push(sq | to << 7); }
          else if ((x & BLACK) === them) list.push(sq | to << 7);
        }
      } else {
        offs = t === BISHOP ? B_OFF : t === ROOK ? R_OFF : K_OFF;
        for (i = 0; i < offs.length; i++) {
          d = offs[i]; to = sq + d;
          while (!(to & 0x88)) {
            x = b[to];
            if (!x) { if (!capsOnly) list.push(sq | to << 7); }
            else { if ((x & BLACK) === them) list.push(sq | to << 7); break; }
            to += d;
          }
        }
      }
    }
    if (capsOnly) return;
    // Castling: the king may not be in check or pass over an attacked square.
    // Landing in check is caught later, like any other move.
    var c = p.castle, base = us ? 112 : 0, k = base + 4, r = us | ROOK;
    if (b[k] !== (us | KING)) return;
    if ((c & (us ? 4 : 1)) && !b[k + 1] && !b[k + 2] && b[k + 3] === r && !attacked(b, k, them) && !attacked(b, k + 1, them))
      list.push(k | (k + 2) << 7 | F_CASTLE << 17);
    if ((c & (us ? 8 : 2)) && !b[k - 1] && !b[k - 2] && !b[k - 3] && b[k - 4] === r && !attacked(b, k, them) && !attacked(b, k - 1, them))
      list.push(k | (k - 2) << 7 | F_CASTLE << 17);
  }

  function make(p, m) {
    var from = m & 127, to = m >> 7 & 127, promo = m >> 14 & 7, fl = m >> 17;
    var b = p.b, pc = b[from], us = p.side, cap = b[to], n = p.n, h1 = p.h1, h2 = p.h2, z;
    p.uM[n] = m; p.uCastle[n] = p.castle; p.uEp[n] = p.ep; p.uHalf[n] = p.half; p.uH1[n] = h1; p.uH2[n] = h2;
    if (p.ep >= 0) { h1 ^= ZE1[p.ep & 7]; h2 ^= ZE2[p.ep & 7]; }
    h1 ^= ZC1[p.castle]; h2 ^= ZC2[p.castle];
    z = pc * 128 + from; h1 ^= Z1[z]; h2 ^= Z2[z];
    b[from] = 0;
    if (cap) { z = cap * 128 + to; h1 ^= Z1[z]; h2 ^= Z2[z]; }
    if (fl & F_EP) {
      var cs = us ? to + 16 : to - 16;
      cap = b[cs]; b[cs] = 0;
      z = cap * 128 + cs; h1 ^= Z1[z]; h2 ^= Z2[z];
    }
    p.uCap[n] = cap;
    var np = promo ? (us | promo) : pc;
    b[to] = np;
    z = np * 128 + to; h1 ^= Z1[z]; h2 ^= Z2[z];
    if (fl & F_CASTLE) {
      var rf = to > from ? from + 3 : from - 4, rt = to > from ? from + 1 : from - 1, rk = us | ROOK;
      b[rt] = rk; b[rf] = 0;
      z = rk * 128 + rf; h1 ^= Z1[z]; h2 ^= Z2[z];
      z = rk * 128 + rt; h1 ^= Z1[z]; h2 ^= Z2[z];
    }
    if ((pc & 7) === KING) p.k[us >> 3] = to;
    p.castle &= CM[from] & CM[to];
    h1 ^= ZC1[p.castle]; h2 ^= ZC2[p.castle];
    p.ep = -1;
    if (fl & F_DOUBLE) {
      var e = (from + to) >> 1;
      if (epOk(b, e, us ^ BLACK)) { p.ep = e; h1 ^= ZE1[e & 7]; h2 ^= ZE2[e & 7]; }
    }
    p.half = (cap || (pc & 7) === PAWN) ? 0 : p.half + 1;
    if (us) p.full++;
    p.side = us ^ BLACK;
    h1 ^= ZS1; h2 ^= ZS2;
    p.h1 = h1; p.h2 = h2;
    p.n = n + 1;
    p.keys1[n + 1] = h1; p.keys2[n + 1] = h2;
  }

  function unmake(p) {
    var n = --p.n, m = p.uM[n], from = m & 127, to = m >> 7 & 127, promo = m >> 14 & 7, fl = m >> 17, b = p.b;
    p.side ^= BLACK;
    var us = p.side, pc = promo ? (us | PAWN) : b[to];
    b[from] = pc;
    if (fl & F_EP) { b[to] = 0; b[us ? to + 16 : to - 16] = p.uCap[n]; }
    else b[to] = p.uCap[n];
    if (fl & F_CASTLE) {
      var rf = to > from ? from + 3 : from - 4, rt = to > from ? from + 1 : from - 1;
      b[rf] = b[rt]; b[rt] = 0;
    }
    if ((pc & 7) === KING) p.k[us >> 3] = from;
    p.castle = p.uCastle[n]; p.ep = p.uEp[n]; p.half = p.uHalf[n]; p.h1 = p.uH1[n]; p.h2 = p.uH2[n];
    if (us) p.full--;
  }

  // Pass the turn (used by the search only). The move clock is set to 0 so a
  // repetition is never counted across a pass.
  function makeNull(p) {
    var n = p.n;
    p.uM[n] = 0; p.uCap[n] = 0; p.uCastle[n] = p.castle; p.uEp[n] = p.ep; p.uHalf[n] = p.half; p.uH1[n] = p.h1; p.uH2[n] = p.h2;
    if (p.ep >= 0) { p.h1 ^= ZE1[p.ep & 7]; p.h2 ^= ZE2[p.ep & 7]; }
    p.ep = -1; p.half = 0; p.side ^= BLACK; p.h1 ^= ZS1; p.h2 ^= ZS2;
    p.n = n + 1; p.keys1[n + 1] = p.h1; p.keys2[n + 1] = p.h2;
  }
  function unmakeNull(p) {
    var n = --p.n;
    p.side ^= BLACK; p.ep = p.uEp[n]; p.half = p.uHalf[n]; p.h1 = p.uH1[n]; p.h2 = p.uH2[n];
  }

  // Make the move if it does not leave the mover's own king in check.
  function tryMove(p, m) {
    make(p, m);
    if (attacked(p.b, p.k[(p.side ^ BLACK) >> 3], p.side)) { unmake(p); return false; }
    return true;
  }

  function legalMoves(p) {
    var list = [], out = [];
    genMoves(p, list, false);
    for (var i = 0; i < list.length; i++) if (tryMove(p, list[i])) { unmake(p); out.push(list[i]); }
    return out;
  }

  function perft(p, depth) {
    if (!depth) return 1;
    var list = [], n = 0;
    genMoves(p, list, false);
    for (var i = 0; i < list.length; i++) {
      if (!tryMove(p, list[i])) continue;
      n += depth === 1 ? 1 : perft(p, depth - 1);
      unmake(p);
    }
    return n;
  }

  // How many times the current position has stood with the same player to move,
  // the same castling rights and the same en passant chance.
  function repeats(p) {
    var count = 1, stop = Math.max(0, p.n - p.half);
    for (var i = p.n - 2; i >= stop; i -= 2) if (p.keys1[i] === p.h1 && p.keys2[i] === p.h2) count++;
    return count;
  }

  // Neither side can ever checkmate: kings alone, one bishop or knight, or only
  // bishops that all stand on squares of one colour.
  function insufficient(p) {
    var minors = 0, knights = 0, bishopColours = 0;
    for (var sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      var t = p.b[sq] & 7;
      if (!t || t === KING) continue;
      if (t === PAWN || t === ROOK || t === QUEEN) return false;
      minors++;
      if (t === KNIGHT) knights++;
      else bishopColours |= ((sq >> 4) + (sq & 7)) % 2 ? 2 : 1;
    }
    return minors <= 1 || (knights === 0 && bishopColours !== 3);
  }

  // The state of the game: null while it goes on.
  function status(p, legal) {
    legal = legal || legalMoves(p);
    if (!legal.length) return inCheck(p) ? { result: "checkmate", winner: p.side ^ BLACK } : { result: "stalemate", winner: null };
    if (insufficient(p)) return { result: "material", winner: null };
    if (p.half >= 100) return { result: "fifty", winner: null };
    if (repeats(p) >= 3) return { result: "repetition", winner: null };
    return null;
  }

  // Standard algebraic notation, such as Nf3, exd5, O-O, e8=Q+ or Qh7#.
  function san(p, m, legal) {
    legal = legal || legalMoves(p);
    var from = m & 127, to = m >> 7 & 127, promo = m >> 14 & 7, fl = m >> 17, pc = p.b[from], t = pc & 7, s;
    if (fl & F_CASTLE) s = to > from ? "O-O" : "O-O-O";
    else {
      var cap = p.b[to] || (fl & F_EP);
      if (t === PAWN) s = cap ? FILES[from & 7] + "x" : "";
      else {
        s = SAN_LETTERS[t];
        var fileClash = false, rankClash = false, clash = false;
        for (var i = 0; i < legal.length; i++) {
          var o = legal[i], of = o & 127;
          if (of === from || (o >> 7 & 127) !== to || p.b[of] !== pc) continue;
          clash = true;
          if ((of & 7) === (from & 7)) fileClash = true;
          if ((of >> 4) === (from >> 4)) rankClash = true;
        }
        if (clash) s += !fileClash ? FILES[from & 7] : !rankClash ? String((from >> 4) + 1) : sqName(from);
        if (cap) s += "x";
      }
      s += sqName(to);
      if (promo) s += "=" + SAN_LETTERS[promo];
    }
    make(p, m);
    if (inCheck(p)) s += legalMoves(p).length ? "+" : "#";
    unmake(p);
    return s;
  }

  // Coordinate notation (e2e4, e7e8q) for tests.
  function uci(m) { var pr = m >> 14 & 7; return sqName(m & 127) + sqName(m >> 7 & 127) + (pr ? LETTERS[pr] : ""); }
  function findMove(p, text) {
    var legal = legalMoves(p);
    for (var i = 0; i < legal.length; i++) if (uci(legal[i]) === text || san(p, legal[i], legal) === text) return legal[i];
    return 0;
  }

  /* --- Evaluation -------------------------------------------------------------- */

  var VAL = [0, 100, 320, 330, 500, 900, 0];
  var PHASE = [0, 0, 1, 1, 2, 4, 0];
  // Piece-square tables from White's side, a8 first.
  var TABLES = [null,
    [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
      0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
    [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30,
      -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
    [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10,
      -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
    [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
    [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
      0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
    [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
      -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20]
  ];
  var KING_END = [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30,
    -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50];
  var PAWN_END = [0, 0, 5, 12, 22, 40, 65, 0];   // extra for a pawn on each rank (from its own side) late in the game

  // PST[piece][sq], value included, for both colours on the 0x88 board.
  var PST = [], KEND = [[], []];
  (function () {
    for (var pc = 0; pc < 16; pc++) PST.push(new Int32Array(128));
    for (var sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      var r = sq >> 4, f = sq & 7, wi = (7 - r) * 8 + f, bi = r * 8 + f;
      for (var t = 1; t <= 6; t++) {
        PST[t][sq] = VAL[t] + TABLES[t][wi];
        PST[BLACK | t][sq] = VAL[t] + TABLES[t][bi];
      }
      KEND[0][sq] = KING_END[wi];
      KEND[1][sq] = KING_END[bi];
    }
  })();

  function centre(sq) { var r = sq >> 4, f = sq & 7; return Math.max(3 - r, r - 4) + Math.max(3 - f, f - 4); }

  // Score in centipawns for the side to move.
  function evaluate(p) {
    var b = p.b, mg = 0, phase = 0, pawnEnd = 0, bishops = [0, 0], material = [0, 0], pawns = [0, 0];
    for (var sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      var pc = b[sq];
      if (!pc) continue;
      var t = pc & 7, c = pc >> 3, sign = c ? -1 : 1;
      mg += sign * PST[pc][sq];
      phase += PHASE[t];
      if (t === PAWN) { pawnEnd += sign * PAWN_END[c ? 7 - (sq >> 4) : sq >> 4]; pawns[c]++; }
      else if (t !== KING) { material[c] += VAL[t]; if (t === BISHOP) bishops[c]++; }
    }
    if (phase > 24) phase = 24;
    var wk = p.k[0], bk = p.k[1];
    // Kings shelter early and come out late.
    var score = mg - PST[KING][wk] + PST[BLACK | KING][bk];
    score += ((PST[KING][wk] - PST[BLACK | KING][bk]) * phase + (KEND[0][wk] - KEND[1][bk] + pawnEnd) * (24 - phase)) / 24 | 0;
    if (bishops[0] >= 2) score += 30;
    if (bishops[1] >= 2) score -= 30;
    // With only a king left, drive it to the edge and bring the other king close.
    var dist = Math.abs((wk >> 4) - (bk >> 4)) + Math.abs((wk & 7) - (bk & 7));
    if (!material[1] && !pawns[1] && material[0] >= 500) score += 12 * centre(bk) + 4 * (14 - dist) + 200;
    if (!material[0] && !pawns[0] && material[1] >= 500) score -= 12 * centre(wk) + 4 * (14 - dist) + 200;
    return p.side ? -score : score;
  }

  /* --- Search ------------------------------------------------------------------ */

  var MATE = 30000, INF = 32000, MATE_NEAR = MATE - 500;
  var TT_SIZE = 1 << 18, TT_MASK = TT_SIZE - 1, EXACT = 1, LOWER = 2, UPPER = 3;
  var ttKey = new Int32Array(TT_SIZE), ttMove = new Int32Array(TT_SIZE), ttScore = new Int32Array(TT_SIZE);
  var ttDepth = new Int8Array(TT_SIZE), ttFlag = new Int8Array(TT_SIZE);
  var killers = new Int32Array(256), hist = new Int32Array(16 * 128);
  var nodes = 0, stopAt = 0, stopped = false;
  var now = typeof performance !== "undefined" && performance.now ? function () { return performance.now(); } : function () { return Date.now(); };

  function clearTT() { ttKey.fill(0); ttMove.fill(0); ttFlag.fill(0); ttDepth.fill(0); }

  // Order: best move from the table, then captures (best victim, cheapest attacker),
  // then killer moves and moves that worked before.
  function scoreMoves(p, list, ttm, ply) {
    var sc = [], b = p.b, k1 = killers[ply * 2], k2 = killers[ply * 2 + 1];
    for (var i = 0; i < list.length; i++) {
      var m = list[i], to = m >> 7 & 127, v = b[to], s;
      if (m === ttm) s = 10000000;
      else if (v || (m >> 17 & F_EP)) s = 1000000 + VAL[v & 7 || PAWN] * 10 - VAL[b[m & 127] & 7];
      else if (m >> 14 & 7) s = 900000 + (m >> 14 & 7);
      else if (m === k1) s = 800000;
      else if (m === k2) s = 700000;
      else s = hist[b[m & 127] * 128 + to];
      sc.push(s);
    }
    return sc;
  }

  function pickNext(list, sc, i) {
    var best = i;
    for (var j = i + 1; j < list.length; j++) if (sc[j] > sc[best]) best = j;
    if (best !== i) {
      var t = list[i]; list[i] = list[best]; list[best] = t;
      t = sc[i]; sc[i] = sc[best]; sc[best] = t;
    }
  }

  function tick() {
    if ((++nodes & 1023) === 0 && now() > stopAt) stopped = true;
    return stopped;
  }

  function quiesce(p, alpha, beta, ply) {
    if (tick()) return 0;
    var best = evaluate(p);
    if (best >= beta || ply > 90) return best;
    if (best > alpha) alpha = best;
    var list = [];
    genMoves(p, list, true);
    var sc = scoreMoves(p, list, 0, ply);
    for (var i = 0; i < list.length; i++) {
      pickNext(list, sc, i);
      if (!tryMove(p, list[i])) continue;
      var v = -quiesce(p, -beta, -alpha, ply + 1);
      unmake(p);
      if (stopped) return 0;
      if (v > best) {
        best = v;
        if (v > alpha) { alpha = v; if (v >= beta) break; }
      }
    }
    return best;
  }

  function hasPieces(p, side) {
    for (var sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      var pc = p.b[sq];
      if (pc && (pc & BLACK) === side && (pc & 7) !== PAWN && (pc & 7) !== KING) return true;
    }
    return false;
  }

  function isDraw(p) {
    if (p.half >= 100 || insufficient(p)) return true;
    var stop = Math.max(0, p.n - p.half);
    for (var i = p.n - 4; i >= stop; i -= 2) if (p.keys1[i] === p.h1 && p.keys2[i] === p.h2) return true;
    return false;
  }

  function alphaBeta(p, depth, alpha, beta, ply, allowNull) {
    if (tick()) return 0;
    if (ply && isDraw(p)) return 0;
    var us = p.side, check = inCheck(p);
    if (check && ply < 60) depth++;
    if (depth <= 0) return quiesce(p, alpha, beta, ply);
    if (ply >= 100) return evaluate(p);

    var idx = p.h1 & TT_MASK, ttm = 0;
    if (ttFlag[idx] && ttKey[idx] === p.h2) {
      ttm = ttMove[idx];
      if (ply && ttDepth[idx] >= depth) {
        var ts = ttScore[idx], fl = ttFlag[idx];
        if (ts > MATE_NEAR) ts -= ply; else if (ts < -MATE_NEAR) ts += ply;
        if (fl === EXACT || (fl === LOWER && ts >= beta) || (fl === UPPER && ts <= alpha)) return ts;
      }
    }

    // Null move: if passing still leaves us at or above beta, this line is good enough.
    if (allowNull && !check && ply && depth >= 3 && beta < MATE_NEAR && beta - alpha === 1 && hasPieces(p, us) && evaluate(p) >= beta) {
      makeNull(p);
      var nv = -alphaBeta(p, depth - 3, -beta, -beta + 1, ply + 1, false);
      unmakeNull(p);
      if (stopped) return 0;
      if (nv >= beta) return nv >= MATE_NEAR ? beta : nv;
    }

    var list = [];
    genMoves(p, list, false);
    var sc = scoreMoves(p, list, ttm, ply);
    var best = -INF, bestMove = 0, legal = 0, alpha0 = alpha;
    for (var i = 0; i < list.length; i++) {
      pickNext(list, sc, i);
      var m = list[i];
      var quiet = !p.b[m >> 7 & 127] && !(m >> 14 & 7) && !(m >> 17 & F_EP);
      if (!tryMove(p, m)) continue;
      legal++;
      var v;
      if (legal === 1) v = -alphaBeta(p, depth - 1, -beta, -alpha, ply + 1, true);
      else {
        var r = 0;
        if (depth >= 3 && legal > 3 && quiet && !check && !inCheck(p)) r = legal > 10 ? 2 : 1;
        v = -alphaBeta(p, depth - 1 - r, -alpha - 1, -alpha, ply + 1, true);
        if (v > alpha && !stopped && (r || v < beta)) v = -alphaBeta(p, depth - 1, -beta, -alpha, ply + 1, true);
      }
      unmake(p);
      if (stopped) return 0;
      if (v > best) {
        best = v; bestMove = m;
        if (v > alpha) {
          alpha = v;
          if (v >= beta) {
            if (quiet) {
              if (killers[ply * 2] !== m) { killers[ply * 2 + 1] = killers[ply * 2]; killers[ply * 2] = m; }
              hist[p.b[m & 127] * 128 + (m >> 7 & 127)] += depth * depth;
            }
            break;
          }
        }
      }
    }
    if (!legal) return check ? -MATE + ply : 0;

    var store = best > MATE_NEAR ? best + ply : best < -MATE_NEAR ? best - ply : best;
    ttKey[idx] = p.h2; ttMove[idx] = bestMove; ttScore[idx] = store; ttDepth[idx] = depth;
    ttFlag[idx] = best >= beta ? LOWER : best > alpha0 ? EXACT : UPPER;
    return best;
  }

  /* Pick a move for the side to move.
     opts.time: milliseconds to think; opts.depth: deepest search;
     opts.margin: any move within this many centipawns of the best may be played
     (a weaker, less predictable computer); opts.random: chance of a random move. */
  function think(p, opts) {
    opts = opts || {};
    var moves = legalMoves(p), time = opts.time || 800, maxDepth = opts.depth || 64, margin = opts.margin || 0;
    var rand = opts.rng || Math.random;
    if (!moves.length) return 0;
    if (moves.length === 1) return moves[0];
    if (opts.random && rand() < opts.random) return moves[Math.floor(rand() * moves.length)];
    var start = now();
    nodes = 0; stopped = false; stopAt = start + time;
    killers.fill(0);
    for (var h = 0; h < hist.length; h++) hist[h] >>= 2;

    var sc = scoreMoves(p, moves, 0, 0), order = [], i;
    for (i = 0; i < moves.length; i++) order.push({ m: moves[i], v: sc[i] });
    order.sort(function (a, b) { return b.v - a.v; });
    var done = null, depthDone = 0;

    for (var depth = 1; depth <= maxDepth; depth++) {
      var results = [], top = -INF;
      for (i = 0; i < order.length; i++) {
        var m = order[i].m;
        make(p, m);
        var floor = top === -INF ? -INF : top - margin;
        var v = -alphaBeta(p, depth - 1, -INF, -floor, 1, true);
        unmake(p);
        if (stopped) break;
        results.push({ m: m, v: v });
        if (v > top) top = v;
      }
      // A pass cut short still counts: the old best move was searched first.
      if (results.length) {
        done = { list: results, top: top };
        if (!stopped) depthDone = depth;
      }
      if (stopped) break;
      // Best first for the next, deeper pass.
      results.sort(function (a, b) { return b.v - a.v; });
      order = results;
      if (top > MATE_NEAR || top < -MATE_NEAR) break;
      if (now() - start > time * 0.45) break;
    }
    if (!done) return order[0].m;
    var pick = null, pickV = -Infinity;
    for (i = 0; i < done.list.length; i++) {
      var r = done.list[i];
      if (r.v !== done.top && (r.v <= done.top - margin || done.top > MATE_NEAR)) continue;
      var w = r.v + rand() * margin;
      if (w > pickV) { pickV = w; pick = r.m; }
    }
    think.last = { nodes: nodes, depth: depthDone, score: done.top, ms: Math.round(now() - start) };
    return pick || done.list[0].m;
  }

  var api = {
    START: START, fromFen: fromFen, toFen: toFen, legalMoves: legalMoves, make: make, unmake: unmake,
    perft: perft, inCheck: inCheck, status: status, san: san, uci: uci, findMove: findMove,
    think: think, evaluate: evaluate, clearTT: clearTT, insufficient: insufficient, repeats: repeats
  };
  if (typeof module !== "undefined") { module.exports = api; return; }

  /* --- Page -------------------------------------------------------------------- */

  var $ = function (id) { return document.getElementById(id); };
  var boardEl = $("ch-board");
  if (!boardEl) return;

  var PIECE_NAMES = ["", "pawn", "knight", "bishop", "rook", "queen", "king"];
  var COLOURS = ["White", "Black"];
  var LEVEL_NAMES = ["Easy", "Medium", "Hard"];
  var LEVELS = [
    { depth: 1, time: 250, margin: 260, random: 0.12 },
    { depth: 3, time: 500, margin: 45 },
    { depth: 64, time: 750, margin: 6 }
  ];
  var DRAWS = {
    stalemate: "Stalemate. The game is a draw.",
    material: "Draw. Neither side has enough pieces left to checkmate.",
    fifty: "Draw by the 50-move rule.",
    repetition: "Draw by threefold repetition.",
    agreed: "Draw agreed.",
    flagdraw: "Time is up, but the other side cannot checkmate. The game is a draw."
  };
  var DRAW_SHORT = { stalemate: "stalemate", material: "not enough pieces", fifty: "50-move rule", repetition: "threefold repetition", agreed: "agreed", flagdraw: "time up, not enough pieces to mate" };
  // How a game was won, for the status line and the results list.
  var WON = { checkmate: "by checkmate", resign: "by resignation", timeout: "on time", abandon: "after the other player left" };
  var CLOCK_KEY = "chess-clock", CLOCK_DEFAULT = { cpu: 0, two: 300, online: 300 };
  var COMPUTER_LIMIT = 10000;   // the computer always moves within this time

  // Pieces drawn on a 45 by 45 grid. "b" parts are filled, "d" parts are detail lines.
  var SHAPES = {
    1: '<path class="b" d="M22.5 9a4.5 4.5 0 0 0-3.6 7.2A6.5 6.5 0 0 0 16 21.5c0 2 .9 3.8 2.4 5C15 28 11.5 32 11.5 38.5h22C33.5 32 30 28 26.6 26.5c1.5-1.2 2.4-3 2.4-5a6.5 6.5 0 0 0-2.9-5.3A4.5 4.5 0 0 0 22.5 9z"/>',
    2: '<path class="b" d="M13 38.5h21c.3-7.5-.6-13.5-2.5-18-1.6-3.8-3.9-7-7.5-9l.4-3.4-3.2 2.2-2.4-2.8-.6 4C14.5 13.6 12 17 10.4 20.6c-.9 2-1.6 3.6-1.4 5 .2 1.4 1.6 2.4 3 2 1.3-.4 2.2-1.6 3.6-2.4 1.6-.9 3.4-1 5-2.2-.5 3.6-2.8 5.8-5 8.2-1.6 1.8-2.6 4.2-2.6 7.3z"/>' +
      '<path class="d" d="M15.2 16.8h.1M30 25.5c.6 3 .7 6.5.5 10"/>',
    3: '<path class="b" d="M9.5 38.5h26c0-2.4-1.6-3.6-3.6-3.6H13.1c-2 0-3.6 1.2-3.6 3.6zM15 34.9h15l-.9-3H15.9zM15.9 31.9h13.2c2.2-2.4 3.4-5.4 3.4-8.6 0-4.6-4-8.4-10-12-6 3.6-10 7.4-10 12 0 3.2 1.2 6.2 3.4 8.6zM22.5 6a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 1 1 0-5.2z"/>' +
      '<path class="d" d="M26 17.5l-5 6M18.5 28h8"/>',
    4: '<path class="b" d="M10 38.5h25v-3.8H10zM12.5 34.7h20l-2.5-3.2H15zM15 31.5h15V18.3H15zM15 18.3h15l3-3.3H12zM12 15V9.5h4.2v2.8h4.2V9.5h4.2v2.8h4.2V9.5H33V15z"/>' +
      '<path class="d" d="M15 31.5h15M15 18.3h15"/>',
    5: '<path class="b" d="M11 31.5l-3.2-15 6.2 8.6.8-12 4.8 11.4 2.9-13 2.9 13 4.8-11.4.8 12 6.2-8.6-3.2 15zM11 31.5c.4 1.4 1.6 2 1.6 3.3-.9.9-1.6 1.9-1.6 3.7h23c0-1.8-.7-2.8-1.6-3.7 0-1.3 1.2-1.9 1.6-3.3z"/>' +
      '<path class="b" d="M7.8 13.3a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 1 1 0-4.2zM15 8.3a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 1 1 0-4.2zM22.5 5.4a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 1 1 0-4.2zM30 8.3a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 1 1 0-4.2zM37.2 13.3a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 1 1 0-4.2z"/>' +
      '<path class="d" d="M12.6 34.8h19.8"/>',
    6: '<path class="b" d="M11.5 38.5h22l-1.4-4.2c2.6-3.2 5.4-7 5.4-11.2 0-4.3-3.2-7-6.8-7-3.6 0-6.4 2.4-8.2 5.6-1.8-3.2-4.6-5.6-8.2-5.6-3.6 0-6.8 2.7-6.8 7 0 4.2 2.8 8 5.4 11.2z"/>' +
      '<path class="b" d="M22.5 22.6c-1.6-2-3-4-3-5.8a3 3 0 0 1 6 0c0 1.8-1.4 3.8-3 5.8zM21 4.5h3v3h3v3h-3v3.2h-3v-3.2h-3v-3h3z"/>' +
      '<path class="d" d="M12.9 34.3h19.2M22.5 22.6v8.4"/>'
  };

  function pieceSvg(pc) {
    if (!pc) return "";
    return '<svg class="chess-pc chess-pc--' + (pc & BLACK ? "b" : "w") + '" viewBox="0 0 45 45" aria-hidden="true" focusable="false">' + SHAPES[pc & 7] + "</svg>";
  }

  var statusEl = $("ch-status"), movesEl = $("ch-moves"), resultsEl = $("ch-results"), scoreEl = $("ch-score");
  var promoEl = $("ch-promo"), promoRow = $("ch-promo-row"), ranksEl = $("ch-ranks"), filesEl = $("ch-files");
  var undoBtn = $("ch-undo"), newBtn = $("ch-new"), wrapEl = boardEl.parentNode, noteEl = $("ch-note");
  var askEl = $("ch-ask"), confirmEl = $("ch-confirm");

  var pos, legal = [], sans = [], over = null, selected = -1, selectedByDown = false, thinking = false;
  var flipped = false, mode = "cpu", p1Colour = 0, timer = 0, token = 0, recorded = false, pendingPromo = null;
  var results = [], drag = null, draggedAt = 0, turning = false, chosen = "cpu";
  var applied = { mode: "cpu", colour: "w", clock: 0 };
  var watchdog = 0;

  // Online: the room, my colour, which seat plays White, and the game's number in this room.
  var online = null, lobbyUi = null, picker = null, mySide = 0, whiteSeat = 0, gameNo = 0, known = true;
  var oppAway = 0, oppLeft = false, awayTimer = 0, drawOffered = false;
  var lobbyColour = "r", lobbyClock = null;
  var stage = null, roomCode = "";   // the setup / game screens (js/game-stage.js)

  // Clock: milliseconds left for White and Black, the side whose clock runs (0, 1 or -1)
  // and when it started.
  var clockSecs = 0, clockLeft = [0, 0], clockRun = -1, clockSince = 0, clockTimer = 0, tickSec = 0;

  var squares = [];
  for (var i = 0; i < 64; i++) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chess-sq";
    boardEl.appendChild(btn);
    squares.push(btn);
  }

  // The setup's choices are radio buttons: read, set and watch them by name.
  function radios(name) { return Array.prototype.slice.call(document.querySelectorAll('input[name="' + name + '"]')); }
  function pick(name) { var r = radios(name).filter(function (x) { return x.checked; })[0]; return r ? r.value : ""; }
  function setPick(name, v) { radios(name).forEach(function (x) { x.checked = x.value === String(v); }); }
  function onPick(name, fn) { radios(name).forEach(function (x) { x.addEventListener("change", fn); }); }
  var CLOCK_OPTIONS = '<option value="0">No clock</option><option value="180">3 minutes each</option>' +
    '<option value="300">5 minutes each</option><option value="600">10 minutes each</option>';

  function level() { return +pick("ch-level"); }
  function flipEach() { return pick("ch-flip-each") === "1"; }
  function seatOf(c) { return c ? 1 - whiteSeat : whiteSeat; }
  function player(c) {
    if (mode === "online") return "Player " + (seatOf(c) + 1);
    return mode === "cpu" ? (c === p1Colour ? "Player 1" : "Bot 1") : (c === p1Colour ? "Player 1" : "Player 2");
  }
  function label(c) { return player(c) + " (" + COLOURS[c >> 3] + ")"; }
  function cpuTurn() { return mode === "cpu" && !over && pos.side !== p1Colour; }
  function myTurnOnline() { return mode !== "online" || (online && online.connected && pos.side === mySide); }
  function canPlay() { return !over && !thinking && !turning && !cpuTurn() && !pendingPromo && myTurnOnline(); }
  // A person (not the computer, not the other device) moves for this colour here.
  function personHere(c) { return mode === "two" || (mode === "cpu" && c === p1Colour) || (mode === "online" && c === mySide); }

  // Visual index (0 = top left) to board square.
  function sqAt(i) {
    var row = i >> 3, col = i & 7;
    return flipped ? row * 16 + (7 - col) : (7 - row) * 16 + col;
  }

  function targetsFrom(sq) { return legal.filter(function (m) { return (m & 127) === sq; }); }
  function movesBetween(from, to) { return legal.filter(function (m) { return (m & 127) === from && (m >> 7 & 127) === to; }); }

  /* --- Clock ------------------------------------------------------------------------ */

  function clockPref(m) {
    try {
      var s = JSON.parse(localStorage.getItem(CLOCK_KEY) || "{}");
      if (s && s[m] !== undefined && [0, 180, 300, 600].indexOf(+s[m]) >= 0) return +s[m];
    } catch (e) { /* not saved */ }
    return CLOCK_DEFAULT[m] || 0;
  }
  function saveClockPref(m, v) {
    try {
      var s = JSON.parse(localStorage.getItem(CLOCK_KEY) || "{}") || {};
      s[m] = +v;
      localStorage.setItem(CLOCK_KEY, JSON.stringify(s));
    } catch (e) { /* private mode */ }
  }

  function clockLeftOf(ci) { return ci === clockRun ? Math.max(0, clockLeft[ci] - (now() - clockSince)) : clockLeft[ci]; }
  function clockSnapshot() { return [Math.round(clockLeftOf(0)), Math.round(clockLeftOf(1))]; }

  function clockReset(secs) {
    clockSecs = secs || 0;
    clockLeft = [clockSecs * 1000, clockSecs * 1000];
    clockRun = -1;
    tickSec = 0;
    stopTicker();
  }

  // The clock starts with the first move. After a move the mover's clock stops and the other one runs.
  function clockMoved(mover) {
    if (!clockSecs || over) return;
    var ci = mover >> 3;
    if (clockRun === ci) clockLeft[ci] = clockLeftOf(ci);
    clockRun = ci ^ 1;
    clockSince = now();
    tickSec = 0;
    if (!clockTimer) clockTimer = setInterval(clockTick, 100);
  }

  function clockStop() {
    if (clockRun >= 0) clockLeft[clockRun] = clockLeftOf(clockRun);
    clockRun = -1;
    stopTicker();
  }
  function stopTicker() { clearInterval(clockTimer); clockTimer = 0; }

  // Online, the host's clock counts: the other device shows the host's numbers.
  function applyClock(c, run) {
    if (!Array.isArray(c) || c.length !== 2) return;
    clockLeft = [Math.max(0, +c[0] || 0), Math.max(0, +c[1] || 0)];
    if (run !== undefined) clockRun = over ? -1 : run;
    clockSince = now();
    if (clockRun >= 0 && !clockTimer) clockTimer = setInterval(clockTick, 100);
    renderClocks();
  }

  function clockTick() {
    if (clockRun < 0 || over) { stopTicker(); renderClocks(); return; }
    var ms = clockLeftOf(clockRun);
    if (ms > 0 && ms <= 10000) {
      var sec = Math.ceil(ms / 1000);
      if (sec !== tickSec) { tickSec = sec; if (personHere(clockRun << 3)) sfx("hurry"); }
    }
    if (ms <= 0 && (mode !== "online" || (online && online.isHost))) flag(clockRun << 3);
    renderClocks();
  }

  // Can this side still checkmate with what it has? (King alone or king and one
  // bishop or knight cannot.)
  function canMate(side) {
    var minors = 0;
    for (var sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      var pc = pos.b[sq];
      if (!pc || (pc & BLACK) !== side) continue;
      var t = pc & 7;
      if (t === PAWN || t === ROOK || t === QUEEN) return true;
      if (t === KNIGHT || t === BISHOP) minors++;
    }
    return minors >= 2;
  }

  // Time is up for `side`: a loss, or a draw when the other side cannot checkmate.
  function flag(side) {
    if (over) return;
    clockLeft[side >> 3] = 0;
    var winner = side ^ BLACK;
    if (canMate(winner)) endGame("timeout", winner); else endGame("flagdraw", null);
    if (mode === "online" && online) online.send({ type: "over", g: gameNo, result: over.result, winner: over.winner, clock: clockSnapshot() });
  }

  function fmtClock(ms) {
    if (ms < 10000) return (Math.floor(ms / 100) / 10).toFixed(1);
    var s = Math.floor(ms / 1000);
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  }

  /* --- Drawing ------------------------------------------------------------------------ */

  function render() {
    var last = pos.n ? pos.uM[pos.n - 1] : 0, lf = last ? last & 127 : -1, lt = last ? last >> 7 & 127 : -1;
    var checkSq = inCheck(pos) ? pos.k[pos.side >> 3] : -1;
    var targets = {};
    if (selected >= 0) targetsFrom(selected).forEach(function (m) { targets[m >> 7 & 127] = m; });
    var mine = canPlay();
    for (var i = 0; i < 64; i++) {
      var sq = sqAt(i), el = squares[i], pc = pos.b[sq], t = targets[sq];
      var cls = "chess-sq " + (((sq >> 4) + (sq & 7)) % 2 ? "is-light" : "is-dark");
      if (sq === lf || sq === lt) cls += " is-last";
      if (sq === selected) cls += " is-sel";
      if (sq === checkSq) cls += " is-check";
      if (t !== undefined) cls += pc || (t >> 17 & F_EP) ? " is-capture" : " is-move";
      if (mine && pc && (pc & BLACK) === pos.side) cls += " is-mine";
      el.className = cls;
      el.setAttribute("data-sq", sq);
      // Keep a piece's drawing when it has not changed, so a sliding piece is not cut short.
      if (el._pc !== pc) { el.innerHTML = pieceSvg(pc); el._pc = pc; }
      el.setAttribute("aria-label", sqName(sq) + (pc ? ", " + COLOURS[pc >> 3] + " " + PIECE_NAMES[pc & 7] : "") + (t !== undefined ? ", move here" : ""));
    }
    var r = "", f = "";
    for (var k = 0; k < 8; k++) {
      r += "<span>" + (flipped ? k + 1 : 8 - k) + "</span>";
      f += "<span>" + FILES[flipped ? 7 - k : k] + "</span>";
    }
    ranksEl.innerHTML = r;
    filesEl.innerHTML = f;

    var msg, away = mode === "online" && online && !over && (oppLeft || oppAway);
    if (over) msg = overText();
    else if (mode === "online" && online && !online.connected) msg = "Reconnecting…";
    else if (away) msg = oppLeft ? "Opponent left · claim the win" :
      "Waiting for opponent…" + (claimable() ? " · claim the win" : "");
    else if (thinking) msg = player(pos.side) + " is thinking…";
    else if (mode !== "two" && personHere(pos.side)) msg = (checkSq >= 0 ? "Check! " : "") + "Your move";
    else msg = (checkSq >= 0 ? "Check! " : "") + COLOURS[pos.side >> 3] + " to move";
    statusEl.textContent = msg;
    statusEl.className = "g-bar__status chess-status" + (over ? " is-over" : checkSq >= 0 ? " is-check" : thinking || away ? " is-thinking" : "");
    boardEl.classList.toggle("is-over", !!over);

    renderMoves();
    renderClocks();
    var humanMoves = mode === "two" ? pos.n : pos.n - (p1Colour === BLACK ? 1 : 0);
    var boardEnd = !over || !!DRAWS[over.result] && over.result !== "agreed" && over.result !== "flagdraw" || over.result === "checkmate";
    undoBtn.disabled = thinking || humanMoves <= 0 || !boardEnd;
    renderOnlineButtons();
  }

  function overText() {
    if (DRAWS[over.result]) return DRAWS[over.result];
    var winner = player(over.winner) + " wins";
    if (over.result === "checkmate") return "Checkmate · " + winner;
    if (over.result === "resign") return "Resigned · " + winner;
    if (over.result === "timeout") return "Time up · " + winner;
    return "Opponent left · " + winner;
  }

  // The two name bars, with the clocks: the bottom one is the side nearest you.
  function renderClocks() {
    var bottom = flipped ? BLACK : 0;
    [[$("ch-bottom"), bottom], [$("ch-top"), bottom ^ BLACK]].forEach(function (pair) {
      var bar = pair[0], c = pair[1], ci = c >> 3;
      if (!bar) return;
      var you = mode === "online" && c === mySide ? " (you)" : "";
      var name = bar.querySelector(".chess-player__name");
      var text = label(c) + you;
      if (name.textContent !== text) name.textContent = text;
      var clk = bar.querySelector(".chess-clock");
      clk.hidden = !clockSecs;
      if (clockSecs) {
        var ms = clockLeftOf(ci);
        clk.textContent = fmtClock(ms);
        clk.className = "chess-clock" + (clockRun === ci ? " is-run" : "") + (ms < 20000 ? " is-low" : "");
        clk.setAttribute("aria-label", COLOURS[ci] + " clock " + fmtClock(ms));
      }
      bar.classList.toggle("is-turn", !over && pos.side === c);
    });
  }

  function renderMoves() {
    if (!sans.length) { movesEl.innerHTML = '<p class="chess-empty">No moves yet.</p>'; return; }
    var html = "";
    for (var i = 0; i < sans.length; i += 2) {
      html += '<span class="chess-moves__n">' + (i / 2 + 1) + ".</span>" +
        '<span class="chess-moves__m' + (i === sans.length - 1 ? " is-last" : "") + '">' + sans[i] + "</span>" +
        '<span class="chess-moves__m' + (i + 1 === sans.length - 1 ? " is-last" : "") + '">' + (sans[i + 1] || "") + "</span>";
    }
    movesEl.innerHTML = html;
    movesEl.scrollTop = movesEl.scrollHeight;
  }

  function renderResults() {
    var a = mode === "cpu" ? "Bot 1" : "Player 2", count = function (w) { return results.filter(function (r) { return r.winner === w; }).length; };
    scoreEl.innerHTML =
      '<div class="stat"><dt>Player 1</dt><dd>' + count("Player 1") + "</dd></div>" +
      '<div class="stat"><dt>Draws</dt><dd>' + count(null) + "</dd></div>" +
      '<div class="stat"><dt>' + a + "</dt><dd>" + count(a) + "</dd></div>";
    if (!results.length) { resultsEl.innerHTML = '<li class="chess-empty">Finished games will be listed here.</li>'; return; }
    resultsEl.innerHTML = results.map(function (r, i) { return "<li><strong>Game " + (i + 1) + ":</strong> " + r.text + "</li>"; }).join("");
    resultsEl.scrollTop = resultsEl.scrollHeight;
  }

  function record() {
    var moves = Math.ceil(pos.n / 2), lvl = mode === "cpu" ? ", " + LEVEL_NAMES[level()] : "";
    var name = function (c) { return player(c) + " (" + COLOURS[c >> 3] + (player(c) === "Bot 1" ? lvl : "") + ")"; };
    var text, winner = null;
    if (over.winner !== null && over.winner !== undefined) {
      winner = player(over.winner);
      var count = moves + (moves === 1 ? " move" : " moves");
      text = over.result === "abandon" ? name(over.winner) + " won when " + name(over.winner ^ BLACK) + " left the game, after " + count + "." :
        name(over.winner) + " beat " + name(over.winner ^ BLACK) + " " + WON[over.result] + (over.result === "checkmate" ? " in " : " after ") + count + ".";
    } else text = "Draw (" + DRAW_SHORT[over.result] + ") between " + name(0) + " and " + name(BLACK) + " after " + moves + " moves.";
    results.push({ text: text, winner: winner });
    recorded = true;
    renderResults();
  }

  function orient() {
    if (mode === "online") flipped = mySide === BLACK;
    else if (mode === "cpu") flipped = p1Colour === BLACK;
    else flipped = flipEach() ? pos.side === BLACK : p1Colour === BLACK;
  }

  function sfx(name) { if (window.Sfx) window.Sfx.play(name); }
  // End of a game: sound and a visual effect (confetti for a win).
  function fx(kind) {
    if (window.Sfx && window.Sfx.result) window.Sfx.result(kind, document.getElementById("ch-board"));
    else sfx(kind === "draw" ? "home" : kind);
  }
  // Win or lose, seen from the people at this device.
  function outcome() {
    if (!over || over.winner === null || over.winner === undefined) return "draw";
    if (mode === "cpu") return over.winner === p1Colour ? "win" : "lose";
    if (mode === "online") return over.winner === mySide ? "win" : "lose";
    return "win";
  }

  // Slide the piece that just moved (and the rook, when castling) from its old square.
  function animate(m) {
    if (!m || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
    var from = m & 127, to = m >> 7 & 127, size = boardEl.clientWidth / 8;
    var pairs = [[from, to]];
    if (m >> 17 & F_CASTLE) pairs.push(to > from ? [from + 3, from + 1] : [from - 4, from - 1]);
    pairs.forEach(function (pr) {
      var el = boardEl.querySelector('[data-sq="' + pr[1] + '"] .chess-pc');
      if (!el) return;
      var a = visual(pr[0]), b = visual(pr[1]);
      el.classList.add("is-anim");
      el.style.transition = "none";
      el.style.transform = "translate(" + (a.col - b.col) * size + "px," + (a.row - b.row) * size + "px)";
      el.getBoundingClientRect();   // apply the start position before sliding
      el.style.transition = "";
      el.style.transform = "";
      setTimeout(function () { el.classList.remove("is-anim"); }, 200);
    });
  }

  function visual(sq) {
    var r = sq >> 4, f = sq & 7;
    return flipped ? { row: r, col: 7 - f } : { row: 7 - r, col: f };
  }

  function afterMove(m, sound, slide) {
    selected = -1;
    drawOffered = false;
    legal = legalMoves(pos);
    over = status(pos, legal);
    if (over) { clockStop(); record(); }
    render();
    if (slide) animate(m);
    if (over) fx(outcome());
    else sfx(inCheck(pos) ? "check" : sound);
    // Two players: turn the board round once the move has been seen.
    if (mode === "two" && flipEach() && !over && flipped !== (pos.side === BLACK)) {
      turning = true;
      var mine = token;
      setTimeout(function () { if (mine !== token) return; turning = false; orient(); render(); }, 450);
    }
    if (cpuTurn()) computerMove();
    else if (!over && personHere(pos.side) && window.Sfx && window.Sfx.turn) window.Sfx.turn({ el: statusEl });
    if (over && window.Sfx && window.Sfx.endTurn) window.Sfx.endTurn();
  }

  // remote: the move came from the other device, so it is not sent back.
  function play(m, dragged, remote) {
    var capture = pos.b[m >> 7 & 127] || (m >> 17 & F_EP), mover = pos.side, n = pos.n;
    var sound = m >> 17 & F_CASTLE ? "castle" : m >> 14 & 7 ? "promote" : capture ? "capture" : "move";
    clearTimeout(watchdog);
    sans.push(san(pos, m, legal));
    make(pos, m);
    clockMoved(mover);
    if (mode === "online" && online && !remote) {
      online.send({ type: "move", g: gameNo, n: n, uci: uci(m), clock: online.isHost ? clockSnapshot() : undefined });
    }
    afterMove(m, sound, !dragged);
  }

  function computerMove() {
    thinking = true;
    render();
    clearTimeout(timer);
    clearTimeout(watchdog);
    var mine = token;
    // A safety net: if the move has not come in time (a stuck timer), play a quick one.
    watchdog = setTimeout(function () {
      if (mine !== token || !thinking || !cpuTurn()) return;
      clearTimeout(timer);
      thinking = false;
      play(think(pos, { time: 100, depth: 3 }));
    }, COMPUTER_LIMIT);
    // Wait for the last move to slide and "thinking" to show before the search holds the page.
    timer = setTimeout(function () {
      if (mine !== token) return;
      var t0 = Date.now(), m = think(pos, LEVELS[level()]);
      timer = setTimeout(function () {
        if (mine !== token || !thinking) return;
        thinking = false;
        play(m);
      }, Math.max(0, 350 - (Date.now() - t0)));
    }, 180);
  }

  // A game ends without a move: resignation, agreed draw, time, or a player who left.
  function endGame(result, winner) {
    if (over) return;
    token++;
    clearTimeout(timer);
    clearTimeout(watchdog);
    thinking = false;
    closePromo();
    hideAsk();
    selected = -1;
    over = { result: result, winner: winner };
    clockStop();
    record();
    render();
    fx(outcome());
    if (window.Sfx && window.Sfx.endTurn) window.Sfx.endTurn();
  }

  function choose(ms, dragged) {
    if (ms.length > 1) { openPromo(ms); return; }
    play(ms[0], dragged);
  }

  function tapSquare(sq) {
    if (!canPlay()) return;
    if (selected >= 0) {
      var ms = movesBetween(selected, sq);
      if (ms.length) { choose(ms); return; }
    }
    var pc = pos.b[sq], own = pc && (pc & BLACK) === pos.side;
    if (own && sq !== selected) sfx("tap");
    else if (!own && selected >= 0) sfx("error");
    selected = own && sq !== selected ? sq : -1;
    render();
  }

  function openPromo(ms) {
    pendingPromo = ms;
    promoRow.innerHTML = [QUEEN, ROOK, BISHOP, KNIGHT].map(function (t) {
      return '<button type="button" class="chess-promo__btn" data-t="' + t + '" aria-label="' + PIECE_NAMES[t] + '">' + pieceSvg(pos.side | t) + "</button>";
    }).join("");
    promoEl.hidden = false;
    render();
    promoRow.firstChild.focus();
  }

  function closePromo() {
    pendingPromo = null;
    promoEl.hidden = true;
  }

  promoRow.addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (!b || !pendingPromo) return;
    var t = +b.getAttribute("data-t"), ms = pendingPromo.filter(function (m) { return (m >> 14 & 7) === t; });
    closePromo();
    if (ms.length && canPlay()) play(ms[0]);
    else render();
  });
  $("ch-promo-cancel").addEventListener("click", function () { closePromo(); selected = -1; render(); });
  promoEl.addEventListener("keydown", function (e) { if (e.key === "Escape") { closePromo(); selected = -1; render(); } });

  boardEl.addEventListener("click", function (e) {
    var el = e.target.closest(".chess-sq");
    if (!el || Date.now() - draggedAt < 400) return;
    var sq = +el.getAttribute("data-sq");
    if (selectedByDown && sq === selected) { selectedByDown = false; return; }
    selectedByDown = false;
    tapSquare(sq);
  });

  /* Dragging: press on one of your pieces, move, let go on a square. */
  boardEl.addEventListener("pointerdown", function (e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    var el = e.target.closest(".chess-sq");
    if (!el || !canPlay()) return;
    var sq = +el.getAttribute("data-sq"), pc = pos.b[sq];
    selectedByDown = false;
    if (!pc || (pc & BLACK) !== pos.side) return;
    if (selected !== sq) { selected = sq; selectedByDown = true; sfx("tap"); render(); }
    drag = { from: sq, x: e.clientX, y: e.clientY, id: e.pointerId, ghost: null };
  });

  window.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.ghost) {
      if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) < 6) return;
      drag.ghost = document.createElement("div");
      drag.ghost.className = "chess-ghost";
      drag.ghost.innerHTML = pieceSvg(pos.b[drag.from]);
      drag.ghost.style.width = drag.ghost.style.height = boardEl.clientWidth / 8 + "px";
      wrapEl.appendChild(drag.ghost);
      boardEl.classList.add("is-dragging");
      var fromEl = boardEl.querySelector('[data-sq="' + drag.from + '"]');
      if (fromEl) fromEl.classList.add("is-lifted");
    }
    var r = wrapEl.getBoundingClientRect(), size = boardEl.clientWidth / 8;
    drag.ghost.style.transform = "translate(" + (e.clientX - r.left - size / 2) + "px," + (e.clientY - r.top - size / 2) + "px)";
    e.preventDefault();
  });

  function endDrag(e, cancel) {
    if (!drag || e.pointerId !== drag.id) return;
    var d = drag;
    drag = null;
    if (!d.ghost) return;
    d.ghost.parentNode.removeChild(d.ghost);
    boardEl.classList.remove("is-dragging");
    draggedAt = Date.now();
    selectedByDown = false;
    var r = boardEl.getBoundingClientRect(), col = Math.floor((e.clientX - r.left) / (r.width / 8)), row = Math.floor((e.clientY - r.top) / (r.height / 8));
    var onSq = !cancel && col >= 0 && col < 8 && row >= 0 && row < 8 ? sqAt(row * 8 + col) : -1;
    var ms = onSq >= 0 ? movesBetween(d.from, onSq) : [];
    if (ms.length && canPlay()) choose(ms, true);
    else {
      if (onSq >= 0 && onSq !== d.from) sfx("error");
      render();
    }
  }
  window.addEventListener("pointerup", function (e) { endDrag(e, false); });
  window.addEventListener("pointercancel", function (e) { endDrag(e, true); });

  function undo() {
    if (thinking || !pos.n || mode === "online") return;
    token++;
    turning = false;
    closePromo();
    if (recorded) { results.pop(); recorded = false; renderResults(); }
    unmake(pos); sans.pop();
    if (mode === "cpu") while (pos.n && pos.side !== p1Colour) { unmake(pos); sans.pop(); }
    over = null;
    selected = -1;
    legal = legalMoves(pos);
    // The clock goes on for the side to move; time already used is not given back.
    if (clockSecs && pos.n) {
      if (clockRun >= 0) clockLeft[clockRun] = clockLeftOf(clockRun);
      clockRun = pos.side >> 3;
      clockSince = now();
      if (!clockTimer) clockTimer = setInterval(clockTick, 100);
    } else if (clockSecs) clockStop();
    if (mode === "two" && flipEach()) orient();
    render();
    if (cpuTurn()) computerMove();
  }

  // A game is under way when moves have been played and it has not ended.
  function inProgress() { return pos && pos.n > 0 && !over; }

  /* --- Questions under the board (draw offers, resigning, rematch) -------------------------- */

  var askYes = null, askNo = null;
  function ask(text, yes, no, onYes, onNo) {
    $("ch-ask-text").textContent = text;
    $("ch-ask-yes").textContent = yes;
    $("ch-ask-no").textContent = no;
    askYes = onYes;
    askNo = onNo || null;
    askEl.hidden = false;
    $("ch-ask-yes").focus({ preventScroll: true });
  }
  function hideAsk() { askEl.hidden = true; askYes = askNo = null; }
  $("ch-ask-yes").addEventListener("click", function () { var f = askYes; hideAsk(); if (f) f(); });
  $("ch-ask-no").addEventListener("click", function () { var f = askNo; hideAsk(); if (f) f(); });
  askEl.addEventListener("keydown", function (e) { if (e.key === "Escape") $("ch-ask-no").click(); });

  function note(text) {
    noteEl.textContent = text || "";
    noteEl.hidden = !text;
  }

  /* --- Modes ------------------------------------------------------------------------ */

  // Show the fields and buttons of the chosen mode.
  function showMode() {
    var on = mode === "online";
    $("ch-level-opt").hidden = mode !== "cpu";
    $("ch-colour-opt").hidden = on;
    $("ch-clock-opt").hidden = on;
    $("ch-flip-opt").hidden = mode !== "two";
    $("ch-colour-label").textContent = mode === "two" ? "Which colour does Player 1 take?" : "Which colour do you want?";
    $("ch-online").hidden = !on || !!online;
    $("ch-start").hidden = on;
    undoBtn.hidden = on;
  }

  function askNewGame() {
    if (!inProgress()) { newGame(); return; }
    confirmEl.hidden = false;
    $("ch-yes").focus();
  }

  function keepPlaying() {
    confirmEl.hidden = true;
    chosen = applied.mode;
    if (picker) picker.set(chosen === "two" ? "local" : chosen);
    setPick("ch-colour", applied.colour);
    setPick("ch-clock", applied.clock);
  }

  // A fresh game with the chosen settings. quiet: only the preview under the setup,
  // so the computer does not move yet.
  function newGame(quiet) {
    clearTimeout(timer);
    clearTimeout(watchdog);
    token++;
    thinking = false;
    turning = false;
    confirmEl.hidden = true;
    closePromo();
    hideAsk();
    note("");
    if (chosen !== "online" && (online || (lobbyUi && lobbyUi.room()))) leaveRoom();   // leaving online play
    mode = chosen;
    var c = pick("ch-colour"), clk = mode === "online" ? 0 : +pick("ch-clock");
    applied = { mode: mode, colour: c, clock: clk };
    p1Colour = c === "r" ? (Math.random() < 0.5 ? 0 : BLACK) : c === "b" ? BLACK : 0;
    pos = fromFen(START);
    clearTT();
    sans = []; selected = -1; over = null; recorded = false;
    legal = legalMoves(pos);
    clockReset(clk);
    if (mode === "online") {
      var code = roomCode;
      roomCode = "";
      enterLobby(code);
      orient();
      renderResults();
      render();
      return;
    }
    showMode();
    orient();
    renderResults();
    render();
    if (!quiet && cpuTurn()) computerMove();
  }
  function preview() { newGame(true); }

  // Exit: the computer, the clock and online play stop. The setup comes back.
  function stopGame() {
    clearTimeout(timer);
    clearTimeout(watchdog);
    token++;
    thinking = false;
    clockStop();
    closePromo();
    hideAsk();
    confirmEl.hidden = true;
    note("");
    if (online || (lobbyUi && lobbyUi.room())) leaveRoom();
    if (window.Sfx && window.Sfx.endTurn) window.Sfx.endTurn();
  }

  /* --- Online ------------------------------------------------------------------------ */

  function enterLobby(code) {
    online = null;
    showMode();
    if (!window.Online) return;
    if (!lobbyUi) {
      lobbyUi = window.Online.lobby($("ch-online"), {
        game: "chess", title: "Chess", minPlayers: 2, maxPlayers: 2, code: code,
        options: lobbyOptions,
        onStart: startOnline,
        onLeave: function () { online = null; showMode(); },
        onOffline: function () { chosen = "two"; if (picker) picker.set("local"); setPick("ch-clock", clockPref("two")); preview(); },
        onComputer: function () { chosen = "cpu"; if (picker) picker.set("cpu"); setPick("ch-clock", clockPref("cpu")); preview(); }
      });
    } else lobbyUi.show();
  }

  // The host picks colours and the clock in the waiting room.
  function lobbyOptions(box) {
    if (lobbyClock === null) lobbyClock = clockPref("online");
    box.innerHTML =
      '<div class="field-row chess-online-opts">' +
      '<div class="field"><label for="ch-o-colour">You play</label><select id="ch-o-colour">' +
      '<option value="w">White</option><option value="b">Black</option><option value="r">Random colour</option></select></div>' +
      '<div class="field"><label for="ch-o-clock">Clock</label><select id="ch-o-clock">' + CLOCK_OPTIONS + "</select></div></div>";
    var colour = box.querySelector("#ch-o-colour"), clock = box.querySelector("#ch-o-clock");
    colour.value = lobbyColour;
    clock.value = String(lobbyClock);
    colour.addEventListener("change", function () { lobbyColour = colour.value; });
    clock.addEventListener("change", function () { lobbyClock = +clock.value; saveClockPref("online", lobbyClock); });
    return function () {
      var white = lobbyColour === "r" ? Math.random() < 0.5 : lobbyColour === "w";
      return { white: white ? 0 : 1, clock: lobbyClock };
    };
  }

  function startOnline(room, config, resumed) {
    online = room;
    mode = "online";
    applied = { mode: "online", colour: applied.colour, clock: 0 };
    if (!room._chess) {
      room._chess = true;
      room.on("msg", onMsg);
      room.on("seats", onSeats);
      room.on("reconnecting", function () { if (online === room) render(); });
      room.on("reconnected", function () { if (online === room) { online.send(syncMsg()); render(); } });
      room.on("closed", function (info) { if (online === room) roomClosed(info); });
    }
    var chip = $("ch-chip");
    chip.textContent = "";
    if (window.Online) chip.appendChild(window.Online.chip(room));
    config = config || {};
    beginOnline(config.white === 1 ? 1 : 0, [0, 180, 300, 600].indexOf(+config.clock) >= 0 ? +config.clock : 0, 1);
    known = !resumed;
    if (resumed) room.send({ type: "sync?" });
    onSeats();
    if (stage) stage.play();
  }

  function beginOnline(white, secs, g) {
    token++;
    clearTimeout(timer);
    thinking = false;
    turning = false;
    closePromo();
    hideAsk();
    confirmEl.hidden = true;
    note("");
    whiteSeat = white;
    mySide = online.seat === whiteSeat ? 0 : BLACK;
    gameNo = g;
    drawOffered = false;
    pos = fromFen(START);
    sans = []; selected = -1; over = null; recorded = false;
    legal = legalMoves(pos);
    clockReset(secs);
    showMode();
    orient();
    renderResults();
    render();
    if (pos.side === mySide && window.Sfx && window.Sfx.turn) window.Sfx.turn({ el: statusEl });
  }

  function movesList() { return pos.uM.slice(0, pos.n).map(uci); }
  function syncMsg() {
    return { type: "sync", g: gameNo, white: whiteSeat, clockSecs: clockSecs, moves: movesList(),
      clock: clockSnapshot(), run: clockRun, over: over, known: known };
  }
  function sendSync() { if (online && known) online.send(syncMsg()); }

  function isPrefix(a, b) {
    if (a.length > b.length) return false;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  // Take the other device's game: replay its moves (only legal ones count).
  function adopt(d) {
    token++;
    clearTimeout(timer);
    closePromo();
    hideAsk();
    whiteSeat = d.white === 1 ? 1 : 0;
    mySide = online.seat === whiteSeat ? 0 : BLACK;
    gameNo = +d.g || 1;
    clockSecs = [0, 180, 300, 600].indexOf(+d.clockSecs) >= 0 ? +d.clockSecs : 0;
    pos = fromFen(START);
    sans = []; selected = -1; recorded = false;
    for (var i = 0; i < d.moves.length; i++) {
      var m = findMove(pos, String(d.moves[i]));
      if (!m) break;
      sans.push(san(pos, m));
      make(pos, m);
    }
    legal = legalMoves(pos);
    over = status(pos, legal) || (d.over && typeof d.over === "object" ? { result: String(d.over.result), winner: d.over.winner === 0 || d.over.winner === BLACK ? d.over.winner : null } : null);
    if (over && !DRAWS[over.result] && !WON[over.result]) over = null;
    stopTicker();
    clockRun = -1;
    if (clockSecs) applyClock(d.clock, over || !pos.n ? -1 : pos.side >> 3);
    known = true;
    if (over) record();
    orient();
    render();
  }

  function applySync(d, from) {
    if (!Array.isArray(d.moves) || d.moves.length > 1000) return;
    if (!known) { adopt(d); return; }            // this page was reloaded: take the game
    if (!d.known) { sendSync(); return; }        // the other page was reloaded
    var mine = movesList(), theirs = d.moves.map(String), fromHost = from === online.hostSeat;
    if (+d.g !== gameNo) { if (fromHost) adopt(d); else sendSync(); return; }
    if (theirs.length > mine.length && isPrefix(mine, theirs)) { adopt(d); if (online.isHost) sendSync(); return; }
    if (mine.length > theirs.length && isPrefix(theirs, mine)) { sendSync(); return; }
    if (mine.length === theirs.length && isPrefix(mine, theirs)) {
      if (fromHost && clockSecs) applyClock(d.clock, over ? -1 : d.run);
      if (d.over && !over && (WON[d.over.result] || DRAWS[d.over.result])) endGame(d.over.result, d.over.winner === 0 || d.over.winner === BLACK ? d.over.winner : null);
      else if (over && !d.over) sendSync();
      return;
    }
    if (fromHost) adopt(d); else sendSync();      // the games differ: the host's counts
  }

  function onMsg(d, from) {
    if (!d || typeof d !== "object" || mode !== "online" || !online) return;
    var other = player(mySide ^ BLACK);
    if (d.type === "move") remoteMove(d);
    else if (d.type === "clock") { if (!online.isHost && +d.g === gameNo && clockSecs) applyClock(d.clock, over ? -1 : d.run); }
    else if (d.type === "sync?") { if (known) online.send(syncMsg()); }
    else if (d.type === "sync") applySync(d, from);
    else if (d.type === "new") { if (from === online.hostSeat) { beginOnline(d.white === 1 ? 1 : 0, +d.clock || 0, +d.g || gameNo + 1); note(""); } }
    else if (d.type === "rematch?") {
      if (online.isHost && over) sfx("notify");
      if (online.isHost && over) ask(other + " wants a rematch.", "Play again", "Not now", rematch, function () { online.send({ type: "rematch-no" }); });
    } else if (d.type === "rematch-no") note(other + " does not want a rematch now.");
    else if (d.type === "draw?") {
      if (!over && +d.g === gameNo) sfx("notify");
      if (!over && +d.g === gameNo) ask(other + " offers a draw.", "Accept draw", "Keep playing", function () {
        if (over) return;
        online.send({ type: "draw", g: gameNo, accept: true });
        endGame("agreed", null);
      }, function () { online.send({ type: "draw", g: gameNo, accept: false }); });
    } else if (d.type === "draw") {
      if (+d.g !== gameNo) return;
      if (d.accept) endGame("agreed", null); else note(other + " said no to a draw.");
    } else if (d.type === "resign") { if (+d.g === gameNo) endGame("resign", mySide); }
    else if (d.type === "claim") { if (+d.g === gameNo) endGame("abandon", mySide ^ BLACK); }
    else if (d.type === "over") {
      if (from !== online.hostSeat || +d.g !== gameNo || over) return;
      applyClock(d.clock, -1);
      endGame(String(d.result), d.winner === 0 || d.winner === BLACK ? d.winner : null);
    }
  }

  function remoteMove(d) {
    var m = +d.g === gameNo && !over && +d.n === pos.n && pos.side !== mySide ? findMove(pos, String(d.uci)) : 0;
    if (!m) {
      // Out of step: the host sends its game, the other device asks for it.
      if (online.isHost) sendSync(); else online.send({ type: "sync?" });
      return;
    }
    hideAsk();
    play(m, false, true);
    // The host's clock decides how long each player took. It goes with the host's own
    // moves (not in extra messages, which would use the daily budget twice as fast).
    if (!online.isHost && clockSecs && d.clock) applyClock(d.clock, over ? -1 : clockRun);
  }

  function claimable() { return oppLeft || (oppAway && Date.now() - oppAway >= 60000); }

  function onSeats() {
    if (!online) return;
    var opp = online.seats.filter(function (s) { return s.type === "human" && s.seat !== online.seat; })[0];
    var wasAway = oppAway || oppLeft;
    oppLeft = !opp || opp.left;
    if (oppLeft && !wasAway && !over) sfx("leave");
    if (opp && !opp.left && !opp.online) {
      if (!oppAway) {
        oppAway = Date.now();
        if (!over) sfx("notify");
        clearTimeout(awayTimer);
        awayTimer = setTimeout(render, 60500);
      }
    } else {
      oppAway = 0;
      clearTimeout(awayTimer);
      // Back again: the host sends the game, in case a move was missed.
      if (wasAway && opp && opp.online) { sfx("join"); if (online.isHost) sendSync(); }
    }
    if (pos) render();
  }

  function roomClosed(info) {
    var r = online;
    online = null;
    if (!r || info.reason === "left") return;
    // Keep the position: the game can go on with both players at this device.
    clockStop();
    clockSecs = 0;
    mode = chosen = "two";
    applied = { mode: "two", colour: applied.colour, clock: 0 };
    p1Colour = whiteSeat === 0 ? 0 : BLACK;
    if (picker) picker.set("local");
    setPick("ch-flip-each", "0");
    oppAway = 0; oppLeft = false;
    hideAsk();
    showMode();
    note(info.text + (over ? "" : " The game goes on here, on this device."));
    render();
    if (over && stage && stage.playing()) stage.setup();
  }

  function leaveRoom() {
    var r = online;
    online = null;
    oppAway = 0; oppLeft = false;
    clearTimeout(awayTimer);
    if (lobbyUi) lobbyUi.leave(); else if (r) r.leave();
  }

  function rematch() {
    if (!online || !online.isHost) return;
    var w = 1 - whiteSeat, g = gameNo + 1;
    online.send({ type: "new", white: w, clock: clockSecs, g: g });
    beginOnline(w, clockSecs, g);
  }

  function renderOnlineButtons() {
    var on = mode === "online" && !!online;
    var exitBtn = $("ch-exit");
    exitBtn.textContent = on ? "Leave game" : "End game";
    exitBtn.toggleAttribute("data-leave-online", on);
    $("ch-draw").hidden = $("ch-resign").hidden = !on;
    $("ch-leave").hidden = true;          // Exit in the game bar leaves the room
    $("ch-chip").hidden = !on;
    $("ch-claim").hidden = !on || !!over || !claimable();
    newBtn.title = on ? "Rematch" : "New game";
    newBtn.setAttribute("aria-label", newBtn.title);
    newBtn.disabled = on && !over;
    if (!on) return;
    $("ch-draw").disabled = !!over || drawOffered || !online.connected || pos.n < 2;
    $("ch-resign").disabled = !!over || !online.connected;
  }

  $("ch-draw").addEventListener("click", function () {
    if (!online || over) return;
    drawOffered = true;
    online.send({ type: "draw?", g: gameNo });
    note("You offered a draw.");
    render();
  });
  $("ch-resign").addEventListener("click", function () {
    if (!online || over) return;
    ask("Resign this game?", "Yes, resign", "Keep playing", function () {
      if (!online || over) return;
      online.send({ type: "resign", g: gameNo });
      endGame("resign", mySide ^ BLACK);
    });
  });
  $("ch-claim").addEventListener("click", function () {
    if (!online || over || !claimable()) return;
    online.send({ type: "claim", g: gameNo });
    endGame("abandon", mySide);
  });
  $("ch-leave").addEventListener("click", function () {
    var go = function () { stopGame(); if (stage) stage.setup(); };
    if (inProgress()) ask("Leave the room? The game ends for both of you.", "Leave room", "Stay", go);
    else go();
  });

  newBtn.addEventListener("click", function () {
    if (mode === "online" && online) {
      if (!over) return;
      if (online.isHost) rematch();
      else { online.send({ type: "rematch?" }); note("You asked " + player(mySide ^ BLACK) + " for a rematch."); }
      return;
    }
    askNewGame();
  });
  $("ch-yes").addEventListener("click", function () { newGame(); });
  $("ch-no").addEventListener("click", keepPlaying);
  undoBtn.addEventListener("click", undo);
  $("ch-flip").addEventListener("click", function () { flipped = !flipped; render(); });
  onPick("ch-colour", preview);
  onPick("ch-clock", function () { saveClockPref(chosen, pick("ch-clock")); preview(); });
  onPick("ch-flip-each", function () { orient(); render(); });

  // How to play: the computer, two people here, or online.
  roomCode = window.Online ? window.Online.roomFromUrl() : "";
  if (window.Online) {
    picker = window.Online.modePicker($("ch-modes"), {
      game: "chess",
      value: roomCode ? "online" : "cpu",
      labels: { cpu: "Play a bot", local: "Two people, one device", online: "Online with a friend" },
      lines: { cpu: "You against a chess bot.", local: "Take turns on this phone or computer.", online: "Your friend plays on their own phone." },
      onChoose: function (m) {
        chosen = m === "local" ? "two" : m;
        if (chosen !== "online") setPick("ch-clock", clockPref(chosen));
        preview();
      }
    });
  }
  setPick("ch-clock", clockPref("cpu"));
  if (roomCode) chosen = "online";

  stage = window.GameStage.init($("chess"), {
    start: function () { newGame(); },
    exit: stopGame,
    busy: function () { return inProgress() || (mode === "online" && !!online && !over); },
    preview: preview
  });
})();
