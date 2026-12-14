/* Text cleaner: one-press fixes for lists and text, applied to the same box,
   with step-by-step undo. */
(function () {
  "use strict";

  /* pure:start */
  var collator = (function () {
    try { return new Intl.Collator(["ne", "en"], { numeric: true }); }
    catch (e) { return { compare: function (a, b) { return a < b ? -1 : a > b ? 1 : 0; } }; }
  })();

  // A line break at the very end closes the last line; it does not start a new one.
  function splitLines(s) {
    if (s === "") return { lines: [], tail: "" };
    var tail = s.charAt(s.length - 1) === "\n" ? "\n" : "";
    return { lines: (tail ? s.slice(0, -1) : s).split("\n"), tail: tail };
  }

  function isBlank(l) { return /^\s*$/.test(l); }
  function notBlank(l) { return !isBlank(l); }

  // The same Nepali or accented letter can be stored in two ways: compare them as equal.
  function sameKey(l) { return l.normalize ? l.normalize("NFC") : l; }

  function sortLines(lines, dir) {
    var full = lines.filter(notBlank);
    var blank = lines.filter(isBlank);
    // Leading spaces should not decide the order.
    full = full.map(function (l, i) { return { l: l, k: l.trim(), i: i }; });
    full.sort(function (a, b) { return dir * collator.compare(a.k, b.k) || a.i - b.i; });
    return full.map(function (o) { return o.l; }).concat(blank);
  }

  var DO = {
    dedupe: function (lines) {
      var seen = Object.create(null);
      return lines.filter(function (l) {
        if (isBlank(l)) return true;
        var k = sameKey(l);
        if (seen[k]) return false;
        seen[k] = true;
        return true;
      });
    },
    empty: function (lines) { return lines.filter(notBlank); },
    trim: function (lines) {
      return lines.map(function (l) { return l.trim().replace(/\s+/g, " "); });
    },
    az: function (lines) { return sortLines(lines, 1); },
    za: function (lines) { return sortLines(lines, -1); },
    reverse: function (lines) { return lines.slice().reverse(); },
    number: function (lines) {
      var n = 0;
      return lines.map(function (l) { return isBlank(l) ? l : (++n) + ". " + l; });
    }
  };

  function joinLines(lines, sep) {
    return lines.filter(notBlank).map(function (l) { return l.trim(); }).join(sep);
  }

  function replaceAll(s, find, to, matchCase) {
    var src = find.replace(/[\\^$.*+?()[\]{}|\/]/g, "\\$&");
    var flags = matchCase ? "g" : "gi", re, n = 0;
    try { re = new RegExp(src, flags + "u"); } catch (e) { re = new RegExp(src, flags); }
    var out = s.replace(re, function () { n++; return to; });
    return { text: out, count: n };
  }
  /* pure:end */

  var $ = function (id) { return document.getElementById(id); };
  var text = $("tc-text");
  var root = $("text-cleaner");
  if (!text || !root) return;

  var errEl = $("tc-error");
  var noteEl = $("tc-note");
  var undoBtn = $("tc-undo");
  var copyBtn = $("tc-copy");
  var findEl = $("tc-find");
  var fmt = new Intl.NumberFormat("en-IN");

  var history = [];     // earlier versions of the text, newest last
  var last = text.value;
  var typing = false;   // the newest history entry is from before some typing

  function plural(n, one, many) { return fmt.format(n) + " " + (n === 1 ? one : many); }
  function lineCount(s) { return splitLines(s).lines.length; }

  function remember(s) {
    history.push(s);
    if (history.length > 50) history.shift();
    undoBtn.disabled = false;
  }

  function showNow() {
    $("tc-now").textContent = text.value === "" ? "–" : fmt.format(lineCount(text.value));
  }
  function showBefore(s) {
    $("tc-before").textContent = s === null ? "–" : fmt.format(lineCount(s));
  }

  function apply(next, message) {
    var prev = text.value;
    errEl.textContent = "";
    showBefore(prev);
    if (next !== prev) {
      remember(prev);
      typing = false;
      text.value = last = next;
    }
    showNow();
    noteEl.textContent = message;
  }

  function need() {
    if (text.value !== "") return true;
    noteEl.textContent = "";
    errEl.textContent = "Type or paste some text first.";
    return false;
  }

  function message(what, before, after, changed) {
    var gone = before.length - after.length;
    if (what === "dedupe") return gone ? plural(gone, "repeated line", "repeated lines") + " removed." : "No repeated lines found.";
    if (what === "empty") return gone ? plural(gone, "empty line", "empty lines") + " removed." : "There are no empty lines.";
    if (what === "trim") return changed ? "Extra spaces removed from " + plural(changed, "line", "lines") + "." : "There are no extra spaces to remove.";
    if (!changed) return what === "number" ? "There is nothing to number." : "The lines are already in that order.";
    if (what === "az") return "Sorted A to Z.";
    if (what === "za") return "Sorted Z to A.";
    if (what === "reverse") return "Order reversed.";
    return "Lines numbered.";
  }

  Array.prototype.forEach.call(root.querySelectorAll("button[data-do]"), function (btn) {
    btn.addEventListener("click", function () {
      if (!need()) return;
      var what = btn.getAttribute("data-do");
      var parts = splitLines(text.value);
      if (what === "join") {
        var joined = joinLines(parts.lines, $("tc-sep").value);
        var n = parts.lines.filter(notBlank).length;
        apply(joined, n > 1 ? plural(n, "line", "lines") + " joined into one." : "There is only one line, so nothing to join.");
        return;
      }
      var out = DO[what](parts.lines);
      var changed = 0;
      for (var i = 0; i < out.length; i++) if (out[i] !== parts.lines[i]) changed++;
      apply(out.length ? out.join("\n") + parts.tail : "", message(what, parts.lines, out, changed));
    });
  });

  function replace() {
    if (!need()) return;
    if (findEl.value === "") {
      noteEl.textContent = "";
      errEl.textContent = "Type the words to find first.";
      findEl.focus();
      return;
    }
    var r = replaceAll(text.value, findEl.value, $("tc-replace").value, $("tc-case").checked);
    apply(r.text, r.count ? plural(r.count, "match", "matches") + " replaced." : "“" + findEl.value + "” was not found in the text.");
  }
  $("tc-replace-go").addEventListener("click", replace);
  [findEl, $("tc-replace")].forEach(function (el) {
    el.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); replace(); }
    });
    el.addEventListener("input", function () { errEl.textContent = ""; });
  });

  undoBtn.addEventListener("click", function () {
    if (!history.length) return;
    text.value = last = history.pop();
    typing = false;
    undoBtn.disabled = history.length === 0;
    errEl.textContent = "";
    noteEl.textContent = "Went back one step.";
    showBefore(null);
    showNow();
  });

  $("tc-clear").addEventListener("click", function () {
    errEl.textContent = "";
    if (text.value !== "") {
      apply("", "Cleared. Undo brings it back.");
      showBefore(null);
    }
    text.focus();
  });

  text.addEventListener("input", function () {
    // Typing after a button press becomes one undo step, so Undo never loses it silently.
    if (history.length && !typing) remember(last);
    typing = true;
    last = text.value;
    errEl.textContent = "";
    noteEl.textContent = "";
    showBefore(null);
    showNow();
  });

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

  // The browser may put text back after a reload.
  if (text.value !== "") showNow();
})();
