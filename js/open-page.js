/* Opens a web page by its address for the SEO tools, through /api/page.
   OpenPage.get("example.com/about") -> { url, status, type, html, cut }
   OpenPage.box({ input, button, status, run }) wires an address box. */
(function () {
  "use strict";

  var SAY = {
    address: "That address cannot be opened. Use a public web page, such as https://example.com/.",
    unreachable: "That website did not answer. Check the spelling and try again.",
    slow: "That website took too long to answer. Try again in a moment.",
    redirects: "That address keeps sending visitors to another one, so it could not be opened.",
    type: "That address is a file or picture, not a web page.",
    busy: "Too many pages were opened in a short time. Wait a minute and try again.",
    off: "Opening pages by address is not working right now."
  };

  function fail(code) {
    var e = new Error(SAY[code] || SAY.off);
    e.code = SAY[code] ? code : "off";
    return e;
  }

  // What people type, as a full address, or "" if it cannot be one.
  function address(s) {
    s = String(s || "").trim();
    if (!s || /\s/.test(s)) return "";
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = "https://" + s;
    try {
      var u = new URL(s);
      return /^https?:$/.test(u.protocol) && /^[^.]+(\.[^.]+)+$/.test(u.hostname) ? u.href : "";
    } catch (e) {
      return "";
    }
  }

  function get(text) {
    var url = address(text);
    if (!url) return Promise.reject(fail("address"));
    return fetch("/api/page", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      body: JSON.stringify({ url: url })
    }).then(function (res) {
      return res.json().then(function (data) {
        if (!res.ok) throw fail(data && data.error);
        // Cloudflare answers 520 to 530 itself when a website is missing or down.
        if (data.status >= 520 && data.status <= 530) throw fail(data.status === 522 || data.status === 524 ? "slow" : "unreachable");
        return data;
      }, function () { throw fail("off"); });
    }, function () { throw fail("off"); });
  }

  // A plain warning when the website answered, but not with the normal page.
  function problem(page) {
    if (page.status === 401 || page.status === 403 || page.status === 429 || page.status === 503) {
      return "This website did not let the tool open the page (answer " + page.status + "), so what you see may be a security or error page.";
    }
    if (page.status >= 400) return "The website says this page does not work (error " + page.status + "), so what you see is its error page.";
    if (page.cut) return "This page is very large, so only the first 2 MB was read.";
    return "";
  }

  // The words a reader sees: the main part of the page, without menus and code.
  function words(html) {
    var doc = new DOMParser().parseFromString(html, "text/html");
    var root = doc.querySelector("main, [role=main]") || doc.querySelector("article") || doc.body;
    if (!root) return "";
    root.querySelectorAll("script, style, noscript, template, svg, iframe, select, textarea, nav, header nav, footer, [hidden], [aria-hidden=true]")
      .forEach(function (n) { n.remove(); });
    root.querySelectorAll("p, div, li, h1, h2, h3, h4, h5, h6, td, th, dt, dd, br, section, article, blockquote, figcaption, label, button")
      .forEach(function (n) { n.appendChild(doc.createTextNode("\n")); if (n.tagName === "BR") n.replaceWith("\n"); });
    return root.textContent.replace(/[ \t ]+/g, " ").replace(/ *\n\s*/g, "\n").trim();
  }

  function box(o) {
    if (!o.input || !o.button) return;
    var label = o.button.textContent, turn = 0;
    function say(text, bad) {
      o.status.textContent = text;
      o.status.classList.toggle("is-bad", !!bad);
    }
    function go() {
      if (o.button.disabled) return;
      if (!o.input.value.trim()) {
        say("Type or paste the address of a page first.", true);
        o.input.focus();
        return;
      }
      var mine = ++turn;
      o.button.disabled = true;
      o.button.textContent = "Opening…";
      say("Opening the page…");
      if (o.begin) o.begin();
      get(o.input.value).then(function (page) {
        if (mine !== turn) return;
        var warn = problem(page);
        var extra = o.run(page) || "";
        say(warn || extra || "Opened " + page.url, !!warn);
      }).catch(function (e) {
        if (mine !== turn) return;
        say((e.code ? e.message : SAY.off) + (o.otherwise && e.code !== "busy" ? " " + o.otherwise : ""), true);
      }).then(function () {
        if (mine !== turn) return;
        o.button.disabled = false;
        o.button.textContent = label;
      });
    }
    o.button.addEventListener("click", go);
    o.input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); go(); }
    });
    o.input.addEventListener("input", function () { if (!o.button.disabled) say(""); });
    return {
      // Forget a page that is still opening, for "Clear" buttons.
      reset: function () {
        turn++;
        o.input.value = "";
        o.button.disabled = false;
        o.button.textContent = label;
        say("");
      }
    };
  }

  window.OpenPage = { get: get, address: address, box: box, words: words, problem: problem };
})();
