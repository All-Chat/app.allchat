/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Finds businesses, shops and landmarks for ad locations ("Tata Motors Ambala").
 * - Normally: Overture Maps, a free worldwide list of businesses (lib/overture.ts). Spelling mistakes are fine.
 * - With GOOGLE_MAPS_API_KEY: Google finds everything (cities, areas, businesses) with Places API (New), on a Google
 *   map (lib/google-map.ts). Suggestions while typing, then one details call for the chosen place. Both share a session token, so Google bills them as one search.
 * - Nothing found there, or no city typed: OpenStreetMap by name in the whole country (Photon), also free.
 * - A pasted Google Maps link or "lat, lng" works without any key.
 */
import { MetaError } from "@/lib/meta-social";
import { exactCity, splitCity } from "@/lib/city-finder";
import { similar, sound, words } from "@/lib/fuzzy";
import { geocodePlace } from "@/lib/geo-lookup";
import { searchArea } from "@/lib/overture";
import { mapSession } from "@/lib/google-map";

export type PlaceHit = { key: string; type: "custom"; name: string; label: string; detail?: string; countryCode?: string; lat?: number; lng?: number; placeId?: string; source?: "saved" | "osm" | "overture"; /** Only the area is known, not the building */ approximate?: boolean };

const KEY = () => (process.env.GOOGLE_MAPS_API_KEY || "").trim();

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

/** Is Google search on? The key must work for both places and the map. Checked again now and then. */
let status: { key: string; until: number; value: Promise<{ on: boolean; problem: string }> } | null = null;
export function googleStatus(): Promise<{ on: boolean; problem: string }> {
  const key = KEY();
  if (!key) return Promise.resolve({ on: false, problem: "" });
  if (status && status.key === key && status.until > Date.now()) return status.value;
  const now = { key, until: Date.now() + 6 * 3600_000, value: check() };
  status = now;
  now.value.then((v) => {
    if (!v.on) now.until = Date.now() + 60_000;
  });
  return now.value;
}
async function check() {
  try {
    await mapSession();
  } catch (e) {
    console.warn("[Places] Google map error:", (e as Error)?.message);
    return { on: false, problem: "The Google map is not working. Check that the key is valid, and that Map Tiles API and billing are on." };
  }
  try {
    await googleSuggest("Delhi", "IN", "");
  } catch (e) {
    return { on: false, problem: (e as Error).message };
  }
  return { on: true, problem: "" };
}

/** What a Google result is, in the words of the ad's location list. */
export type PlaceKind = "country" | "region" | "city" | "zip" | "area" | "place";
export function placeKind(types: string[] = []): PlaceKind {
  const has = (...t: string[]) => t.some((x) => types.includes(x));
  if (has("country")) return "country";
  if (has("postal_code")) return "zip";
  if (has("locality", "postal_town", "administrative_area_level_3")) return "city";
  if (has("administrative_area_level_1")) return "region";
  if (has("administrative_area_level_2", "sublocality", "sublocality_level_1", "sublocality_level_2", "neighborhood", "administrative_area_level_4")) return "area";
  return "place";
}

/** Google suggestions while typing: the ad's country first, then anywhere. Places close to `near` come first. */
export async function googleSuggest(q: string, country: string, session: string, near?: { lat: number; lng: number }): Promise<(PlaceHit & { kind: PlaceKind })[]> {
  const ask = (regions?: string[]) =>
    google("places:autocomplete", {
      method: "POST",
      body: JSON.stringify({
        input: q,
        languageCode: "en",
        ...(session ? { sessionToken: session } : {}),
        ...(regions ? { includedRegionCodes: regions } : {}),
        ...(near ? { locationBias: { circle: { center: { latitude: near.lat, longitude: near.lng }, radius: 50000 } } } : {}),
      }),
    });
  let d = await ask([country.toLowerCase()]);
  if (!d.suggestions?.length) d = await ask();
  return (d.suggestions || [])
    .map((s: any) => s.placePrediction)
    .filter((p: any) => p?.placeId)
    .map((p: any) => {
      const name = p.structuredFormat?.mainText?.text || p.text?.text || "";
      return { key: `custom:place:${p.placeId}`, type: "custom", kind: placeKind(p.types), placeId: p.placeId, name, label: p.text?.text || name, detail: p.structuredFormat?.secondaryText?.text || "" };
    });
}

export type GooglePlace = { lat: number; lng: number; countryCode: string; country: string; region: string; kind: PlaceKind; names: string[]; district: boolean };

/** Position and address of a chosen Google suggestion. */
export async function googlePosition(placeId: string, session: string): Promise<GooglePlace> {
  if (!/^[\w-]{5,300}$/.test(placeId)) throw new MetaError("Unknown place.", 400);
  const d = await google(`places/${placeId}?languageCode=en${session ? `&sessionToken=${encodeURIComponent(session)}` : ""}`, {
    headers: { "X-Goog-FieldMask": "location,addressComponents,types" },
  });
  const lat = Number(d.location?.latitude ?? NaN);
  const lng = Number(d.location?.longitude ?? NaN);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new MetaError("Google has no map position for this place.", 404);
  const parts: any[] = d.addressComponents || [];
  const part = (type: string) => parts.find((c) => c.types?.includes(type));
  const types: string[] = d.types || [];
  // The part of the address that is the place itself, e.g. "Ambala" for the city Ambala
  const self = parts.find((c) => c.types?.some((t: string) => t !== "political" && types.includes(t)));
  return {
    lat,
    lng,
    countryCode: String(part("country")?.shortText || "").toUpperCase(),
    country: String(part("country")?.longText || ""),
    region: String(part("administrative_area_level_1")?.longText || ""),
    kind: placeKind(types),
    names: [...new Set([self?.longText, self?.shortText].filter(Boolean).map(String))],
    district: types.includes("administrative_area_level_2"),
  };
}

const same = (a: unknown, b: unknown) => words(String(a || "")).join(" ") === words(String(b || "")).join(" ");

/**
 * Meta's own location for a Google place: `search` looks in Meta's list of one type.
 * null = Meta has none, so the ad uses a circle at Google's position.
 */
export async function matchMeta(p: GooglePlace, search: (type: "region" | "city" | "zip", q: string) => Promise<any[]>): Promise<any | null> {
  if (p.kind !== "region" && p.kind !== "city" && p.kind !== "zip") return null;
  for (const name of p.names) {
    const found = (await search(p.kind, p.kind === "zip" ? name.replace(/\s+/g, "") : name)).filter((x) => x.type === p.kind && String(x.country_code || "").toUpperCase() === p.countryCode);
    const hit = found.find((x) => (p.kind === "zip" ? String(x.name).replace(/\s+/g, "") === name.replace(/\s+/g, "") : same(x.name, name)) && (p.kind !== "city" || same(x.region, p.region)));
    if (hit) return hit;
    // States can have an older name at Meta (Odisha / Orissa)
    if (p.kind === "region" && found.length === 1) return found[0];
  }
  return null;
}

/** How far around a city to look, in degrees (0.1 = about 11 km) */
const reachOf = (population: number) => (population > 1_000_000 ? 0.25 : 0.2);

/**
 * "tata motr ambla" → Tata Motors in Ambala. The city can be anywhere in the text.
 * `near`: a place already chosen for the ad, used when no city is typed.
 */
export async function findBusinesses(text: string, country: string, near?: { lat: number; lng: number }): Promise<{ results: PlaceHit[]; hint?: string }> {
  const tokens = words(text).slice(0, 10);
  type Try = { query: string[]; lat: number; lng: number; reach: number };
  const tries: Try[] = [];
  const abroad: Try[] = [];
  const around = near && { query: tokens, lat: near.lat, lng: near.lng, reach: 0.2 };
  if (tokens.length > 1) {
    const guesses = (await splitCity(tokens, country.toUpperCase())).map((s) => ({ home: s.city.country === country.toUpperCase(), sure: s.sure, query: s.rest, lat: s.city.lat, lng: s.city.lng, reach: reachOf(s.city.population) }));
    // A city typed exactly comes first, then the area already chosen, then cities that only look similar
    const home = guesses.filter((g) => g.home);
    tries.push(...home.filter((g) => g.sure), ...(around ? [around] : []), ...home.filter((g) => !g.sure));
    // "Tata" is also a town in Hungary: look abroad only when the ad's country has nothing
    abroad.push(...guesses.filter((g) => !g.home));
  } else if (around) tries.push(around);
  const hint = tries.length ? "Not in the free list. Find it on Google Maps below." : "Not in the free list. Add the city name, or find it on Google Maps below.";
  try {
    for (const t of [...tries, null, ...abroad]) {
      if (!t) {
        const named = await searchByName(text, country, near);
        if (named.length) return { results: named };
        continue;
      }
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
          source: "overture",
        })),
      };
    }
  } catch (e) {
    console.warn("[Places] business search failed:", (e as Error)?.message);
    throw new MetaError("Business search did not answer. Try again in a moment.", 502);
  }
  return { results: [], hint };
}

/** Free search by name in a whole country, without a city (Photon, OpenStreetMap data). */
async function searchByName(text: string, country: string, near?: { lat: number; lng: number }): Promise<PlaceHit[]> {
  const cc = country.toUpperCase();
  const at = near || (cc === "IN" ? { lat: 22.5, lng: 79 } : undefined);
  const params = new URLSearchParams({ q: text, limit: "30", lang: "en", ...(at ? { lat: String(at.lat), lon: String(at.lng) } : {}) });
  try {
    const r = await fetch(`https://photon.komoot.io/api/?${params}`, { headers: { "User-Agent": "AllChat-AdTargetingMap/1.0" }, cache: "no-store", signal: AbortSignal.timeout(6000) });
    if (!r.ok) return [];
    const wanted = words(text);
    const out: PlaceHit[] = [];
    for (const f of (await r.json())?.features || []) {
      const p = f.properties || {};
      const [lng, lat] = (f.geometry?.coordinates || []).map(Number);
      // Cities and streets come from Meta's own list
      if (!p.name || String(p.countrycode).toUpperCase() !== cc || ["place", "highway", "boundary"].includes(p.osm_key) || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const have = words([p.name, p.city, p.district, p.state].filter(Boolean).join(" "));
      if (!wanted.every((q) => have.some((w) => similar(q, sound(q), w, sound(w)) >= 0.7))) continue;
      const detail = [p.street, p.city || p.county, p.state].filter(Boolean).join(", ");
      if (out.some((o) => o.name === p.name && o.detail === detail)) continue;
      out.push({ key: `custom:osm:${p.osm_type}${p.osm_id}`, type: "custom", name: p.name, label: [p.name, detail].filter(Boolean).join(", "), detail, countryCode: cc, lat, lng, source: "osm" });
      if (out.length >= 8) break;
    }
    return out;
  } catch {
    return []; // the other ways still work
  }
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

/** Links shared from a phone hold only "The Real Leads, First Floor, 767, Panchkula, Haryana 134109". */
async function placeFromAddress(text: string): Promise<PlaceHit | null> {
  const [name, ...rest] = text.slice(0, 300).split(",").map((s) => s.trim()).filter(Boolean);
  if (!name || !rest.length) return null;
  const same = (a: string) => words(a).join(" ") === words(name).join(" ");
  // 1) The same company in the free list: exact position. The town is one of the last parts of the address.
  const towns = rest.slice(-4).map((s) => s.replace(/\d+/g, "").trim()).filter((s) => s.length > 2).reverse();
  for (const town of towns) {
    const city = await exactCity(town);
    if (!city) continue;
    const near = await searchArea(words(name), city.lat, city.lng, reachOf(city.population)).catch(() => []);
    const p = near.find((x) => same(x.name));
    if (p) return { key: `custom:${p.lat.toFixed(5)},${p.lng.toFixed(5)}`, type: "custom", name: p.name, label: [p.name, p.address].filter(Boolean).join(", "), detail: p.address, countryCode: p.country, lat: p.lat, lng: p.lng };
    break;
  }
  // 2) The address itself, leaving out the smallest parts until the map knows it
  for (let i = Math.max(0, rest.length - 4); i < rest.length; i++) {
    const at = await geocodePlace(rest.slice(i).join(", "), "address");
    if (at) return { key: `custom:${at.lat.toFixed(5)},${at.lng.toFixed(5)}`, type: "custom", name, label: [name, ...rest].join(", "), detail: rest.join(", "), approximate: true, ...at };
  }
  return null;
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
    // The phone app shares "Company name https://maps.app.goo.gl/…"
    url = new URL(text.match(/https?:\/\/\S+/)?.[0] || text.trim());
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
  if (!pos) {
    const found = await placeFromAddress(url.searchParams.get("q") || url.searchParams.get("query") || "");
    if (found) return found;
  }
  if (!pos) throw new MetaError("This link has no exact position. Open it in a browser, then copy the link from the address bar.", 400);
  let name = "";
  try {
    name = decodeURIComponent((url.pathname.match(/\/place\/([^/]+)/)?.[1] || "").replace(/\+/g, " "));
  } catch {
    /* no name */
  }
  return hit(pos, /[\p{L}]/u.test(name) && !/°/.test(name) ? name.slice(0, 120) : undefined);
}
