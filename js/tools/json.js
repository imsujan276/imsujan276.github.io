/* JSON formatter / validator / minifier. Uses the browser's own JSON parser. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var input = $("j-in");
  if (!input) return;
  var output = $("j-out");
  var msg = $("j-msg");

  function sortKeys(v) {
    if (Array.isArray(v)) return v.map(sortKeys);
    if (v && typeof v === "object") {
      var o = {};
      Object.keys(v).sort().forEach(function (k) { o[k] = sortKeys(v[k]); });
      return o;
    }
    return v;
  }

  // Turn the engine's error into "line X, column Y" where we can.
  function describe(err, text) {
    var m = /line (\d+) column (\d+)/i.exec(err.message);
    if (m) return "line " + m[1] + ", column " + m[2];
    m = /position (\d+)/i.exec(err.message);
    if (m) {
      var pos = +m[1];
      var before = text.slice(0, pos).split("\n");
      return "line " + before.length + ", column " + (before[before.length - 1].length + 1);
    }
    return null;
  }

  function bytes(s) { return new Blob([s]).size; }
  function size(n) { return n < 1024 ? n + " B" : (n / 1024).toFixed(1) + " KB"; }

  function parse() {
    var text = input.value;
    if (!text.trim()) {
      msg.className = "tool__error";
      msg.textContent = "";
      return { ok: false, empty: true };
    }
    try {
      var value = JSON.parse(text);
      msg.className = "tool__error tool__ok";
      msg.textContent = "✓ Valid JSON (" + size(bytes(text)) + ")";
      return { ok: true, value: $("j-sort").checked ? sortKeys(value) : value };
    } catch (e) {
      var where = describe(e, text);
      msg.className = "tool__error";
      msg.textContent = "Invalid JSON" + (where ? " at " + where : "") + ": " +
        e.message.replace(/^JSON\.parse: /, "")
          .replace(/\s*\(line \d+ column \d+\)/i, "")
          .replace(/\s*(in JSON )?at position \d+/i, "")
          .replace(/\s*at line \d+ column \d+ of the JSON data$/, "");
      return { ok: false };
    }
  }

  function indent() {
    var v = $("j-indent-sel").value;
    return v === "tab" ? "\t" : +v;
  }

  function format() {
    var r = parse();
    if (r.ok) output.value = JSON.stringify(r.value, null, indent());
    else if (r.empty) output.value = "";
  }

  function minify() {
    var r = parse();
    if (!r.ok) return;
    var before = bytes(input.value);
    output.value = JSON.stringify(r.value);
    var after = bytes(output.value);
    msg.textContent = "✓ Minified: " + size(before) + " → " + size(after);
  }

  function copy(text, btn) {
    var label = btn.textContent;
    function done() {
      btn.textContent = "Copied";
      setTimeout(function () { btn.textContent = label; }, 1400);
    }
    function fallback() {
      output.focus();
      output.select();
      try { document.execCommand("copy"); done(); } catch (e) { /* ignore */ }
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  }

  $("j-format").addEventListener("click", format);
  $("j-minify").addEventListener("click", minify);
  $("j-indent-sel").addEventListener("change", format);
  $("j-sort").addEventListener("change", format);
  $("j-copy").addEventListener("click", function () {
    if (output.value) copy(output.value, $("j-copy"));
  });
  $("j-clear").addEventListener("click", function () {
    input.value = "";
    output.value = "";
    msg.textContent = "";
    input.focus();
  });

  var timer;
  input.addEventListener("input", function () {
    clearTimeout(timer);
    timer = setTimeout(parse, 250);
  });

  format();
})();
