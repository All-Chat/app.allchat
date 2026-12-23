/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Finds businesses, shops and landmarks for ad locations ("Tata Motors Ambala").
 * - Normally: Overture Maps, a free worldwide list of businesses (lib/overture.ts). Spelling mistakes are fine.
 * - With GOOGLE_MAPS_API_KEY: Google Places API (New) first. Suggestions while typing, then one details call for the
 *   chosen place. Both share a session token, so Google bills them as one search.
 * - A pasted Google Maps link or "lat, lng" works without any key.
 */
import { MetaError } from "@/lib/meta-social";
import { splitCity } from "@/lib/city-finder";
import { words } from "@/lib/fuzzy";
import { searchArea } from "@/lib/overture";

export type PlaceHit = { key: string; type: "custom"; name: string; label: string; detail?: string; countryCode?: string; lat?: number; lng?: number; placeId?: string };

const KEY = () => (process.env.GOOGLE_MAPS_API_KEY || "").trim();
export const hasGooglePlaces = () => !!KEY();

async function google(path: string, init: RequestInit = {}) {
  let r: Response;
  try {
    r = await fetch(`https://places.googleapis.com/v1/${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": KEY(), ...(init.headers || {}) },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new MetaError("Google place search did not answer. Try again.", 502);
  }
  const d: any = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.warn("[Places] Google error:", r.status, d?.error?.message);
    throw new MetaError("Google place search is not working. Check that the Google Maps key is valid, and that Places API (New) and billing are on.", 502);
  }
  return d;
}

/** Google suggestions while typing: the ad's country first, then anywhere. */
export async function googleSuggest(q: string, country: string, session: string): Promise<PlaceHit[]> {
  const ask = (regions?: string[]) =>
    google("places:autocomplete", {
      method: "POST",
      body: JSON.stringify({ input: q, languageCode: "en", ...(session ? { sessionToken: session } : {}), ...(regions ? { includedRegionCodes: regions } : {}) }),
    });
  let d = await ask([country.toLowerCase()]);
  if (!d.suggestions?.length) d = await ask();
  return (d.suggestions || [])
    .map((s: any) => s.placePrediction)
    .filter((p: any) => p?.placeId)
    .map((p: any) => {
      const name = p.structuredFormat?.mainText?.text || p.text?.text || "";
      return { key: `custom:place:${p.placeId}`, type: "custom", placeId: p.placeId, name, label: p.text?.text || name, detail: p.structuredFormat?.secondaryText?.text || "" };
    });
}

/** Position and country of a chosen Google suggestion. */
export async function googlePosition(placeId: string, session: string) {
  if (!/^[\w-]{5,300}$/.test(placeId)) throw new MetaError("Unknown place.", 400);
  const d = await google(`places/${placeId}${session ? `?sessionToken=${encodeURIComponent(session)}` : ""}`, {
    headers: { "X-Goog-FieldMask": "location,addressComponents" },
  });
  const lat = Number(d.location?.latitude ?? NaN);
  const lng = Number(d.location?.longitude ?? NaN);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new MetaError("Google has no map position for this place.", 404);
  const country = (d.addressComponents || []).find((c: any) => c.types?.includes("country"));
  return { lat, lng, countryCode: String(country?.shortText || "") };
}

/** How far around a city to look, in degrees (0.1 = about 11 km) */
const reachOf = (population: number) => (population > 1_000_000 ? 0.25 : 0.2);

/**
 * "tata motr ambla" → Tata Motors in Ambala. The city can be anywhere in the text.
 * `near`: a place already chosen for the ad, used when no city is typed.
 */
export async function findBusinesses(text: string, country: string, near?: { lat: number; lng: number }): Promise<{ results: PlaceHit[]; hint?: string }> {
  const tokens = words(text).slice(0, 10);
  const tries: { query: string[]; lat: number; lng: number; reach: number }[] = [];
  const around = near && { query: tokens, lat: near.lat, lng: near.lng, reach: 0.2 };
  if (tokens.length > 1) {
    const guesses = (await splitCity(tokens, country.toUpperCase())).map((s) => ({ sure: s.sure, query: s.rest, lat: s.city.lat, lng: s.city.lng, reach: reachOf(s.city.population) }));
    // A city typed exactly comes first, then the area already chosen, then cities that only look similar
    tries.push(...guesses.filter((g) => g.sure), ...(around ? [around] : []), ...guesses.filter((g) => !g.sure));
  } else if (around) tries.push(around);
  const cityHint = "Add the city name to find a business, for example “Tata Motors Ambala”.";
  if (!tries.length) return { results: [], hint: cityHint };
  try {
    for (const t of tries) {
      const found = await searchArea(t.query, t.lat, t.lng, t.reach);
      if (!found.length) continue;
      return {
        results: found.map((p) => ({
          key: `custom:ov:${p.lat.toFixed(5)},${p.lng.toFixed(5)}:${words(p.name).join("-").slice(0, 60)}`,
          type: "custom",
          name: p.name,
          label: [p.name, p.address].filter(Boolean).join(", "),
          detail: p.address,
          countryCode: p.country,
          lat: p.lat,
          lng: p.lng,
        })),
      };
    }
  } catch (e) {
    console.warn("[Places] business search failed:", (e as Error)?.message);
    throw new MetaError("Business search did not answer. Try again in a moment.", 502);
  }
  return { results: [], hint: "No business found. Check the city name, or paste its Google Maps link here." };
}

// ------------------------------ Pasted links ------------------------------

const SHORT_HOSTS = ["maps.app.goo.gl", "goo.gl"];
const isGoogleHost = (h: string) => /^(www\.|maps\.)?google\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(h);
const NUM = "(-?\\d{1,3}(?:\\.\\d+)?)";

function point(m: RegExpMatchArray | null) {
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

/** "30.37, 76.78" or a Google Maps link. Only Google's own addresses are ever opened. */
export async function placeFromText(text: string): Promise<PlaceHit> {
  const hit = (p: { lat: number; lng: number }, name?: string): PlaceHit => {
    const n = name || `Pin ${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`;
    return { key: `custom:${p.lat.toFixed(5)},${p.lng.toFixed(5)}`, type: "custom", name: n, label: n, detail: `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`, ...p };
  };
  const pair = new RegExp(`^\\s*${NUM}\\s*,\\s*${NUM}\\s*$`);
  const typed = point(text.match(pair));
  if (typed) return hit(typed);

  const bad = new MetaError("Paste a link copied from Google Maps.", 400);
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    throw bad;
  }
  // Short links (Share button) redirect to the full one
  for (let i = 0; i < 4 && SHORT_HOSTS.includes(url.hostname); i++) {
    const r = await fetch(`https://${url.hostname}${url.pathname}${url.search}`, { redirect: "manual", signal: AbortSignal.timeout(6000) }).catch(() => null);
    const to = r?.headers.get("location");
    if (!to) throw new MetaError("This Google Maps link could not be opened. Check it and try again.", 400);
    url = new URL(to, url);
  }
  if (!isGoogleHost(url.hostname)) throw bad;

  let path = url.href;
  try {
    path = decodeURIComponent(url.href);
  } catch {
    /* keep as is */
  }
  // !3d..!4d is the place itself; @ is only the middle of the screen, so it comes last
  const pos =
    point(path.match(new RegExp(`!3d${NUM}!4d${NUM}`))) ||
    ["q", "query", "ll", "destination"].map((k) => point((url.searchParams.get(k) || "").match(pair))).find(Boolean) ||
    point(path.match(new RegExp(`@${NUM},${NUM}`)));
  if (!pos) throw new MetaError("This link has no exact position. Open it in a browser, then copy the link from the address bar.", 400);
  let name = "";
  try {
    name = decodeURIComponent((url.pathname.match(/\/place\/([^/]+)/)?.[1] || "").replace(/\+/g, " "));
  } catch {
    /* no name */
  }
  return hit(pos, /[\p{L}]/u.test(name) && !/°/.test(name) ? name.slice(0, 120) : undefined);
}
