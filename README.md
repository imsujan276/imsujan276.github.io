<p align="center">
  <img src="logo192.png" width="75px"/>
</p>

<h1 align="center">sujangainju.com.np</h1>

<p align="center">
  Free online tools, my portfolio and app privacy policies. Plain HTML, CSS and JavaScript.
</p>

---

**Contents:**
[Quick reference](#quick-reference) ·
[Run it locally](#run-it-locally) ·
[Deploy](#deploy) ·
[Update the site](#update-the-site) ·
[Add a tool](#add-a-tool) ·
[Add a privacy policy](#add-a-privacy-policy) ·
[Search and AI answers](#search-and-ai-answers) ·
[Ads](#ads) ·
[Header and footer code](#header-and-footer-code) ·
[Open pages by address](#open-pages-by-address) ·
[AdSense checklist](#adsense-checklist) ·
[Problems](#problems) ·
[Structure](#structure)

## Quick reference

You need Git and Python 3. Node.js is needed only for the SEO tools' address
boxes, the code check and the Cloudflare Worker. Type `make` to see this list.

| I want to | Command |
| --- | --- |
| See the site on my computer | `make serve` |
| Rebuild after a change | `make build` |
| Look for broken links and SEO mistakes | `make check` |
| See what is not live yet | `make status` |
| Save my changes | `make commit m="What changed"` |
| Put it live | `make deploy` |
| Check the live site | `make live` |
| Reverse the last commit | `make undo` |
| Start a privacy policy for an app | `make policy app=my-app` |
| Update the Cloudflare Worker | `make worker-login`, `make worker-deploy`, `make worker-check` |

**The one rule:** `index.html`, `/tools/`, `/about/`, `/contact/`, `/terms/` and
`sitemap.xml` are generated. Change the files in `_src/` and rebuild. Anything you
edit directly in those files is lost at the next build.

## Run it locally

```sh
make serve
```

Open <http://localhost:8000>. For another port: `make serve PORT=4000`. Opening the
files directly does not work, because the pages use addresses that start at the
site root.

Without `make`: `python3 _src/build.py .` builds, and `python3 -m http.server 8000`
or `node _src/serve.mjs 8000` shows the site.

## Deploy

GitHub Pages serves the root of the `main` branch. **Whatever is pushed to `main`
goes live**, usually within a few minutes. GitHub does not build anything, so the
generated files are saved in Git too.

```sh
make commit m="Describe the change"
```

```sh
make deploy
```

```sh
make live
```

`make deploy` checks the site, shows which commits will go live and asks before
sending them. It works from any branch and puts that branch's commits on `main`.

**To undo a deploy**, run `make undo`, then `make deploy`. If the deploy had several
commits, use `git revert --no-edit <last good commit>..HEAD` instead of `make undo`
(`git log --oneline` lists them).

The domain is set in `CNAME`, DNS and HTTPS are in Cloudflare, and `.nojekyll`
makes GitHub serve every folder as it is. Keep both files.

## Update the site

Rebuild after any of these, then deploy.

| To change | Edit |
| --- | --- |
| Home page (the tools) | `_src/frag/tools.src.html` |
| Portfolio | `me/index.html` |
| About, Contact, Terms | `_src/frag/about.html`, `contact.html`, `terms.html` |
| Website privacy policy | `privacy-policy/index.html` (change "Last updated" too) |
| Text on a tool page | `_src/frag/<name>.html` |
| How a tool works | `js/tools/<name>.js` |
| Title, description or card of a tool | its entry in `_src/pages/*.json` |
| Menu and footer of every page | `nav()` and `FOOTER` in `_src/build.py` |
| Menu and footer of the portfolio | `me/index.html` |
| Name and logo | see [Name and logo](#name-and-logo) |
| Colours and shared styles | `css/global.css` |
| Tool page styles | `css/tools.css` |
| Portfolio styles | `css/portfolio.css` |
| Tools shown on the home page (about 16) | `POPULAR` in `_src/build.py` |
| Line under a tool's card ("Rates for 2083/84") | `"line"` in its card, in `_src/pages/*.json` |
| Menu at the top of every page | `nav()` in `_src/build.py` |
| Order of tools in a group | `FIRST` in `_src/build.py` |
| Picture shown when a link is shared | `assets/share.png` (1200 × 630) |

Links to CSS and JS files get a new version number at each build when those files
change, so visitors do not see old copies. "Last updated" dates and the sitemap also
update themselves: a page gets a new date only when its own text, code or details
change. They are kept in `_src/dates.json`.

**Things that go out of date**

- **Income tax, every year around Shrawan:** the rates are `RULES` and the
  deduction limits are `CAP` in `js/tools/income-tax.js`. Also update the year and
  the tables in `_src/frag/income-tax.html`, the title in `_src/pages/06-tax.json`
  and the card's `"line"` in `06-tax.json`. Use the Inland Revenue Department's notice.
- **DV photo rules, when new instructions come out:** the limits are on the first
  lines of `js/tools/dv-photo.js`. Also update the table and the "last checked"
  date in `_src/frag/dv-photo.html`. The current rules are from DV-2026.
- **Nepali (BS) calendar, about once a year:** month lengths are `BS_DATA` in
  `js/nepali-calendar.js`, checked against published calendars up to Chaitra 2083.
  Later years are a projection: when the official calendar for a new year comes out,
  compare its month lengths and correct that year's 12 digits (each digit is the
  month's length minus 29). Both the age calculator and the date converter use it.
- **NEPSE share fees and capital gains tax:** `RATES` at the top of
  `js/tools/share-calculator.js`, and the rate table on its page. Capital gains tax
  was 3.75% / 5% for individuals from 22 September 2026.
- **NEA electricity tariff and VAT on bills:** `TARIFF` in
  `js/tools/electricity-bill.js`, and the tariff table on its page.
- **Vehicle tax, every Asar when provinces pass their Finance Acts:** the province
  tables in `js/tools/vehicle-tax.js`, and the Bagmati table on its page.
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
     "back": ["/", "All tools"],
     "card": {
       "category": "everyday",
       "title": "My Tool",
       "desc": "A few words about it",
       "words": "extra search words, English or Nepali",
       "icon": "M4 12h16"
     }
   }
   ```

   - `category`: `everyday`, `image`, `pdf`, `finance`, `converters`, `text`, `seo`
     or `developer`. Use `games` for a game: its address starts with `/games/`, its
     `back` is `["/games/", "All games"]`, and it is listed on `/games/` instead
     of with the tools.
   - optional `"line"` in the card: a short line under a rule on the card, such as
     "Rates for fiscal year 2083/84". Cards without one show their group.
   - `icon`: an SVG path on a 24 × 24 grid
   - a tool made for Nepal (Nepal's rates or rules, Nepali dates, text or units)
     is named "Name (Nepal)" in its H1, `title`, `tool` and card, such as
     "Income Tax Calculator (Nepal)". A card title stays short, about 22 letters,
     so "Income Tax (Nepal)". Names that already say Nepali, such as "Nepali
     Typing", stay as they are. A tool that works the same anywhere is not marked,
     even if it has a Nepali option or mentions Nepal's banks: Age, EMI,
     Compound Interest and Number to Words are plain names.
   - optional: `"wide": true` or `"full": true` for the page width, `"uses"` for
     shared scripts in `js/` such as `["pinch-zoom", "pdf-viewer"]`, `"vendor"` for
     libraries in `js/vendor/`
   - shared scripts: `pdf-viewer` (page viewer for PDFs, needs `pinch-zoom` before
     it), `pinch-zoom` (two-finger and trackpad zoom), `nepali-calendar` (AD and BS
     dates), `picked-list` (shows the pictures chosen in multi-picture tools),
     `image-preview`, `zip`, `open-page`, `sfx` (game sounds), `cards` (card games)
   - optional `"styles"`: a page's own stylesheets in `css/`, such as
     `["games/chess"]` for `css/games/chess.css`. Games keep their styles there,
     not in `tools.css`.
4. Run `make check`. The home page, its count, the search, the related tools and the
   sitemap update themselves.

**Popular games** come first on `/games/` with a gold edge:
the list is `POPULAR_GAMES` in `_src/build.py` (slugs, in order).

**Games** name people "Player 1", "Player 2" and computers "Computer 1",
"Computer 2", and keep a results list of the session in a scrolling box.
- `js/sfx.js` makes the sounds in the browser (no sound files):
  `Sfx.play("card")`. Each kind of event has its own sound: interface (tap,
  toggle, open, start, notify, join, leave, error), turns and timer (turn, hurry,
  timeout, away, back), cards (shuffle, deal, card, pick, discard, flip, trick,
  lost, chips), boards (dice, step, enter, finish, ladder, snake, move, capture,
  castle, promote, check, place), shells, striker and balls (shake, throw,
  strike, clack, cushion, pocket, foul) and results (roundwin, roundlose, and
  win, lose and draw through `Sfx.result`). A button with `data-sfx-toggle`
  mutes them. `Sfx.timer` runs turn timers (see js/sfx.js).
- `js/cards.js` and `css/games/cards.css` are the card table used by Call Break and
  Kitty: deck and shuffle, the seat setup (Player, Computer or Empty for each seat),
  avatars, seats round the table with the person holding the device at the
  bottom, card movement, and the cover that hides one person's cards before the
  device is passed on.

**Calculators** look best in two columns on wide screens: inputs on the left,
results on the right, staying in view. Give the form `class="tool tool--split"`
and put the inputs in `<div class="tool__in">` and the results in
`<div class="tool__out">`. On phones a bar at the bottom then shows the main result
(the first `stat--accent`, or `.vt-result__label` and `.vt-result__value`) while
the results are out of view; add `tool--nopeek` to turn it off, and `data-peek` on
the box to watch if the results column has none of its own.

Every tool follows the same rules: it runs in the browser, opens empty with no
example values filled in, shows no error until there is a real mistake, works on a
phone, and explains itself in plain words.

To remove a tool, delete its entry, its two files and its folder in `tools/`, then
rebuild. Also remove it from `POPULAR` if it is there.

## Add a privacy policy

1. Run `make policy app=my-app`.
2. In the new `privacy-policy/my-app/index.html`, replace every `{{APP_NAME}}`, write
   the real content and set `robots` to `index, follow`.
3. Add it to `<ul class="policy-index">` in `privacy-policy/index.html`.
4. Run `make check`, then commit and deploy. The sitemap updates itself.

## Search and AI answers

Google says that showing up in AI answers needs the same work as ordinary search:
clear, correct and useful pages it can read. There is no special file or code for it
([Google's guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)).

The build adds to every page: title and description, preferred address, share
picture, related tools, who made it and when it changed, and structured data
(page, breadcrumb, tool, author and questions).

Every built page also ends with a **share bar** (`share_bar` in `_src/build.py`):
plain links to Facebook, X, WhatsApp, Viber, LinkedIn, Reddit and email with the
page's address and title, Copy link, and the phone's own Share button where there
is one (`initShare` in `js/main.js`, styles under "Share bar" in `css/global.css`).
It loads nothing from those sites. On tool and game pages it sits above the related
tools. The hand-written pages (portfolio, privacy policies, 404) do not have it.

What to do by hand:

- **Answer real questions.** Under "Common questions" write
  `<p><strong>The question?</strong> The answer.</p>`. Answer in the first sentence.
  The build copies it into the structured data.
- **Keep facts current and say where they come from.** Old tax rates do more harm
  than no page.
- **Write from experience.** Pages that repeat what every other site says rarely do well.
- **Title** 20 to 60 characters, **description** 70 to 160, each used once. `make check`
  tells you.
- **Search Console:** submit the sitemap, then look at which searches bring people and
  improve those pages first.
- Do not block AI or search crawlers in `robots.txt` or in Cloudflare if you want to
  appear in their answers.

## Ads

Ads appear only on the home page and the tool pages. The portfolio, About, Contact,
Terms and the privacy policies have none: they are listed under `no_ads_on` in
`_src/custom/settings.json`, and the build leaves Google's ad script out of them, so
Auto ads cannot appear there either.

There are two ways to show ads, and they can be used together.

**Auto ads:** turn them on for the site in AdSense, under *Ads*. Google chooses
the places, and nothing needs to change here.

**Your own ad units:** you choose the places.

1. In AdSense, open *Ads > By ad unit*, create a *Display* unit and copy its code.
   For `tools-list.html` create an *In-feed* unit instead.
2. Paste it under the note in one of these files:

   | File in `_src/custom/ads/` | Where it appears |
   | --- | --- |
   | `below-intro.html` | above the tool, on every tool page (first screen) |
   | `below-tool.html` | under the tool and its result (a good first choice) |
   | `in-article.html` | in the middle of the explanation |
   | `page-end.html` | at the end of tool pages |
   | `tools-top.html` | home page, under the search box (first screen) |
   | `tools-list.html` | home page, as one item among the cards of each group |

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
| `ad_label` | the word above each ad. Google allows only `Advertisements` or `Sponsored links` |
| `no_ads_on` | pages with no ads at all, Auto ads included. `"/privacy-policy/*"` covers every page in that folder |
| `turn_off` | spaces to leave out on one page, e.g. `{"/tools/bmi-calculator/": ["below-intro"]}` |

`ad_label` and `turn_off` affect only your own ad units, not Auto ads.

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

After changing `_src/worker/page-opener.js` or `wrangler.toml`, run
`make worker-deploy`, then `make worker-check`. If it asks you to log in, run
`make worker-login` first. Limits, safety rules and how to turn it off are in
[`_src/worker/README.md`](_src/worker/README.md).

## Online play

The games can be played on different phones: one player taps Online, then Create room,
and sends the link. A small Cloudflare Worker at `/api/rooms` (in `_src/rooms`) passes
the moves between the players; the games run in each browser, and the host's browser
decides dice, deals and computer players. It keeps itself well inside Cloudflare's free
daily limits and says no once its own daily budget is used, so the games fall back to
playing on one device. It is separate from GitHub Pages: deploy it with
`cd _src/rooms && npx wrangler@4 deploy` (log in first with `npx wrangler@4 login`).

- Quick match: the lobby's "Quick match" button finds anyone else looking for the same
  game and starts a room for them (the first one in the queue hosts). No names or chat.
  Games pass `onComputer` to `Online.lobby` so it can offer the computer if nobody comes.
- Turn it off: `"online_play": false` in `_src/custom/settings.json`, build and push.
- Try it locally: `node _src/rooms/dev-server.mjs` (port 8788) next to the site on port 4173.
- Add it to a game: add `"online"` to the page's `"uses"` and `"styles"`, then use
  `Online.modePicker`, `Online.lobby` and the room's `send`, `on("msg")`, `isHost`, `seat`
  and `seats` from `js/online.js`. Chess is the example.

How the budget works, the limits, the message format and the full client API are in
[`_src/rooms/README.md`](_src/rooms/README.md).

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
| My change is not on the live site | Run `make status` and `make live`. Wait a few minutes after a deploy, then reload with Cmd/Ctrl + Shift + R. |
| My change disappeared | It was made in a generated file. Make it in `_src/` instead. |
| Ads do not show | Turn off your ad blocker, check the build for a `WARNING`, and check that AdSense has approved the site. |
| `ads.txt` "not found" in AdSense | Open `/ads.txt` on the live site. If it loads, AdSense needs time to check again. |
| The page has no styling | Open it through the local server, not as a file. |
| Address boxes say it is "not working right now" | Locally, use `make serve` with Node.js installed. Live, run `make worker-check`. |
| Build stops with a JSON error | There is a missing or extra comma in the `_src/pages/*.json` or `settings.json` file you changed. |

## Structure

Every folder with an `index.html` is an address on the site.

```
Makefile                     commands (type "make")
index.html                   generated: the home page with all tools
me/                          portfolio
portfolio/                   generated: sends visitors to /me/
404.html                     unknown addresses (also redirects some old ones)
privacy-policy/              website policy, and one folder per app
about/ contact/ terms/       generated
tools/                       generated: one folder per tool (/tools/ itself sends
                             visitors to the home page)
sitemap.xml                  generated
ads.txt  app-ads.txt         AdSense and AdMob seller lines
robots.txt  CNAME  .nojekyll

css/global.css               colours, menu, footer
css/portfolio.css            portfolio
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
_src/check.py                looks for mistakes (make check)
_src/dates.json              when each page last changed (written by the build)
_src/pages/*.json            list of generated pages
_src/frag/*.html             their content
_src/custom/                 ads, header and footer code, settings
_src/worker/                 Cloudflare Worker
_src/rooms/                  game rooms for online play (Cloudflare Worker and local server)
_src/serve.mjs               local server with the Worker included
_template/                   template for app privacy policies
assets/  fonts/              images and the NTR font
```

## Colours

There is a light and a dark theme. Visitors get the one their device uses, except on
the portfolio, which starts dark (`data-start-theme="dark"` in `me/index.html`). The
button in the menu changes it everywhere. Their choice is kept in their own browser.

Every colour is a variable at the top of `css/global.css`: `:root` is the dark theme
and `[data-theme="light"]` the light one. Change both. In other styles use the
variables, never a fixed colour, or it will look wrong in one theme.

| Variable | Used for | Dark | Light |
| --- | --- | --- | --- |
| `--navy` | page, input boxes | `#0a192f` | `#f4f7fb` |
| `--light-navy` | panels and cards | `#112240` | `#ffffff` |
| `--lightest-navy` | lines | `#233554` | `#d5deeb` |
| `--slate` | faint text | `#8892b0` | `#566480` |
| `--light-slate` | text | `#a8b2d1` | `#3b4963` |
| `--lightest-slate` | strong text | `#ccd6f6` | `#1b2942` |
| `--white` | headings | `#e6f1ff` | `#0d1b33` |
| `--green-bright` | accent, main buttons | `#64ffda` | `#08705f` |
| `--on-accent` | text on the accent | `#0a192f` | `#ffffff` |
| `--warn`, `--bad` | warnings, errors | `#f4b860`, `#ff8a8a` | `#8f5a00`, `#b3261e` |

Buttons: `btn` is the filled main button, `btn btn--ghost` is for everything else.

## Name and logo

The name "Sujan's Tools" is `NAME` in `_src/build.py`, and the logo in the header is
`LOGO` just below it. The same logo is in `assets/logo.svg`, `favicon.ico`,
`logo192.png`, `logo512.png` and `assets/share.png`. The portfolio keeps the name
"Sujan Gainju". If you change the name, also change `manifest.json` and the share
picture.

## Fonts

Text uses the visitor's own system font, which is easy to read and also covers
Nepali. Headings use **NTR**. `fonts/ntr-latin.woff2` is a 7 KB Latin subset used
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

In December 2026 the tools became the home page and the portfolio moved from `/` to
`/me/`. Old links such as `/portfolio/`, `/#projects` and `/#/privacy-policy` are
sent on. The list of moved pages is `MOVED` in `_src/build.py`.
