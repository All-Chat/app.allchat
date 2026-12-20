/**
 * Access check for /api/cron/* routes (meant for scheduled jobs, not people).
 * Pass the key as ?key=... (or ?secret=..., or an x-cron-key header).
 * Set CRON_SECRET in .env.local to a long random value: then only that works.
 * Until it's set, the old key "sync-now" keeps working so existing jobs don't break.
 */
export function cronAuthorized(req: Request): boolean {
  const sp = new URL(req.url).searchParams;
  const key = sp.get("key") || sp.get("secret") || req.headers.get("x-cron-key") || "";
  const secret = (process.env.CRON_SECRET || "").trim();
  if (secret) return key === secret;
  return key === "sync-now";
}
