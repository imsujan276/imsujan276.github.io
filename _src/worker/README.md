# Page opener

Lets the SEO tools open a web page by its address. It answers only at
`https://sujangainju.com.np/api/page`; the rest of the site stays on GitHub Pages.

## Set it up (once, about 5 minutes)

You need Node.js and the Cloudflare account that manages `sujangainju.com.np`.

1. Open a terminal in this folder (`_src/worker`).
2. Run `npx wrangler login` and allow access in the browser window that opens.
3. Run `npx wrangler deploy`.
4. Open <https://sujangainju.com.np/api/page>. `{"error":"method"}` means it works.

Do this before pushing the site, so visitors never see an address box that does
not work. Run step 3 again whenever `page-opener.js` changes.

## What it allows

- Only pages of this website may call it.
- Only ordinary public web addresses: no IP numbers, ports, logins or local names.
  Each redirect is checked again.
- Text pages only, at most 2 MB, with a 10 second limit.
- About 60 pages a minute for each visitor (`wrangler.toml`).
- It stores nothing.

Cloudflare's free plan covers 100,000 requests a day. Finding pages for a sitemap
uses up to 52.

## Turn it off

Set `"open_by_address": false` in `_src/custom/settings.json`, build and push.
Then delete `page-opener` under Workers in the Cloudflare dashboard.
The address boxes disappear, but the explanations on those pages still mention
addresses, so edit `_src/frag/{seo-checker,sitemap,keyword-density,meta-tags}.html`
if you leave it off for good.
