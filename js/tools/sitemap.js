/* Sitemap generator: a pasted list of page addresses becomes a sitemap.xml.
   Limits and format: sitemaps.org protocol. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var urlsEl = $("sm-urls");
  if (!urlsEl) return;
  var baseEl = $("sm-base");
  var dateEl = $("sm-date");
  var outEl = $("sm-out");
  var copyEl = $("sm-copy");
  var downloadEl = $("sm-download");

  var MAX_URLS = 50000;
  var MAX_LENGTH = 2047;
  var MAX_BYTES = 50 * 1024 * 1024;
  var SHOWN = 8;
  var PAGE_FILE = /\.(html?|php|aspx?|jsp|cgi|xml|txt|pdf|jpe?g|png|gif|webp|svg)$/i;

  var fmt = new Intl.NumberFormat("en-IN");

  function webUrl(s) {
    try {
      var u = new URL(s);
      if (u.protocol !== "http:" && u.protocol !== "https:") return null;
      if (u.username || u.password) return null;
      return /^[^.]+(\.[^.]+)+$/.test(u.hostname) ? u : null;
    } catch (e) {
      return null;
    }
  }

  // "example.com/page" is a domain typed without https://; "about.html" is not.
  function startsWithDomain(s) {
    var first = s.split(/[\/?#]/)[0];
    return /^[^.]+(\.[^.]+)*\.[^.\d]{2,}(:\d+)?$/.test(first) && !PAGE_FILE.test(first);
  }

  // The text put in front of short paths, without a final slash. "" if empty, null if wrong.
  function readBase() {
    var s = baseEl.value.trim();
    if (!s) return "";
    if (/\s/.test(s)) return null;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = "https://" + s;
    var u = webUrl(s);
    return u ? (u.origin + u.pathname).replace(/\/+$/, "") : null;
  }

  function quote(s) {
    return "“" + (s.length > 60 ? s.slice(0, 57) + "…" : s) + "”";
  }

  // One line of the list: { url } or { error }.
  function readLine(s, base) {
    if (/\s/.test(s)) return { error: quote(s) + " has a space in it. Put one address on each line." };
    var full = s;
    if (!/^https?:\/\//i.test(s)) {
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s) || /^(mailto|tel|javascript|data|file):/i.test(s)) {
        return { error: quote(s) + " is not a web page address." };
      }
      if (s.slice(0, 2) === "//") {
        full = "https:" + s;
      } else if (s.charAt(0) !== "/" && startsWithDomain(s)) {
        full = "https://" + s;
      } else if (base) {
        full = base + "/" + s.replace(/^\/+/, "");
      } else if (base === null) {
        return { error: quote(s) + " needs a correct site address in the first box." };
      } else {
        return { error: quote(s) + " is a short path. Fill in the site address to use it." };
      }
    }
    var u = webUrl(full);
    if (!u) return { error: quote(s) + " is not a complete web address." };
    var cut = u.hash !== "";
    u.hash = "";
    if (u.href.length > MAX_LENGTH) return { error: "this address is too long. The limit is 2,047 characters." };
    return { url: u, cut: cut };
  }

  function xml(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
  }

  function today() {
    var d = new Date();
    function two(n) { return (n < 10 ? "0" : "") + n; }
    return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate());
  }

  function lineList(nums) {
    var shown = nums.slice(0, SHOWN).join(", ");
    return (nums.length === 1 ? "Line " : "Lines ") + shown +
      (nums.length > SHOWN ? " and " + fmt.format(nums.length - SHOWN) + " more" : "");
  }

  function showLines(el, lines) {
    el.textContent = "";
    lines.forEach(function (text, i) {
      if (i) el.appendChild(document.createElement("br"));
      el.appendChild(document.createTextNode(text));
    });
  }

  // The box being typed in right now. Its unfinished text is not called a mistake yet.
  var typing = null;

  function update() {
    var base = readBase();
    var errors = [];
    if (base === null && typing !== baseEl) {
      errors.push("The site address should look like https://example.com.");
    }

    var caretLine = typing === urlsEl
      ? urlsEl.value.slice(0, urlsEl.selectionStart).split("\n").length : 0;
    var seen = Object.create(null);
    var urls = [];
    var problems = [];
    var otherSite = [];
    var dupes = 0;
    var cut = 0;
    var origin = "";
    var any = false;

    urlsEl.value.split("\n").forEach(function (raw, i) {
      var s = raw.trim();
      if (!s) return;
      any = true;
      var r = readLine(s, base);
      if (r.error) {
        if (i + 1 !== caretLine && !(base === null && typing === baseEl)) {
          problems.push("Line " + (i + 1) + ": " + r.error);
        }
        return;
      }
      var href = r.url.href;
      if (r.cut) cut++;
      if (seen[href]) { dupes++; return; }
      seen[href] = true;
      if (!origin) origin = r.url.origin;
      else if (r.url.origin !== origin && i + 1 !== caretLine) otherSite.push(i + 1);
      urls.push(href);
    });

    errors = errors.concat(problems.slice(0, SHOWN));
    if (problems.length > SHOWN) {
      errors.push("And " + fmt.format(problems.length - SHOWN) + " more lines to fix.");
    }

    var out = "";
    if (urls.length > MAX_URLS) {
      errors.unshift("One sitemap can hold 50,000 addresses and this list has " +
        fmt.format(urls.length) + ". Split it and make a file for each part.");
    } else if (urls.length) {
      var mod = dateEl.checked ? "    <lastmod>" + today() + "</lastmod>\n" : "";
      out = '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        urls.map(function (u) {
          return "  <url>\n    <loc>" + xml(u) + "</loc>\n" + mod + "  </url>\n";
        }).join("") + "</urlset>\n";
      if (out.length > MAX_BYTES) {
        out = "";
        errors.unshift("This file would be over the 50 MB limit. Split the list and make a file for each part.");
      }
    }

    var notes = [];
    if (otherSite.length) {
      notes.push(lineList(otherSite) + (otherSite.length === 1 ? " is" : " are") +
        " on a different site from the first address (" + origin + "). A sitemap should cover one site, " +
        "so check " + (otherSite.length === 1 ? "it" : "them") +
        " and remove what does not belong. With and without www, or http and https, count as different.");
    }
    if (cut) {
      notes.push("The part after # was removed from " + fmt.format(cut) + (cut === 1 ? " address" : " addresses") +
        ", because it points to a place on a page and not to another page.");
    }

    showLines($("sm-error"), errors);
    showLines($("sm-note"), notes);
    $("sm-count").textContent = any ? fmt.format(urls.length) : "-";
    $("sm-dupes").textContent = any ? fmt.format(dupes) : "-";
    $("sm-bad").textContent = any ? fmt.format(problems.length) : "-";
    outEl.value = out;
    copyEl.disabled = downloadEl.disabled = !out;
  }

  // Long lists wait for a short pause, so typing stays smooth.
  var timer = 0;
  function onInput(e) {
    var pasted = e.inputType && /^insertFrom(Paste|Drop)/.test(e.inputType);
    typing = pasted ? null : e.target;
    clearTimeout(timer);
    if (urlsEl.value.length > 50000) timer = setTimeout(update, 300);
    else update();
  }

  function onLeave() {
    if (!typing) return;
    typing = null;
    clearTimeout(timer);
    update();
  }

  copyEl.addEventListener("click", function () {
    var btn = this;
    function done() {
      btn.textContent = "Copied";
      setTimeout(function () { btn.textContent = "Copy"; }, 1500);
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

  downloadEl.addEventListener("click", function () {
    var url = URL.createObjectURL(new Blob([outEl.value], { type: "application/xml;charset=utf-8" }));
    var a = document.createElement("a");
    a.href = url;
    a.download = "sitemap.xml";
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  });

  // Find pages: start at one address and follow the links inside the same site ---------

  var findEl = $("sm-find");
  var statusEl = $("sm-status");
  var MAX_PAGES = 50;
  var NOT_PAGES = /\.(jpe?g|png|gif|webp|avif|svg|ico|pdf|zip|rar|gz|mp[34]|webm|mov|avi|docx?|xlsx?|pptx?|csv|css|js|json|xml|txt|apk|exe|dmg|woff2?)$/i;
  var PRIVATE = /^\/(cdn-cgi|wp-admin|wp-json|wp-login\.php)(\/|$)/i;

  // The "Disallow" and "Allow" lines that apply to every visitor in a robots.txt file.
  function readRobots(text) {
    var rules = [], mine = false, inAgents = false;
    text.split(/\r?\n/).forEach(function (line) {
      var m = /^\s*([a-z-]+)\s*:\s*(.*?)\s*(#.*)?$/i.exec(line);
      if (!m) return;
      var key = m[1].toLowerCase();
      if (key === "user-agent") {
        if (!inAgents) mine = false;
        inAgents = true;
        if (m[2] === "*") mine = true;
        return;
      }
      inAgents = false;
      if (mine && m[2] && (key === "disallow" || key === "allow")) {
        rules.push({
          ok: key === "allow", size: m[2].length,
          re: new RegExp("^" + m[2].replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*+/g, ".*").replace(/\$(?!$)/g, "\\$"))
        });
      }
    });
    return function (path) {
      var best = null;
      rules.forEach(function (r) {
        if (r.re.test(path) && (!best || r.size > best.size || (r.size === best.size && r.ok))) best = r;
      });
      return !best || best.ok;
    };
  }

  var job = null;
  function say(text, bad) {
    statusEl.textContent = text;
    statusEl.classList.toggle("is-bad", !!bad);
  }

  function find() {
    if (job) { job.stopped = true; return; }
    var start = OpenPage.address(baseEl.value);
    if (!start) {
      say(baseEl.value.trim() ? "The address should look like https://example.com." : "Type your website\u2019s address first.", true);
      baseEl.focus();
      return;
    }
    var me = job = { stopped: false };
    var found = [], asked = Object.create(null), queue = [], opened = 0, busy = 0;
    var origin = "", allowed = function () { return true; }, already = 0, trouble = "";
    findEl.textContent = "Stop";
    say("Opening your website\u2026");

    function add(href, from) {
      var u;
      try { u = new URL(href, from); } catch (e) { return; }
      u.hash = "";
      if (u.origin !== origin || asked[u.href] || NOT_PAGES.test(u.pathname) || PRIVATE.test(u.pathname) ||
        u.href.length > MAX_LENGTH || !allowed(u.pathname + u.search)) return;
      asked[u.href] = true;
      queue.push(u.href);
    }

    function read(page) {
      if (page.status !== 200 || !/html/i.test(page.type || "html")) return;
      var here = new URL(page.url);
      if (here.origin !== origin) return;
      asked[here.href] = true;
      var doc = new DOMParser().parseFromString(page.html, "text/html");
      var robots = Array.prototype.filter.call(doc.querySelectorAll("meta[name][content]"), function (m) {
        return /^(robots|googlebot)$/i.test(m.getAttribute("name"));
      }).map(function (m) { return m.getAttribute("content"); }).join(",");
      var base = doc.querySelector("base[href]"), from = here.href;
      try { if (base) from = new URL(base.getAttribute("href"), here).href; } catch (e) { /* keep the page's own address */ }
      var own = here.href, canon = doc.querySelector('link[rel~="canonical" i][href]');
      try {
        var c = canon && new URL(canon.getAttribute("href"), from);
        if (c && c.origin === origin) { c.hash = ""; own = c.href; }
      } catch (e) { /* ignore a broken preferred address */ }
      if (!/\b(noindex|none)\b/i.test(robots) && allowed(here.pathname + here.search) && found.indexOf(own) < 0) found.push(own);
      if (/\b(nofollow|none)\b/i.test(robots)) return;
      doc.querySelectorAll("a[href]").forEach(function (a) {
        if (!/\bnofollow\b/i.test(a.getAttribute("rel") || "")) add(a.getAttribute("href"), from);
      });
    }

    function finish() {
      job = null;
      findEl.textContent = "Find pages";
      var kept = urlsEl.value.split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
      found.forEach(function (u) { if (kept.indexOf(u) < 0) kept.push(u); });
      urlsEl.value = kept.join("\n");
      typing = null;
      update();
      var msg = trouble;
      if (found.length) {
        msg = "Found " + fmt.format(found.length) + (found.length === 1 ? " page." : " pages.");
        if (trouble) msg += " " + trouble;
        else if (me.stopped) msg += " Stopped before the end.";
        else if (queue.length) msg += " It stops after opening " + MAX_PAGES + ", so add any others yourself.";
        else if (found.length === 1) msg += " No links to other pages were found, so add them yourself.";
        if (already) msg += " Your site already has a sitemap listing " + fmt.format(already) + (already === 1 ? " address" : " addresses") + ": " + origin + "/sitemap.xml";
      } else if (!msg) {
        msg = me.stopped ? "Stopped." : "No pages were found that search engines may list.";
      }
      say(msg, !found.length || !!trouble);
    }

    function pump() {
      if (me.stopped || trouble) { if (!busy) finish(); return; }
      while (busy < 4 && queue.length && opened < MAX_PAGES) {
        busy++;
        opened++;
        OpenPage.get(queue.shift()).then(read).catch(function (e) {
          if (e.code === "busy" || e.code === "off") trouble = e.message;
        }).then(function () {
          busy--;
          if (!me.stopped) say("Opened " + opened + (opened === 1 ? " page" : " pages") + ", " + found.length + " for the list\u2026");
          pump();
        });
      }
      if (!busy) finish();
    }

    OpenPage.get(start).then(function (first) {
      origin = new URL(first.url).origin;
      if (first.status !== 200) {
        trouble = OpenPage.problem(first) || "That address did not open normally (answer " + first.status + ").";
        return finish();
      }
      var side = function (name) { return OpenPage.get(origin + name).catch(function () { return null; }); };
      return Promise.all([side("/robots.txt"), side("/sitemap.xml")]).then(function (r) {
        if (r[0] && r[0].status === 200 && !/html/i.test(r[0].type)) allowed = readRobots(r[0].html);
        if (r[1] && r[1].status === 200 && /<(urlset|sitemapindex)[\s>]/i.test(r[1].html)) already = (r[1].html.match(/<loc[\s>]/gi) || []).length;
        opened = 1;
        read(first);
        pump();
      });
    }).catch(function (e) {
      trouble = e.code ? e.message : "Something went wrong while reading that website.";
      finish();
    });
  }

  if (findEl && window.OpenPage) {
    findEl.addEventListener("click", find);
    baseEl.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); if (!job) find(); }
    });
    baseEl.addEventListener("input", function () { if (!job) say(""); });
  }

  [baseEl, urlsEl].forEach(function (el) {
    el.addEventListener("input", onInput);
    el.addEventListener("blur", onLeave);
  });
  dateEl.addEventListener("change", update);
  update();
})();
