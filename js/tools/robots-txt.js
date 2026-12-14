/* robots.txt generator: default group, disallowed paths, per-crawler groups,
   sitemap and crawl-delay. Output can be copied or downloaded. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var form = $("robots");
  if (!form) return;
  var defaultEl = $("rb-default");
  var sitemapEl = $("rb-sitemap");
  var delayEl = $("rb-delay");
  var pathsEl = $("rb-paths");
  var adsenseEl = $("rb-adsense");
  var botsEl = $("rb-bots");
  var outEl = $("rb-out");
  var noteEl = $("rb-note");

  var BOTS = [
    { token: "Googlebot", who: "Google Search" },
    { token: "Bingbot", who: "Microsoft Bing" },
    { token: "GPTBot", who: "OpenAI" },
    { token: "ClaudeBot", who: "Anthropic" },
    { token: "CCBot", who: "Common Crawl" },
    { token: "PerplexityBot", who: "Perplexity" },
    { token: "Google-Extended", who: "Google AI use" },
    { token: "Applebot-Extended", who: "Apple AI use" }
  ];

  // Build one select per crawler.
  var botSelects = BOTS.map(function (bot, i) {
    var field = document.createElement("div");
    field.className = "field";
    var label = document.createElement("label");
    var id = "rb-bot-" + i;
    label.setAttribute("for", id);
    label.textContent = bot.token + " (" + bot.who + ")";
    var sel = document.createElement("select");
    sel.id = id;
    [["default", "Follow the default"], ["block", "Block"], ["allow", "Allow everything"]]
      .forEach(function (o) {
        var opt = document.createElement("option");
        opt.value = o[0];
        opt.textContent = o[1];
        sel.appendChild(opt);
      });
    sel.value = "default";
    sel.addEventListener("change", update);
    field.appendChild(label);
    field.appendChild(sel);
    botsEl.appendChild(field);
    return sel;
  });

  function absUrl(s) {
    try {
      var u = new URL(s);
      return (u.protocol === "http:" || u.protocol === "https:") ? u : null;
    } catch (e) {
      return null;
    }
  }

  // Turn one line of the paths box into a robots.txt path, or report a problem.
  function toPath(line) {
    var p = line.trim();
    if (/^https?:\/\//i.test(p)) {
      var u = absUrl(p);
      if (!u) return { error: "Could not read “" + p + "” as a URL." };
      return { path: u.pathname + u.search, fixed: true };
    }
    if (/\s/.test(p)) return { error: "Paths cannot contain spaces: “" + p + "”." };
    if (p.charAt(0) !== "/" && p.charAt(0) !== "*") return { path: "/" + p, fixed: true };
    return { path: p };
  }

  function update() {
    var errors = [];
    var notes = [];
    var lines = [];
    var blockAll = defaultEl.value === "disallow";

    // Default group.
    lines.push("User-agent: *");
    var paths = [];
    var fixed = 0;
    pathsEl.value.split(/\r?\n/).forEach(function (raw) {
      if (!raw.trim() || raw.trim().charAt(0) === "#") return;
      var r = toPath(raw);
      if (r.error) { errors.push(r.error); return; }
      if (r.fixed) fixed++;
      if (paths.indexOf(r.path) === -1) paths.push(r.path);
    });
    if (blockAll) {
      lines.push("Disallow: /");
      if (paths.length) notes.push("The path list is not used, because the whole site is blocked.");
    } else if (paths.length) {
      paths.forEach(function (p) { lines.push("Disallow: " + p); });
    } else {
      lines.push("Disallow:");
    }
    if (fixed && !blockAll) {
      notes.push((fixed === 1 ? "One path was" : fixed + " paths were") +
        " adjusted: a leading / was added, or a full URL was cut down to its path.");
    }

    var delay = delayEl.value.trim();
    if (delay !== "") {
      var d = parseFloat(delay);
      if (!(d > 0) || d > 60) errors.push("Crawl-delay should be a number of seconds between 0 and 60.");
      else lines.push("Crawl-delay: " + d);
    }

    // Groups for named crawlers.
    BOTS.forEach(function (bot, i) {
      var mode = botSelects[i].value;
      if (mode === "default") return;
      lines.push("");
      lines.push("User-agent: " + bot.token);
      lines.push(mode === "block" ? "Disallow: /" : "Allow: /");
      if (bot.token === "Googlebot" && mode === "block") {
        notes.push("Blocking Googlebot stops Google from crawling your pages for Search.");
      }
    });

    if (adsenseEl.checked) {
      lines.push("");
      lines.push("User-agent: Mediapartners-Google");
      lines.push("Allow: /");
    } else if (blockAll) {
      notes.push("If this site shows AdSense ads, tick the AdSense option so its crawler is not blocked.");
    }

    var sitemap = sitemapEl.value.trim();
    if (sitemap) {
      var su = absUrl(sitemap);
      if (!su) {
        errors.push("The sitemap must be a full URL starting with https:// or http://.");
      } else {
        lines.push("");
        lines.push("Sitemap: " + su.href);
      }
    }

    $("rb-error").textContent = errors.join(" ");
    noteEl.textContent = notes.join(" ");
    outEl.value = lines.join("\n") + "\n";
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

  $("rb-copy").addEventListener("click", function () {
    copyText(outEl.value, this);
  });

  $("rb-download").addEventListener("click", function () {
    var blob = new Blob([outEl.value], { type: "text/plain;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "robots.txt";
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  });

  [sitemapEl, delayEl, pathsEl].forEach(function (el) { el.addEventListener("input", update); });
  [defaultEl, adsenseEl].forEach(function (el) { el.addEventListener("change", update); });
  update();
})();
