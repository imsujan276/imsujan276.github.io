/* Case converter: UPPER, lower, Title, Sentence, camel, Pascal, snake, kebab,
   CONSTANT and alternating case, with live counts. Converts in place. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var text = $("case-text");
  var root = $("case");
  if (!text || !root) return;

  // Unicode-aware patterns where supported; ASCII/Latin/Devanagari fallback otherwise.
  function re(unicodeSrc, fallback) {
    try { return new RegExp(unicodeSrc, "gu"); } catch (e) { return fallback; }
  }
  var WORD = re("[\\p{L}\\p{M}\\p{N}]+", /[A-Za-z0-9À-ɏऀ-ॿ]+/g);
  var TITLE_WORD = re("[\\p{L}\\p{M}\\p{N}'’]+", /[A-Za-z0-9À-ɏऀ-ॿ'’]+/g);
  var LOWER_UPPER = re("(\\p{Ll}|\\p{N})(\\p{Lu})", /([a-z0-9])([A-Z])/g);
  var ACRONYM = re("(\\p{Lu}+)(\\p{Lu}\\p{Ll})", /([A-Z]+)([A-Z][a-z])/g);
  var SENTENCE_START = re("(^|[.!?]\\s+|\\n\\s*)(\\p{L})", /(^|[.!?]\s+|\n\s*)([A-Za-zÀ-ɏ])/g);
  var LONE_I = re("(^|[^\\p{L}\\p{N}_])i(?=$|[^\\p{L}\\p{N}_])", /(^|[^A-Za-z0-9_])i(?=$|[^A-Za-z0-9_])/g);
  var APOS = /['’]/g;

  var MINOR = {};
  ("a an the and but or nor for so yet as at by in of off on per to up via").split(" ")
    .forEach(function (w) { MINOR[w] = true; });

  function cap(w) { return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(); }

  function words(line) {
    return line.replace(APOS, "").replace(LOWER_UPPER, "$1 $2").replace(ACRONYM, "$1 $2")
      .match(WORD) || [];
  }

  function perLine(s, fn) {
    return s.split(/\r?\n/).map(function (line) {
      var w = words(line);
      return w.length ? fn(w) : "";
    }).join("\n");
  }

  function lowerAll(w) { return w.map(function (x) { return x.toLowerCase(); }); }

  var CONVERT = {
    upper: function (s) { return s.toUpperCase(); },
    lower: function (s) { return s.toLowerCase(); },
    title: function (s) {
      return s.split("\n").map(function (line) {
        line = line.toLowerCase();
        var total = (line.match(TITLE_WORD) || []).length, i = 0;
        return line.replace(TITLE_WORD, function (w) {
          i++;
          return (MINOR[w] && i !== 1 && i !== total) ? w : cap(w);
        });
      }).join("\n");
    },
    sentence: function (s) {
      return s.toLowerCase()
        .replace(SENTENCE_START, function (m, pre, ch) { return pre + ch.toUpperCase(); })
        .replace(LONE_I, "$1I");
    },
    camel: function (s) {
      return perLine(s, function (w) {
        w = lowerAll(w);
        return w[0] + w.slice(1).map(cap).join("");
      });
    },
    pascal: function (s) { return perLine(s, function (w) { return w.map(cap).join(""); }); },
    snake: function (s) { return perLine(s, function (w) { return lowerAll(w).join("_"); }); },
    kebab: function (s) { return perLine(s, function (w) { return lowerAll(w).join("-"); }); },
    constant: function (s) {
      return perLine(s, function (w) {
        return w.map(function (x) { return x.toUpperCase(); }).join("_");
      });
    },
    alternating: function (s) {
      var out = "", upper = false;
      for (var i = 0; i < s.length; i++) {
        var c = s.charAt(i), u = c.toUpperCase(), l = c.toLowerCase();
        if (u !== l) { out += upper ? u : l; upper = !upper; } else { out += c; }
      }
      return out;
    }
  };

  // Undo history for conversions and Clear (typing uses the browser's own undo).
  var history = [];
  var undoBtn = $("case-undo");
  var errEl = $("case-error");

  function setText(v) {
    if (v === text.value) return;
    history.push(text.value);
    if (history.length > 50) history.shift();
    text.value = v;
    undoBtn.disabled = false;
    count();
  }

  var fmt = new Intl.NumberFormat("en-IN");
  // Count code points, so an emoji stored as a surrogate pair counts once.
  function codePoints(s) {
    return s.length - (s.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g) || []).length;
  }
  function count() {
    var s = text.value;
    $("case-chars").textContent = fmt.format(codePoints(s));
    $("case-nospace").textContent = fmt.format(codePoints(s.replace(/\s+/g, "")));
    $("case-words").textContent = fmt.format((s.match(/\S+/g) || []).length);
    $("case-lines").textContent = fmt.format(s === "" ? 0 : s.split("\n").length);
  }

  Array.prototype.forEach.call(root.querySelectorAll("button[data-case]"), function (btn) {
    btn.addEventListener("click", function () {
      if (text.value === "") { errEl.textContent = "Type or paste some text first."; return; }
      errEl.textContent = "";
      setText(CONVERT[btn.getAttribute("data-case")](text.value));
    });
  });

  undoBtn.addEventListener("click", function () {
    if (!history.length) return;
    text.value = history.pop();
    undoBtn.disabled = history.length === 0;
    errEl.textContent = "";
    count();
  });

  $("case-clear").addEventListener("click", function () {
    errEl.textContent = "";
    if (text.value !== "") setText("");
    text.focus();
  });

  var copyBtn = $("case-copy");
  function copied() {
    copyBtn.textContent = "Copied";
    setTimeout(function () { copyBtn.textContent = "Copy"; }, 1500);
  }
  function fallbackCopy() {
    text.focus();
    text.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    if (ok) copied();
    else errEl.textContent = "Could not copy automatically. The text is selected: press Ctrl+C (or Cmd+C).";
  }
  copyBtn.addEventListener("click", function () {
    if (text.value === "") { errEl.textContent = "There is nothing to copy yet."; return; }
    errEl.textContent = "";
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text.value).then(copied, fallbackCopy);
    } else {
      fallbackCopy();
    }
  });

  text.addEventListener("input", function () {
    history = [];
    undoBtn.disabled = true;
    errEl.textContent = "";
    count();
  });

  count();
})();
