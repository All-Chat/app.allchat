/**
 * Reads the text of a public website for an AI Agent: the page itself and up to 14 more of the same website.
 * The address is typed by a customer, so every connection is checked: only public addresses, also after a redirect.
 */
import dns from "dns";
import http from "http";
import https from "https";
import net from "net";
import zlib from "zlib";

const PRIVATE = new net.BlockList();
for (const [ip, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3]] as const) PRIVATE.addSubnet(ip, bits, "ipv4");
export function publicIp(ip: string): boolean {
  if (net.isIPv4(ip)) return !PRIVATE.check(ip, "ipv4");
  // Of the newer addresses only the normal internet range, without the ones that hide an old address
  return net.isIPv6(ip) && /^[23]/.test(ip) && !/^(2002:|2001:0{0,3}:|2001:db8:)/i.test(ip);
}

export type Page = { url: string; html: string };
const MOST_BYTES = 3 * 1024 * 1024;
const NAME = "Mozilla/5.0 (compatible; AllChatReader/1.0)";

function once(url: URL): Promise<{ status: number; to: string; type: string; body: string }> {
  return new Promise((done, failed) => {
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || (url.port && !["80", "443"].includes(url.port))) return failed(new Error("Only normal website addresses can be read"));
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (net.isIP(host) && !publicIp(host)) return failed(new Error("This address is not a public website"));
    const req = (url.protocol === "https:" ? https : http).get(
      url,
      {
        headers: { "User-Agent": NAME, Accept: "text/html,text/plain;q=0.9", "Accept-Encoding": "gzip, br" },
        timeout: 10_000,
        // The address that is checked is the one that is used
        lookup: (name, _o, cb) =>
          dns.lookup(name, { all: true }, (e, all) => {
            const ok = (all || []).filter((a) => publicIp(a.address));
            const back = cb as unknown as (e: Error | null, a?: string | dns.LookupAddress[], f?: number) => void;
            if (e || !ok.length || ok.length !== all.length) return back(e || new Error("This address is not a public website"));
            if ((_o as { all?: boolean }).all) back(null, ok);
            else back(null, ok[0].address, ok[0].family);
          }),
      },
      (res) => {
        const type = String(res.headers["content-type"] || "");
        const to = res.headers.location ? String(res.headers.location) : "";
        const status = res.statusCode || 0;
        if (to || status !== 200 || !/html|text\/plain/i.test(type)) {
          res.destroy();
          return done({ status, to, type, body: "" });
        }
        const enc = res.headers["content-encoding"];
        const stream = enc === "gzip" ? res.pipe(zlib.createGunzip()) : enc === "br" ? res.pipe(zlib.createBrotliDecompress()) : enc === "deflate" ? res.pipe(zlib.createInflate()) : res;
        const parts: Buffer[] = [];
        let size = 0;
        const end = () => {
          let charset = /charset=["']?([\w-]+)/i.exec(type)?.[1];
          const all = Buffer.concat(parts);
          charset ||= /<meta[^>]+charset=["']?([\w-]+)/i.exec(all.subarray(0, 2048).toString("latin1"))?.[1];
          let body: string;
          try { body = new TextDecoder(charset || "utf-8").decode(all); } catch { body = all.toString("utf8"); }
          done({ status, to: "", type, body });
        };
        stream.on("data", (d: Buffer) => {
          parts.push(d);
          size += d.length;
          if (size > MOST_BYTES) { res.destroy(); end(); }
        });
        stream.on("end", end);
        stream.on("error", failed);
        res.on("error", failed);
      },
    );
    // Also a server that sends a little bit every few seconds
    const all = setTimeout(() => req.destroy(new Error("The website did not answer in time")), 15_000);
    req.on("close", () => clearTimeout(all));
    req.on("timeout", () => req.destroy(new Error("The website did not answer in time")));
    req.on("error", failed);
  });
}

export async function getPage(address: string): Promise<Page | null> {
  let url = new URL(address);
  for (let i = 0; i < 5; i++) {
    const r = await once(url);
    if (!r.to || r.status < 300 || r.status >= 400) return r.body ? { url: url.href, html: r.body } : null;
    url = new URL(r.to, url);
  }
  return null;
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", hellip: "…", bull: "•", copy: "©", reg: "®", trade: "™", euro: "€", pound: "£", times: "×", deg: "°", middot: "·" };
const point = (n: number) => { try { return String.fromCodePoint(n); } catch { return " "; } };
const decode = (s: string) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, num, name) => (hex ? point(parseInt(hex, 16)) : num ? point(Number(num)) : NAMED[name.toLowerCase()] ?? all));

/** The lines a visitor reads, without menus, scripts and styles. */
export function textOf(html: string): { title: string; lines: string[] } {
  const title = decode((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || "").replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
  const text = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template|iframe|head|nav|select|button)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/\s+/g, " ")
    .replace(/<\/t[dh]\s*>/gi, " | ")
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<\/?(p|div|section|article|header|footer|main|aside|h[1-6]|ul|ol|li|table|tr|br|hr|form|blockquote|dl|dt|dd|address|figure|figcaption|pre|details|summary)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return { title, lines: decode(text).split("\n").map((l) => l.replace(/\s+/g, " ").replace(/(\s*\|\s*)+$/, "").trim()).filter((l) => l.length > 1 && /[\p{L}\p{N}]/u.test(l)) };
}

const site = (u: URL) => u.hostname.replace(/^www\./, "").toLowerCase();
const USEFUL = /about|product|service|pric|plan|faq|question|contact|polic|return|refund|shipping|deliver|menu|course|treatment|room|package|hours|location/i;
export function linksOf(page: Page): string[] {
  const from = new URL(page.url), out = new Set<string>();
  for (const m of page.html.matchAll(/<a\b[^>]*?\bhref\s*=\s*["']([^"'#]+)/gi)) {
    try {
      const u = new URL(decode(m[1]), from);
      if (!/^https?:$/.test(u.protocol) || site(u) !== site(from)) continue;
      if (/\.(?!html?$|php$|aspx?$)[a-z0-9]{2,5}$/i.test(u.pathname) || /\/(cart|checkout|login|signin|signup|register|account|wp-admin|feed)(\/|$)/i.test(u.pathname)) continue;
      u.hash = u.search = "";
      out.add(u.href);
    } catch {
      /* not an address */
    }
  }
  return [...out].sort((a, b) => Number(USEFUL.test(b)) - Number(USEFUL.test(a)) || a.length - b.length);
}

/** What the website asks all readers to leave alone (robots.txt) */
export function closedPaths(robots: string): string[] {
  const out: string[] = [];
  let all = false, rules = true;
  for (const line of robots.split(/\r?\n/)) {
    const [, key, value] = /^\s*([\w-]+)\s*:\s*([^#]*)/.exec(line) || [];
    if (!key) continue;
    if (/^user-agent$/i.test(key)) {
      if (rules) all = false;
      rules = false;
      if (value.trim() === "*") all = true;
    } else {
      rules = true;
      if (all && /^disallow$/i.test(key) && value.trim()) out.push(value.trim().replace(/\*.*$/, ""));
    }
  }
  return out;
}

const PAGES = 15;
const ENOUGH_MS = 40_000;
export async function readWebsite(address: string, get: (u: string) => Promise<Page | null> = getPage): Promise<{ name: string; url: string; pages: number; text: string }> {
  let start: URL;
  try {
    start = new URL(/^https?:\/\//i.test(address.trim()) ? address.trim() : `https://${address.trim()}`);
    if (!start.hostname.includes(".")) throw new Error();
  } catch {
    throw new Error("Enter the address of a website, like www.example.com");
  }
  const began = Date.now();
  const first = await get(start.href).catch((e) => { throw new Error(`This website could not be opened (${e?.code || e?.message || "no answer"}). Check the address.`); });
  if (!first) throw new Error("This page could not be read. Check the address, or try the main page of the website.");
  const closed = await get(new URL("/robots.txt", first.url).href).then((r) => closedPaths(r?.html || ""), () => [] as string[]);
  const allowed = (u: string) => !closed.some((c) => new URL(u).pathname.startsWith(c));

  const seen = new Set([first.url.replace(/\/$/, "")]), wait: string[] = [], pages: Page[] = [first];
  const add = (p: Page) => { for (const l of linksOf(p)) { const k = l.replace(/\/$/, ""); if (!seen.has(k) && allowed(l) && wait.length < 200) { seen.add(k); wait.push(l); } } };
  add(first);
  while (wait.length && pages.length < PAGES && Date.now() - began < ENOUGH_MS) {
    const next = await Promise.all(wait.splice(0, Math.min(3, PAGES - pages.length)).map((u) => get(u).catch(() => null)));
    // After a redirect it can be a page of another website
    for (const p of next) if (p && site(new URL(p.url)) === site(new URL(first.url))) { pages.push(p); add(p); }
  }
  // The same line on many pages (address, menu) is only learned once
  const known = new Set<string>(), parts: string[] = [];
  for (const p of pages) {
    const t = textOf(p.html);
    const fresh = t.lines.filter((l) => { const k = l.toLowerCase(); return !known.has(k) && !!known.add(k); });
    if (fresh.length) parts.push(`${t.title ? `${t.title}:\n` : ""}${fresh.join("\n")}`);
  }
  const text = parts.join("\n\n");
  if (text.replace(/\s/g, "").length < 150) throw new Error("There is almost no text on this website for the AI. Some websites only show their text with a program in the browser. Please write the information in the knowledge base.");
  return { name: textOf(first.html).title.slice(0, 150) || start.hostname, url: first.url, pages: pages.length, text };
}
