<p align="center">
  <img src="logo192.png" width="75px"/>
</p>

<h1 align="center">sujangainju.com.np</h1>

<p align="center">
  Portfolio, app privacy policies and free online tools. Plain HTML, CSS and JavaScript.
</p>

---

**Contents:**
[Quick reference](#quick-reference) ·
[Run it locally](#run-it-locally) ·
[Deploy](#deploy) ·
[Update the site](#update-the-site) ·
[Add a tool](#add-a-tool) ·
[Add a privacy policy](#add-a-privacy-policy) ·
[Ads](#ads) ·
[Header and footer code](#header-and-footer-code) ·
[Open pages by address](#open-pages-by-address) ·
[AdSense checklist](#adsense-checklist) ·
[Problems](#problems) ·
[Structure](#structure)

## Quick reference

You need Git and Python 3. Node.js is needed only for the SEO tools' address
boxes and the Cloudflare Worker.

| I want to | Do this |
| --- | --- |
| See the site on my computer | `python3 -m http.server 8000` |
| Rebuild after a change | `python3 _src/build.py .` |
| Put it live | commit, then `git push origin main` |
| Add or change an ad | paste into `_src/custom/ads/`, rebuild, push |
| Add a tracking or verification code | paste into `_src/custom/header.html`, rebuild, push |
| Update the Cloudflare Worker | `cd _src/worker && npx wrangler@4 deploy` |

**The one rule:** `/tools/`, `/about/`, `/contact/`, `/terms/` and `sitemap.xml`
are generated. Change the files in `_src/` and rebuild. Anything you edit
directly in those folders is lost at the next build.

## Run it locally

```sh
python3 -m http.server 8000
```

Open <http://localhost:8000>. Opening the files directly does not work, because
the pages use addresses that start at the site root.

To try the SEO tools' address boxes as well, use this instead:

```sh
node _src/serve.mjs 8000
```

## Deploy

GitHub Pages serves the root of the `main` branch. **Whatever is pushed to `main`
goes live**, usually within a few minutes. GitHub does not build anything, so
rebuild first and commit the generated files too.

```sh
python3 _src/build.py .
```

```sh
git status
```

```sh
git add -A && git commit -m "Describe the change"
```

```sh
git push origin main
```

If the work is on another branch, bring it into `main` first:

```sh
git switch main && git merge add-tools
```

**After a deploy**, check:

- <https://sujangainju.com.np/tools/> opens and one or two tools work
- <https://sujangainju.com.np/ads.txt> shows the publisher line
- <https://sujangainju.com.np/sitemap.xml> lists any new page

**To undo a deploy**, reverse the last commit and push again:

```sh
git revert --no-edit HEAD && git push origin main
```

If the last commit is a merge, use `git revert --no-edit -m 1 HEAD` instead.
If the deploy had several commits, use `git revert --no-edit <last good commit>..HEAD`
(`git log --oneline` lists them).

The domain is set in `CNAME`, DNS and HTTPS are in Cloudflare, and `.nojekyll`
makes GitHub serve every folder as it is. Keep both files.

## Update the site

Rebuild after any of these, then deploy.

| To change | Edit |
| --- | --- |
| Home page | `index.html` |
| About, Contact, Terms | `_src/frag/about.html`, `contact.html`, `terms.html` |
| Website privacy policy | `privacy-policy/index.html` (change "Last updated" too) |
| Text on a tool page | `_src/frag/<name>.html` |
| How a tool works | `js/tools/<name>.js` |
| Title, description or card of a tool | its entry in `_src/pages/*.json` |
| Menu and footer of generated pages | `nav()` and `FOOTER` in `_src/build.py` |
| Menu and footer of the home, policy and 404 pages | the HTML files themselves |
| Colours and shared styles | `css/global.css` |
| Tool page styles | `css/tools.css` |
| Large cards at the top of `/tools/` | `FEATURED` in `_src/build.py` |
| Order of tools in a group | `FIRST` in `_src/build.py` |
| Date shown in the sitemap | `TODAY` in `_src/build.py` |

Links to CSS and JS files get a new version number at each build when those files
change, so visitors do not see old copies.

**Things that go out of date**

- **Income tax, every year around Shrawan:** the rates are `RULES` and the
  deduction limits are `CAP` in `js/tools/income-tax.js`. Also update the year and
  the tables in `_src/frag/income-tax.html`, the title in `_src/pages/06-tax.json`
  and the line in `FEATURED`. Use the Inland Revenue Department's notice.
- **DV photo rules, when new instructions come out:** the limits are on the first
  lines of `js/tools/dv-photo.js`. Also update the table and the "last checked"
  date in `_src/frag/dv-photo.html`. The current rules are from DV-2026.
- **VAT rate, land units and other facts:** stated on each tool's page.

## Add a tool

1. Write the page body in `_src/frag/<name>.html`. Copy a simple one, such as
   `vat.html`, and keep `<form class="tool">` around the tool itself.
2. Write the code in `js/tools/<name>.js`.
3. Add an entry to a file in `_src/pages/`:

   ```json
   {
     "path": "/tools/my-tool/",
     "title": "Page title for Google, about 30 to 60 characters",
     "desc": "One or two sentences for Google, about 70 to 160 characters.",
     "frag": "my-tool",
     "script": "my-tool",
     "active": "tools-sub",
     "tool": "My Tool",
     "back": ["/tools/", "All tools"],
     "card": {
       "category": "everyday",
       "title": "My Tool",
       "desc": "A few words about it",
       "words": "extra search words, English or Nepali",
       "icon": "M4 12h16"
     }
   }
   ```

   - `category`: `nepal`, `everyday`, `image`, `pdf`, `text`, `seo` or `developer`
   - `icon`: an SVG path on a 24 × 24 grid
   - optional: `"wide": true` or `"full": true` for the page width, `"uses"` for
     shared scripts in `js/` such as `["pdf-viewer"]`, `"vendor"` for libraries in
     `js/vendor/`
4. Rebuild. The tools page, its count, the search and the sitemap update themselves.

Every tool follows the same rules: it runs in the browser, opens empty with no
example values filled in, shows no error until there is a real mistake, works on a
phone, and explains itself in plain words.

To remove a tool, delete its entry, its two files and its folder in `tools/`, then
rebuild. Also remove it from `FEATURED` if it is there.

## Add a privacy policy

1. Copy the template:

   ```sh
   mkdir -p privacy-policy/<app-slug> && cp _template/privacy-policy.html privacy-policy/<app-slug>/index.html
   ```
2. Replace every `{{APP_NAME}}` and `{{APP_SLUG}}`, write the real content and set
   `robots` to `index, follow`.
3. Add it to `<ul class="policy-index">` in `privacy-policy/index.html`.
4. Add a line to the `fixed` list in `_src/build.py`. Do not edit `sitemap.xml`
   itself, because the build writes it again.
5. Rebuild and deploy.

## Ads

The AdSense code and publisher ID are already on every page except `404.html`.
There are two ways to show ads, and they can be used together.

**Auto ads:** turn them on for the site in AdSense, under *Ads*. Google chooses
the places, and nothing needs to change here.

**Your own ad units:** you choose the places.

1. In AdSense, open *Ads > By ad unit*, create a *Display* unit and copy its code.
2. Paste it under the note in one of these files:

   | File in `_src/custom/ads/` | Where it appears |
   | --- | --- |
   | `below-intro.html` | above the tool, on every tool page |
   | `below-tool.html` | under the tool and its result (a good first choice) |
   | `in-article.html` | in the middle of the explanation |
   | `page-end.html` | at the end of tool pages and About |
   | `tools-list.html` | between the groups on `/tools/` |
   | `home.html` | home page, above "free tools" |

3. Rebuild and read the last lines. A `WARNING` means the code is incomplete or
   belongs to another publisher ID.
4. Deploy. A new ad unit can take a while to start showing ads.

An empty file means no ad and no gap. To remove an ad, delete its code but keep
the note, then rebuild.

**See the spaces before adding code:** run the site locally and add
`?ads=preview` to an address, for example
<http://localhost:8000/tools/vat-calculator-nepal/?ads=preview>.

**Put an ad somewhere else:** create `_src/custom/ads/<name>.html` and write
`{{AD:<name>}}` on its own line in any `_src/frag/*.html` file.

**Choose where ads do not show**, in `_src/custom/settings.json`:

| Setting | Meaning |
| --- | --- |
| `ad_label` | the small word above each ad |
| `no_ads_on` | pages that never show your ad units |
| `turn_off` | spaces to leave out on one page, e.g. `{"/tools/bmi-calculator/": ["below-intro"]}` |

These settings do not affect Auto ads. Exclude pages from those in AdSense.

Never click your own ads, and do not place ads so close to buttons that people
press them by mistake. Both break AdSense rules.

## Header and footer code

For analytics, site verification, chat boxes and similar code. Paste under the
note in each file, rebuild and deploy.

| File in `_src/custom/` | Goes |
| --- | --- |
| `header.html` | inside `<head>` (AdSense and Google Analytics are already here) |
| `body-top.html` | straight after `<body>` |
| `footer.html` | just before `</body>` |

It is added to every page except `404.html`, because AdSense does not allow ads on
error pages. If new code collects data about visitors, mention it in the privacy
policy. **Everything in this repository is public, so never put passwords or
secret keys in it.**

## Open pages by address

The SEO checker, sitemap generator, keyword checker and meta tag generator can open
a page from its address. Browsers may not read other websites, so a small
Cloudflare Worker at `/api/page` does it. It is already deployed. It is separate
from GitHub Pages, so pushing the site does not update it.

After changing `_src/worker/page-opener.js` or `wrangler.toml`:

```sh
cd _src/worker && npx wrangler@4 login
```

```sh
cd _src/worker && npx wrangler@4 deploy
```

Check it at <https://sujangainju.com.np/api/page>: `{"error":"method"}` means it
works. Limits, safety rules and how to turn it off are in
[`_src/worker/README.md`](_src/worker/README.md).

## AdSense checklist

- [ ] The site is live and `/ads.txt` shows the publisher line
- [ ] `sitemap.xml` is submitted in Google Search Console
- [ ] The site is added in AdSense under *Sites* and a review is requested
- [ ] Google's consent message is on, under *Privacy & messaging* (for visitors
      from the EEA, the UK and Switzerland; the privacy policy says it is shown)
- [ ] After approval: Auto ads are on, or ad units are pasted into
      `_src/custom/ads/`

## Problems

| Problem | Try |
| --- | --- |
| My change is not on the live site | Did you rebuild, commit the generated files and push to `main`? Wait a few minutes, then reload with Cmd/Ctrl + Shift + R. |
| My change disappeared | It was made in a generated file. Make it in `_src/` instead. |
| Ads do not show | Turn off your ad blocker, check the build for a `WARNING`, and check that AdSense has approved the site. |
| `ads.txt` "not found" in AdSense | Open `/ads.txt` on the live site. If it loads, AdSense needs time to check again. |
| The page has no styling | Open it through the local server, not as a file. |
| Address boxes say it is "not working right now" | Locally, use `node _src/serve.mjs`. Live, check `/api/page` and deploy the Worker again. |
| Build stops with a JSON error | There is a missing or extra comma in the `_src/pages/*.json` or `settings.json` file you changed. |

## Structure

Every folder with an `index.html` is an address on the site.

```
index.html                   home page
404.html                     unknown addresses (also redirects some old ones)
privacy-policy/              website policy, and one folder per app
about/ contact/ terms/       generated
tools/                       generated: the tools page and one folder per tool
sitemap.xml                  generated
ads.txt  app-ads.txt         AdSense and AdMob seller lines
robots.txt  CNAME  .nojekyll

css/global.css               colours, menu, footer
css/home.css                 home page
css/page.css                 text pages
css/tools.css                tools

js/main.js                   menu, animations, ad space preview
js/tools/<name>.js           one script per tool
js/pdf-viewer.js             page viewer for the PDF tools
js/image-preview.js          shows the chosen picture
js/zip.js                    "Download all"
js/open-page.js              opens a page by its address
js/vendor/                   pdf-lib 1.17.1 (MIT), qr-code-styling 1.9.2 (MIT),
                             pdf.js 4.10.38 (Apache 2.0)

_src/build.py                the generator
_src/pages/*.json            list of generated pages
_src/frag/*.html             their content
_src/custom/                 ads, header and footer code, settings
_src/worker/                 Cloudflare Worker
_src/serve.mjs               local server with the Worker included
_template/                   template for app privacy policies
assets/  fonts/              images and the NTR font
```

## Colours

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

## Fonts

The site uses **NTR** only. `fonts/ntr-latin.woff2` is a 7 KB Latin subset used
by `@font-face`; `fonts/NTR-Regular.ttf` is the full original, kept as a
fallback for browsers without woff2.

To regenerate the subset:

```sh
pyftsubset fonts/NTR-Regular.ttf --output-file=fonts/ntr-latin.woff2 --flavor=woff2 --layout-features='kern,liga,clig,calt' --unicodes="U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+2074,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+25B9,U+FEFF,U+FFFD" --no-hinting --desubroutinize
```

## History

Until August 2026 this was a Create React App site (React 16, Material-UI,
Bootstrap, rsuite) built to a `gh-pages` branch, using hash routing
(`/#/privacy-policy`). It was rewritten as plain HTML so that sub-pages are real
URLs. The React source is in the git history at commit `654785c`.
