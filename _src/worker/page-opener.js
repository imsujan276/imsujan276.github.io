/* Opens a public web page for the SEO tools.

   A browser is not allowed to read another website's code, so the tools send the
   address here and this small Cloudflare Worker fetches the page and hands the
   code back. Nothing is stored. Setup steps: see README.md next to this file.

   POST /api/page  {"url": "https://example.com/"}
   200  {"url", "status", "type", "html", "cut"}     4xx/5xx  {"error": "<code>"} */

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 10000;
const READABLE = /^(text\/|application\/(xhtml\+xml|xml|rss\+xml|atom\+xml))/i;

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env || {});
    } catch (e) {
      return reply(502, { error: "unreachable" });
    }
  }
};

async function handle(request, env) {
  if (request.method !== "POST") return reply(405, { error: "method" }, { Allow: "POST" });

  // Only pages of this same website may use it, so it is not an open proxy for others.
  const self = new URL(request.url);
  const origin = request.headers.get("Origin");
  if (!origin || hostOf(origin) !== self.host) return reply(403, { error: "origin" });
  if (!/^application\/json\b/i.test(request.headers.get("Content-Type") || "")) return reply(415, { error: "body" });

  if (env.LIMITER) {
    const who = request.headers.get("CF-Connecting-IP") || "unknown";
    const { success } = await env.LIMITER.limit({ key: who });
    if (!success) return reply(429, { error: "busy" }, { "Retry-After": "60" });
  }

  const raw = await readText(request, 8192);
  let asked;
  try { asked = JSON.parse(raw.text).url; } catch (e) { return reply(400, { error: "body" }); }

  let url = publicUrl(asked);
  if (!url) return reply(400, { error: "address" });

  const stop = AbortSignal.timeout(TIMEOUT_MS);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let res;
    try {
      res = await fetch(url.href, {
        redirect: "manual",
        signal: stop,
        headers: {
          "User-Agent": env.USER_AGENT || "Mozilla/5.0 (compatible; PageChecker/1.0)",
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8",
          "Accept-Language": "en,ne;q=0.8,*;q=0.5"
        }
      });
    } catch (e) {
      return reply(502, { error: stop.aborted ? "slow" : "unreachable" });
    }

    const next = res.status >= 300 && res.status < 400 && res.headers.get("Location");
    if (next) {
      drop(res);
      // Every step of a redirect is checked again, not only the first address.
      let to;
      try { to = new URL(next, url).href; } catch (e) { to = ""; }
      url = publicUrl(to);
      if (!url) return reply(400, { error: "address" });
      continue;
    }

    const type = res.headers.get("Content-Type") || "";
    if (type && !READABLE.test(type)) {
      drop(res);
      return reply(415, { error: "type", status: res.status });
    }
    let body;
    try {
      body = await readText(res, MAX_BYTES, type);
    } catch (e) {
      return reply(502, { error: stop.aborted ? "slow" : "unreachable" });
    }
    return reply(200, { url: url.href, status: res.status, type: type, html: body.text, cut: body.cut });
  }
  return reply(502, { error: "redirects" });
}

function hostOf(s) {
  try { return new URL(s).host; } catch (e) { return ""; }
}

// An ordinary public web address, or null. No IP numbers, odd ports, logins or local names.
export function publicUrl(s) {
  if (typeof s !== "string" || s.length > 2048) return null;
  let u;
  try { u = new URL(s.trim()); } catch (e) { return null; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  // The last part must be a name: this also refuses 127.0.0.1, and the URL parser has
  // already turned forms such as 0x7f.1 and 2130706433 into plain numbers.
  if (!/^([a-z0-9_]([a-z0-9_-]*[a-z0-9_])?\.)+([a-z]{2,}|xn--[a-z0-9-]+)$/.test(host)) return null;
  if (/(^|\.)(localhost|local|internal|intranet|lan|home|corp|arpa|test|invalid|onion)$/.test(host)) return null;
  // Names that simply point back at private numbers, such as 127.0.0.1.nip.io.
  if (/(^|\.)(nip\.io|sslip\.io|xip\.io|localtest\.me|lvh\.me)$/.test(host)) return null;
  u.hash = "";
  return u;
}

// Reads at most `max` bytes, then stops. Uses the page's own character set when it names one.
async function readText(source, max, type) {
  const parts = [];
  let size = 0, cut = false;
  if (source.body) {
    const reader = source.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.length > max) {
        parts.push(value.subarray(0, max - size));
        size = max;
        cut = true;
        reader.cancel().catch(() => {});
        break;
      }
      parts.push(value);
      size += value.length;
    }
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { bytes.set(p, at); at += p.length; }

  let set = (/charset=["']?([\w-]+)/i.exec(type || "") || [])[1];
  if (!set) {
    let head = "";
    for (const b of bytes.subarray(0, 1024)) head += String.fromCharCode(b);
    set = (/<meta[^>]+charset=["']?([\w-]+)/i.exec(head) || [])[1];
  }
  let decoder;
  try { decoder = new TextDecoder(set || "utf-8"); } catch (e) { decoder = new TextDecoder(); }
  return { text: decoder.decode(bytes), cut };
}

function drop(res) {
  if (res.body) res.body.cancel().catch(() => {});
}

function reply(status, data, extra) {
  return new Response(JSON.stringify(data), {
    status,
    headers: Object.assign({
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }, extra)
  });
}
