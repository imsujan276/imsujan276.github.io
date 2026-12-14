/* Lorem ipsum generator: random sentences built from the usual filler vocabulary. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var form = $("lorem");
  if (!form) return;

  var CLASSIC = "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor " +
    "incididunt ut labore et dolore magna aliqua";
  var WORDS = (CLASSIC + " ut enim ad minim veniam quis nostrud exercitation ullamco laboris nisi " +
    "aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum " +
    "eu fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui " +
    "officia deserunt mollit anim id est laborum curabitur pretium tincidunt lacus nunc " +
    "pulvinar sapien vitae mauris faucibus porta morbi tristique senectus netus malesuada fames " +
    "ac turpis egestas integer feugiat scelerisque varius vestibulum ante primis orci luctus " +
    "ultrices posuere cubilia curae donec vel pellentesque habitant nisl purus viverra accumsan " +
    "felis bibendum massa placerat duis ultricies lectus quam dignissim suspendisse potenti " +
    "nullam ornare mi eget justo laoreet aenean semper risus").split(" ");
  var CLASSIC_SENTENCE = "Lorem ipsum dolor sit amet, consectetur adipiscing elit.";

  var LIMITS = { paragraphs: 100, sentences: 500, words: 10000 };

  var countEl = $("lo-count");
  var unitEl = $("lo-unit");
  var formatEl = $("lo-format");
  var classicEl = $("lo-classic");
  var outEl = $("lo-out");
  var errEl = $("lo-error");

  function rand(min, max) { return min + Math.floor(Math.random() * (max - min + 1)); }
  function word() { return WORDS[Math.floor(Math.random() * WORDS.length)]; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  function sentence() {
    var n = rand(6, 15);
    var parts = [];
    for (var i = 0; i < n; i++) {
      var w = word();
      if (i > 0 && w === parts[i - 1]) w = word();
      parts.push(w);
    }
    // An occasional comma in the middle of longer sentences.
    if (n > 8 && Math.random() < 0.6) {
      var at = rand(2, n - 4);
      parts[at] += ",";
    }
    return cap(parts.join(" ")) + ".";
  }

  function sentences(n, classic) {
    var out = [];
    if (classic && n > 0) out.push(CLASSIC_SENTENCE);
    while (out.length < n) out.push(sentence());
    return out;
  }

  function paragraphs(n, classic) {
    var out = [];
    for (var i = 0; i < n; i++) {
      out.push(sentences(rand(4, 7), classic && i === 0).join(" "));
    }
    return out;
  }

  function words(n, classic) {
    var out = [];
    var start = classic ? CLASSIC.split(" ") : [];
    for (var i = 0; i < n; i++) out.push(i < start.length ? start[i] : word());
    return [cap(out.join(" ")) + "."];
  }

  function countWords(paras) {
    return paras.join(" ").split(/\s+/).filter(Boolean).length;
  }

  function generate() {
    var unit = unitEl.value;
    var n = Number(countEl.value);
    var max = LIMITS[unit];
    var err = "";
    if (!(n >= 1) || Math.floor(n) !== n) err = "Enter a whole number of 1 or more.";
    else if (n > max) err = "You can generate up to " + max.toLocaleString("en") + " " + unit + " at a time.";

    errEl.textContent = err;
    if (err) { outEl.value = ""; $("lo-summary").textContent = ""; return; }

    var classic = classicEl.checked;
    var paras;
    if (unit === "paragraphs") paras = paragraphs(n, classic);
    else if (unit === "sentences") paras = [sentences(n, classic).join(" ")];
    else paras = words(n, classic);

    var text;
    if (formatEl.value === "html") {
      text = paras.map(function (p) { return "<p>" + p + "</p>"; }).join("\n");
    } else {
      text = paras.join("\n\n");
    }
    outEl.value = text;
    $("lo-summary").textContent = paras.length + (paras.length === 1 ? " paragraph, " : " paragraphs, ") +
      countWords(paras).toLocaleString("en") + " words, " + text.length.toLocaleString("en") + " characters.";
  }

  function copyText(text, btn) {
    function done() {
      if (!btn.hasAttribute("data-label")) btn.setAttribute("data-label", btn.textContent);
      btn.textContent = "Copied";
      clearTimeout(btn._copyTimer);
      btn._copyTimer = setTimeout(function () {
        btn.textContent = btn.getAttribute("data-label");
      }, 1500);
    }
    function fallback() {
      outEl.focus();
      outEl.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      if (ok) done();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  }

  [countEl].forEach(function (el) { el.addEventListener("input", generate); });
  [unitEl, formatEl, classicEl].forEach(function (el) { el.addEventListener("change", generate); });
  $("lo-generate").addEventListener("click", generate);
  $("lo-copy").addEventListener("click", function () {
    if (outEl.value) copyText(outEl.value, this);
  });

  generate();
})();
