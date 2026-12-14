"""Wraps content fragments in the site's shared head/nav/footer.

Run: python3 build.py <repo root>
Fragments live next to this script in frag/<name>.html.
"""
import glob
import hashlib
import html
import json
import os
import re
import sys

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
    "email": '<path d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/>',
    "github": '<path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/>',
    "linkedin": '<path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z"/>',
    "pub": '<path d="M20 6h-4V4c0-1.11-.89-2-2-2h-4c-1.11 0-2 .89-2 2v2H4c-1.11 0-1.99.89-1.99 2L2 19c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V8c0-1.11-.89-2-2-2zm-6 0h-4V4h4v2z"/>',
    "back": '<path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/>',
}


def nav(active):
    def link(href, label, key):
        cur = ' aria-current="page"' if active == key else (
            ' aria-current="true"' if active == key + "-sub" else "")
        return f'        <li><a class="nav__link nav__link--text" href="{href}"{cur}>{label}</a></li>\n'

    return (
        '  <nav class="nav nav--pages" aria-label="Primary">\n'
        '    <div class="nav__inner">\n'
        '      <a class="nav__brand" href="/">Sujan Gainju</a>\n'
        '      <ul class="nav__links">\n'
        + link("/tools/", "tools", "tools")
        + link("/about/", "about", "about")
        + link("/contact/", "contact", "contact")
        + '        <li class="nav__social">\n'
        f'          <a class="nav__link nav__link--icon" href="mailto:sujangainju01@gmail.com" aria-label="Email Sujan">\n            <svg viewBox="0 0 24 24" aria-hidden="true">{ICONS["email"]}</svg>\n          </a>\n'
        f'          <a class="nav__link nav__link--icon" href="https://github.com/imsujan276" target="_blank" rel="noopener" aria-label="GitHub">\n            <svg viewBox="0 0 24 24" aria-hidden="true">{ICONS["github"]}</svg>\n          </a>\n'
        f'          <a class="nav__link nav__link--icon" href="https://www.linkedin.com/in/sujan-gainju-415147114" target="_blank" rel="noopener" aria-label="LinkedIn">\n            <svg viewBox="0 0 24 24" aria-hidden="true">{ICONS["linkedin"]}</svg>\n          </a>\n'
        f'          <a class="nav__link nav__link--icon" href="https://pub.dev/publishers/sujangainju.com.np/packages" target="_blank" rel="noopener" aria-label="Packages on pub.dev">\n            <svg viewBox="0 0 24 24" aria-hidden="true">{ICONS["pub"]}</svg>\n          </a>\n'
        '        </li>\n'
        '      </ul>\n'
        '    </div>\n'
        '  </nav>\n'
    )


FOOTER = '''  <footer class="footer">
    <nav class="footer__links" aria-label="Footer">
      <a href="/tools/">Tools</a>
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


def load_ads():
    out = {}
    for fp in sorted(glob.glob(os.path.join(CUSTOM, "ads", "*.html"))):
        name = os.path.basename(fp)[:-5]
        code = custom(f"ads/{name}.html")
        # The header already loads AdSense once; a second copy is not needed.
        code = re.sub(r"<script[^>]*adsbygoogle\.js[^>]*>\s*</script>\s*", "", code).strip()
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
    if path in SETTINGS.get("no_ads_on", []) or name in SETTINGS.get("turn_off", {}).get(path, []):
        return ""
    code = ADS.get(name, "")
    if not code:
        return f'    <div class="ad-spot" data-spot="{name}" hidden></div>\n'
    label = html.escape(SETTINGS.get("ad_label", "Advertisement"))
    return (f'    <aside class="ad-spot" data-spot="{name}" aria-label="{label}">\n'
            f'      <p class="ad-spot__label">{label}</p>\n' + indent(indent(code)) + '    </aside>\n')


def place_ads(body, path, is_tool):
    """Put the standard ad spaces into a page, plus any {{AD:name}} written by hand."""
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
        body = body[:end] + ad("below-tool", path) + article
    if is_tool or path == "/about/":
        body += ad("page-end", path)
    return body


def page(path, title, desc, frag, active, tool=None, back=None, wide=False, script=None, vendor=None, full=False, uses=None):
    url = SITE + path
    t = html.escape(title, quote=True)
    d = html.escape(desc, quote=True)
    css = f'  <link rel="stylesheet" href="/css/global.css?v={V}">\n  <link rel="stylesheet" href="/css/page.css?v={V}">\n'
    if path.startswith("/tools/"):
        css += f'  <link rel="stylesheet" href="/css/tools.css?v={V}">\n'

    crumbs = [("Home", SITE + "/")]
    if path.startswith("/tools/") and path != "/tools/":
        crumbs.append(("Tools", SITE + "/tools/"))
    crumbs.append((title.split(" - ")[0].split(" | ")[0], url))
    ld = [{
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": i + 1, "name": n, "item": u}
            for i, (n, u) in enumerate(crumbs)
        ],
    }]
    if tool:
        ld.append({
            "@context": "https://schema.org",
            "@type": "WebApplication",
            "name": tool,
            "url": url,
            "description": desc,
            "applicationCategory": "UtilitiesApplication",
            "operatingSystem": "Any (runs in the browser)",
            "isAccessibleForFree": True,
            "offers": {"@type": "Offer", "price": "0", "priceCurrency": "NPR"},
            "author": {"@type": "Person", "name": "Sujan Gainju", "url": SITE + "/"},
        })
    if path == "/tools/":
        ld.append({
            "@context": "https://schema.org",
            "@type": "ItemList",
            "itemListElement": [
                {"@type": "ListItem", "position": i + 1, "name": x["card"]["title"], "url": SITE + x["path"]}
                for i, x in enumerate(x for x in defs if x.get("card"))
            ],
        })
    ld_html = "".join(
        '  <script type="application/ld+json">\n  '
        + json.dumps(x, indent=2).replace("\n", "\n  ")
        + "\n  </script>\n" for x in ld)

    body = open(os.path.join(HERE, "frag", frag + ".html")).read().rstrip() + "\n"
    if back:
        href, label = back
        body = (f'    <a class="doc__eyebrow" href="{href}">\n'
                f'      <svg viewBox="0 0 24 24" aria-hidden="true">{ICONS["back"]}</svg>\n'
                f'      {label}\n    </a>\n\n') + body

    # "Check by address" boxes need the Cloudflare Worker, so they can be switched off.
    keep = r"\1" if SETTINGS.get("open_by_address") else ""
    body = re.sub(r"[ \t]*\{\{#address\}\}\n(.*?)[ \t]*\{\{/address\}\}\n", keep, body, flags=re.S)
    body = place_ads(body, path, bool(tool))

    scripts = f'  <script src="/js/main.js?v={V}" defer></script>\n'
    for v in (vendor or []):
        scripts += f'  <script src="/js/vendor/{v}?v={V}" defer></script>\n'
    for u in (uses or []):
        scripts += f'  <script src="/js/{u}.js?v={V}" defer></script>\n'
    if script:
        scripts += f'  <script src="/js/tools/{script}.js?v={V}" defer></script>\n'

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
  <link rel="canonical" href="{url}">

  <meta property="og:type" content="{'website' if tool or path == '/tools/' else 'article'}">
  <meta property="og:url" content="{url}">
  <meta property="og:title" content="{t}">
  <meta property="og:description" content="{d}">
  <meta property="og:image" content="{SITE}/assets/profile.png">
  <meta name="twitter:card" content="summary">

  <link rel="icon" href="/favicon.ico">
  <link rel="apple-touch-icon" href="/logo192.png">
  <link rel="manifest" href="/manifest.json">

  <link rel="preload" href="/fonts/ntr-latin.woff2" as="font" type="font/woff2" crossorigin>
{css}
{SNIPPET["header"]}
{ld_html}</head>

<body>
{SNIPPET["body-top"]}  <a class="skip-link" href="#main">Skip to content</a>

{nav(active)}
  <main class="doc{' doc--full' if full else ' doc--wide' if wide else ''}" id="main">
{body}  </main>

{FOOTER}
{scripts}{SNIPPET["footer"]}</body>

</html>
'''
    dest = os.path.join(ROOT, path.strip("/"), "index.html")
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    open(dest, "w").write(out)
    print("wrote", dest)



# key, heading, one line about it
CATEGORIES = [
    ("nepal", "Nepal", "Tax, land and money, with the local units and rules"),
    ("everyday", "Everyday", "Quick answers and handy generators"),
    ("image", "Images", "Shrink, resize and convert photos"),
    ("pdf", "PDF", "Join, split and fix documents"),
    ("text", "Text", "Count, tidy and fill"),
    ("seo", "SEO", "Help people find your website"),
    ("developer", "Developer", "Small helpers for daily coding"),
]

# Shown first within their category; the rest follow in file order.
FIRST = ["income-tax-calculator-nepal", "land-area-converter", "qr-code-generator",
         "image-resizer", "image-compressor", "image-cropper", "passport-photo-maker", "dv-photo-checker", "image-converter",
         "pdf-editor", "merge-pdf", "split-pdf", "jpg-to-pdf", "pdf-to-jpg", "pdf-viewer",
         "word-counter", "meta-tag-generator", "seo-checker", "json-formatter"]

# The larger cards at the top of /tools/: path, and a line showing what it does.
FEATURED = [
    ("/tools/qr-code-generator/", "Add your colours, logo and a \u201cScan me\u201d frame"),
    ("/tools/income-tax-calculator-nepal/", "Rates for fiscal year 2083/84"),
    ("/tools/land-area-converter/", "4 Ropani = 64 Aana = 21,904 sq ft"),
    ("/tools/image-resizer/", "With common sizes like 1080 \u00d7 1080 built in"),
]

defs = []
for f in sorted(glob.glob(os.path.join(HERE, "pages", "*.json"))):
    defs.extend(json.load(open(f)))

TOOLS_BACK = ("/tools/", "All tools")


def icon_svg(path):
    return f'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="{path}"/></svg>'


def cards_html():
    """The tools hub: featured row, filter buttons and one section per category."""
    tools = [d for d in defs if d.get("card")]
    by_path = {d["path"]: d for d in tools}
    esc = lambda t: html.escape(t, quote=True)

    chips = [f'        <a class="hub-chip is-on" href="#all" data-cat="all">All <span>{len(tools)}</span></a>\n']
    sections = []
    for n, (key, heading, about) in enumerate(CATEGORIES):
        if n == 3:
            sections.append("{{AD:tools-list}}\n")
        items = [d for d in tools if d["card"]["category"] == key]
        items.sort(key=lambda d: FIRST.index(d["path"][7:-1]) if d["path"][7:-1] in FIRST else 99)
        chips.append(f'        <a class="hub-chip" href="#{key}" data-cat="{key}">{heading} <span>{len(items)}</span></a>\n')
        sections.append(f'      <section class="hub-group cat-{key}" id="{key}" aria-labelledby="h-{key}">\n'
                        f'        <div class="hub-group__head"><h2 id="h-{key}">{heading}</h2><p>{about}</p></div>\n'
                        f'        <ul class="hub-list">\n')
        for d in items:
            c = d["card"]
            words = esc(" ".join([c["title"], c["desc"], c["words"], heading]).lower())
            sections.append(
                f'          <li data-words="{words}"><a class="hub-card" href="{d["path"]}">'
                f'<span class="hub-icon">{icon_svg(c["icon"])}</span>'
                f'<span class="hub-card__text"><strong>{esc(c["title"])}</strong><span>{esc(c["desc"])}</span></span></a></li>\n')
        sections.append('        </ul>\n      </section>\n')

    feat = []
    for path, line in FEATURED:
        c = by_path[path]["card"]
        feat.append(f'          <li><a class="hub-feature cat-{c["category"]}" href="{path}">'
                    f'<span class="hub-icon">{icon_svg(c["icon"])}</span><strong>{esc(c["title"])}</strong>'
                    f'<span class="hub-feature__desc">{esc(c["desc"])}</span><span class="hub-feature__line">{esc(line)}</span></a></li>\n')

    return {"COUNT": str(len(tools)), "CHIPS": "".join(chips), "FEATURED": "".join(feat), "GROUPS": "".join(sections)}


# The tools index fragment carries {{...}} markers filled from the defs.
src = open(os.path.join(HERE, "frag", "tools.src.html")).read()
for mark, part in cards_html().items():
    src = src.replace("{{" + mark + "}}" + ("\n" if part.endswith("\n") else ""), part)
open(os.path.join(HERE, "frag", "tools.html"), "w").write(src)

for d in defs:
    page(d["path"], d["title"], d["desc"], d["frag"], d.get("active"),
         tool=d.get("tool"), back=tuple(d["back"]) if d.get("back") else None,
         wide=d.get("wide", False), script=d.get("script"), vendor=d.get("vendor"), full=d.get("full", False), uses=d.get("uses"))


# sitemap.xml: fixed pages first, then every generated page.
TODAY = "2026-12-14"
fixed = [
    ("/", TODAY, "monthly", "1.0"),
    ("/privacy-policy/", TODAY, "yearly", "0.4"),
    ("/privacy-policy/nudge/", "2026-08-14", "yearly", "0.3"),
    ("/privacy-policy/adbloom/", "2026-11-13", "yearly", "0.3"),
]
entries = fixed + [
    (d["path"], TODAY, "monthly",
     "0.9" if d["path"] == "/tools/" else "0.8" if d.get("tool") else "0.5")
    for d in defs
]
xml = ['<?xml version="1.0" encoding="UTF-8"?>',
       '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
for path, mod, freq, prio in entries:
    xml += ["  <url>", f"    <loc>{SITE}{path}</loc>", f"    <lastmod>{mod}</lastmod>",
            f"    <changefreq>{freq}</changefreq>", f"    <priority>{prio}</priority>", "  </url>"]
xml.append("</urlset>")
open(os.path.join(ROOT, "sitemap.xml"), "w").write("\n".join(xml) + "\n")
print("wrote sitemap.xml with", len(entries), "urls")

# The hand-written pages: fill the marked sections and keep the CSS/JS version in step.
def fill(text, mark, content, f):
    """Replace what is between <!-- mark --> and <!-- /mark -->."""
    pattern = re.compile(r"([ \t]*<!-- " + re.escape(mark) + r" -->\n).*?([ \t]*<!-- /" + re.escape(mark) + r" -->)", re.S)
    if not pattern.search(text):
        if f != "404.html":
            warnings.append(f"{f} has no <!-- {mark} --> section.")
        return text
    return pattern.sub(lambda m: m.group(1) + content + m.group(2), text, count=1)


for f in ["index.html", "404.html", "_template/privacy-policy.html"] + sorted(
        os.path.relpath(x, ROOT) for x in glob.glob(os.path.join(ROOT, "privacy-policy", "**", "index.html"), recursive=True)):
    fp = os.path.join(ROOT, f)
    text = open(fp).read()
    new = re.sub(r'((?:href|src)="/(?:css|js)/[\w./-]+\.(?:css|js))(?:\?v=\w+)?"', r'\1?v=' + V + '"', text)
    for mark, key in (("site:header", "header"), ("site:body-top", "body-top"), ("site:footer", "footer")):
        new = fill(new, mark, SNIPPET[key], f)
    if f == "index.html":
        new = fill(new, "ad:home", ad("home", "/"), f)
    if new != text:
        open(fp, "w").write(new)

print("asset version", V)
print("ad spaces in use:", ", ".join(k for k, v in ADS.items() if v) or "none yet (paste code into _src/custom/ads/)")
if SETTINGS.get("open_by_address"):
    print("check by address: on (needs the Cloudflare Worker, see _src/worker/README.md)")
for w in warnings:
    print("WARNING:", w)
