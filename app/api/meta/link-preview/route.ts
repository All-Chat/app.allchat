/* eslint-disable @typescript-eslint/no-explicit-any */
import dns from "dns/promises";
import net from "net";
import { metaRoute, MetaError } from "@/lib/meta-social";

export const runtime = "nodejs";

const cache = new Map<string, any>();

/** No fetching of this server, local networks or cloud metadata addresses. */
function privateIp(ip: string) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  const v = ip.toLowerCase();
  return v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:127.") || v === "::";
}

const decode = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();

function meta(html: string, ...names: string[]) {
  for (const n of names) {
    const re = new RegExp(`<meta[^>]+(?:property|name)=["']${n}["'][^>]*content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${n}["']`, "i");
    const m = html.match(re);
    if (m) return decode(m[1] || m[2] || "");
  }
  return "";
}

/** The card Facebook shows for a link: title, description, image and site. ?url= */
export const GET = metaRoute(async (_actor, req: Request) => {
  const raw = new URL(req.url).searchParams.get("url") || "";
  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    throw new MetaError("Enter a full link starting with https://");
  }
  if (!/^https?:$/.test(target.protocol) || target.username || target.password) throw new MetaError("Only normal http(s) links can be previewed.");
  if (cache.has(target.href)) return Response.json(cache.get(target.href));

  const { address } = await dns.lookup(target.hostname).catch(() => ({ address: "" }));
  if (!address || privateIp(address) || /^(localhost|.*\.local|.*\.internal)$/i.test(target.hostname)) throw new MetaError("This link can't be previewed.");

  const res = await fetch(target.href, {
    redirect: "follow",
    headers: { "User-Agent": "facebookexternalhit/1.1 (AllChat link preview)", Accept: "text/html" },
    signal: AbortSignal.timeout(6000),
  }).catch(() => null);
  if (!res || !res.ok || !(res.headers.get("content-type") || "").includes("html")) {
    const out = { url: target.href, site: target.hostname, title: "", description: "", image: "" };
    return Response.json(out);
  }
  const html = (await res.text()).slice(0, 400_000);
  const title = meta(html, "og:title", "twitter:title") || decode((html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || "");
  let image = meta(html, "og:image:secure_url", "og:image", "twitter:image");
  if (image) {
    try {
      image = new URL(image, res.url || target.href).href;
    } catch {
      image = "";
    }
  }
  const out = {
    url: target.href,
    site: (meta(html, "og:site_name") || target.hostname.replace(/^www\./, "")).slice(0, 80),
    title: title.slice(0, 200),
    description: meta(html, "og:description", "description", "twitter:description").slice(0, 300),
    image: image.startsWith("https://") ? image : "",
  };
  cache.set(target.href, out);
  if (cache.size > 500) cache.delete(cache.keys().next().value as string);
  return Response.json(out);
});
