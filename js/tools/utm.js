/* UTM link builder: adds campaign tags to a link, keeping its other parameters and #fragment. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var urlEl = $("utm-url");
  if (!urlEl) return;
  var tidyEl = $("utm-tidy");
  var outEl = $("utm-out");
  var copyEl = $("utm-copy");
  var NAMES = ["source", "medium", "campaign", "term", "content"];
  var NEEDED = ["source", "medium", "campaign"];

  function webUrl(s) {
    if (/\s/.test(s)) return null;
    if (!/^https?:\/\//i.test(s)) {
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s) || /^(mailto|tel|javascript|data|file):/i.test(s)) return null;
      s = "https://" + s;
    }
    try {
      var u = new URL(s);
      return /^[^.]+(\.[^.]+)+$/.test(u.hostname) ? u : null;
    } catch (e) {
      return null;
    }
  }

  function tidy(s) {
    s = s.trim().replace(/\s+/g, " ");
    return tidyEl.checked ? s.toLowerCase().replace(/ /g, "-") : s;
  }

  // Also encodes ' ( ) * ! because chat apps may end a link at one of them.
  function encode(s) {
    return encodeURIComponent(s).replace(/[!'()*]/g, function (c) {
      return "%" + c.charCodeAt(0).toString(16).toUpperCase();
    });
  }

  function paramName(pair) {
    var name = pair.split("=")[0];
    try { name = decodeURIComponent(name.replace(/\+/g, " ")); } catch (e) { /* keep it as typed */ }
    return name;
  }

  // The rest of the link is kept exactly as it was, so it is edited as text.
  function tagged(u, tags) {
    var href = u.href;
    var hash = href.indexOf("#");
    var end = hash === -1 ? "" : href.slice(hash);
    if (hash !== -1) href = href.slice(0, hash);
    var q = href.indexOf("?");
    var pairs = q === -1 ? [] : href.slice(q + 1).split("&");
    if (q !== -1) href = href.slice(0, q);

    var removed = [];
    pairs = pairs.filter(function (p) {
      if (!p) return false;
      var name = paramName(p);
      if (!/^utm_/i.test(name)) return true;
      if (removed.indexOf(name) === -1) removed.push(name);
      return false;
    });
    NAMES.forEach(function (n) {
      if (tags[n]) pairs.push("utm_" + n + "=" + encode(tags[n]));
    });
    return { link: href + "?" + pairs.join("&") + end, removed: removed };
  }

  function listText(words) {
    return words.length < 2 ? words.join("") : words.slice(0, -1).join(", ") + " and " + words[words.length - 1];
  }

  var typingUrl = false;

  function update() {
    var raw = urlEl.value.trim();
    var u = raw ? webUrl(raw) : null;
    $("utm-error").textContent = raw && !u && !typingUrl
      ? "This link does not look complete. It should look like https://example.com/page, with no spaces."
      : "";

    var tags = {};
    var any = !!raw;
    NAMES.forEach(function (n) {
      tags[n] = tidy($("utm-" + n).value);
      if (tags[n]) any = true;
    });
    var missing = NEEDED.filter(function (n) { return !tags[n]; });
    if (!raw) missing.unshift("the link to your page");

    var note = "";
    var link = "";
    if (u && !missing.length) {
      var r = tagged(u, tags);
      link = r.link;
      if (r.removed.length) note = "Old tags taken out of the link: " + r.removed.join(", ") + ".";
    } else if (any && missing.length) {
      note = "Still needed: " + listText(missing) + ".";
    }
    outEl.value = link;
    $("utm-note").textContent = note;
    copyEl.disabled = !link;
  }

  copyEl.addEventListener("click", function () {
    function done() {
      copyEl.textContent = "Copied";
      setTimeout(function () { copyEl.textContent = "Copy link"; }, 1500);
    }
    function fallback() {
      outEl.focus();
      outEl.select();
      try {
        if (document.execCommand("copy")) done();
      } catch (e) { /* the text stays selected so the person can copy it */ }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(outEl.value).then(done, fallback);
    } else {
      fallback();
    }
  });

  $("utm-clear").addEventListener("click", function () {
    urlEl.value = "";
    NAMES.forEach(function (n) { $("utm-" + n).value = ""; });
    update();
    urlEl.focus();
  });

  $("utm-presets").addEventListener("click", function (e) {
    var btn = e.target.closest("button");
    if (!btn) return;
    $("utm-source").value = btn.getAttribute("data-source");
    $("utm-medium").value = btn.getAttribute("data-medium");
    update();
  });

  urlEl.addEventListener("input", function (e) {
    typingUrl = !(e.inputType && /^insertFrom(Paste|Drop)/.test(e.inputType));
    update();
  });
  urlEl.addEventListener("blur", function () {
    typingUrl = false;
    update();
  });
  NAMES.forEach(function (n) { $("utm-" + n).addEventListener("input", update); });
  tidyEl.addEventListener("change", update);
  update();
})();
