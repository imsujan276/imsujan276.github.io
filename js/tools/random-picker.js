/* Random picker: names from a list or whole numbers in a range, using
   crypto.getRandomValues with rejection sampling so every choice is equally likely. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var listEl = $("rp-list");
  if (!listEl) return;

  var fmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
  var copyText = "";

  // A whole number from 0 to n - 1, each equally likely (n up to 2^32).
  function below(n) {
    var buf = new Uint32Array(1), limit = Math.floor(4294967296 / n) * n;
    do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
    return buf[0] % n;
  }
  // From 0 to n - 1 for any n up to 2^53, built from two 32-bit draws when needed.
  function belowBig(n) {
    if (n <= 4294967296) return below(n);
    var hi = Math.ceil(n / 4294967296), v;
    do { v = below(hi) * 4294967296 + below(4294967296); } while (v >= n);
    return v;
  }

  function mode() { return document.querySelector('input[name="rp-mode"]:checked').value; }

  function names() {
    return listEl.value.split(/[\n,]+/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  function setMode() {
    var num = mode() === "numbers";
    $("rp-names").hidden = num;
    $("rp-numbers").hidden = !num;
    $("rp-sort-wrap").hidden = !num;
    $("rp-error").textContent = "";
    hint();
  }

  function hint() {
    var n = names().length;
    $("rp-list-hint").textContent = n
      ? fmt.format(n) + (n === 1 ? " name" : " names") + " in the list."
      : "Commas also separate names. Blank lines are left out.";
  }

  function show(picked, label) {
    $("rp-out-label").textContent = label;
    $("rp-out").textContent = picked.join(", ");
    copyText = picked.join("\n");
    $("rp-copy").disabled = false;
  }

  function pick() {
    var err = $("rp-error"), count = Number($("rp-count").value), repeat = $("rp-repeat").checked;
    err.textContent = "";
    $("rp-note").textContent = "";
    if (!(count >= 1 && count <= 1000 && Math.floor(count) === count)) {
      err.textContent = "Choose how many to pick: a whole number from 1 to 1,000.";
      return;
    }
    var out = [], i;
    if (mode() === "names") {
      var list = names();
      if (!list.length) { err.textContent = "Add at least one name to the list."; return; }
      if (!repeat && count > list.length) {
        err.textContent = "There are only " + list.length + " names, so you can pick at most " + list.length + " without repeats.";
        return;
      }
      if (repeat) {
        for (i = 0; i < count; i++) out.push(list[below(list.length)]);
      } else {
        // Partial Fisher-Yates shuffle.
        var a = list.slice();
        for (i = 0; i < count; i++) {
          var j = i + below(a.length - i), t = a[i];
          a[i] = a[j];
          a[j] = t;
          out.push(a[i]);
        }
      }
      show(out, count === 1 ? "Winner" : "Picked, in order drawn");
      $("rp-note").textContent = "Drawn from " + fmt.format(list.length) + (list.length === 1 ? " name." : " names.");
      return;
    }

    var minRaw = $("rp-min").value.trim(), maxRaw = $("rp-max").value.trim();
    var lo = minRaw === "" ? 1 : Number(minRaw), hi = maxRaw === "" ? 100 : Number(maxRaw);
    if (!Number.isSafeInteger(lo) || !Number.isSafeInteger(hi)) { err.textContent = "Use whole numbers for From and To."; return; }
    if (lo > hi) { var s = lo; lo = hi; hi = s; }
    var size = hi - lo + 1;
    if (!Number.isSafeInteger(size)) { err.textContent = "That range is too large."; return; }
    if (!repeat && count > size) {
      err.textContent = "There are only " + fmt.format(size) + " numbers from " + lo + " to " + hi + ", so pick at most that many without repeats.";
      return;
    }
    if (repeat) {
      for (i = 0; i < count; i++) out.push(lo + belowBig(size));
    } else {
      var seen = new Set();
      while (out.length < count) {
        var v = lo + belowBig(size);
        if (!seen.has(v)) { seen.add(v); out.push(v); }
      }
    }
    if ($("rp-sort").checked) out.sort(function (x, y) { return x - y; });
    show(out.map(function (v) { return fmt.format(v); }), count === 1 ? "Your number" : "Your numbers");
    $("rp-note").textContent = "Each whole number from " + fmt.format(lo) + " to " + fmt.format(hi) + " had the same chance.";
  }

  Array.prototype.forEach.call(document.querySelectorAll('input[name="rp-mode"]'), function (r) {
    r.addEventListener("change", setMode);
  });
  listEl.addEventListener("input", hint);
  $("rp-go").addEventListener("click", pick);
  $("rp-copy").addEventListener("click", function () {
    if (!copyText || !navigator.clipboard) return;
    var btn = this;
    navigator.clipboard.writeText(copyText).then(function () {
      btn.textContent = "Copied";
      setTimeout(function () { btn.textContent = "Copy"; }, 1500);
    });
  });
})();
