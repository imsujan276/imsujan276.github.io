/* Text compare: line-by-line differences (Myers diff, linear space) with the
   changed words marked inside lines that were edited. */
(function () {
  "use strict";

  /* pure:start */
  var MAX_LINES = 5000;
  var MAX_CHARS = 1000000;
  var MAX_WORDS = 1500;   // longer lines are marked as a whole, not word by word

  function reU(src, fallback) {
    try { return new RegExp(src, "gu"); } catch (e) { return fallback; }
  }
  // Words (with their vowel signs), runs of spaces, and single other characters.
  var TOKEN = reU("[\\p{L}\\p{M}\\p{N}\\u200c\\u200d]+|\\s+|[^]",
    /[A-Za-z0-9À-ɏऀ-ॣ०-ॿ‌‍]+|\s+|[\ud800-\udbff][\udc00-\udfff]|[^]/g);

  // A line break at the very end closes the last line; it does not start a new one.
  function splitLines(s) {
    s = s.replace(/\r\n?/g, "\n");
    if (s === "") return [];
    if (s.charAt(s.length - 1) === "\n") s = s.slice(0, -1);
    return s.split("\n");
  }

  function keyOf(s, opt) {
    if (s.normalize) s = s.normalize("NFC");
    if (opt.ignoreCase) s = s.toLowerCase();
    if (opt.ignoreSpace) s = s.trim().replace(/\s+/g, " ");
    return s;
  }

  // Give every distinct string in both lists a number, so comparing is cheap.
  function number(aKeys, bKeys) {
    var ids = Object.create(null), n = 0;
    function conv(keys) {
      var out = new Int32Array(keys.length);
      for (var i = 0; i < keys.length; i++) {
        var id = ids[keys[i]];
        if (id === undefined) id = ids[keys[i]] = n++;
        out[i] = id;
      }
      return out;
    }
    var a = conv(aKeys), b = conv(bKeys);
    return { a: a, b: b, n: n };
  }

  // Marks, in keepA and keepB, a longest common subsequence of a and b.
  function lcs(aKeys, bKeys) {
    var ids = number(aKeys, bKeys);
    var keepA = new Uint8Array(aKeys.length), keepB = new Uint8Array(bKeys.length);

    // Items found on one side only can never match: leave them out of the search.
    var inA = new Uint8Array(ids.n), inB = new Uint8Array(ids.n), i;
    for (i = 0; i < ids.a.length; i++) inA[ids.a[i]] = 1;
    for (i = 0; i < ids.b.length; i++) inB[ids.b[i]] = 1;
    var ia = [], ib = [];
    for (i = 0; i < ids.a.length; i++) if (inB[ids.a[i]]) ia.push(i);
    for (i = 0; i < ids.b.length; i++) if (inA[ids.b[i]]) ib.push(i);
    var a = new Int32Array(ia.length), b = new Int32Array(ib.length);
    for (i = 0; i < ia.length; i++) a[i] = ids.a[ia[i]];
    for (i = 0; i < ib.length; i++) b[i] = ids.b[ib[i]];

    var off = a.length + b.length + 2;
    var vf = new Int32Array(2 * off + 1), vb = new Int32Array(2 * off + 1);

    function split(aLo, aHi, bLo, bHi) {
      var N = aHi - aLo, M = bHi - bLo, delta = N - M, odd = (delta & 1) !== 0;
      var max = Math.ceil((N + M) / 2), d, k, x, y, r;
      vf[off + 1] = 0;
      vb[off + 1] = 0;
      for (d = 0; d <= max; d++) {
        for (k = -d; k <= d; k += 2) {
          x = (k === -d || (k !== d && vf[off + k - 1] < vf[off + k + 1])) ? vf[off + k + 1] : vf[off + k - 1] + 1;
          y = x - k;
          while (x < N && y < M && a[aLo + x] === b[bLo + y]) { x++; y++; }
          vf[off + k] = x;
          r = delta - k;
          if (odd && r > -d && r < d && x + vb[off + r] >= N) return [aLo + x, bLo + y];
        }
        for (k = -d; k <= d; k += 2) {
          x = (k === -d || (k !== d && vb[off + k - 1] < vb[off + k + 1])) ? vb[off + k + 1] : vb[off + k - 1] + 1;
          y = x - k;
          while (x < N && y < M && a[aHi - 1 - x] === b[bHi - 1 - y]) { x++; y++; }
          vb[off + k] = x;
          r = delta - k;
          if (!odd && r >= -d && r <= d && x + vf[off + r] >= N) return [aHi - x, bHi - y];
        }
      }
      return [aHi, bHi];
    }

    var stack = [[0, a.length, 0, b.length]];
    while (stack.length) {
      var s = stack.pop(), aLo = s[0], aHi = s[1], bLo = s[2], bHi = s[3];
      while (aLo < aHi && bLo < bHi && a[aLo] === b[bLo]) { keepA[ia[aLo++]] = 1; keepB[ib[bLo++]] = 1; }
      while (aLo < aHi && bLo < bHi && a[aHi - 1] === b[bHi - 1]) { keepA[ia[--aHi]] = 1; keepB[ib[--bHi]] = 1; }
      if (aLo === aHi || bLo === bHi) continue;
      var m = split(aLo, aHi, bLo, bHi);
      stack.push([aLo, m[0], bLo, m[1]], [m[0], aHi, m[1], bHi]);
    }
    return { a: keepA, b: keepB };
  }

  function tokens(line) { return line.match(TOKEN) || []; }
  function isSpace(t) { return /^\s+$/.test(t); }

  // How much two lines have in common, 0 to 1, by the words they share.
  function bag(line, opt) {
    var counts = Object.create(null), total = 0;
    tokens(line).forEach(function (t) {
      if (isSpace(t)) return;
      t = keyOf(t, opt);
      counts[t] = (counts[t] || 0) + 1;
      total++;
    });
    return { counts: counts, total: total };
  }
  function likeness(p, q) {
    if (!p.total && !q.total) return 1;
    var shared = 0;
    for (var t in p.counts) if (q.counts[t]) shared += Math.min(p.counts[t], q.counts[t]);
    return 2 * shared / (p.total + q.total);
  }

  // Match removed lines with the added lines they were probably edited into.
  function pair(dels, inss, opt) {
    var out = [], i, j;
    if (!dels.length || !inss.length) return out;
    var A = dels.map(function (l) { return bag(l, opt); });
    var B = inss.map(function (l) { return bag(l, opt); });
    var LIKE = 0.4, n = A.length, m = B.length;
    if (n * m > 10000) {
      for (i = 0; i < n && i < m; i++) if (likeness(A[i], B[i]) >= LIKE) out.push([i, i]);
      return out;
    }
    var best = [], sim = [];
    for (i = 0; i <= n; i++) best.push(new Float64Array(m + 1));
    for (i = n - 1; i >= 0; i--) {
      sim[i] = new Float64Array(m);
      for (j = m - 1; j >= 0; j--) {
        var s = sim[i][j] = likeness(A[i], B[j]);
        best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], s >= LIKE ? s + best[i + 1][j + 1] : 0);
      }
    }
    i = j = 0;
    while (i < n && j < m) {
      if (sim[i][j] >= LIKE && best[i][j] === sim[i][j] + best[i + 1][j + 1]) { out.push([i, j]); i++; j++; }
      else if (best[i][j] === best[i + 1][j]) i++;
      else j++;
    }
    return out;
  }

  // [{ t: text, mark: bool }], with neighbours of the same kind joined up.
  function pieces(toks, marked) {
    var out = [], i;
    // Two marked words with only a space between read better as one mark.
    for (i = 1; i < toks.length - 1; i++) {
      if (!marked[i] && isSpace(toks[i]) && marked[i - 1] && marked[i + 1]) marked[i] = 1;
    }
    for (i = 0; i < toks.length; i++) {
      var m = !!marked[i], l = out[out.length - 1];
      if (l && l.mark === m) l.t += toks[i]; else out.push({ t: toks[i], mark: m });
    }
    return out;
  }

  function wordDiff(x, y, opt) {
    var p = tokens(x), q = tokens(y);
    if (p.length > MAX_WORDS || q.length > MAX_WORDS) return null;
    function key(t) { return isSpace(t) && opt.ignoreSpace ? " " : keyOf(t, { ignoreCase: opt.ignoreCase }); }
    var keep = lcs(p.map(key), q.map(key));
    function marks(toks, kept) {
      return toks.map(function (t, i) {
        if (opt.ignoreSpace && isSpace(t) && (i === 0 || i === toks.length - 1)) return 0;
        return kept[i] ? 0 : 1;
      });
    }
    return { a: pieces(p, marks(p, keep.a)), b: pieces(q, marks(q, keep.b)) };
  }

  /* Rows: { type: "same" | "del" | "add", a, b: line numbers, text, parts } */
  function compare(aText, bText, opt) {
    var A = splitLines(aText), B = splitLines(bText);
    var res = { rows: [], changed: 0, added: 0, removed: 0, same: 0, aLines: A.length, bLines: B.length };
    function key(l) { return keyOf(l, opt); }
    var keep = lcs(A.map(key), B.map(key));
    var i = 0, j = 0;
    while (i < A.length || j < B.length) {
      if (i < A.length && j < B.length && keep.a[i] && keep.b[j]) {
        res.rows.push({ type: "same", a: i + 1, b: j + 1, text: B[j] });
        res.same++; i++; j++;
        continue;
      }
      var i0 = i, j0 = j;
      while (i < A.length && !keep.a[i]) i++;
      while (j < B.length && !keep.b[j]) j++;
      var dels = A.slice(i0, i), inss = B.slice(j0, j);
      var pairs = pair(dels, inss, opt), di = 0, dj = 0;
      pairs.concat([[dels.length, inss.length]]).forEach(function (p) {
        for (; di < p[0]; di++) { res.rows.push({ type: "del", a: i0 + di + 1, text: dels[di] }); res.removed++; }
        for (; dj < p[1]; dj++) { res.rows.push({ type: "add", b: j0 + dj + 1, text: inss[dj] }); res.added++; }
        if (di < dels.length && dj < inss.length) {
          var w = wordDiff(dels[di], inss[dj], opt);
          res.rows.push({ type: "del", a: i0 + di + 1, text: dels[di], parts: w && w.a });
          res.rows.push({ type: "add", b: j0 + dj + 1, text: inss[dj], parts: w && w.b });
          res.changed++; di++; dj++;
        }
      });
    }
    return res;
  }
  /* pure:end */

  var $ = function (id) { return document.getElementById(id); };
  var aEl = $("tdiff-a");
  var bEl = $("tdiff-b");
  if (!aEl || !bEl) return;

  var caseEl = $("tdiff-case");
  var spaceEl = $("tdiff-space");
  var hideEl = $("tdiff-hide");
  var view = $("tdiff-view");
  var errEl = $("tdiff-error");
  var noteEl = $("tdiff-note");
  var fmt = new Intl.NumberFormat("en-IN");
  var timer = null;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function setStats(r) {
    $("tdiff-changed").textContent = r ? fmt.format(r.changed) : "-";
    $("tdiff-added").textContent = r ? fmt.format(r.added) : "-";
    $("tdiff-removed").textContent = r ? fmt.format(r.removed) : "-";
    $("tdiff-same").textContent = r ? fmt.format(r.same) : "-";
  }

  function rowEl(r) {
    var row = el("div", "diff-row" + (r.type === "same" ? "" : " diff-row--" + r.type));
    row.appendChild(el("span", "diff-num", r.a ? String(r.a) : ""));
    row.appendChild(el("span", "diff-num", r.b ? String(r.b) : ""));
    var sign = el("span", "diff-sign");
    if (r.type !== "same") {
      var s = el("span", "", r.type === "add" ? "+" : "−");
      s.setAttribute("aria-hidden", "true");
      sign.appendChild(s);
      sign.appendChild(el("span", "visually-hidden", r.type === "add" ? "Added: " : "Removed: "));
    }
    row.appendChild(sign);
    var text = el("span", "diff-text");
    if (r.parts) {
      r.parts.forEach(function (p) {
        if (p.mark) text.appendChild(el(r.type === "add" ? "ins" : "del", "", p.t));
        else text.appendChild(document.createTextNode(p.t));
      });
    } else if (/^\s*$/.test(r.text)) {
      if (r.type === "same") text.textContent = r.text || " ";
      else text.appendChild(el("span", "diff-blank", r.text === "" ? "(empty line)" : "(only spaces)"));
    } else {
      text.textContent = r.text;
    }
    row.appendChild(text);
    return row;
  }

  function draw(rows, hide) {
    var frag = document.createDocumentFragment(), i = 0;
    while (i < rows.length) {
      var n = i;
      while (hide && n < rows.length && rows[n].type === "same") n++;
      if (n > i) {
        frag.appendChild(el("div", "diff-skip", fmt.format(n - i) + (n - i === 1 ? " unchanged line" : " unchanged lines")));
        i = n;
      } else {
        frag.appendChild(rowEl(rows[i++]));
      }
    }
    view.textContent = "";
    view.appendChild(frag);
    view.scrollTop = 0;
  }

  function clearOut() {
    setStats(null);
    view.textContent = "";
    noteEl.textContent = "";
  }

  function tooBig(s, which) {
    if (s.length > MAX_CHARS) {
      return "The " + which + " text is too long. Each box can hold up to " + fmt.format(MAX_CHARS) +
        " characters. Compare it in smaller parts.";
    }
    var n = splitLines(s).length;
    return n > MAX_LINES ? "The " + which + " text has " + fmt.format(n) + " lines. Each box can hold up to " +
      fmt.format(MAX_LINES) + ". Compare it in smaller parts." : "";
  }

  function update() {
    var a = aEl.value, b = bEl.value;
    var err = tooBig(a, "first") || tooBig(b, "second");
    errEl.textContent = err;
    if (err || a === "" || b === "") { clearOut(); return; }
    var opt = { ignoreCase: caseEl.checked, ignoreSpace: spaceEl.checked };
    var r = compare(a, b, opt);
    setStats(r);
    if (!r.changed && !r.added && !r.removed) {
      view.textContent = "";
      noteEl.textContent = opt.ignoreCase || opt.ignoreSpace
        ? "No differences, apart from anything you chose to ignore."
        : "The two texts are the same.";
      return;
    }
    noteEl.textContent = "Lines marked − are from the first text, lines marked + are from the second.";
    draw(r.rows, hideEl.checked);
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(update, aEl.value.length + bEl.value.length > 100000 ? 600 : 250);
  }

  aEl.addEventListener("input", schedule);
  bEl.addEventListener("input", schedule);
  [caseEl, spaceEl, hideEl].forEach(function (e) { e.addEventListener("change", update); });

  $("tdiff-swap").addEventListener("click", function () {
    var t = aEl.value;
    aEl.value = bEl.value;
    bEl.value = t;
    update();
  });
  $("tdiff-clear").addEventListener("click", function () {
    aEl.value = bEl.value = "";
    update();
    aEl.focus();
  });

  // The browser may put text back after a reload.
  if (aEl.value && bEl.value) update();
})();
