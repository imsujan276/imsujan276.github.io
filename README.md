<p align="center">
  <img src="logo192.png" width="75px"/>
</p>

<h1 align="center">sujangainju.com.np</h1>

<p align="center">
  Static HTML portfolio. No framework, no build step, no dependencies.
</p>

---

## 🗂 structure

Every directory with an `index.html` is a URL. The repo root **is** the site.

```
/                            index.html    https://sujangainju.com.np/
/privacy-policy/             index.html    .../privacy-policy/
/privacy-policy/nudge/       index.html    .../privacy-policy/nudge/
/privacy-policy/adbloom/     index.html    .../privacy-policy/adbloom/
/404.html                    served by GitHub Pages for unknown paths
                             (also redirects a handful of legacy URLs)
/about/ /contact/ /terms/    site pages (generated, see below)
/tools/                      free tools index and one folder per tool (generated)

/css/global.css              design tokens, nav, footer, scroll-reveal
/css/home.css                home page only
/css/page.css                document pages (privacy policies, 404)
/js/main.js                  typewriter, reveal, tabs, carousel, nav
/js/tools/<tool>.js          one script per tool page
/js/vendor/pdf-lib.min.js    pdf-lib 1.17.1 (MIT), used by the PDF tools
/js/vendor/qr-code-styling…  qr-code-styling 1.9.2 (MIT, bundles qrcode-generator, MIT)
/js/vendor/pdfjs/            pdf.js 4.10.38 (Apache 2.0), draws PDF pages
/js/pdf-viewer.js            page viewer shared by the PDF tools
/js/image-preview.js         shows the picture a person has just chosen
/js/zip.js                   "Download all" for several files
/js/open-page.js             opens a web page by its address for the SEO tools
/css/tools.css               tool page controls
/ads.txt, /app-ads.txt       AdSense / AdMob seller declaration
/_src/                       generator for the tool and info pages

/_template/privacy-policy.html   copy this to add a new app policy
/assets/                     images
/fonts/                      NTR, subset to woff2
```

## 🚀 running it locally

There is nothing to install. Any static server works — the pages use
root-relative paths (`/css/...`), so opening the files directly with `file://`
will not load styles.

```sh
python3 -m http.server 8000
```

Then open <http://localhost:8000>.

## 📦 deploying

GitHub Pages serves the `main` branch root directly. **Push to `main` and it is
live** — there is no build and no `gh-pages` branch step any more.

```sh
git add -A && git commit -m "..." && git push
```

`.nojekyll` is present so GitHub serves files as-is (without it, the
`_template/` directory would be skipped).

## ➕ adding a privacy policy for a new app

1. `mkdir -p privacy-policy/<app-slug>`
2. `cp _template/privacy-policy.html privacy-policy/<app-slug>/index.html`
3. Replace the `{{APP_NAME}}` / `{{APP_SLUG}}` placeholders and write the real
   content. Set `robots` to `index, follow`.
4. Add it to the `<ul class="policy-index">` list in `privacy-policy/index.html`.
5. Add a `<url>` entry to `sitemap.xml`.

The published URL is `https://sujangainju.com.np/privacy-policy/<app-slug>/`.

## 🧰 tools and generated pages

`/about/`, `/contact/`, `/terms/` and everything under `/tools/` are produced by
`_src/build.py`, which wraps a content fragment in the shared head (AdSense,
analytics, JSON-LD), nav and footer, rebuilds the tools index and rewrites
`sitemap.xml`. It only needs Python 3.

- page list: `_src/pages/*.json` (title, description, fragment, script, card)
- page bodies: `_src/frag/<name>.html`
- tool logic: `js/tools/<name>.js`
- shared scripts a page needs: `"uses": ["pdf-viewer"]` in its entry
- order and featured cards on `/tools/`: `FIRST` and `FEATURED` in `_src/build.py`

To add a tool: write the fragment and script, add an entry to a
`_src/pages/*.json` file, then run

```sh
python3 _src/build.py .
```

and commit the generated files. CSS and JS links get a new version automatically
when those files change.

Rules the tools follow: everything runs in the browser, they open empty (no
example values), and they show no error until there is a real mistake.

## 💰 ads and global code

Paste code into the files in `_src/custom/`, then run `python3 _src/build.py .`
and push. Each file starts with a note saying what it is for.

| File | Where it appears |
| --- | --- |
| `header.html` | inside `<head>` on every page (AdSense and Google Analytics are here) |
| `body-top.html` | straight after `<body>` on every page |
| `footer.html` | just before `</body>` on every page |
| `ads/below-intro.html` | above the tool, on every tool page |
| `ads/below-tool.html` | under the tool and its result |
| `ads/in-article.html` | in the middle of the explanation |
| `ads/page-end.html` | after the last paragraph (tool pages and About) |
| `ads/tools-list.html` | between the groups on `/tools/` |
| `ads/home.html` | home page, above "free tools" |

- An empty file means no ad and no gap.
- To see where the spaces are, run the site locally and add `?ads=preview` to an
  address, e.g. <http://localhost:8000/tools/vat-calculator-nepal/?ads=preview>.
- To put an ad somewhere else, create `ads/<name>.html` and write
  `{{AD:<name>}}` on its own line in any `_src/frag/*.html` file.
- `settings.json` sets the label above ads, pages that never show ads
  (`no_ads_on`) and spaces to turn off on one page (`turn_off`).
- The build prints a warning if pasted code looks incomplete or uses another
  publisher ID. `404.html` has no global code, because AdSense does not allow
  ads on error pages.
- These files are public on the website: never put passwords or secret keys there.

`ads.txt` declares the publisher ID. Turn on Google's consent message for
visitors from the EEA, the UK and Switzerland under *Privacy & messaging* in
AdSense; the privacy policy already describes it.

## 🔎 opening pages by address

The SEO checker, sitemap generator, keyword checker and meta tag generator can
open a web page by its address. A browser may not read other websites, so this
needs one small free Cloudflare Worker: see `_src/worker/README.md`. Until it is
set up, put `"open_by_address": false` in `_src/custom/settings.json` and build;
the address boxes disappear and pasting still works.

To try it on your computer, run `node _src/serve.mjs 8000` instead of
`python3 -m http.server`.

## 🎨 color codes

Defined once as CSS custom properties in `css/global.css`.

| Color          | Hex       |
| -------------- | --------- |
| Dark Navy      | `#020c1b` |
| Navy           | `#0a192f` |
| Light Navy     | `#112240` |
| Lightest Navy  | `#233554` |
| Slate          | `#8892b0` |
| Light Slate    | `#a8b2d1` |
| Lightest Slate | `#ccd6f6` |
| White          | `#e6f1ff` |
| Green          | `#64ffda` |

## 🔤 fonts

The site uses **NTR** only. `fonts/ntr-latin.woff2` is a 7 KB Latin subset used
by `@font-face`; `fonts/NTR-Regular.ttf` is the full original, kept as a
fallback for browsers without woff2.

To regenerate the subset:

```sh
pyftsubset fonts/NTR-Regular.ttf --output-file=fonts/ntr-latin.woff2 --flavor=woff2 --layout-features='kern,liga,clig,calt' --unicodes="U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+2074,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+25B9,U+FEFF,U+FFFD" --no-hinting --desubroutinize
```

## 📜 history

Until August 2026 this was a Create React App site (React 16, Material-UI,
Bootstrap, rsuite) built to a `gh-pages` branch, using hash routing
(`/#/privacy-policy`). It was rewritten as plain HTML so that sub-pages are real
URLs. The React source is in the git history at commit `654785c`.
