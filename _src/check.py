"""Checks the built site for mistakes. Run: python3 _src/check.py   (or: make check)

Looks at links, titles, descriptions, headings, pictures, structured data, the
sitemap and where ads may load. Changes nothing. Exits with 1 if it finds a problem.
"""
import collections
import fnmatch
import glob
import html
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://sujangainju.com.np"
SETTINGS = json.load(open(os.path.join(ROOT, "_src/custom/settings.json")))
problems = []


def bad(page, text):
    problems.append(f"{page}: {text}")


def text_of(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", s))).strip()


def first(pattern, t):
    m = re.search(pattern, t, re.S)
    return html.unescape(m.group(1)).strip() if m else ""


pages = {}
for f in glob.glob(os.path.join(ROOT, "**", "index.html"), recursive=True):
    rel = os.path.relpath(f, ROOT)
    if not rel.startswith(("_", ".", "node_modules")):
        pages["/" + rel[:-len("index.html")]] = re.sub(r"<!--.*?-->", "", open(f).read(), flags=re.S)
MOVED = {"/tools/": "/", "/portfolio/": "/me/"}  # the same list as in build.py
for old, new in MOVED.items():
    if f'rel="canonical" href="{SITE}{new}"' not in pages.pop(old, ""):
        bad(old, f"should only send visitors to {new}")

titles, descs, inbound = collections.defaultdict(list), collections.defaultdict(list), collections.Counter()

for page, t in sorted(pages.items()):
    title, desc = first(r"<title>(.*?)</title>", t), first(r'name="description"\s+content="(.*?)"', t)
    titles[title].append(page)
    descs[desc].append(page)
    if not 20 <= len(title) <= 60:
        bad(page, f"title is {len(title)} characters (20 to 60)")
    if not 70 <= len(desc) <= 160:
        bad(page, f"description is {len(desc)} characters (70 to 160)")
    if len(re.findall(r"<h1\b", t)) != 1:
        bad(page, "needs exactly one h1")
    if first(r'rel="canonical" href="(.*?)"', t) != SITE + page:
        bad(page, "canonical address is wrong")
    if 'lang="en"' not in t or 'name="viewport"' not in t:
        bad(page, "language or viewport is missing")
    if "noindex" in first(r'name="robots" content="(.*?)"', t):
        bad(page, "is hidden from search engines")
    for tag in ("og:title", "og:description", "og:image", "og:url"):
        if not first(rf'property="{tag}"\s+content="(.*?)"', t):
            bad(page, f"{tag} is missing")
    if re.search(r"<img(?![^>]*\balt=)", t):
        bad(page, "a picture has no alt text")
    if re.search("[\u2013\u2014]|&[mn]dash;", t):
        bad(page, "has a long dash. Use a normal one: -")
    if "{{" in t:
        bad(page, "has an unfilled {{...}} mark")
    ids = re.findall(r'\sid="([^"]+)"', t)
    for i in {i for i in ids if ids.count(i) > 1}:
        bad(page, f'id "{i}" is used twice')
    levels = [int(n) for n in re.findall(r"<h([1-6])\b", first(r"<main(.*?)</main>", t) and re.search(r"<main.*?</main>", t, re.S).group(0))]
    if any(b > a + 1 for a, b in zip(levels, levels[1:])):
        bad(page, "a heading level is skipped")

    # Links to this site must exist, including the part after #.
    for target in set(re.findall(r'(?:href|src)="(/[^"]*)"', t)):
        path, _, anchor = target.partition("#")
        path = path.split("?")[0]
        if path in pages and path != page:
            inbound[path] += 1
        if path in MOVED:
            bad(page, f"links to {path}, which has moved to {MOVED[path]}")
        if not os.path.exists(os.path.join(ROOT, path.strip("/"), "index.html") if path.endswith("/") else os.path.join(ROOT, path.strip("/"))):
            bad(page, f"broken link {target}")
        elif anchor and path in pages and f'id="{anchor}"' not in pages[path]:
            bad(page, f"broken link {target}")
    for anchor in set(re.findall(r'href="#([\w-]+)"', t)) - {"all"}:
        if f'id="{anchor}"' not in t:
            bad(page, f"broken link #{anchor}")

    # Structured data must be valid, and every question must be visible on the page.
    for block in re.findall(r'<script type="application/ld\+json">(.*?)</script>', t, re.S):
        try:
            graph = json.loads(block)["@graph"]
        except (ValueError, KeyError):
            bad(page, "structured data is not valid")
            continue
        seen = text_of(re.sub(r"<script.*?</script>", "", t, flags=re.S))
        for item in graph:
            if item["@type"] == "FAQPage":
                for q in item["mainEntity"]:
                    if q["name"] not in seen or q["acceptedAnswer"]["text"] not in seen:
                        bad(page, f'question is not on the page: {q["name"]}')

    ad_free = any(fnmatch.fnmatchcase(page, p) for p in SETTINGS["no_ads_on"])
    if ad_free == ("adsbygoogle.js" in t):
        bad(page, "ad script should " + ("not be here" if ad_free else "be here"))

for kind, seen in (("title", titles), ("description", descs)):
    for value, where in seen.items():
        if len(where) > 1:
            bad(", ".join(where), f"same {kind}: {value[:60]}")
for page in pages:
    if page.startswith("/tools/") and inbound[page] < 3:
        bad(page, f"only {inbound[page]} other pages link here")

listed = set(re.findall(r"<loc>" + re.escape(SITE) + r"(.*?)</loc>", open(os.path.join(ROOT, "sitemap.xml")).read()))
for page in listed ^ set(pages):
    bad(page, "is in the sitemap but does not exist" if page in listed else "is missing from the sitemap")
if "pub-9000154121468885" not in open(os.path.join(ROOT, "ads.txt")).read():
    bad("ads.txt", "publisher line is missing")

print(f"{len(pages)} pages checked")
for p in problems:
    print("PROBLEM", p)
print("No problems found." if not problems else f"{len(problems)} problems found.")
sys.exit(bool(problems))
