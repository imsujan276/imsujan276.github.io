/* Hash generator: SHA-1/256/384/512 via crypto.subtle.digest, plus MD5
   (RFC 1321, implemented below because Web Crypto does not offer it). */
(function () {
  "use strict";

  /* MD5 --------------------------------------------------------------- */

  var MD5_S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  var MD5_K = [];
  for (var ki = 0; ki < 64; ki++) {
    MD5_K.push(Math.floor(Math.abs(Math.sin(ki + 1)) * 4294967296) | 0);
  }

  // bytes: Uint8Array. Returns lower-case hex.
  function md5(bytes) {
    var len = bytes.length;
    var padded = ((len + 8) >>> 6) + 1; // number of 64-byte blocks
    var words = new Int32Array(padded * 16);
    var i;
    for (i = 0; i < len; i++) words[i >> 2] |= bytes[i] << ((i % 4) * 8);
    words[len >> 2] |= 0x80 << ((len % 4) * 8);
    // Message length in bits, little-endian 64-bit, split to avoid overflow.
    words[padded * 16 - 2] = (len * 8) | 0;
    words[padded * 16 - 1] = Math.floor(len / 536870912) | 0;

    var a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
    for (var blk = 0; blk < words.length; blk += 16) {
      var a = a0, b = b0, c = c0, d = d0;
      for (i = 0; i < 64; i++) {
        var f, g;
        if (i < 16) { f = (b & c) | (~b & d); g = i; }
        else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
        else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
        else { f = c ^ (b | ~d); g = (7 * i) % 16; }
        var tmp = d;
        d = c;
        c = b;
        var x = (a + f + MD5_K[i] + words[blk + g]) | 0;
        b = (b + ((x << MD5_S[i]) | (x >>> (32 - MD5_S[i])))) | 0;
        a = tmp;
      }
      a0 = (a0 + a) | 0; b0 = (b0 + b) | 0; c0 = (c0 + c) | 0; d0 = (d0 + d) | 0;
    }
    var out = "";
    [a0, b0, c0, d0].forEach(function (w) {
      for (var j = 0; j < 4; j++) out += ((w >>> (j * 8)) & 0xff | 0x100).toString(16).slice(1);
    });
    return out;
  }

  /* Page -------------------------------------------------------------- */

  var $ = function (id) { return document.getElementById(id); };
  var form = $("hash");
  if (!form) return;

  var subtle = window.crypto && window.crypto.subtle;
  var ALGOS = ["SHA-1", "SHA-256", "SHA-384", "SHA-512"];
  var MAX_FILE = 512 * 1024 * 1024;

  var textEl = $("h-text");
  var fileEl = $("h-file");
  var outEl = $("h-out");
  var errEl = $("h-error");
  var srcEl = $("h-source");
  var results = {}; // algorithm -> lower-case hex
  var job = 0;
  var timer = null;

  function toHex(buf) {
    var b = new Uint8Array(buf);
    var s = "";
    for (var i = 0; i < b.length; i++) s += (b[i] | 0x100).toString(16).slice(1);
    return s;
  }

  function utf8(str) {
    if (typeof TextEncoder === "function") return new TextEncoder().encode(str);
    var bin = unescape(encodeURIComponent(str));
    var b = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    return b;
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

  function shown(hex) {
    return $("h-upper").checked ? hex.toUpperCase() : hex;
  }

  function render() {
    outEl.textContent = "";
    var order = ALGOS.concat(["MD5"]);
    order.forEach(function (name) {
      if (!results[name]) return;
      var li = document.createElement("li");
      li.className = "copy-line";
      var label = document.createElement("span");
      label.className = "copy-line__label";
      label.textContent = name;
      var code = document.createElement("code");
      code.textContent = shown(results[name]);
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "copy-btn";
      btn.textContent = "Copy";
      btn.setAttribute("aria-label", "Copy " + name + " hash");
      btn.addEventListener("click", function () { copyText(code.textContent, btn); });
      li.appendChild(label);
      li.appendChild(code);
      li.appendChild(btn);
      outEl.appendChild(li);
    });
    compare();
  }

  function compare() {
    var note = $("h-match");
    var want = $("h-compare").value.replace(/\s+/g, "").toLowerCase();
    if (!want) { note.textContent = ""; note.className = "tool__note"; return; }
    var hit = null;
    Object.keys(results).forEach(function (k) { if (results[k] === want) hit = k; });
    if (hit) {
      note.textContent = "Match: this is the " + hit + " hash of the input.";
      note.className = "tool__note tool__ok";
    } else {
      note.textContent = "No match with any of the hashes above.";
      note.className = "tool__note";
    }
  }

  function hashBytes(bytes, label) {
    var id = ++job;
    results = {};
    srcEl.textContent = label;
    var tasks = [];
    if ($("h-md5").checked) results.MD5 = md5(bytes);
    if (subtle) {
      tasks = ALGOS.map(function (name) {
        return subtle.digest(name, bytes).then(function (buf) {
          if (id === job) results[name] = toHex(buf);
        });
      });
      errEl.textContent = "";
    } else {
      errEl.textContent = "Your browser only allows SHA hashing on secure (HTTPS) pages, so only MD5 can be shown here.";
    }
    Promise.all(tasks).then(function () {
      if (id === job) render();
    }, function () {
      if (id === job) { errEl.textContent = "Your browser could not compute the hashes."; render(); }
    });
  }

  function hashText() {
    var text = textEl.value;
    if (!text) {
      job++;
      results = {};
      srcEl.textContent = "";
      errEl.textContent = "";
      render();
      return;
    }
    var bytes = utf8(text);
    hashBytes(bytes, "Text: " + bytes.length.toLocaleString("en") + " bytes in UTF-8.");
  }

  function readFile(file) {
    if (file.arrayBuffer) return file.arrayBuffer();
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(r.result); };
      r.onerror = function () { reject(r.error); };
      r.readAsArrayBuffer(file);
    });
  }

  function hashFile() {
    var file = fileEl.files && fileEl.files[0];
    if (!file) { hashText(); return; }
    if (file.size > MAX_FILE) {
      errEl.textContent = "That file is larger than 512 MB. The browser has to load the whole file into memory to hash it, so please use a smaller file or a command-line tool.";
      return;
    }
    var id = ++job;
    errEl.textContent = "";
    srcEl.textContent = "Reading " + file.name + "…";
    readFile(file).then(function (buf) {
      if (id !== job) return;
      hashBytes(new Uint8Array(buf), "File: " + file.name + " (" + file.size.toLocaleString("en") + " bytes).");
    }, function () {
      if (id !== job) return;
      errEl.textContent = "Could not read that file.";
      srcEl.textContent = "";
    });
  }

  textEl.addEventListener("input", function () {
    if (fileEl.value) fileEl.value = "";
    clearTimeout(timer);
    timer = setTimeout(hashText, 150);
  });
  fileEl.addEventListener("change", hashFile);
  $("h-use-text").addEventListener("click", function () {
    fileEl.value = "";
    hashText();
  });
  $("h-md5").addEventListener("change", function () {
    if (fileEl.files && fileEl.files[0]) hashFile(); else hashText();
  });
  $("h-upper").addEventListener("change", render);
  $("h-compare").addEventListener("input", compare);

  hashText();
})();
