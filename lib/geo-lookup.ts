/**
 * Fallback map position for an ad location when Meta doesn't return one.
 * Uses OpenStreetMap Nominatim with only the place name (e.g. "135001, Yamunanagar, Haryana, India").
 * Nominatim asks for at most 1 request per second and an identifying User-Agent, so lookups are
 * spaced out and cached in memory.
 */
type Pos = { lat: number; lng: number };

const cache = new Map<string, Pos | null>();
let lastCall = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function geocodePlace(label: string, type: string, countryCode?: string): Promise<Pos | null> {
  const q = String(label || "").trim().slice(0, 200);
  if (!q) return null;
  const cacheKey = `${type}|${countryCode || ""}|${q.toLowerCase()}`;
  if (cache.has(cacheKey)) return cache.get(cacheKey)!;

  const wait = 1100 - (Date.now() - lastCall);
  if (wait > 0) await sleep(wait);
  lastCall = Date.now();

  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");
  if (type === "zip") {
    // A postal code is found more reliably as a postal code than as free text
    url.searchParams.set("postalcode", q.split(",")[0].trim());
    if (countryCode) url.searchParams.set("countrycodes", countryCode.toLowerCase());
  } else {
    url.searchParams.set("q", q);
    if (countryCode && type !== "country") url.searchParams.set("countrycodes", countryCode.toLowerCase());
  }
  try {
    const r = await fetch(url.toString(), {
      headers: { "User-Agent": "AllChat-AdTargetingMap/1.0", Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    const d = r.ok ? await r.json() : [];
    const hit = Array.isArray(d) ? d[0] : null;
    const pos = hit && Number.isFinite(Number(hit.lat)) && Number.isFinite(Number(hit.lon)) ? { lat: Number(hit.lat), lng: Number(hit.lon) } : null;
    cache.set(cacheKey, pos);
    if (cache.size > 5000) cache.delete(cache.keys().next().value as string);
    return pos;
  } catch {
    return null; // not cached: try again next time
  }
}
