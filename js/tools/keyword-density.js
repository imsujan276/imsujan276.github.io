/* Keyword density checker: word counts, top 1-3 word phrases and target keyword density. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var textEl = $("kd-text");
  if (!textEl) return;
  var keywordEl = $("kd-keyword");
  var nEl = $("kd-n");
  var stopEl = $("kd-stop");
  var rowsEl = $("kd-rows");
  var TOP = 25;

  var STOP = {};
  ("a about above after again against all also am an and any are as at be because been " +
    "before being below between both but by can could did do does doing down during each " +
    "few for from further had has have having he her here hers herself him himself his how " +
    "i if in into is it its itself just me more most my myself no nor not now of off on once " +
    "only or other our ours ourselves out over own same she should so some such than that " +
    "the their theirs them themselves then there these they this those through to too under " +
    "until up very was we were what when where which while who whom why will with would you " +
    "your yours yourself yourselves")
    .split(" ").forEach(function (w) { STOP[w] = true; });

  // A word is a run of letters, marks and digits (any script), with inner apostrophes
  // (don't) and decimal or thousands separators between digits (2.5, 1,000).
  // Sentence and clause punctuation ends a segment, so phrases never cross it.
  var TOKEN;
  try {
    TOKEN = new RegExp(
      "([\\p{L}\\p{M}\\p{N}]+(?:['\\u2019][\\p{L}\\p{M}\\p{N}]+|[.,]\\p{N}+)*)" +
      "|([.!?;:,()\\[\\]{}\"\\u201C\\u201D\\u2014\\u2013\\u0964\\u0965\\n\\r])", "gu");
  } catch (e) {
    TOKEN = new RegExp(
      "([A-Za-z0-9\\u00C0-\\u024F]+(?:['\\u2019][A-Za-z0-9\\u00C0-\\u024F]+|[.,][0-9]+)*)" +
      "|([.!?;:,()\\[\\]{}\"\\u201C\\u201D\\u2014\\u2013\\u0964\\u0965\\n\\r])", "g");
  }

  // Returns an array of segments, each an array of lowercase words.
  function tokenize(text) {
    var segs = [];
    var cur = [];
    var m;
    TOKEN.lastIndex = 0;
    while ((m = TOKEN.exec(text)) !== null) {
      if (m[1]) {
        cur.push(m[1].toLowerCase().replace(/’/g, "'"));
      } else if (cur.length) {
        segs.push(cur);
        cur = [];
      }
    }
    if (cur.length) segs.push(cur);
    return segs;
  }

  var fmt = new Intl.NumberFormat("en-IN");
  function pct(count, words, total) {
    return (count * words / total * 100).toFixed(2) + "%";
  }

  function cell(tr, text, cls) {
    var td = document.createElement("td");
    if (cls) td.className = cls;
    td.textContent = text;
    tr.appendChild(td);
  }

  function update() {
    var segs = tokenize(textEl.value);
    var n = parseInt(nEl.value, 10) || 1;
    var skipStop = stopEl.checked;
    var total = 0;
    var unique = {};
    var uniqueCount = 0;
    var counts = {};

    segs.forEach(function (seg) {
      total += seg.length;
      seg.forEach(function (w) {
        if (!unique[w]) { unique[w] = true; uniqueCount++; }
      });
      for (var i = 0; i + n <= seg.length; i++) {
        if (skipStop && (STOP[seg[i]] || STOP[seg[i + n - 1]])) continue;
        var phrase = seg.slice(i, i + n).join(" ");
        counts[phrase] = (counts[phrase] || 0) + 1;
      }
    });

    rowsEl.innerHTML = "";
    var err = "";
    if (!total) {
      err = textEl.value.trim() ? "No words found in this text." : "";
      ["kd-total", "kd-unique", "kd-kcount", "kd-kdensity"].forEach(function (id) {
        $(id).textContent = "-";
      });
      $("kd-note").textContent = textEl.value.trim() ? "" : "Paste some text to analyse it.";
      $("kd-error").textContent = err;
      return;
    }

    $("kd-total").textContent = fmt.format(total);
    $("kd-unique").textContent = fmt.format(uniqueCount);

    // Target keyword: an exact (case-insensitive) word sequence inside a segment.
    var kw = [];
    tokenize(keywordEl.value).forEach(function (s) { kw = kw.concat(s); });
    if (kw.length) {
      var kc = 0;
      segs.forEach(function (seg) {
        for (var i = 0; i + kw.length <= seg.length; i++) {
          var hit = true;
          for (var j = 0; j < kw.length; j++) {
            if (seg[i + j] !== kw[j]) { hit = false; break; }
          }
          if (hit) kc++;
        }
      });
      $("kd-kcount").textContent = fmt.format(kc);
      $("kd-kdensity").textContent = pct(kc, kw.length, total);
    } else {
      $("kd-kcount").textContent = "-";
      $("kd-kdensity").textContent = "-";
      if (keywordEl.value.trim()) err = "The target keyword has no letters or digits.";
    }
    $("kd-error").textContent = err;

    var list = Object.keys(counts)
      .filter(function (p) { return n === 1 || counts[p] >= 2; })
      .sort(function (a, b) {
        return counts[b] - counts[a] || (a < b ? -1 : a > b ? 1 : 0);
      });
    var shown = list.slice(0, TOP);
    shown.forEach(function (p, i) {
      var tr = document.createElement("tr");
      cell(tr, String(i + 1), "num");
      cell(tr, p);
      cell(tr, fmt.format(counts[p]), "num");
      cell(tr, pct(counts[p], n, total), "num");
      rowsEl.appendChild(tr);
    });

    var note;
    if (!shown.length) {
      note = n === 1
        ? "Every word in this text is a stop word."
        : "No " + n + "-word phrase appears more than once.";
    } else if (list.length > TOP) {
      note = "Showing the top " + TOP + " of " + fmt.format(list.length) + ".";
    } else {
      note = "Showing all " + list.length + ".";
    }
    $("kd-note").textContent = note;
  }

  var page = window.OpenPage && OpenPage.box({
    input: $("kd-page"),
    button: $("kd-open"),
    status: $("kd-status"),
    otherwise: "You can also paste the text below.",
    run: function (p) {
      var text = OpenPage.words(p.html);
      textEl.value = text;
      update();
      return text ? "Text taken from " + p.url
        : "No text was found. Some websites add their text after the page opens; copy it from the page and paste it below.";
    }
  });
  $("kd-clear").addEventListener("click", function () {
    if (page) page.reset();
    textEl.value = "";
    update();
    textEl.focus();
  });

  [textEl, keywordEl].forEach(function (el) { el.addEventListener("input", update); });
  [nEl, stopEl].forEach(function (el) { el.addEventListener("change", update); });
  update();
})();
