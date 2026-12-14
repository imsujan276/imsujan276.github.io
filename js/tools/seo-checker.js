/* On-page SEO checker: reads pasted HTML with DOMParser and lists basic checks.
   A DOMParser document is inert: its scripts never run and its images never load.
   Nothing from it is ever added to this page except as plain text. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var htmlEl = $("se-html");
  if (!htmlEl) return;
  var listEl = $("se-list");
  var GOOD = "Good", IMPROVE = "Improve", MISSING = "Missing";
  var fmt = new Intl.NumberFormat("en-IN");

  function clean(s) { return String(s || "").replace(/\s+/g, " ").trim(); }
  function len(s) { return Array.from(s).length; }
  function short(s, n) {
    var chars = Array.from(clean(s));
    return chars.length > n ? chars.slice(0, n - 1).join("") + "…" : chars.join("");
  }
  function count(n, one, many) { return fmt.format(n) + " " + (n === 1 ? one : many); }
  // "2 of 9 pictures", "any of the 9 pictures" or "the only picture"
  function share(n, total, one, many) {
    if (total === 1) return "the only " + one;
    return (n === total ? "any of the " : fmt.format(n) + " of ") + fmt.format(total) + " " + many;
  }
  function all(root, sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }

  // Leaves out what only browsers without JavaScript show, such as tracking pictures.
  function visible(doc, sel) {
    return all(doc, sel).filter(function (n) { return !n.closest("noscript"); });
  }

  // Every <meta> value whose name or property is `name`.
  function metas(doc, name) {
    return all(doc, "meta").filter(function (m) {
      return (m.getAttribute("name") || m.getAttribute("property") || "").trim().toLowerCase() === name;
    }).map(function (m) { return clean(m.getAttribute("content")); });
  }

  function firstFilled(list) {
    return list.filter(Boolean)[0] || "";
  }

  var INLINE = /^(a|abbr|b|bdi|bdo|cite|code|data|del|dfn|em|font|i|ins|kbd|label|mark|q|s|samp|small|span|strong|sub|sup|time|u|var|wbr)$/;
  var SKIP = /^(script|style|noscript|template|svg|math|head|iframe|object)$/;

  // Page text with a space wherever a block starts or ends, so words are not glued together.
  function pageText(node) {
    var parts = [];
    (function walk(n) {
      for (var c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) parts.push(c.nodeValue);
        if (c.nodeType !== 1) continue;
        var name = c.localName;
        if (SKIP.test(name)) continue;
        var gap = !INLINE.test(name);
        if (gap) parts.push(" ");
        walk(c);
        if (gap) parts.push(" ");
      }
    })(node);
    return parts.join("");
  }

  var HAS_LETTER;
  try { HAS_LETTER = new RegExp("[\\p{L}\\p{N}]", "u"); } catch (e) { HAS_LETTER = /[^\s!-\/:-@\[-`{-~]/; }
  function countWords(text) {
    return text.split(/\s+/).filter(function (w) { return HAS_LETTER.test(w); }).length;
  }

  // What a screen reader or search engine would take as the text of a link or heading.
  function nameOf(n) {
    return clean(pageText(n)) ||
      firstFilled([n].concat(all(n, "[aria-label], [title], img[alt]")).map(function (x) {
        return clean(x.getAttribute("aria-label") || (x.localName === "img" && x.getAttribute("alt")) || x.getAttribute("title"));
      })) ||
      firstFilled(all(n, "svg title").map(function (x) { return clean(x.textContent); })) ||
      (n.getAttribute("aria-labelledby") ? "labelled" : "");
  }

  function isFullAddress(s) { return /^https?:\/\/[^\/\s]+/i.test(s); }

  // The checks ---------------------------------------------------------------

  function checkTitle(doc) {
    var titles = all(doc, "title").filter(function (t) { return !t.closest("svg"); });
    var t = titles.length ? clean(titles[0].textContent) : "";
    if (!t) return [MISSING, "There is no title. It is usually the headline people see in search results, so write one for every page."];
    var n = len(t);
    var said = "“" + short(t, 90) + "” is " + count(n, "character", "characters") + " long.";
    if (titles.length > 1) return [IMPROVE, "The page has " + titles.length + " titles. Keep only one. The first: " + said];
    if (n < 30) return [IMPROVE, said + " That is short. You may have room to say what the page offers, or where you are."];
    if (n > 60) return [IMPROVE, said + " The end may be cut off in search results. Put the important words first."];
    return [GOOD, said];
  }

  function checkDescription(doc) {
    var list = metas(doc, "description");
    var d = firstFilled(list);
    if (!d) return [MISSING, "Add one or two sentences that say what the page is about. Search engines may show them under the title."];
    var n = len(d);
    var said = "“" + short(d, 180) + "” is " + count(n, "character", "characters") + " long.";
    if (list.length > 1) return [IMPROVE, "The page has " + list.length + " descriptions. Keep only one. The first: " + said];
    if (n < 70) return [IMPROVE, said + " That is short. There is room for more detail."];
    if (n > 160) return [IMPROVE, said + " The end may be cut off in search results."];
    return [GOOD, said];
  }

  function checkNoindex(doc) {
    var rules = metas(doc, "robots").concat(metas(doc, "googlebot")).join(",").toLowerCase();
    if (/(^|[\s,])noindex([\s,]|$)/.test(rules) || /(^|,)\s*none\s*(,|$)/.test(rules)) {
      return [IMPROVE, "Warning: a “noindex” tag asks search engines to keep this page out of their results. " +
        "Remove it if you want people to find the page."];
    }
    return [GOOD, "No tag in this code hides the page from search. " +
      "A robots.txt file or a server setting could still do so, and cannot be seen here."];
  }

  function checkH1(doc) {
    var h = visible(doc, "h1");
    if (!h.length) return [MISSING, "There is no main heading (H1). Add one that says what the page is about."];
    var names = h.map(nameOf);
    if (h.length > 1) {
      return [IMPROVE, "There are " + h.length + " main headings (H1). One clear main heading is easier to follow: " +
        names.slice(0, 3).map(function (x) { return x ? "“" + short(x, 60) + "”" : "(empty)"; }).join(", ") +
        (h.length > 3 ? " and more." : ".")];
    }
    if (!names[0]) return [IMPROVE, "The main heading (H1) is empty."];
    return [GOOD, "One main heading: “" + short(names[0], 90) + "”."];
  }

  function checkHeadingOrder(doc) {
    var heads = visible(doc, "h1, h2, h3, h4, h5, h6");
    if (!heads.length) return [MISSING, "There are no headings. Break the page into parts with short headings."];
    var jumps = [];
    var before = 0;
    heads.forEach(function (h) {
      var level = +h.localName.charAt(1);
      if (level > Math.max(before, 1) + 1) {
        jumps.push("“" + (short(nameOf(h), 50) || "(empty)") + "” is H" + level +
          (before ? " straight after an H" + before : " and comes first"));
      }
      before = level;
    });
    if (jumps.length) {
      return [IMPROVE, "Headings should go down one step at a time, H2 then H3. " +
        jumps.slice(0, 3).join("; ") + (jumps.length > 3 ? "; and " + (jumps.length - 3) + " more." : ".")];
    }
    return [GOOD, count(heads.length, "heading", "headings") + ", with no level skipped."];
  }

  function checkImages(doc) {
    var imgs = visible(doc, "img");
    if (!imgs.length) return [GOOD, "There are no pictures in this code."];
    var none = imgs.filter(function (i) { return !i.hasAttribute("alt"); });
    var empty = imgs.filter(function (i) { return i.hasAttribute("alt") && !i.getAttribute("alt").trim(); }).length;
    var aside = empty ? " " + count(empty, "picture has", "pictures have") +
      " a description left blank on purpose. That is right only for decoration." : "";
    if (!none.length) {
      return [GOOD, (imgs.length === 1 ? "The only picture has" : "All " + fmt.format(imgs.length) + " pictures have") +
        " a description tag (alt text)." + aside];
    }
    return [none.length === imgs.length ? MISSING : IMPROVE,
      "No description (alt text) on " + share(none.length, imgs.length, "picture", "pictures") +
        ". Say in a few words what each one shows." + aside,
      none.slice(0, 5).map(function (i) {
        return short(i.getAttribute("src") || i.getAttribute("data-src") || "(no file name)", 90);
      }), none.length];
  }

  function checkWords(doc) {
    var n = countWords(pageText(doc.body));
    var said = count(n, "word", "words") + ", counting menus and the footer.";
    if (!n) return [MISSING, "No text was found. The website may add it after the page opens."];
    if (n < 100) return [IMPROVE, said + " That is very little for a search engine to go on, unless the website adds its text after the page opens."];
    return [GOOD, said + " There is no ideal number. Write as much as the topic needs."];
  }

  function checkLinks(doc) {
    var links = visible(doc, "a[href]");
    if (!links.length) return [IMPROVE, "There are no links. Link to your other pages so visitors and search engines can reach them."];
    var bare = links.filter(function (a) { return !nameOf(a); });
    if (bare.length) {
      return [IMPROVE, "No text on " + share(bare.length, links.length, "link", "links") +
        ", so it is not clear where it leads. Add words, or a description for the icon or picture.",
        bare.slice(0, 5).map(function (a) { return short(a.getAttribute("href"), 90) || "(empty address)"; }), bare.length];
    }
    return [GOOD, count(links.length, "link, and it has text.", "links, and all of them have text.")];
  }

  function checkCanonical(doc) {
    var links = all(doc, "link[rel]").filter(function (l) {
      return l.getAttribute("rel").toLowerCase().split(/\s+/).indexOf("canonical") !== -1;
    });
    var list = links.map(function (l) { return clean(l.getAttribute("href")); });
    var href = firstFilled(list);
    if (!href) return [MISSING, "This tag (“canonical”) names the main address of a page. It helps when the same page opens at more than one address."];
    if (list.some(function (x) { return x !== href; })) return [IMPROVE, "The page names more than one main address. Keep only one."];
    if (!isFullAddress(href)) return [IMPROVE, "“" + short(href, 90) + "” is a short address. Use the full one, starting with https://."];
    if (!doc.head.contains(links[0])) return [IMPROVE, "The tag is there, but outside the head part of the page, where search engines may ignore it."];
    return [GOOD, short(href, 120) + " Check that this is the address you want people to find."];
  }

  function checkLanguage(doc) {
    var lang = clean(doc.documentElement.getAttribute("lang"));
    if (!lang) return [MISSING, "Say which language the page is in, for example <html lang=\"en\"> for English or <html lang=\"ne\"> for Nepali."];
    if (/^np(-|$)/i.test(lang)) return [IMPROVE, "It is set to “" + lang + "”. The code for the Nepali language is “ne”."];
    if (!/^[a-z]{2,3}(-[a-z0-9]{1,8})*$/i.test(lang)) return [IMPROVE, "“" + short(lang, 30) + "” is not a usual language code. Use one such as “en”, “en-GB” or “ne”."];
    return [GOOD, "Set to “" + lang + "”."];
  }

  function checkViewport(doc) {
    var list = metas(doc, "viewport");
    if (!list.length) return [MISSING, "Without this tag (“viewport”), phones may show a tiny copy of the computer layout."];
    if (!/width\s*=\s*device-width/i.test(list.join(","))) {
      return [IMPROVE, "The tag is there but does not say “width=device-width”, so the page may not fit phone screens."];
    }
    return [GOOD, "The page is set to fit the width of a phone screen."];
  }

  function checkShare(doc) {
    var title = firstFilled(metas(doc, "og:title"));
    var image = firstFilled(metas(doc, "og:image").concat(metas(doc, "og:image:url"), metas(doc, "og:image:secure_url")));
    if (!title && !image) return [MISSING, "There is no share title (og:title) or share picture (og:image). Facebook, WhatsApp and others use them when someone posts your link."];
    if (!title) return [IMPROVE, "There is a share picture but no share title (og:title)."];
    if (!image) return [IMPROVE, "There is a share title but no share picture (og:image), so the link may appear as plain text."];
    if (!isFullAddress(image)) return [IMPROVE, "The share picture “" + short(image, 90) + "” needs its full address, starting with https://."];
    return [GOOD, "Both the share title and the share picture are set."];
  }

  function typesIn(data, found) {
    if (Array.isArray(data)) {
      data.forEach(function (d) { typesIn(d, found); });
    } else if (data && typeof data === "object") {
      [].concat(data["@type"] || []).forEach(function (t) {
        if (typeof t === "string" && found.indexOf(t) === -1) found.push(t);
      });
      if (data["@graph"]) typesIn(data["@graph"], found);
    }
    return found;
  }

  function checkStructured(doc) {
    var blocks = all(doc, "script[type]").filter(function (s) {
      return /^application\/ld\+json\s*(;|$)/i.test(s.getAttribute("type").trim());
    });
    if (!blocks.length) {
      if (doc.querySelector("[itemscope], [typeof]")) return [GOOD, "Labels for search engines are written into the page itself."];
      return [MISSING, "This is optional. It labels things such as a business, product or event for search engines."];
    }
    var broken = [];
    var types = [];
    blocks.forEach(function (s, i) {
      try { typesIn(JSON.parse(s.textContent), types); } catch (e) { broken.push(i + 1); }
    });
    if (broken.length) {
      return [IMPROVE, (blocks.length === 1 ? "The block of structured data has"
        : "Block " + broken.slice(0, 5).join(", ") + " of " + blocks.length + " has") +
        " a typing mistake, so search engines cannot read it. Look for a missing comma, quote mark or bracket."];
    }
    if (!types.length) return [IMPROVE, "The structured data can be read, but it does not say what it describes (@type)."];
    return [GOOD, count(blocks.length, "block", "blocks") + " that can be read: " +
      types.slice(0, 8).map(function (t) { return short(t, 40); }).join(", ") + (types.length > 8 ? " and more." : ".")];
  }

  var CHECKS = [
    ["Visible to search engines", checkNoindex],
    ["Page title", checkTitle],
    ["Description", checkDescription],
    ["Main heading", checkH1],
    ["Heading order", checkHeadingOrder],
    ["Picture descriptions", checkImages],
    ["Amount of text", checkWords],
    ["Links", checkLinks],
    ["Phone screens", checkViewport],
    ["Language", checkLanguage],
    ["Sharing on social media", checkShare],
    ["Preferred address", checkCanonical],
    ["Structured data", checkStructured]
  ];

  // Showing the results --------------------------------------------------------

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  function row(name, r) {
    var li = el("li", "copy-line seo-item seo-item--" + r[0].toLowerCase());
    li.appendChild(el("span", "copy-line__label seo-item__status", r[0]));
    var body = el("div", "seo-item__body");
    body.appendChild(el("strong", "", name));
    body.appendChild(el("div", "", r[1]));
    (r[2] || []).forEach(function (text) {
      var line = el("div");
      line.appendChild(el("code", "", text));
      body.appendChild(line);
    });
    if (r[2] && r[3] > r[2].length) body.appendChild(el("div", "", "and " + fmt.format(r[3] - r[2].length) + " more"));
    li.appendChild(body);
    return li;
  }

  function reset(error) {
    $("se-error").textContent = error;
    $("se-note").textContent = "";
    listEl.textContent = "";
    ["se-good", "se-improve", "se-missing"].forEach(function (id) { $(id).textContent = "-"; });
  }

  function update(stillTyping) {
    var html = htmlEl.value;
    var s = html.trim();
    if (!s) return reset("");
    if (!/<[a-z!][^>]*>/i.test(s)) {
      if (stillTyping) return reset("");
      return reset(/^(https?:\/\/|www\.)\S+$/i.test(s) || /^[^\s<]+\.[a-z]{2,}(\/\S*)?$/i.test(s)
        ? "That is a web address. Type it in the address box at the top, or paste the page’s code here."
        : "This does not look like the code of a web page. Copy everything from “View page source” and paste it here.");
    }

    var doc = new DOMParser().parseFromString(html, "text/html");
    var tally = {};
    tally[GOOD] = tally[IMPROVE] = tally[MISSING] = 0;
    var results = CHECKS.map(function (c) {
      var r = c[1](doc);
      tally[r[0]]++;
      return { name: c[0], r: r };
    });

    reset("");
    $("se-good").textContent = tally[GOOD];
    $("se-improve").textContent = tally[IMPROVE];
    $("se-missing").textContent = tally[MISSING];
    $("se-note").textContent = (/<html[\s>]/i.test(s) && /<body[\s>]/i.test(s) ? ""
      : "This looks like only part of a page, so some things may be marked missing by mistake. Paste the whole page source. ") +
      "These are basics. They do not guarantee a place in search results.";
    // What needs work comes first.
    [IMPROVE, MISSING, GOOD].forEach(function (status) {
      results.forEach(function (x) {
        if (x.r[0] === status) listEl.appendChild(row(x.name, x.r));
      });
    });
  }

  var timer = 0;
  htmlEl.addEventListener("input", function (e) {
    var pasted = e.inputType && /^insertFrom(Paste|Drop)/.test(e.inputType);
    clearTimeout(timer);
    timer = setTimeout(function () { update(!pasted); }, pasted ? 0 : 250);
  });
  htmlEl.addEventListener("change", function () {
    clearTimeout(timer);
    update(false);
  });
  var opened = "";
  var page = window.OpenPage && OpenPage.box({
    input: $("se-page"),
    button: $("se-open"),
    status: $("se-status"),
    otherwise: "You can also paste the page’s code below.",
    begin: function () {
      // Remove the last opened page, but never code the person pasted.
      if (opened && htmlEl.value === opened) { htmlEl.value = ""; update(true); }
      opened = "";
    },
    run: function (p) {
      htmlEl.value = p.html;
      opened = htmlEl.value;
      clearTimeout(timer);
      update(false);
      if (!p.html.trim()) return "The page opened, but it is empty.";
      return "Checked " + p.url;
    }
  });
  $("se-clear").addEventListener("click", function () {
    if (page) page.reset();
    htmlEl.value = "";
    clearTimeout(timer);
    update(true);
    htmlEl.focus();
  });
  update(true);
})();
