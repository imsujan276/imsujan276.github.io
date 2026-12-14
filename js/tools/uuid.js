/* UUID generator (v4 and v7, RFC 9562) and validator. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var form = $("uuid");
  if (!form) return;

  var cryptoObj = window.crypto || window.msCrypto;
  var HEX = [];
  for (var i = 0; i < 256; i++) HEX.push((i + 256).toString(16).slice(1));

  function randomBytes(n) {
    var b = new Uint8Array(n);
    cryptoObj.getRandomValues(b);
    return b;
  }

  function bytesToUuid(b) {
    var h = "";
    for (var i = 0; i < 16; i++) {
      h += HEX[b[i]];
      if (i === 3 || i === 5 || i === 7 || i === 9) h += "-";
    }
    return h;
  }

  // Version 4: crypto.randomUUID where available (secure contexts only),
  // otherwise 16 random bytes with the version and variant bits set.
  function uuid4() {
    if (typeof cryptoObj.randomUUID === "function") {
      try { return cryptoObj.randomUUID(); } catch (e) { /* fall through */ }
    }
    var b = randomBytes(16);
    b[6] = (b[6] & 0x0f) | 0x40; // version 4
    b[8] = (b[8] & 0x3f) | 0x80; // variant 10xx
    return bytesToUuid(b);
  }

  // Version 7: 48-bit big-endian Unix time in ms, version 7, 12 bits rand_a,
  // variant 10, 62 bits rand_b. Within one millisecond the 74 random bits are
  // incremented by one so a batch stays in creation order.
  var lastMs = -1;
  var lastRand = null; // 10 bytes: [0] 4 bits, [1] 8 bits (rand_a); [2] 6 bits, [3..9] 8 bits (rand_b)

  function freshRand() {
    var r = randomBytes(10);
    r[0] &= 0x0f;
    r[2] &= 0x3f;
    return r;
  }

  function incrementRand(r) {
    var max = [0x10, 0x100, 0x40, 0x100, 0x100, 0x100, 0x100, 0x100, 0x100, 0x100];
    for (var i = 9; i >= 0; i--) {
      var next = r[i] + 1; // compute before storing: Uint8Array would wrap 255 + 1 to 0
      if (next < max[i]) { r[i] = next; return true; }
      r[i] = 0;
    }
    return false; // overflowed all 74 bits
  }

  function uuid7() {
    var ms = Date.now();
    if (ms > lastMs) {
      lastMs = ms;
      lastRand = freshRand();
    } else if (!incrementRand(lastRand)) {
      lastMs += 1; // borrow the next millisecond rather than repeat a value
      lastRand = freshRand();
    }
    var b = new Uint8Array(16);
    var t = lastMs;
    for (var i = 5; i >= 0; i--) {
      b[i] = t % 256;
      t = Math.floor(t / 256);
    }
    b[6] = 0x70 | lastRand[0];
    b[7] = lastRand[1];
    b[8] = 0x80 | lastRand[2];
    for (var j = 3; j < 10; j++) b[j + 6] = lastRand[j];
    return bytesToUuid(b);
  }

  function format(u) {
    if ($("uu-nohyphen").checked) u = u.replace(/-/g, "");
    if ($("uu-upper").checked) u = u.toUpperCase();
    if ($("uu-braces").checked) u = "{" + u + "}";
    return u;
  }

  var outEl = $("uu-out");
  var errEl = $("uu-error");
  var raw = [];

  function generate() {
    var n = Number($("uu-count").value);
    var err = "";
    if (!cryptoObj || !cryptoObj.getRandomValues) err = "Your browser does not provide a secure random number generator.";
    else if (!(n >= 1 && n <= 1000) || Math.floor(n) !== n) err = "Enter a whole number from 1 to 1000.";
    errEl.textContent = err;
    if (err) { outEl.value = ""; raw = []; return; }
    var make = $("uu-version").value === "7" ? uuid7 : uuid4;
    raw = [];
    for (var i = 0; i < n; i++) raw.push(make());
    reformat();
  }

  function reformat() {
    outEl.value = raw.map(format).join("\n");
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

  $("uu-generate").addEventListener("click", generate);
  $("uu-version").addEventListener("change", generate);
  $("uu-count").addEventListener("input", generate);
  ["uu-upper", "uu-nohyphen", "uu-braces"].forEach(function (id) {
    $(id).addEventListener("change", reformat);
  });
  $("uu-copy").addEventListener("click", function () {
    if (outEl.value) copyText(outEl.value, this);
  });

  /* Validator --------------------------------------------------------- */

  var VERSIONS = {
    1: "Version 1 (time and node ID)",
    2: "Version 2 (DCE security)",
    3: "Version 3 (name-based, MD5)",
    4: "Version 4 (random)",
    5: "Version 5 (name-based, SHA-1)",
    6: "Version 6 (reordered time)",
    7: "Version 7 (Unix time, ordered)",
    8: "Version 8 (custom)"
  };
  // Offset between the Gregorian epoch (1582-10-15) and the Unix epoch, in 100 ns units.
  var GREGORIAN_OFFSET = 122192928000000000;

  function setCheck(version, variant, time, note, err) {
    $("uv-version").textContent = version;
    $("uv-variant").textContent = variant;
    $("uv-time").textContent = time;
    $("uv-note").textContent = note;
    $("uv-error").textContent = err;
  }

  function isoOrDash(ms) {
    if (!(Math.abs(ms) <= 8.64e15)) return "-";
    return new Date(ms).toISOString().replace("T", " ").replace(".000Z", "").replace("Z", "");
  }

  function check() {
    var s = $("uv-in").value.trim();
    if (!s) { setCheck("-", "-", "-", "", ""); return; }
    var m = /^(?:urn:uuid:)?\{?([0-9a-f]{8})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{12})\}?$/i.exec(s);
    var bracesOk = (s.indexOf("{") === -1) === (s.indexOf("}") === -1);
    if (!m || !bracesOk) {
      setCheck("-", "-", "-", "", "Not a valid UUID. A UUID has 32 hexadecimal digits, usually grouped 8-4-4-4-12 with hyphens.");
      return;
    }
    var hex = (m[1] + m[2] + m[3] + m[4] + m[5]).toLowerCase();
    if (/^0+$/.test(hex)) { setCheck("Nil UUID", "-", "-", "All 128 bits are zero. RFC 9562 calls this the Nil UUID, often used to mean “no value”.", ""); return; }
    if (/^f+$/.test(hex)) { setCheck("Max UUID", "-", "-", "All 128 bits are one. RFC 9562 calls this the Max UUID.", ""); return; }

    var v = parseInt(hex.charAt(12), 16);
    var varNibble = parseInt(hex.charAt(16), 16);
    var variant;
    if ((varNibble & 0x8) === 0) variant = "NCS (reserved)";
    else if ((varNibble & 0xc) === 0x8) variant = "RFC 9562";
    else if ((varNibble & 0xe) === 0xc) variant = "Microsoft (reserved)";
    else variant = "Reserved (future)";

    if (variant !== "RFC 9562") {
      setCheck("-", variant, "-", "This UUID does not use the standard variant, so its version digit has no defined meaning.", "");
      return;
    }

    var time = "-";
    var note = "";
    if (v === 7) {
      time = isoOrDash(parseInt(hex.slice(0, 12), 16));
      note = "The first 48 bits are the creation time in milliseconds since 1970.";
    } else if (v === 1 || v === 6) {
      var ticks;
      if (v === 1) {
        ticks = parseInt(hex.slice(13, 16), 16) * 281474976710656 + // time_hi * 2^48
          parseInt(hex.slice(8, 12), 16) * 4294967296 +              // time_mid * 2^32
          parseInt(hex.slice(0, 8), 16);                             // time_low
      } else {
        ticks = parseInt(hex.slice(0, 12), 16) * 4096 + parseInt(hex.slice(13, 16), 16);
      }
      time = isoOrDash((ticks - GREGORIAN_OFFSET) / 10000);
      note = "The time is counted in 100-nanosecond steps since 15 October 1582.";
    } else if (v === 4) {
      note = "Random UUID: it contains no time or machine information.";
    } else if (v < 1 || v > 8) {
      setCheck("Unknown (" + v + ")", variant, "-", "The version digit " + hex.charAt(12) + " is not defined in RFC 9562.", "");
      return;
    }
    setCheck(VERSIONS[v], variant, time, note, "");
  }

  $("uv-in").addEventListener("input", check);

  generate();
  check();
})();
