/* Meta tag generator: builds title, description, canonical, robots, Open Graph and
   Twitter tags, with a search-result and share-card preview. Can start from an existing page. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var titleEl = $("mt-title");
  if (!titleEl) return;
  var descEl = $("mt-desc");
  var urlEl = $("mt-url");
  var siteEl = $("mt-site");
  var imageEl = $("mt-image");
  var typeEl = $("mt-type");
  var indexEl = $("mt-index");
  var followEl = $("mt-follow");
  var cardEl = $("mt-card");
  var outEl = $("mt-out");

  // Escape text for use inside HTML text or a double-quoted attribute.
  function esc(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Count characters as the user sees them (code points, not UTF-16 units).
  function len(s) { return Array.from(s).length; }

  function clean(s) { return String(s).replace(/\s+/g, " ").trim(); }

  function parseUrl(s) {
    try {
      var u = new URL(s);
      return (u.protocol === "http:" || u.protocol === "https:") ? u : null;
    } catch (e) {
      return null;
    }
  }

  function countText(n, low, high, what) {
    var s = n + (n === 1 ? " character" : " characters");
    if (n === 0) return s + ".";
    if (n < low) return s + ". Fairly short for a " + what + "; there may be room for more detail.";
    if (n <= high) return s + ". A typical length that usually shows in full.";
    return s + ". Longer than typical; the end may be cut off in search results.";
  }

  function update() {
    var title = clean(titleEl.value);
    var desc = clean(descEl.value);
    var url = urlEl.value.trim();
    var site = clean(siteEl.value);
    var image = imageEl.value.trim();
    var errors = [];

    $("mt-title-count").textContent = countText(len(title), 30, 60, "title");
    $("mt-desc-count").textContent = countText(len(desc), 70, 160, "description");

    var u = null;
    var blank = !title && !desc && !url && !site && !image;
    if (!title && !blank) errors.push("Add a page title.");
    if (url) {
      u = parseUrl(url);
      if (!u) errors.push("The canonical URL must be a full address starting with https:// or http://.");
    }
    if (image && !parseUrl(image)) {
      errors.push("The image URL must be a full address starting with https:// or http://.");
    }
    $("mt-error").textContent = errors.join(" ");

    // Build the tag block, leaving out anything that is empty or invalid.
    var lines = [];
    if (title) lines.push("<title>" + esc(title) + "</title>");
    if (desc) lines.push('<meta name="description" content="' + esc(desc) + '">');
    if (u) lines.push('<link rel="canonical" href="' + esc(u.href) + '">');
    lines.push('<meta name="robots" content="' + indexEl.value + ", " + followEl.value + '">');
    lines.push("");
    lines.push('<meta property="og:type" content="' + typeEl.value + '">');
    if (title) lines.push('<meta property="og:title" content="' + esc(title) + '">');
    if (desc) lines.push('<meta property="og:description" content="' + esc(desc) + '">');
    if (u) lines.push('<meta property="og:url" content="' + esc(u.href) + '">');
    if (site) lines.push('<meta property="og:site_name" content="' + esc(site) + '">');
    var img = image ? parseUrl(image) : null;
    if (img) lines.push('<meta property="og:image" content="' + esc(img.href) + '">');
    lines.push("");
    lines.push('<meta name="twitter:card" content="' + cardEl.value + '">');
    if (title) lines.push('<meta name="twitter:title" content="' + esc(title) + '">');
    if (desc) lines.push('<meta name="twitter:description" content="' + esc(desc) + '">');
    if (img) lines.push('<meta name="twitter:image" content="' + esc(img.href) + '">');
    outEl.value = blank ? "" : lines.join("\n");

    // Search result preview (all text set with textContent).
    var host = u ? u.hostname.replace(/^www\./, "") : "example.com";
    var crumbs = u ? u.pathname.split("/").filter(Boolean) : [];
    $("mt-p-site").textContent = site || host;
    $("mt-p-url").textContent = (u ? u.protocol + "//" + u.hostname : "https://" + host) +
      (crumbs.length ? " › " + crumbs.map(function (c) {
        try { return decodeURIComponent(c); } catch (e) { return c; }
      }).join(" › ") : "");
    $("mt-p-title").textContent = title || (blank ? "Your page title" : "(No title)");
    $("mt-p-desc").textContent = desc || (blank ? "Your description appears here."
      : "(No description: the search engine will choose text from the page.)");

    // Share card preview. The image itself is not loaded, only described.
    var box = $("mt-card-box");
    box.classList.toggle("share-card--small", cardEl.value === "summary");
    $("mt-p-img").textContent = img
      ? "Image: " + img.hostname + img.pathname + " (not loaded in this preview)"
      : "No share image";
    $("mt-p-domain").textContent = host.toUpperCase();
    $("mt-p-ctitle").textContent = title || (blank ? "Your page title" : "(No title)");
    $("mt-p-cdesc").textContent = desc;
  }

  function copyText(text, btn) {
    var label = btn.getAttribute("data-label") || btn.textContent;
    btn.setAttribute("data-label", label);
    function done() {
      btn.textContent = "Copied";
      setTimeout(function () { btn.textContent = label; }, 1500);
    }
    function fallback() {
      outEl.focus();
      outEl.select();
      try {
        if (document.execCommand("copy")) done();
      } catch (e) { /* the text stays selected so the user can copy it */ }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  }

  $("mt-copy").addEventListener("click", function () {
    copyText(outEl.value, this);
  });

  // Fill the boxes from a page that is already online.
  function load(p) {
    var doc = new DOMParser().parseFromString(p.html, "text/html");
    function tag(names) {
      for (var i = 0; i < names.length; i++) {
        var found = Array.prototype.filter.call(doc.querySelectorAll("meta"), function (m) {
          return (m.getAttribute("name") || m.getAttribute("property") || "").toLowerCase() === names[i] && clean(m.getAttribute("content") || "");
        })[0];
        if (found) return clean(found.getAttribute("content"));
      }
      return "";
    }
    function full(s) {
      try { return s ? new URL(s, p.url).href : ""; } catch (e) { return ""; }
    }
    var t = Array.prototype.filter.call(doc.querySelectorAll("title"), function (n) { return !n.closest("svg"); })[0];
    var canon = doc.querySelector('link[rel~="canonical" i]');
    titleEl.value = clean(t ? t.textContent : "") || tag(["og:title", "twitter:title"]);
    descEl.value = tag(["description", "og:description", "twitter:description"]);
    urlEl.value = full(canon && canon.getAttribute("href")) || p.url;
    siteEl.value = tag(["og:site_name", "application-name"]);
    imageEl.value = full(tag(["og:image", "og:image:url", "twitter:image", "twitter:image:src"]));
    typeEl.value = tag(["og:type"]).toLowerCase() === "article" ? "article" : "website";
    var robots = tag(["robots"]).toLowerCase();
    indexEl.value = /\b(noindex|none)\b/.test(robots) ? "noindex" : "index";
    followEl.value = /\b(nofollow|none)\b/.test(robots) ? "nofollow" : "follow";
    cardEl.value = tag(["twitter:card"]).toLowerCase() === "summary" ? "summary" : "summary_large_image";
    update();
    var none = [titleEl.value ? "" : "title", descEl.value ? "" : "description", imageEl.value ? "" : "share image"].filter(Boolean);
    return "Loaded from " + p.url + (none.length ? ". This page has no " + none.join(", no ") + "." : "");
  }
  if (window.OpenPage) {
    OpenPage.box({
      input: $("mt-page"), button: $("mt-open"), status: $("mt-status"),
      otherwise: "You can still fill in the boxes yourself.", run: load
    });
  }

  [titleEl, descEl, urlEl, siteEl, imageEl].forEach(function (el) {
    el.addEventListener("input", update);
  });
  [typeEl, indexEl, followEl, cardEl].forEach(function (el) {
    el.addEventListener("change", update);
  });
  update();
})();
