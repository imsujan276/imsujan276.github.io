/* URL encoder/decoder (encodeURIComponent / encodeURI) and a URL parser. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var inEl = $("u-in");
  if (!inEl) return;
  var outEl = $("u-out");
  var modeEl = $("u-mode");
  var errEl = $("u-error");

  // Explain why decoding failed: a stray % or bytes that are not valid UTF-8.
  function decodeProblem(s) {
    var m = /%(?![0-9A-Fa-f]{2})/.exec(s);
    if (m) {
      return "Could not decode: the % at position " + (m.index + 1) +
        " is not followed by two hexadecimal digits. Write a literal % as %25.";
    }
    return "Could not decode: the %XX sequences are not valid UTF-8 " +
      "(for example, part of a multi-byte character is missing).";
  }

  function encode() {
    var s = inEl.value;
    try {
      outEl.value = modeEl.value === "uri" ? encodeURI(s) : encodeURIComponent(s);
      errEl.textContent = "";
    } catch (e) {
      outEl.value = "";
      errEl.textContent = "Could not encode: the text contains an unpaired surrogate " +
        "(half of an emoji or other character), which cannot be written as UTF-8.";
    }
  }

  function decode() {
    var s = inEl.value;
    if ($("u-plus").checked) s = s.replace(/\+/g, " ");
    try {
      outEl.value = decodeURIComponent(s);
      errEl.textContent = "";
    } catch (e) {
      outEl.value = "";
      errEl.textContent = decodeProblem(s);
    }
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

  $("u-encode").addEventListener("click", encode);
  $("u-decode").addEventListener("click", decode);
  $("u-swap").addEventListener("click", function () {
    if (!outEl.value) return;
    inEl.value = outEl.value;
    outEl.value = "";
    errEl.textContent = "";
    inEl.focus();
  });
  $("u-copy").addEventListener("click", function () {
    if (outEl.value) copyText(outEl.value, this);
  });

  /* URL parser -------------------------------------------------------- */

  var pIn = $("p-in");
  var pErr = $("p-error");
  var partsBody = $("p-parts");
  var queryBody = $("p-query");

  function row(body, a, b, mono) {
    var tr = document.createElement("tr");
    var th = document.createElement("td");
    th.textContent = a;
    var td = document.createElement("td");
    td.textContent = b;
    td.style.overflowWrap = "anywhere";
    if (mono) td.className = "mono";
    tr.appendChild(th);
    tr.appendChild(td);
    body.appendChild(tr);
  }

  function parse() {
    partsBody.textContent = "";
    queryBody.textContent = "";
    var s = pIn.value.trim();
    if (!s) { pErr.textContent = ""; return; }
    if (typeof URL !== "function") {
      pErr.textContent = "Your browser does not support URL parsing.";
      return;
    }
    var u;
    try {
      u = new URL(s);
    } catch (e) {
      pErr.textContent = "That is not a complete URL. Include the scheme, for example https://example.com/page.";
      return;
    }
    pErr.textContent = "";

    row(partsBody, "Protocol", u.protocol, true);
    if (u.username) row(partsBody, "Username", u.username, true);
    row(partsBody, "Host", u.hostname || "(none)", true);
    row(partsBody, "Port", u.port || "(default for " + u.protocol.replace(":", "") + ")", true);
    row(partsBody, "Path", u.pathname || "/", true);
    var path = u.pathname;
    try { path = decodeURIComponent(u.pathname); } catch (e) { /* keep encoded */ }
    if (path !== u.pathname) row(partsBody, "Path (decoded)", path, true);
    row(partsBody, "Query string", u.search || "(none)", true);
    row(partsBody, "Fragment", u.hash || "(none)", true);
    row(partsBody, "Origin", u.origin, true);

    var count = 0;
    u.searchParams.forEach(function (value, key) {
      row(queryBody, key, value, true);
      count++;
    });
    if (!count) row(queryBody, "(no query parameters)", "", false);
  }

  pIn.addEventListener("input", parse);

  encode();
  parse();
})();
