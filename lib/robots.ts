/** Link previews and scanners open links too; those are not clicks by a person. */
const ROBOT = /bot\b|crawl|spider|slurp|facebookexternalhit|facebookcatalog|meta-external|whatsapp\/|telegram|preview|curl\/|wget|python-|headless/i;

export function isPerson(req: Request): boolean {
  const ua = req.headers.get("user-agent") || "";
  const early = /prefetch|prerender/i.test(`${req.headers.get("purpose") || ""} ${req.headers.get("sec-purpose") || ""}`);
  return !!ua && !ROBOT.test(ua) && !early;
}
