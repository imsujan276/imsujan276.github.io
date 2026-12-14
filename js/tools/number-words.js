/* Number to words: lakh/crore and million/billion in English, and Nepali.
   Works on the digits as text, so large amounts stay exact. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var input = $("nw-in");
  if (!input) return;
  var list = $("nw-out");

  var ONES = ("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen " +
    "sixteen seventeen eighteen nineteen").split(" ");
  var TENS = ",,twenty,thirty,forty,fifty,sixty,seventy,eighty,ninety".split(",");
  // Nepali has its own word for every number up to 99.
  var NE = ("शून्य एक दुई तीन चार पाँच छ सात आठ नौ दश एघार बाह्र तेह्र चौध पन्ध्र सोह्र सत्र अठार उन्नाइस " +
    "बीस एक्काइस बाइस तेइस चौबीस पच्चीस छब्बीस सत्ताइस अट्ठाइस उनन्तीस " +
    "तीस एकतीस बत्तीस तेत्तीस चौँतीस पैँतीस छत्तीस सैँतीस अठतीस उनन्चालीस " +
    "चालीस एकचालीस बयालीस त्रिचालीस चवालीस पैँतालीस छयालीस सतचालीस अठचालीस उनन्चास " +
    "पचास एकाउन्न बाउन्न त्रिपन्न चवन्न पचपन्न छपन्न सन्ताउन्न अन्ठाउन्न उनन्साठी " +
    "साठी एकसट्ठी बयसट्ठी त्रिसट्ठी चौसट्ठी पैँसट्ठी छयसट्ठी सतसट्ठी अठसट्ठी उनन्सत्तरी " +
    "सत्तरी एकहत्तर बहत्तर त्रिहत्तर चौहत्तर पचहत्तर छयहत्तर सतहत्तर अठहत्तर उनासी " +
    "असी एकासी बयासी त्रियासी चौरासी पचासी छयासी सतासी अठासी उनान्नब्बे " +
    "नब्बे एकानब्बे बयानब्बे त्रियानब्बे चौरानब्बे पन्चानब्बे छयानब्बे सन्तानब्बे अन्ठानब्बे उनान्सय").split(" ");

  // South Asian groups: the last three digits, then pairs.
  var EN_IN = ["", "thousand", "lakh", "crore", "arab", "kharab"];
  var NE_IN = ["", "हजार", "लाख", "करोड", "अर्ब", "खर्ब"];
  var EN_US = ["", "thousand", "million", "billion", "trillion"];

  function two(n) { return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? "-" + ONES[n % 10] : ""); }
  function three(n) {
    var h = Math.floor(n / 100), r = n % 100;
    return (h ? ONES[h] + " hundred" + (r ? " " : "") : "") + (r || !h ? two(r) : "");
  }
  function threeNe(n) {
    var h = Math.floor(n / 100), r = n % 100;
    return (h ? NE[h] + " सय" + (r ? " " : "") : "") + (r || !h ? NE[r] : "");
  }

  // "123456789" -> groups from the right: [789, 56, 34, 12] for pairs.
  function groups(s, size) {
    var out = [parseInt(s.slice(-3), 10)];
    s = s.slice(0, -3);
    while (s) { out.push(parseInt(s.slice(-size), 10)); s = s.slice(0, -size); }
    return out;
  }

  function words(s, size, names, small) {
    if (/^0+$/.test(s)) return small(0);
    var g = groups(s, size), out = [];
    for (var i = g.length - 1; i >= 0; i--) {
      if (g[i]) out.push(small(g[i]) + (names[i] ? " " + names[i] : ""));
    }
    return out.join(" ");
  }

  function commas(s, size) {
    var out = s.slice(-3);
    s = s.slice(0, -3);
    while (s) { out = s.slice(-size) + "," + out; s = s.slice(0, -size); }
    return out;
  }

  function toNepaliDigits(s) { return s.replace(/\d/g, function (d) { return "०१२३४५६७८९".charAt(+d); }); }
  function title(s) { return s.replace(/(^|[\s-])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); }); }

  // Reads 1,25,000.50 or १,२५,०००.५०; gives { whole, paisa } as text, or an error.
  function read(text) {
    var s = text.replace(/[०-९]/g, function (d) { return "०१२३४५६७८९".indexOf(d); })
      .replace(/^\s*(rs\.?|npr|रु\.?)\s*/i, "").replace(/[,\s]/g, "").replace(/\/-$/, "");
    if (!s) return null;
    if (/^-/.test(s)) return { error: "Use a number of zero or more." };
    var m = /^(\d*)(?:\.(\d*))?$/.exec(s);
    if (!m || (!m[1] && !m[2])) return { error: "Use numbers only, such as 125000 or 1,25,000.50." };
    if ((m[2] || "").length > 2) return { error: "Use at most two digits after the point, for paisa." };
    var whole = (m[1] || "0").replace(/^0+(?=\d)/, "");
    if (whole.length > 13) return { error: "The largest number is 99,99,99,99,99,999 (99 kharab)." };
    return { whole: whole, paisa: parseInt(((m[2] || "") + "00").slice(0, 2), 10) };
  }

  function add(label, text, big) {
    var li = document.createElement("li");
    li.className = "copy-line";
    var l = document.createElement("span");
    l.className = "copy-line__label";
    l.textContent = label;
    var t = document.createElement("span");
    t.className = "words-text" + (big ? " words-text--main" : "");
    t.textContent = text;
    var b = document.createElement("button");
    b.type = "button";
    b.className = "copy-btn";
    b.textContent = "Copy";
    b.setAttribute("aria-label", "Copy: " + label);
    b.addEventListener("click", function () { copy(text, b); });
    li.appendChild(l);
    li.appendChild(t);
    li.appendChild(b);
    list.appendChild(li);
  }

  function copy(text, btn) {
    var done = function () { btn.textContent = "Copied"; setTimeout(function () { btn.textContent = "Copy"; }, 1500); };
    var old = function () {
      var a = document.createElement("textarea");
      a.value = text;
      a.style.cssText = "position:fixed;top:0;opacity:0";
      document.body.appendChild(a);
      a.select();
      try { if (document.execCommand("copy")) done(); } catch (e) { /* copying is blocked */ }
      a.remove();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, old);
    else old();
  }

  function update() {
    var n = read(input.value);
    $("nw-error").textContent = n && n.error ? n.error : "";
    list.textContent = "";
    if (!n || n.error) return;

    var en = words(n.whole, 2, EN_IN, three), ne = words(n.whole, 2, NE_IN, threeNe);
    var us = words(n.whole, 3, EN_US, three);
    var dec = n.paisa ? "." + ("0" + n.paisa).slice(-2) : "";
    if ($("nw-kind").value === "money") {
      add("For a cheque", "Rupees " + title(en) + (n.paisa ? " and " + title(two(n.paisa)) + " Paisa" : "") + " Only", true);
      add("Nepali", "अक्षरेपी " + ne + " रुपैयाँ" + (n.paisa ? " " + NE[n.paisa] + " पैसा" : "") + " मात्र", true);
      add("International", title(us) + " Rupees" + (n.paisa ? " and " + title(two(n.paisa)) + " Paisa" : ""));
    } else {
      var digits = n.paisa ? ("0" + n.paisa).slice(-2).replace(/0$/, "").split("") : [];
      var tail = digits.length ? " point " + digits.map(function (d) { return ONES[+d]; }).join(" ") : "";
      var tailNe = digits.length ? " दशमलव " + digits.map(function (d) { return NE[+d]; }).join(" ") : "";
      add("English", title(en + tail), true);
      add("Nepali", ne + tailNe, true);
      add("International", title(us + tail));
    }
    add("With commas", commas(n.whole, 2) + dec);
    add("Nepali digits", toNepaliDigits(commas(n.whole, 2) + dec));
    if (n.whole.length > 5) add("Western commas", commas(n.whole, 3) + dec);
  }

  input.addEventListener("input", update);
  $("nw-kind").addEventListener("change", update);
  update();
})();
