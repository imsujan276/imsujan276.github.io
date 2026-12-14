/* UTF-8 safe Base64 encode/decode, with URL-safe variant. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var input = $("b64-in");
  if (!input) return;
  var output = $("b64-out");
  var err = $("b64-err");
  var urlSafe = $("b64-url");

  function mode() {
    return document.querySelector('input[name="b64-mode"]:checked').value;
  }

  function encode(text) {
    var bytes = new TextEncoder().encode(text);
    var bin = "";
    for (var i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    var out = btoa(bin);
    if (urlSafe.checked) out = out.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    return out;
  }

  function decode(b64) {
    var s = b64.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error("chars");
    s = s.replace(/=+$/, "");
    if (s.length % 4 === 1) throw new Error("length");
    while (s.length % 4) s += "=";
    var bin = atob(s);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  }

  function bytes(s) { return new TextEncoder().encode(s).length; }

  function update() {
    var enc = mode() === "encode";
    $("b64-in-label").textContent = enc ? "Text to encode" : "Base64 to decode";
    $("b64-out-label").textContent = enc ? "Base64" : "Decoded text";
    err.textContent = "";
    $("b64-stats").textContent = "";
    if (!input.value) { output.value = ""; return; }

    try {
      output.value = enc ? encode(input.value) : decode(input.value);
      $("b64-stats").textContent = enc
        ? bytes(input.value) + " bytes of text → " + output.value.length + " Base64 characters"
        : input.value.replace(/\s+/g, "").length + " Base64 characters → " +
          bytes(output.value) + " bytes of text";
    } catch (e) {
      output.value = "";
      if (e && e.name === "TypeError") {
        err.textContent = "This decodes to binary data, not UTF-8 text, so it can't be shown here.";
      } else {
        err.textContent = "That isn't valid Base64. Check for stray characters or a cut-off string.";
      }
    }
  }

  function copy(text, btn) {
    function done() {
      btn.textContent = "Copied";
      setTimeout(function () { btn.textContent = "Copy result"; }, 1400);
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

  input.addEventListener("input", update);
  urlSafe.addEventListener("change", update);
  Array.prototype.forEach.call(document.querySelectorAll('input[name="b64-mode"]'), function (r) {
    r.addEventListener("change", update);
  });

  $("b64-swap").addEventListener("click", function () {
    if (!output.value) return;
    input.value = output.value;
    var other = mode() === "encode" ? "decode" : "encode";
    document.querySelector('input[name="b64-mode"][value="' + other + '"]').checked = true;
    update();
  });
  $("b64-copy").addEventListener("click", function () {
    if (output.value) copy(output.value, $("b64-copy"));
  });
  $("b64-clear").addEventListener("click", function () {
    input.value = "";
    update();
    input.focus();
  });

  update();
})();
