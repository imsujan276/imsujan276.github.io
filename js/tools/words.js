/* Word counter: words, characters, sentences, paragraphs, reading time. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var input = $("w-in");
  if (!input) return;

  var hasSegmenter = typeof Intl !== "undefined" && typeof Intl.Segmenter === "function";
  var graphemes = hasSegmenter ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;

  // A "word" is a run of letters, marks (Devanagari vowel signs, virama), numbers,
  // joined by apostrophes or hyphens.
  var WORD = /[\p{L}\p{M}\p{N}]+(?:['’\-][\p{L}\p{M}\p{N}]+)*/gu;

  var STOP = ("a an and are as at be but by for from has have i in is it its of on or that the " +
    "this to was were will with you your we our they their he she his her not so if then than " +
    "can do does did been also into about there what which who when where how all any more").split(" ");
  var stopSet = {};
  STOP.forEach(function (w) { stopSet[w] = true; });

  var fmt = new Intl.NumberFormat("en-IN");

  function countChars(text) {
    if (!graphemes) return Array.from(text).length;
    var n = 0;
    var it = graphemes.segment(text)[Symbol.iterator]();
    while (!it.next().done) n++;
    return n;
  }

  function duration(words, wpm) {
    var secs = Math.round((words / wpm) * 60);
    if (secs < 60) return secs + " sec";
    var m = Math.floor(secs / 60), s = secs % 60;
    if (m < 60) return m + " min" + (s ? " " + s + " sec" : "");
    return Math.floor(m / 60) + " hr " + (m % 60) + " min";
  }

  function update() {
    var text = input.value;
    var words = text.match(WORD) || [];
    var trimmed = text.trim();

    var sentences = trimmed
      ? trimmed.split(/[.!?।॥]+(?=\s|$)/).filter(function (s) { return /[\p{L}\p{N}]/u.test(s); }).length
      : 0;
    var paras = trimmed
      ? trimmed.split(/\n\s*\n/).filter(function (p) { return p.trim(); }).length
      : 0;

    $("w-words").textContent = fmt.format(words.length);
    $("w-chars").textContent = fmt.format(countChars(text));
    $("w-nospace").textContent = fmt.format(countChars(text.replace(/\s+/g, "")));
    $("w-sentences").textContent = fmt.format(sentences);
    $("w-paras").textContent = fmt.format(paras);
    $("w-read").textContent = duration(words.length, 238);
    $("w-speak").textContent = duration(words.length, 130);

    var freq = {};
    words.forEach(function (w) {
      var k = w.toLowerCase();
      if (stopSet[k] || (k.length < 3 && /^[a-z0-9]+$/.test(k))) return;
      freq[k] = (freq[k] || 0) + 1;
    });
    var top = Object.keys(freq)
      .sort(function (a, b) { return freq[b] - freq[a] || (a < b ? -1 : 1); })
      .slice(0, 10);

    var box = $("w-top");
    if (!top.length) {
      box.textContent = "Common short words like “the” and “and” are left out.";
      return;
    }
    box.textContent = top.map(function (w) { return w + " (" + freq[w] + ")"; }).join(" · ");
  }

  $("w-clear").addEventListener("click", function () {
    input.value = "";
    update();
    input.focus();
  });

  input.addEventListener("input", update);
  update();
})();
