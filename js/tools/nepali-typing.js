/* Romanized Nepali typing: English letters become Nepali Unicode as you type,
   by sound. "namaste" -> नमस्ते, "nepaal" -> नेपाल.

   A letter with no vowel after it joins the next letter (s + t = स्त), and a
   letter at the end of a word is written in full. Text in {curly brackets}
   is left in English. */
(function () {
  "use strict";

  var CONS = {
    "k": "क", "kh": "ख", "g": "ग", "gh": "घ", "Ng": "ङ",
    "ch": "च", "c": "च", "chh": "छ", "Ch": "छ", "j": "ज", "jh": "झ", "z": "ज", "Yn": "ञ",
    "T": "ट", "Th": "ठ", "D": "ड", "Dh": "ढ", "N": "ण",
    "t": "त", "th": "थ", "d": "द", "dh": "ध", "n": "न",
    "p": "प", "ph": "फ", "f": "फ", "b": "ब", "bh": "भ", "m": "म",
    "y": "य", "r": "र", "l": "ल", "w": "व", "v": "व", "W": "व",
    "sh": "श", "S": "श", "Sh": "ष", "s": "स", "h": "ह", "q": "क",
    "x": "क्ष", "ksh": "क्ष", "gy": "ज्ञ", "GY": "ज्ञ"
  };
  // Vowel: [on its own, as a sign after a letter]
  var VOW = {
    "a": ["अ", ""], "aa": ["आ", "ा"], "A": ["आ", "ा"],
    "i": ["इ", "ि"], "ii": ["ई", "ी"], "ee": ["ई", "ी"], "I": ["ई", "ी"],
    "u": ["उ", "ु"], "uu": ["ऊ", "ू"], "oo": ["ऊ", "ू"], "U": ["ऊ", "ू"],
    "e": ["ए", "े"], "ai": ["ऐ", "ै"], "E": ["ऐ", "ै"], "o": ["ओ", "ो"], "au": ["औ", "ौ"], "O": ["औ", "ौ"],
    "R": ["ऋ", "ृ"], "rri": ["ऋ", "ृ"]
  };
  var MARK = { "M": "ं", "~": "ँ", "H": "ः", "\\": "्", "OM": "ॐ" };
  var DIGITS = "०१२३४५६७८९";

  var LONGEST = 3;

  function toNepali(text, opts) {
    opts = opts || {};
    var out = "", afterCons = false, i = 0;
    function look(table) {
      for (var n = LONGEST; n >= 1; n--) {
        var bit = text.substr(i, n);
        if (bit.length === n && Object.prototype.hasOwnProperty.call(table, bit)) return bit;
      }
      return null;
    }
    while (i < text.length) {
      var ch = text[i];
      if (ch === "{") {                       // {English} stays as it is
        var end = text.indexOf("}", i + 1);
        if (end < 0) end = text.length;
        out += text.slice(i + 1, end);
        i = end + 1;
        afterCons = false;
        continue;
      }
      var m = look(MARK);
      if (m && !(m === "OM" && afterCons)) {
        out += MARK[m];
        i += m.length;
        afterCons = false;
        continue;
      }
      // Try a consonant and a vowel at this point and take the longer match,
      // so "chh" is छ and "ai" is ै.
      var c = look(CONS), v = look(VOW);
      if (c && (!v || c.length >= v.length)) {
        if (afterCons) out += "्";
        out += CONS[c];
        i += c.length;
        afterCons = true;
        continue;
      }
      if (v) {
        out += afterCons ? VOW[v][1] : VOW[v][0];
        i += v.length;
        afterCons = false;
        continue;
      }
      if (/[0-9]/.test(ch) && opts.digits) out += DIGITS[+ch];
      else if (ch === "." && !/[0-9]/.test(text[i + 1] || "") && opts.danda !== false) out += text[i + 1] === "." ? (i++, "॥") : "।";
      else out += ch;
      i++;
      afterCons = false;
    }
    return out;
  }

  window.NepaliTyping = { toNepali: toNepali };
  if (typeof module !== "undefined") { module.exports = window.NepaliTyping; return; }

  /* --- Page -------------------------------------------------------------------- */

  var $ = function (id) { return document.getElementById(id); };
  var inEl = $("nt-in");
  if (!inEl) return;
  var outEl = $("nt-out"), digitsEl = $("nt-digits");

  function update() {
    outEl.value = toNepali(inEl.value, { digits: digitsEl.checked });
    $("nt-copy").disabled = !outEl.value;
    try { localStorage.setItem("nt-text", inEl.value); } catch (e) { /* private mode */ }
  }

  inEl.addEventListener("input", update);
  digitsEl.addEventListener("change", update);
  $("nt-clear").addEventListener("click", function () { inEl.value = ""; update(); inEl.focus(); });
  $("nt-copy").addEventListener("click", function () {
    var btn = this;
    var done = function () { btn.textContent = "Copied"; setTimeout(function () { btn.textContent = "Copy Nepali text"; }, 1500); };
    if (navigator.clipboard) navigator.clipboard.writeText(outEl.value).then(done);
    else { outEl.select(); document.execCommand("copy"); done(); }
  });

  // Keep what was typed if the page is closed by mistake (only on this device).
  try { var saved = localStorage.getItem("nt-text"); if (saved) inEl.value = saved; } catch (e) { /* private mode */ }
  update();
})();
