"""Wraps content fragments in the site's shared head/nav/footer.

Run: python3 build.py <repo root>
Fragments live next to this script in frag/<name>.html.
"""
import datetime
import fnmatch
import glob
import hashlib
import html
import json
import os
import re
import sys
import urllib.parse

ROOT = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = "https://sujangainju.com.np"
PUB = "ca-pub-9000154121468885"


def asset_version():
    """Short hash of all CSS/JS, so links change only when the files do."""
    h = hashlib.md5()
    for folder in ("css", "js"):
        for base, dirs, files in os.walk(os.path.join(ROOT, folder)):
            dirs.sort()
            for f in sorted(files):
                if f.endswith((".css", ".js")):
                    h.update(open(os.path.join(base, f), "rb").read())
    return h.hexdigest()[:8]


V = asset_version()

ICONS = {
    "back": '<path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/>',
}


# The name in the header and footer, and in search results. The portfolio keeps its own.
NAME = "Sujan\u2019s Tools"

# Four tiles, one of them round: a small box of tools.
LOGO = ('<svg class="logo" viewBox="0 0 32 32" aria-hidden="true">'
        '<rect x="2" y="2" width="13" height="13" rx="4" fill="#12b59a"/>'
        '<rect x="17" y="2" width="13" height="13" rx="4" fill="#ff7d95"/>'
        '<rect x="2" y="17" width="13" height="13" rx="4" fill="#ffb84d"/>'
        '<circle cx="23.5" cy="23.5" r="6.5" fill="#7c8cff"/></svg>')

THEME_BUTTON = '''        <li><button class="theme-btn" type="button" data-theme-switch aria-label="Use light theme">
          <svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>
          <svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/></svg>
        </button></li>
'''

# Runs before anything is drawn, so the page never flashes the wrong theme.
THEME = '''  <script>
    (function () {
      var t = "";
      try { t = localStorage.getItem("theme"); } catch (e) { /* storage is off */ }
      var r = document.documentElement;
      // No choice yet: the page's own start theme (the portfolio has one), or the device's.
      if (t !== "light" && t !== "dark") t = r.getAttribute("data-start-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
      r.setAttribute("data-theme", t);
      var m = document.querySelector('meta[name="theme-color"]');
      if (m) m.content = t === "light" ? "#f4f7fb" : "#0a192f";
    })();
  </script>
'''


def nav(active):
    def link(href, label, key):
        cur = ' aria-current="page"' if active == key else (
            ' aria-current="true"' if active == key + "-sub" else "")
        return f'        <li><a class="nav__link nav__link--text" href="{href}"{cur}>{label}</a></li>\n'

    return (
        '  <nav class="nav nav--pages" aria-label="Primary">\n'
        '    <div class="nav__inner">\n'
        f'      <a class="nav__brand" href="/" aria-label="{NAME}, home">{LOGO}<span>{NAME}</span></a>\n'
        '      <ul class="nav__links">\n'
        + link("/", "Tools", "tools")
        + link("/games/", "Games", "games")
        + link("/contact/", "Contact", "contact")
        + THEME_BUTTON
        + '      </ul>\n'
        '    </div>\n'
        '  </nav>\n'
    )


FOOTER = '''  <footer class="footer">
    <nav class="footer__links" aria-label="Footer">
      <a href="/">Tools</a>
      <a href="/games/">Games</a>
      <a href="/me/">Portfolio</a>
      <a href="/about/">About</a>
      <a href="/contact/">Contact</a>
      <a href="/privacy-policy/">Privacy Policy</a>
      <a href="/terms/">Terms of Use</a>
    </nav>
    <div class="footer__meta">All rights reserved. &copy; <span data-year>2024</span></div>
  </footer>
'''

# Code the site owner pastes in: see _src/custom/ -----------------------------

CUSTOM = os.path.join(HERE, "custom")
SETTINGS = json.load(open(os.path.join(CUSTOM, "settings.json")))
warnings = []


def custom(name):
    """A file from _src/custom without its help note. Empty string if unused."""
    fp = os.path.join(CUSTOM, name)
    if not os.path.exists(fp):
        return ""
    text = re.sub(r"<!-- HELP.*?-->\s*", "", open(fp).read(), flags=re.S).strip()
    if len(re.findall(r"<script\b", text)) != len(re.findall(r"</script>", text)):
        warnings.append(f"{name}: a <script> is not closed. Copy the whole code again.")
    return text


def indent(text):
    return "".join("  " + l + "\n" if l.strip() else "\n" for l in text.splitlines())


SNIPPET = {k: indent(custom(k + ".html")) for k in ("header", "body-top", "footer")}
LOADER = r"<script[^>]*adsbygoogle\.js[^>]*>\s*</script>[ \t]*\n*"


def no_ads(path):
    """Pages listed under no_ads_on in settings.json. "/a/*" covers everything in /a/."""
    return any(fnmatch.fnmatchcase(path, p) for p in SETTINGS.get("no_ads_on", []))


def snippet(key, path):
    """Global code for one page. Pages without ads do not load the ad script either,
    so Auto ads cannot appear there."""
    return re.sub(r"[ \t]*" + LOADER, "", SNIPPET[key]) if no_ads(path) else SNIPPET[key]


def load_ads():
    out = {}
    for fp in sorted(glob.glob(os.path.join(CUSTOM, "ads", "*.html"))):
        name = os.path.basename(fp)[:-5]
        code = custom(f"ads/{name}.html")
        # The header already loads AdSense once; a second copy is not needed.
        code = re.sub(LOADER, "", code).strip()
        for pub in set(re.findall(r"ca-pub-\d+", code)):
            if pub != PUB:
                warnings.append(f"ads/{name}.html uses {pub}, but the site is set up for {PUB}.")
        if "adsbygoogle" in code and ".push(" not in code:
            warnings.append(f"ads/{name}.html is missing its last script (adsbygoogle.push). Copy the whole code.")
        out[name] = code
    return out


ADS = load_ads()


def ad(name, path):
    """Markup for one ad space. Empty spaces stay hidden and take no room."""
    if no_ads(path) or name in SETTINGS.get("turn_off", {}).get(path, []):
        return ""
    code = ADS.get(name, "")
    if not code:
        return f'    <div class="ad-spot" data-spot="{name}" hidden></div>\n'
    label = html.escape(SETTINGS.get("ad_label", "Advertisements"))
    return (f'    <aside class="ad-spot" data-spot="{name}" aria-label="{label}">\n'
            f'      <p class="ad-spot__label">{label}</p>\n' + indent(indent(code)) + '    </aside>\n')


def place_ads(body, path, is_tool, share=""):
    """Put the standard ad spaces into a page, plus any {{AD:name}} written by hand.
    The share bar goes after the content: before the related tools on a tool page."""
    body = re.sub(r"[ \t]*\{\{AD:([\w-]+)\}\}\n?", lambda m: ad(m.group(1), path), body)
    if is_tool:
        # After the introduction.
        m = re.search(r'<p class="doc__intro">.*?</p>\n', body, re.S)
        if m:
            body = body[:m.end()] + ad("below-intro", path) + body[m.end():]
        # After the last tool box, then before the third heading of the article.
        end = body.rindex("</form>\n") + len("</form>\n")
        article = body[end:]
        heads = [h.start() for h in re.finditer(r"^    <h2 id=", article, re.M)]
        if len(heads) > 2:
            article = article[:heads[2]] + ad("in-article", path) + article[heads[2]:]
        body = body[:end] + ad("below-tool", path) + article_with_contents(article)
    if is_tool:
        return body + share + related(path) + ad("page-end", path) + byline(path)
    return body + share


# Share bar at the end of every built page ------------------------------------
# Plain links built here, so nothing loads from the networks until someone taps
# one: no scripts, pixels or pictures of theirs. js/main.js adds the phone's own
# Share button (where it has one) and Copy link.

# Line icons on a 24 x 24 grid, drawn for this site.
SHARE_ICONS = {
    "native": "M12 3v12M7.5 7.5L12 3l4.5 4.5M5 12v8h14v-8",
    "facebook": "M15.5 3.5H14a4 4 0 0 0-4 4v13M6.5 11h8",
    "x": "M5 4l14 16M19 4L5 20",
    "whatsapp": "M12 3.5a8.5 8.5 0 0 0-7.4 12.7L3.5 20.5l4.4-1.1A8.5 8.5 0 1 0 12 3.5zM9 8.5c0 3.5 3 6.5 6.5 6.5",
    "viber": "M7 3.5h10a3.5 3.5 0 0 1 3.5 3.5v6a3.5 3.5 0 0 1-3.5 3.5h-5l-4.5 4v-4H7A3.5 3.5 0 0 1 3.5 13V7A3.5 3.5 0 0 1 7 3.5zM13 7a3 3 0 0 1 3 3M9.5 7.5c0 2.5 2 4.5 4.5 4.5",
    "linkedin": "M6 10v9M6 5.5v.01M10.5 19v-9M10.5 13.5a3.5 3.5 0 0 1 7 0V19",
    "reddit": "M12 9c-4.4 0-8 2.4-8 5.3S7.6 19.5 12 19.5s8-2.3 8-5.2S16.4 9 12 9zM12 9l1.3-5 4.2 1.2M18.5 5.5h.01M9 13.5h.01M15 13.5h.01M9.5 16.3c1.5.9 3.5.9 5 0",
    "email": "M3.5 5.5h17v13h-17zM3.5 6l8.5 7 8.5-7",
    "copy": "M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
}


def share_icon(name):
    return f'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="{SHARE_ICONS[name]}"/></svg>'


def share_bar(url, title, path, desc=""):
    """Buttons to share this page, with its preferred address and title."""
    q = lambda s: urllib.parse.quote(s, safe="")
    u, t = q(url), q(title)
    # Messages that carry text (WhatsApp, Viber, X): the title, a short description, then the link.
    short = desc if len(desc) <= 150 else desc[:147].rsplit(" ", 1)[0].rstrip(",;:") + "…"
    msg = q(title + ("\n" + short if short else ""))
    # X allows 280 characters; a link counts as 23.
    xt = title + ("\n" + short if short and len(title) + len(short) + 1 <= 250 else "")
    what = ("tool" if path.startswith("/tools/") and path != "/tools/" else
            "game" if path.startswith("/games/") and path != "/games/" else "page")
    # key, tooltip, words for screen readers, address
    links = [
        ("facebook", "Facebook", "Share on Facebook", f"https://www.facebook.com/sharer/sharer.php?u={u}"),
        ("x", "X", "Share on X", f"https://x.com/intent/tweet?text={q(xt)}&url={u}"),
        ("whatsapp", "WhatsApp", "Share on WhatsApp", f"https://wa.me/?text={msg}%0A{u}"),
        ("viber", "Viber", "Share on Viber", f"viber://forward?text={msg}%0A{u}"),
        ("linkedin", "LinkedIn", "Share on LinkedIn", f"https://www.linkedin.com/sharing/share-offsite/?url={u}"),
        ("reddit", "Reddit", "Share on Reddit", f"https://www.reddit.com/submit?url={u}&title={t}"),
        ("email", "Email", "Share by email", f"mailto:?subject={t}&body=" + q((desc + "\n\n" if desc else "") + url)),
    ]
    # Websites open in a new tab. Viber and email open an app: a new tab would stay empty.
    items = "".join(
        f'        <a class="share-bar__btn share-bar__btn--{key}" href="{esc(href)}"'
        + (' target="_blank" rel="noopener"' if href.startswith("https:") else "")
        + f' aria-label="{said}" title="{tip}">{share_icon(key)}</a>\n'
        for key, tip, said, href in links)
    return (f'\n    <aside class="share-bar" aria-labelledby="share-bar-title" data-share>\n'
            f'      <p class="share-bar__label" id="share-bar-title">Share this {what}</p>\n'
            '      <div class="share-bar__list">\n'
            f'        <button class="share-bar__btn share-bar__btn--text" type="button" data-share-native hidden>{share_icon("native")}<span>Share</span></button>\n'
            + items +
            f'        <button class="share-bar__btn share-bar__btn--text" type="button" data-share-copy>{share_icon("copy")}<span aria-live="polite">Copy link</span></button>\n'
            '      </div>\n    </aside>\n')


def article_with_contents(article):
    """The explanation under a tool, in a readable column, with an "On this page"
    list of its headings beside it on wide screens."""
    heads = re.findall(r'<h2 id="([\w-]+)">(.*?)</h2>', article, re.S)
    if len(heads) < 2:
        return '    <div class="doc__article">\n' + article + '    </div>\n'
    links = "".join(f'          <li><a href="#{i}">{re.sub(r"<[^>]+>", "", t).strip()}</a></li>\n' for i, t in heads)
    return ('    <div class="doc__body">\n      <div class="doc__article">\n' + indent(article) + '      </div>\n'
            '      <nav class="doc__toc" aria-label="On this page">\n        <p class="doc__toc-title">On this page</p>\n'
            '        <ol>\n' + links + '        </ol>\n      </nav>\n    </div>\n')


def questions(body):
    """The "Common questions" of a page, as plain text, for search engines."""
    at = body.find('id="faq"')
    plain = lambda s: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", s))).strip()
    found = re.findall(r"<p>\s*<strong>(.*?)</strong>(.*?)</p>", body[at:], re.S) if at >= 0 else []
    return [(plain(q), plain(a)) for q, a in found if plain(q).endswith("?") and plain(a)]


def related(path):
    """Links to the next four tools of the same group, so every tool is linked from
    several pages. A small group is topped up with popular tools, a different few
    on each page."""
    tools = grouped()
    key = next(k for k, v in tools.items() if any(d["path"] == path for d in v))
    items = tools[key]
    at = next(i for i, d in enumerate(items) if d["path"] == path)
    picks = [items[(at + n) % len(items)] for n in range(1, min(5, len(items)))]
    if len(picks) < 4:
        by_slug = {d["path"][7:-1]: d for d in defs if d.get("card")}
        pool = [by_slug[n] for n in POPULAR if n in by_slug and by_slug[n]["path"] != path and by_slug[n] not in picks]
        # Tools alone in their group (a game, say) come first: nothing else links to them.
        lonely = [d for d in pool if len(tools[d["card"]["category"]]) < 2]
        pool = [d for d in pool if d not in lonely]
        start = sum(map(ord, path)) % len(pool)
        picks += (lonely + pool[start:] + pool[:start])[:4 - len(picks)]
    return (f'\n    <h2 id="related">Related tools</h2>\n    <ul class="hub-list related">\n'
            + "".join(f'      <li class="cat-{d["card"]["category"]}">{card(d["path"], d["card"])}</li>\n' for d in picks) + '    </ul>\n')


def byline(path):
    day = datetime.date.fromisoformat(DATES[path]["date"])
    return (f'    <p class="doc__byline">Made by <a href="/about/">Sujan Gainju</a> in Bhaktapur, Nepal. '
            f'Last updated <time datetime="{day}">{day.day} {day:%B %Y}</time>.</p>\n')


def page(path, title, desc, frag, active, tool=None, back=None, wide=False, script=None, vendor=None, full=False, uses=None, styles=None):
    url = SITE + path
    t = html.escape(title, quote=True)
    d = html.escape(desc, quote=True)
    css = f'  <link rel="stylesheet" href="/css/global.css?v={V}">\n  <link rel="stylesheet" href="/css/page.css?v={V}">\n'
    if path == "/" or path.startswith("/tools/") or path.startswith("/games/"):
        css += f'  <link rel="stylesheet" href="/css/tools.css?v={V}">\n'
    # A page's own stylesheets, such as a game's: "styles": ["games/chess"] loads /css/games/chess.css.
    for st in (styles or []):
        css += f'  <link rel="stylesheet" href="/css/{st}.css?v={V}">\n'

    updated = DATES[path]["date"]
    name = tool or re.split(r" - | \| ", title)[0]
    kind = {"/about/": "AboutPage", "/contact/": "ContactPage", "/": "CollectionPage"}.get(path, "WebPage")
    graph = [
        {"@type": kind, "@id": url, "url": url, "name": title, "description": desc, "inLanguage": "en",
         "dateModified": updated, "isPartOf": {"@id": SITE + "/#website"}, "author": {"@id": SITE + "/#sujan"}},
        WEBSITE, PERSON,
    ]
    if path != "/":
        graph.append({
            "@type": "BreadcrumbList",
            "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": "Home", "item": SITE + "/"},
                {"@type": "ListItem", "position": 2, "name": name, "item": url},
            ],
        })
    if tool:
        graph[0]["mainEntity"] = {"@id": url + "#tool"}
        graph.append({
            "@type": "WebApplication",
            "@id": url + "#tool",
            "name": tool,
            "url": url,
            "description": desc,
            "applicationCategory": "UtilitiesApplication",
            "operatingSystem": "Any",
            "browserRequirements": "Requires JavaScript",
            "isAccessibleForFree": True,
            "offers": {"@type": "Offer", "price": "0", "priceCurrency": "NPR"},
            "author": {"@id": SITE + "/#sujan"},
        })
    if path == "/":
        graph[0]["mainEntity"] = {
            "@type": "ItemList",
            "itemListElement": [
                {"@type": "ListItem", "position": i + 1, "name": x["card"]["title"], "url": SITE + x["path"]}
                for i, x in enumerate(x for x in defs if x.get("card"))
            ],
        }

    body = open(os.path.join(HERE, "frag", frag + ".html")).read().rstrip() + "\n"
    faq = questions(body)
    if faq:
        graph.append({"@type": "FAQPage", "@id": url + "#faq", "isPartOf": {"@id": url}, "mainEntity": [
            {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in faq]})
    # "<" is escaped so that text in an answer can never close the script.
    ld_html = ('  <script type="application/ld+json">\n  '
               + json.dumps({"@context": "https://schema.org", "@graph": graph}, indent=2, ensure_ascii=False)
               .replace("<", "\\u003c").replace("\n", "\n  ") + "\n  </script>\n")
    if back:
        href, label = back
        body = (f'    <a class="doc__eyebrow" href="{href}">\n'
                f'      <svg viewBox="0 0 24 24" aria-hidden="true">{ICONS["back"]}</svg>\n'
                f'      {label}\n    </a>\n\n') + body

    # "Check by address" boxes need the Cloudflare Worker, so they can be switched off.
    keep = r"\1" if SETTINGS.get("open_by_address") else ""
    body = re.sub(r"[ \t]*\{\{#address\}\}\n(.*?)[ \t]*\{\{/address\}\}\n", keep, body, flags=re.S)
    body = place_ads(body, path, bool(tool), share_bar(url, title, path, desc))

    scripts = f'  <script src="/js/main.js?v={V}" defer></script>\n'
    for v in (vendor or []):
        scripts += f'  <script src="/js/vendor/{v}?v={V}" defer></script>\n'
    for u in (uses or []):
        scripts += f'  <script src="/js/{u}.js?v={V}" defer></script>\n'
    if script:
        scripts += f'  <script src="/js/tools/{script}.js?v={V}" defer></script>\n'
    # Online play (js/online.js) reads this to show or hide the "Online" choice.
    # Switch it with "online_play" in _src/custom/settings.json. See _src/rooms/README.md.
    online_meta = ""
    if "online" in (uses or []):
        online_meta = f'  <meta name="online-play" content="{"on" if SETTINGS.get("online_play") else "off"}">\n'

    out = f'''<!DOCTYPE html>
<html lang="en">

<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{t}</title>
  <meta name="description" content="{d}">
  <meta name="author" content="Sujan Gainju">
  <meta name="theme-color" content="#0a192f">
  <meta name="robots" content="index, follow">
{online_meta}  <link rel="canonical" href="{url}">
{HOME_HEAD if path == "/" else ""}
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="{NAME}">
  <meta property="og:url" content="{url}">
  <meta property="og:title" content="{t}">
  <meta property="og:description" content="{d}">
  <meta property="og:image" content="{SITE}/assets/share.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{t}">
  <meta name="twitter:description" content="{d}">

  <link rel="icon" href="/favicon.ico" sizes="32x32">
  <link rel="icon" href="/assets/logo.svg" type="image/svg+xml">
  <link rel="icon" href="/logo192.png" sizes="192x192" type="image/png">
  <link rel="apple-touch-icon" href="/logo192.png">
  <link rel="manifest" href="/manifest.json">

  <link rel="preload" href="/fonts/ntr-latin.woff2" as="font" type="font/woff2" crossorigin>
{css}
{THEME}{snippet("header", path)}
{ld_html}</head>

<body>
{snippet("body-top", path)}  <a class="skip-link" href="#main">Skip to content</a>

{nav(active)}
  <main class="doc{' doc--tool' if tool else ' doc--full' if full else ' doc--wide' if wide else ''}" id="main">
{body}  </main>

{FOOTER}
{scripts}{snippet("footer", path)}</body>

</html>
'''
    dest = os.path.join(ROOT, path.strip("/"), "index.html")
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    open(dest, "w").write(out)



# key, heading, one line about it
CATEGORIES = [
    ("everyday", "Everyday", "Quick answers and handy generators"),
    ("image", "Images", "Shrink, resize and convert photos"),
    ("pdf", "PDF", "Join, split and fix documents"),
    ("finance", "Finance", "Shares, tax, loans and savings, with Nepal's rates"),
    ("converters", "Converters", "Dates, Nepali text, land, units and numbers"),
    ("text", "Text", "Count, tidy and fill"),
    ("seo", "SEO", "Help people find your website"),
    ("developer", "Developer", "Small helpers for daily coding"),
    ("games", "Games", "A short break, right in your browser"),
]

# Small icons on the category buttons (SVG paths on a 24 × 24 grid).
CAT_ICONS = {
    "all": "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
    "popular": "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z",
    "everyday": "M5 3h14v18H5zM8 7h8M8 11h1M12 11h1M16 11h0M8 15h1M12 15h1M16 15v3",
    "image": "M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 5M15.5 9h.01",
    "pdf": "M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h4",
    "finance": "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.6 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6v2M12 16v2",
    "converters": "M4 8h13l-3.5-3.5M20 16H7l3.5 3.5",
    "text": "M4 6h16M4 10h16M4 14h10M4 18h7",
    "seo": "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5",
    "developer": "M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16",
    "games": "M7 9h10a4 4 0 0 1 0 8c-1.4 0-2.2-1-3-2h-4c-.8 1-1.6 2-3 2a4 4 0 0 1 0-8zM8 11v3M6.5 12.5h3M15.5 12h.01M17.5 14h.01",
}


def chip(key, heading, count, on=False, icon=None):
    return (f'        <a class="hub-chip cat-{icon or key}{" is-on" if on else ""}" href="#{key}" data-cat="{key}">'
            f'{icon_svg(CAT_ICONS[icon or key])}{heading} <span>{count}</span></a>\n')


# Shown first within their category; the rest follow in file order.
FIRST = ["income-tax-calculator-nepal", "land-area-converter", "qr-code-generator",
         "image-resizer", "image-compressor", "image-cropper", "passport-photo-maker", "dv-photo-checker", "image-converter",
         "pdf-editor", "merge-pdf", "split-pdf", "jpg-to-pdf", "pdf-to-jpg", "pdf-viewer",
         "word-counter", "meta-tag-generator", "seo-checker", "json-formatter"]

# The tools on the home page, in this order: the ones people use most. A group
# chip or a search there still shows every tool; /tools/ lists them all.
POPULAR = ["nepali-date-converter", "preeti-to-unicode", "nepali-typing", "income-tax-calculator-nepal",
           "share-calculator-nepal", "emi-calculator", "qr-code-generator", "image-resizer",
           "image-compressor", "passport-photo-maker", "pdf-editor", "merge-pdf", "jpg-to-pdf",
           "age-calculator", "land-area-converter", "unit-converter"]

PERSON = {"@type": "Person", "@id": SITE + "/#sujan", "name": "Sujan Gainju", "url": SITE + "/me/",
          "jobTitle": "Senior Software Engineer",
          "image": SITE + "/assets/profile.png",
          "worksFor": {"@type": "Organization", "name": "Nerd Platoon Pvt. Ltd."},
          "address": {"@type": "PostalAddress", "addressLocality": "Bhaktapur", "addressCountry": "NP"},
          "sameAs": ["https://github.com/imsujan276", "https://www.linkedin.com/in/sujan-gainju-415147114",
                     "https://pub.dev/publishers/sujangainju.com.np/packages",
                     "https://play.google.com/store/apps/dev?id=6505221814874321222"]}
WEBSITE = {"@type": "WebSite", "@id": SITE + "/#website", "url": SITE + "/", "name": NAME,
           "alternateName": ["sujangainju.com.np"], "inLanguage": "en", "publisher": {"@id": SITE + "/#sujan"}}

# Only on the home page: Search Console's proof of ownership, and old addresses.
HOME_HEAD = '''  <meta name="google-site-verification" content="4d2B-Z0NwFqyLajVUxebaKxkyXPQUnT3HdA-ErAOg9w">
  <script>
    // Old links: #/privacy-policy from the first version of the site, and the
    // sections of the portfolio from when it was the home page.
    (function () {
      var h = location.hash;
      // Only paths on this site: "#//other.com" must not send anyone away.
      if (/^#\\/[\\w-]+(\\/[\\w-]+)*\\/?$/.test(h)) location.replace(h.slice(1).replace(/\\/$/, "") + "/");
      else if (/^#(about|experience|projects)$/.test(h)) location.replace("/me/" + h);
    })();
  </script>
'''

defs = []
for f in sorted(glob.glob(os.path.join(HERE, "pages", "*.json"))):
    defs.extend(json.load(open(f)))

def icon_svg(path):
    return f'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="{path}"/></svg>'


def esc(text):
    return html.escape(text, quote=True)


def grouped():
    """{category: its tools, in the order they are shown}"""
    out = {}
    for key, _, _ in CATEGORIES:
        items = [d for d in defs if d.get("card") and d["card"]["category"] == key]
        out[key] = sorted(items, key=lambda d: FIRST.index(d["path"][7:-1]) if d["path"][7:-1] in FIRST else 99)
    return out


def card(path, c):
    """A tool's card: icon, name, what it does, and a line under a rule with what
    makes it useful (or its group, when it has no line of its own)."""
    group = next(h for k, h, _ in CATEGORIES if k == c["category"])
    line = c.get("line") or group
    return (f'<a class="hub-feature cat-{c["category"]}" href="{path}">'
            f'<span class="hub-icon">{icon_svg(c["icon"])}</span><strong>{esc(c["title"])}</strong>'
            f'<span class="hub-feature__desc">{esc(c["desc"])}</span>'
            f'<span class="hub-feature__line{"" if c.get("line") else " hub-feature__line--group"}">{esc(line)}</span></a>')


def cards_html():
    """The home page: the popular tools, filter buttons and search. Every tool is on
    the page, so a group button or a search finds it; only the popular ones show
    until then."""
    tools = [d for d in defs if d.get("card") and d["card"]["category"] != "games"]
    slug = lambda d: d["path"][7:-1]
    names = {k: h for k, h, _ in CATEGORIES}
    popular = [d for name in POPULAR for d in tools if slug(d) == name]
    groups = grouped()
    rest = [d for key, _, _ in CATEGORIES for d in groups[key] if d not in popular]

    chips = [chip("all", "Popular", len(popular), True, icon="popular")]
    for key, heading, _ in CATEGORIES:
        if groups[key] and key != "games":
            chips.append(chip(key, heading, len(groups[key])))

    rows = []
    for i, d in enumerate(popular + rest):
        # One ad among the popular tools, after the eighth. Google asks for three items between ads.
        if i == 8:
            rows.append('          <li class="hub-ad">\n{{AD:tools-list}}\n          </li>\n')
        c = d["card"]
        words = esc(" ".join([c["title"], c["desc"], c["words"], names[c["category"]]]).lower())
        extra = ' data-popular=""' if d in popular else ' hidden'
        rows.append(f'          <li class="cat-{c["category"]}" data-cat="{c["category"]}" data-words="{words}"{extra}>'
                    f'{card(d["path"], c)}</li>\n')
    return {"COUNT": str(len(tools)), "CHIPS": "".join(chips), "LIST": "".join(rows), "ANCHORS": anchors_html()}


def anchors_html():
    """Targets for the chip links, so they work even without JavaScript."""
    keys = [k for k, _, _ in CATEGORIES if k != "games" and any(d.get("card") and d["card"]["category"] == k for d in defs)]
    return '        <div class="hub-anchors" aria-hidden="true">' + "".join(f'<span id="{k}"></span>' for k in keys + ["all"]) + '</div>\n'


def all_tools_html():
    """/tools/: every tool A to Z in one list, with the same chips and search."""
    tools = sorted((d for d in defs if d.get("card") and d["card"]["category"] != "games"), key=lambda d: d["card"]["title"].lower())
    names = {k: h for k, h, _ in CATEGORIES}
    # Opens on Everyday, one group at a time; a search looks at every tool.
    chips = []
    for key, heading, _ in CATEGORIES:
        n = sum(1 for d in tools if d["card"]["category"] == key)
        if n:
            chips.append(chip(key, heading, n, key == "everyday"))
    rows = []
    for d in tools:
        c = d["card"]
        words = esc(" ".join([c["title"], c["desc"], c["words"], names[c["category"]]]).lower())
        rows.append(f'          <li class="cat-{c["category"]}" data-cat="{c["category"]}" data-words="{words}">'
                    f'{card(d["path"], c)}</li>\n')
    return {"COUNT": str(len(tools)), "CHIPS": "".join(chips), "LIST": "".join(rows), "ANCHORS": anchors_html()}


# The games shown first on /games/, with a "Popular" badge, in this order.
POPULAR_GAMES = ["chess", "ludo", "carrom", "kitty"]


def games_html():
    """/games/: every game, as cards; the popular ones first and marked."""
    games = [d for d in defs if d.get("card") and d["card"]["category"] == "games"]
    slug = lambda d: d["path"][7:-1]
    top = [d for name in POPULAR_GAMES for d in games if slug(d) == name]
    rows = ""
    for d in top + [d for d in games if d not in top]:
        c = card(d["path"], d["card"])
        if d in top:
            c = c.replace('<a class="hub-feature ', '<a class="hub-feature hub-feature--top ', 1)
        rows += f'          <li class="cat-games{" is-top" if d in top else ""}">{c}</li>\n'
    return {"COUNT": str(len(games)), "LIST": rows}


# The tools index fragment carries {{...}} markers filled from the defs.
src = open(os.path.join(HERE, "frag", "tools.src.html")).read()
for mark, part in cards_html().items():
    src = src.replace("{{" + mark + "}}" + ("\n" if part.endswith("\n") else ""), part)
open(os.path.join(HERE, "frag", "tools.html"), "w").write(src)
src = open(os.path.join(HERE, "frag", "all-tools.src.html")).read()
for mark, part in all_tools_html().items():
    src = src.replace("{{" + mark + "}}" + ("\n" if part.endswith("\n") else ""), part)
open(os.path.join(HERE, "frag", "all-tools.html"), "w").write(src)
src = open(os.path.join(HERE, "frag", "games.src.html")).read()
for mark, part in games_html().items():
    src = src.replace("{{" + mark + "}}" + ("\n" if part.endswith("\n") else ""), part)
open(os.path.join(HERE, "frag", "games.html"), "w").write(src)

# The date each page last really changed. Kept in dates.json: a page gets today's date
# only when its own text, code or details are different from the last build.
DATES_FILE = os.path.join(HERE, "dates.json")
DATES = json.load(open(DATES_FILE)) if os.path.exists(DATES_FILE) else {}


def note_change(path, *content):
    mark = hashlib.md5("\n".join(content).encode()).hexdigest()[:12]
    if DATES.get(path, {}).get("mark") != mark:
        DATES[path] = {"date": datetime.date.today().isoformat(), "mark": mark}


def read(*parts):
    return open(os.path.join(*parts)).read()


HAND_WRITTEN = ["me/index.html"] + sorted(
    os.path.relpath(x, ROOT) for x in glob.glob(os.path.join(ROOT, "privacy-policy", "**", "index.html"), recursive=True))

for d in defs:
    code = read(ROOT, "js/tools", d["script"] + ".js") if d.get("script") else ""
    note_change(d["path"], d["title"], d["desc"], read(HERE, "frag", d["frag"] + ".html"), code)
for f in HAND_WRITTEN:
    main = re.search(r"<main.*?</main>", read(ROOT, f), re.S).group(0)
    note_change("/" + f[:-len("index.html")], re.search(r"<title>.*?</title>", read(ROOT, f)).group(0), main)
live = {d["path"] for d in defs} | {"/" + f[:-len("index.html")] for f in HAND_WRITTEN}
DATES = {k: v for k, v in sorted(DATES.items()) if k in live}
json.dump(DATES, open(DATES_FILE, "w"), indent=1)
open(DATES_FILE, "a").write("\n")

for d in defs:
    page(d["path"], d["title"], d["desc"], d["frag"], d.get("active"),
         tool=d.get("tool"), back=tuple(d["back"]) if d.get("back") else None,
         wide=d.get("wide", False), script=d.get("script"), vendor=d.get("vendor"), full=d.get("full", False), uses=d.get("uses"), styles=d.get("styles"))


# Old addresses: {old: (new, title)}. Visitors are sent on, and search engines are told
# the page moved. GitHub Pages cannot do a server redirect, so each one is a small page.
MOVED = {
    "/portfolio/": ("/me/", "Portfolio - Sujan Gainju"),
}
for old, (new, title) in MOVED.items():
    os.makedirs(os.path.join(ROOT, old.strip("/")), exist_ok=True)
    open(os.path.join(ROOT, old.strip("/"), "index.html"), "w").write(f'''<!DOCTYPE html>
<html lang="en">

<head>
  <meta charset="utf-8">
  <title>{title}</title>
  <link rel="canonical" href="{SITE}{new}">
  <script>location.replace("{new}" + location.search + location.hash);</script>
  <meta http-equiv="refresh" content="0; url={new}">
</head>

<body>
  <p>This page has moved to <a href="{new}">{SITE[8:]}{new}</a>.</p>
</body>

</html>
''')

# sitemap.xml: every page search engines should know, with the date it last changed.
xml = ['<?xml version="1.0" encoding="UTF-8"?>',
       '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
paths = [d["path"] for d in defs] + [p for p in DATES if p not in {d["path"] for d in defs}]
for path in sorted(paths, key=lambda p: p != "/"):
    xml += ["  <url>", f"    <loc>{SITE}{path}</loc>", f"    <lastmod>{DATES[path]['date']}</lastmod>", "  </url>"]
xml.append("</urlset>")
open(os.path.join(ROOT, "sitemap.xml"), "w").write("\n".join(xml) + "\n")
print("wrote sitemap.xml with", len(paths), "urls")

# The hand-written pages: fill the marked sections and keep the CSS/JS version in step.
def fill(text, mark, content, f):
    """Replace what is between <!-- mark --> and <!-- /mark -->."""
    pattern = re.compile(r"([ \t]*<!-- " + re.escape(mark) + r" -->\n).*?([ \t]*<!-- /" + re.escape(mark) + r" -->)", re.S)
    if not pattern.search(text):
        if f != "404.html" or mark in ("site:theme", "site:nav", "site:page-footer"):
            warnings.append(f"{f} has no <!-- {mark} --> section.")
        return text
    return pattern.sub(lambda m: m.group(1) + content + m.group(2), text, count=1)


for f in ["404.html", "_template/privacy-policy.html"] + HAND_WRITTEN:
    fp = os.path.join(ROOT, f)
    text = open(fp).read()
    new = re.sub(r'((?:href|src)="/(?:css|js)/[\w./-]+\.(?:css|js))(?:\?v=\w+)?"', r'\1?v=' + V + '"', text)
    for mark, key in (("site:header", "header"), ("site:body-top", "body-top"), ("site:footer", "footer")):
        # The template counts as a privacy policy.
        path = "/privacy-policy/" if f.startswith("_template") else "/" + f[:-len("index.html")]
        new = fill(new, mark, snippet(key, path), f)
    new = fill(new, "site:theme", THEME, f)
    if f == "me/index.html":
        new = fill(new, "site:theme-button", THEME_BUTTON, f)
    else:
        new = fill(new, "site:nav", nav(""), f)
        new = fill(new, "site:page-footer", FOOTER, f)
    if new != text:
        open(fp, "w").write(new)

print("asset version", V)
print("ad spaces in use:", ", ".join(k for k, v in ADS.items() if v) or "none yet (paste code into _src/custom/ads/)")
if SETTINGS.get("open_by_address"):
    print("check by address: on (needs the Cloudflare Worker, see _src/worker/README.md)")
for w in warnings:
    print("WARNING:", w)
