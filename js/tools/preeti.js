/* Preeti to Unicode and Unicode to Preeti.

   Preeti is an old Nepali font that draws Devanagari letters in place of the
   English ones: typing "g]kfn" in Preeti shows नेपाल. The text underneath is
   still English letters, so it breaks anywhere without the font. Converting
   maps each key to its letter and then puts the pieces in Unicode order:
   ि is typed before its letter, the र् on top ({) after it, and m changes
   the letter before it (k + m = फ). */
(function () {
  "use strict";

  // Preeti keys, longest first where one sequence contains another.
  var KEYS = [
    // Pairs built with m, the half-stroke key.
    ["pm", "ऊ"], ["em", "झ"], ["km", "फ"], ["Qm", "क्त"], ["qm", "क्र"],
    ["O{", "ई"],
    // Conjuncts and special shapes.
    ["¡", "ज्ञ्"], ["1", "ज्ञ"], ["¢", "द्घ"], ["2", "द्द"], ["4", "द्ध"], [">", "श्र"],
    ["?", "रु"], ["¿", "रू"], ["B", "द्य"], ["I", "क्ष्"], ["Q", "त्त"], ["ß", "द्म"],
    ["q", "त्र"], ["„", "ध्र"], ["‹", "ङ्घ"], ["•", "ड्ड"], ["›", "द्र"], ["§", "ट्ट"],
    ["°", "ड्ढ"], ["¶", "ठ्ठ"], ["Å", "हृ"], ["Ë", "ङ्ग"], ["Ì", "न्न"], ["Í", "ङ्क"],
    ["Î", "ङ्ख"], ["Ý", "ट्ठ"], ["å", "द्व"], ["«", "्र"], ["|", "्र"], ["Ø", "्य"],
    ["¥", "र्‍"], ["ˆ", "फ्"], ["‰", "झ्"], ["¤", "झ्"], ["´", "झ"],
    // Letters: lower case is the full letter, upper case usually the half letter.
    ["s", "क"], ["S", "क्"], ["v", "ख"], ["V", "ख्"], ["u", "ग"], ["U", "ग्"],
    ["3", "घ"], ["£", "घ्"], ["ª", "ङ"], ["r", "च"], ["R", "च्"], ["5", "छ"],
    ["h", "ज"], ["H", "ज्"], ["`", "ञ"], ["~", "ञ्"], ["6", "ट"], ["7", "ठ"],
    ["8", "ड"], ["9", "ढ"], ["0", "ण्"], ["t", "त"], ["T", "त्"], ["y", "थ"],
    ["Y", "थ्"], ["b", "द"], ["w", "ध"], ["W", "ध्"], ["g", "न"], ["G", "न्"],
    ["k", "प"], ["K", "प्"], ["a", "ब"], ["A", "ब्"], ["e", "भ"], ["E", "भ्"],
    ["d", "म"], ["D", "म्"], ["o", "य"], ["/", "र"], ["©", "र"], ["n", "ल"],
    ["N", "ल्"], ["j", "व"], ["J", "व्"], ["z", "श"], ["Z", "श्"], ["i", "ष्"],
    [";", "स"], [":", "स्"], ["x", "ह"], ["X", "ह्"],
    // Vowels and vowel signs.
    ["c", "अ"], ["O", "इ"], ["p", "उ"], ["C", "ऋ"], ["P", "ए"],
    ["f", "ा"], ["l", "ि"], ["L", "ी"], ["'", "ु"], ["\"", "ू"], ["[", "ृ"],
    ["]", "े"], ["}", "ै"], ["+", "ं"], ["F", "ँ"], ["M", "ः"], ["\\", "्"],
    ["‘", "ॅ"], ["˜", "ऽ"], ["ç", "ॐ"], ["{", "{"],
    // Digits and punctuation.
    [")", "०"], ["!", "१"], ["@", "२"], ["#", "३"], ["$", "४"], ["%", "५"],
    ["^", "६"], ["&", "७"], ["*", "८"], ["(", "९"],
    [".", "।"], ["=", "."], ["-", "("], ["_", ")"], ["<", "?"], ["÷", "/"],
    ["±", "+"], ["Ö", "="], ["Û", "!"], ["Ü", "%"], ["Ù", ";"], ["æ", "“"],
    ["Æ", "”"], ["Ú", "’"], ["…", "‘"]
  ];

  var C = "[\\u0915-\\u0939\\u0958-\\u095F]";      // a consonant (क to ह, क़ to य़)
  var CLUSTER = "(?:" + C + "़?्)*" + C + "़?";     // consonants joined by ्
  var SIGNS = "[ािीुूृेैोौंःँॅ]";

  var byKey = {}, longest = 1;
  KEYS.forEach(function (k) { byKey[k[0]] = k[1]; longest = Math.max(longest, k[0].length); });

  function toUnicode(text) {
    // m belongs to the letter before it, even when typed after its vowel sign or ्.
    var s = text;
    for (var guard = 0; guard < 4; guard++) s = s.replace(/(['"\]}fF\\|«L\[]+)m/g, "m$1");

    var out = "";
    for (var i = 0; i < s.length;) {
      var hit = null;
      for (var n = longest; n >= 1 && !hit; n--) {
        if (byKey[s.substr(i, n)] !== undefined) hit = [byKey[s.substr(i, n)], n];
      }
      if (hit) { out += hit[0]; i += hit[1]; } else { out += s[i]; i++; }
    }

    return out
      // A half letter followed by ा is the full letter: ण् + ा = ण, क्ष् + ा = क्ष.
      .replace(/्ा/g, "")
      // A vowel sign never sits next to ् in Unicode: move it to the end of the
      // joined letters (टे्र becomes ट्रे, स्ुत becomes स्तु).
      .replace(new RegExp("(" + SIGNS + "+)(्" + C + ")", "g"), "$2$1")
      .replace(new RegExp("्(" + SIGNS + "+)(" + C + ")", "g"), "्$2$1")
      // ि is typed before its letter (and the letters joined to it).
      .replace(new RegExp("ि(" + CLUSTER + ")", "g"), "$1ि")
      // { is the र् on top, typed after the syllable it sits on.
      .replace(new RegExp("(" + CLUSTER + ")(" + SIGNS + "*)\\{", "g"), "र्$1$2")
      .replace(/\{/g, "र्")
      // ं and ँ come after the vowel signs in Unicode.
      .replace(/([ंँ]+)([ािीुूृेैोौ]+)/g, "$2$1")
      // Vowels and signs built from two pieces.
      .replace(/अा/g, "आ").replace(/आे/g, "ओ").replace(/आै/g, "औ").replace(/एे/g, "ऐ")
      .replace(/ाे|ेा/g, "ो").replace(/ाै|ैा/g, "ौ")
      .replace(/ेे/g, "े").replace(/ैै/g, "ै").replace(/ंं/g, "ं").replace(/ँँ/g, "ँ")
      .replace(/ुु/g, "ु").replace(/ूू/g, "ू");
  }

  /* --- Unicode to Preeti ------------------------------------------------------ */

  // The same keys the other way round, longest Unicode first, plus the shapes
  // that are typed as two keys.
  var BACK = KEYS.filter(function (k) {
    return k[1] !== "{" && ["©", "«", "¤", "´", "Ö", "Û", "Ü", "Ù"].indexOf(k[0]) < 0;
  }).map(function (k) { return [k[1], k[0]]; }).concat([
    ["ण", "0f"], ["क्ष", "If"], ["ष", "if"], ["आ", "cf"], ["ओ", "cf]"], ["औ", "cf}"],
    ["ऐ", "P]"], ["ो", "f]"], ["ौ", "f}"], ["फ्", "ˆ"], ["झ्", "‰"], ["ॉ", "f‘"], ["ऑ", "cf‘"],
    // ्र under a letter: | under most, « under the rounded ट ठ ड ढ.
    ["ट्र", "6«"], ["ठ्र", "7«"], ["ड्र", "8«"], ["ढ्र", "9«"]
  ]);
  // Any other letter with ्र under it, such as प्र = k|. Conjuncts above win
  // (त्र = q), because the sort below keeps their earlier place on a tie.
  KEYS.forEach(function (k) {
    if (/^[\u0915-\u0939]$/.test(k[1]) && k[0].length === 1) BACK.push([k[1] + "्र", k[0] + "|"]);
  });
  BACK.sort(function (a, b) { return b[0].length - a[0].length; });

  function toPreeti(text) {
    var s = text.normalize ? text.normalize("NFC") : text;
    // Move ि in front of its syllable, and र् on top behind it, as Preeti types them.
    s = s.replace(new RegExp("र्(" + CLUSTER + ")(" + SIGNS + "*)", "g"), function (m, c, v) {
      return c + v + "{";
    });
    s = s.replace(new RegExp("(" + CLUSTER + ")ि", "g"), "ि$1");
    var out = "";
    for (var i = 0; i < s.length;) {
      var hit = null;
      for (var j = 0; j < BACK.length && !hit; j++) {
        if (s.substr(i, BACK[j][0].length) === BACK[j][0]) hit = BACK[j];
      }
      if (hit) { out += hit[1]; i += hit[0].length; } else { out += s[i]; i++; }
    }
    return out.replace(/ि/g, "l");
  }

  window.Preeti = { toUnicode: toUnicode, toPreeti: toPreeti };
  if (typeof module !== "undefined") { module.exports = window.Preeti; return; }

  /* --- Page -------------------------------------------------------------------- */

  var $ = function (id) { return document.getElementById(id); };
  var inEl = $("pr-in");
  if (!inEl) return;
  var outEl = $("pr-out");

  function dir() { return document.querySelector('input[name="pr-dir"]:checked').value; }

  function update() {
    var toUni = dir() === "unicode";
    $("pr-in-label").textContent = toUni ? "Preeti text" : "Unicode text";
    $("pr-out-label").textContent = toUni ? "Unicode text" : "Preeti text (set the font to Preeti)";
    inEl.placeholder = toUni ? "Paste Preeti text here, for example g]kfn" : "Paste Nepali Unicode text here, for example नेपाल";
    outEl.value = inEl.value ? (toUni ? toUnicode(inEl.value) : toPreeti(inEl.value)) : "";
    $("pr-copy").disabled = $("pr-swap").disabled = !outEl.value;
    var words = outEl.value.trim() ? outEl.value.trim().split(/\s+/).length : 0;
    $("pr-count").textContent = words ? words + (words === 1 ? " word" : " words") + " converted." : "";
  }

  Array.prototype.forEach.call(document.querySelectorAll('input[name="pr-dir"]'), function (r) {
    r.addEventListener("change", update);
  });
  inEl.addEventListener("input", update);
  $("pr-clear").addEventListener("click", function () { inEl.value = ""; update(); inEl.focus(); });
  // Put the result in the first box and flip the direction, to check it or convert back.
  $("pr-swap").addEventListener("click", function () {
    var next = dir() === "unicode" ? "preeti" : "unicode";
    inEl.value = outEl.value;
    document.querySelector('input[name="pr-dir"][value="' + next + '"]').checked = true;
    update();
  });
  $("pr-copy").addEventListener("click", function () {
    var btn = this;
    var done = function () { btn.textContent = "Copied"; setTimeout(function () { btn.textContent = "Copy result"; }, 1500); };
    if (navigator.clipboard) navigator.clipboard.writeText(outEl.value).then(done);
    else { outEl.select(); document.execCommand("copy"); done(); }
  });
  update();
})();
