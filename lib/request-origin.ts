/**
 * The site origin the browser used, e.g. https://app.allchat.in or http://localhost:3000.
 * Behind nginx the request URL is often http:// even when the browser used https://, and
 * OAuth providers reject a redirect URI that doesn't match exactly. So any real domain is
 * https; only localhost / 127.0.0.1 keep the request's own protocol.
 */
export function requestOrigin(req: Request): string {
  const h = req.headers;
  const host = (h.get("x-forwarded-host") || h.get("host") || "").split(",")[0].trim();
  if (!host) return new URL(req.url).origin;
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host) || /\.localhost(:\d+)?$/i.test(host);
  if (!local) return `https://${host}`;
  const proto = (h.get("x-forwarded-proto") || "").split(",")[0].trim() || new URL(req.url).protocol.replace(":", "");
  return `${proto}://${host}`;
}
