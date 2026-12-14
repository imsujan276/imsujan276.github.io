/* Slug generator: text to URL slug, one slug per input line. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var inEl = $("sl-in");
  if (!inEl) return;
  var outEl = $("sl-out");
  var sepEl = $("sl-sep");
  var maxEl = $("sl-max");
  var scriptEl = $("sl-script");
  var lowerEl = $("sl-lower");
  var stopEl = $("sl-stop");

  // Letters that NFD does not split into base letter + accent.
  var SPECIAL = {
    "ß": "ss", "ẞ": "SS",
    "æ": "ae", "Æ": "AE",
    "œ": "oe", "Œ": "OE",
    "ø": "o", "Ø": "O",
    "ł": "l", "Ł": "L",
    "đ": "d", "Đ": "D",
    "ð": "d", "Ð": "D",
    "þ": "th", "Þ": "TH",
    "ı": "i"
  };

  var STOP = {};
  ("a an the and or but nor of to in on at by for with from as into onto than then so " +
    "is are was were be been being it its this that these those")
    .split(" ").forEach(function (w) { STOP[w] = true; });

  // Splits on anything that is not a letter, combining mark or digit (any script).
  // Built at run time so a browser without Unicode property escapes falls back
  // to Latin-only instead of failing to load the whole script.
  var UNICODE_SPLIT = null;
  try {
    UNICODE_SPLIT = new RegExp("[^\\p{L}\\p{M}\\p{N}]+", "u");
  } catch (e) {
    UNICODE_SPLIT = null;
  }

  function slugify(line, opts) {
    var s = line.replace(/&/g, " and ");
    s = s.replace(/[ßẞæÆœŒøØłŁđĐðÐþÞı]/g,
      function (c) { return SPECIAL[c]; });
    // Strip accents from Latin letters: decompose, then drop combining diacritical marks.
    s = s.normalize("NFD").replace(/[̀-ͯ]/g, "").normalize("NFC");
    // Drop apostrophes inside words: don't -> dont.
    s = s.replace(/['’ʼ]/g, "");
    if (opts.lower) s = s.toLowerCase();

    var words = (opts.keep && UNICODE_SPLIT)
      ? s.split(UNICODE_SPLIT)
      : s.split(/[^A-Za-z0-9]+/);
    words = words.filter(Boolean);

    if (opts.stop) {
      var kept = words.filter(function (w) { return !STOP[w.toLowerCase()]; });
      if (kept.length) words = kept; // never remove every word
    }

    var slug = words.join(opts.sep);
    if (opts.max > 0 && slug.length > opts.max) {
      var out = "";
      for (var i = 0; i < words.length; i++) {
        var next = out ? out + opts.sep + words[i] : words[i];
        if (next.length > opts.max) break;
        out = next;
      }
      // A first word longer than the limit is cut.
      slug = out || Array.from(words[0]).slice(0, opts.max).join("");
    }
    return slug;
  }

  function update() {
    var max = parseInt(maxEl.value, 10);
    var err = "";
    if (maxEl.value.trim() !== "" && !(max >= 0)) {
      err = "Max length must be 0 or a positive whole number.";
      max = 0;
    }
    var opts = {
      sep: sepEl.value,
      lower: lowerEl.checked,
      stop: stopEl.checked,
      keep: scriptEl.value === "keep",
      max: max || 0
    };

    var lines = inEl.value.split(/\r?\n/);
    var out = [];
    var empty = 0;
    lines.forEach(function (line) {
      if (!line.trim()) return;
      var slug = slugify(line, opts);
      if (!slug) empty++;
      out.push(slug);
    });

    if (!err && empty) {
      err = (empty === 1 ? "One line has" : empty + " lines have") +
        " no Latin letters or digits, so the slug is empty." +
        (opts.keep ? "" : " Choose “Keep them as they are” to keep Nepali or other scripts, or write an English slug.");
    }
    if (opts.keep && !UNICODE_SPLIT && !err) {
      err = "This browser cannot keep non-Latin letters, so they were removed.";
    }
    $("sl-error").textContent = err;
    outEl.value = out.join("\n");
  }

  function copyText(text, btn) {
    var label = btn.getAttribute("data-label") || btn.textContent;
    btn.setAttribute("data-label", label);
    function done() {
      btn.textContent = "Copied";
      setTimeout(function () { btn.textContent = label; }, 1500);
    }
    function fallback() {
      outEl.focus();
      outEl.select();
      try {
        if (document.execCommand("copy")) done();
      } catch (e) { /* the text stays selected so the user can copy it */ }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  }

  $("sl-copy").addEventListener("click", function () {
    copyText(outEl.value, this);
  });

  [inEl, maxEl].forEach(function (el) { el.addEventListener("input", update); });
  [sepEl, scriptEl, lowerEl, stopEl].forEach(function (el) {
    el.addEventListener("change", update);
  });
  update();
})();
