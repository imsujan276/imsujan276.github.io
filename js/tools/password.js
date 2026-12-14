/* Password generator: crypto.getRandomValues with rejection sampling,
   one character from each chosen set, then a Fisher-Yates shuffle. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var form = $("pw");
  if (!form) return;

  var cryptoObj = window.crypto || window.msCrypto;

  var SETS = {
    upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    lower: "abcdefghijklmnopqrstuvwxyz",
    digits: "0123456789",
    symbols: "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~"
  };
  var SIMILAR = "0O1lI";
  var ORDER = ["upper", "lower", "digits", "symbols"];

  var lengthEl = $("pw-length");
  var countEl = $("pw-count");
  var out = $("pw-out");
  var errEl = $("pw-error");
  var current = [];

  // Uniform integer in [0, n) with no modulo bias: reject values in the
  // incomplete final block of the 32-bit range and draw again.
  var buf = new Uint32Array(64);
  var bufPos = buf.length;
  function rand32() {
    if (bufPos >= buf.length) {
      cryptoObj.getRandomValues(buf);
      bufPos = 0;
    }
    return buf[bufPos++];
  }
  function randomInt(n) {
    var range = 4294967296;
    var limit = range - (range % n);
    var x;
    do { x = rand32(); } while (x >= limit);
    return x % n;
  }

  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = randomInt(i + 1);
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  function chosenSets() {
    var noSimilar = $("pw-similar").checked;
    var sets = [];
    ORDER.forEach(function (key) {
      if (!$("pw-" + key).checked) return;
      var chars = SETS[key];
      if (noSimilar) {
        chars = chars.split("").filter(function (c) {
          return SIMILAR.indexOf(c) === -1;
        }).join("");
      }
      sets.push(chars);
    });
    return sets;
  }

  function makePassword(len, sets) {
    var pool = sets.join("");
    var chars = [];
    sets.forEach(function (s) { chars.push(s.charAt(randomInt(s.length))); });
    while (chars.length < len) chars.push(pool.charAt(randomInt(pool.length)));
    return shuffle(chars).join("");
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
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "0";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      if (ok) done();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  }

  function render(list) {
    out.textContent = "";
    list.forEach(function (pw, i) {
      var li = document.createElement("li");
      li.className = "copy-line";
      var label = document.createElement("span");
      label.className = "copy-line__label";
      label.textContent = "Password " + (i + 1);
      var code = document.createElement("code");
      code.textContent = pw;
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "copy-btn";
      btn.textContent = "Copy";
      btn.setAttribute("aria-label", "Copy password " + (i + 1));
      btn.addEventListener("click", function () { copyText(pw, btn); });
      li.appendChild(label);
      li.appendChild(code);
      li.appendChild(btn);
      out.appendChild(li);
    });
  }

  function clearStats() {
    ["pw-bits", "pw-pool", "pw-len-out"].forEach(function (id) { $(id).textContent = "–"; });
  }

  function generate() {
    var len = parseInt(lengthEl.value, 10);
    var count = parseInt(countEl.value, 10);
    $("pw-length-val").textContent = String(len);
    var err = "";
    var sets = chosenSets();

    if (!cryptoObj || !cryptoObj.getRandomValues) {
      err = "Your browser does not provide a secure random number generator, so no passwords were made.";
    } else if (!sets.length) {
      err = "Tick at least one character type.";
    } else if (!(count >= 1 && count <= 50)) {
      err = "Choose between 1 and 50 passwords.";
    } else if (!(len >= 8 && len <= 128)) {
      err = "Choose a length between 8 and 128.";
    }

    errEl.textContent = err;
    if (err) { out.textContent = ""; current = []; clearStats(); return; }

    var poolSize = sets.join("").length;
    var bits = len * Math.log(poolSize) / Math.LN2;
    $("pw-bits").textContent = bits.toFixed(1) + " bits";
    $("pw-pool").textContent = poolSize + " characters";
    $("pw-len-out").textContent = String(len);

    current = [];
    for (var i = 0; i < count; i++) current.push(makePassword(len, sets));
    render(current);
  }

  lengthEl.addEventListener("input", generate);
  countEl.addEventListener("input", generate);
  ["pw-upper", "pw-lower", "pw-digits", "pw-symbols", "pw-similar"].forEach(function (id) {
    $(id).addEventListener("change", generate);
  });
  $("pw-generate").addEventListener("click", generate);
  $("pw-copy-all").addEventListener("click", function () {
    if (current.length) copyText(current.join("\n"), this);
  });

  generate();
})();
