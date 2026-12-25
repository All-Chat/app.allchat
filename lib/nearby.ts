/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Businesses on Google Maps with their stars, and the reviews of the own one. Google's own search needs a card on
 * file, so this uses SerpApi: a free account gives 250 searches a month for all of AllChat (SERPAPI_KEY). Server only.
 * Only the words searched for and the place on the map are sent, nothing about the AllChat user.
 */
import { type Comparison, kmBetween, type Loaded, type Review, type Rival } from "@/lib/google-business-logic";

/** waiting: the search is not set up yet */
export class BusinessError extends Error {
  constructor(message: string, public kind: "waiting" | "error" = "error") { super(message); }
}
export const businessFail = (e: unknown) => {
  const known = e instanceof BusinessError, late = (e as Error)?.name === "TimeoutError";
  if (!known) console.error("[google business]", (e as Error)?.message);
  return Response.json({ success: false, message: known ? e.message : late ? "The search took too long to answer. Please try again." : "Something went wrong. Please try again." }, { status: known && e.kind === "waiting" ? 503 : 502 });
};

export type Home = { id: string; name: string; address: string; kind: string; lat: number; lng: number; stars: number; reviews: number; at: string };
export type PastResult = { at: string; query: string; km: number; stars: number; reviews: number; position: number; others: number; othersStars: number };
/** One own business with its loaded reviews, its last comparison and older results */
export type SavedHome = Home & { last: Comparison | null; history: PastResult[]; latest?: Loaded | null; /** ticked in the to-do list (lib/rating-steps) */ done?: string[] };
export const nearbyReady = () => !!(process.env.SERPAPI_KEY || "").trim();

async function ask(params: Record<string, string>): Promise<any> {
  if (!nearbyReady()) throw new BusinessError("The Google search is not set up yet. Please contact your admin.", "waiting");
  const q = new URLSearchParams({ hl: "en", ...(params.engine ? {} : { engine: "google_maps", type: "search" }), ...params, api_key: (process.env.SERPAPI_KEY || "").trim() });
  const r = await fetch(`https://serpapi.com/search.json?${q}`, { cache: "no-store", signal: AbortSignal.timeout(40_000) });
  const d: any = await r.json().catch(() => ({})), why = String(d?.error || "");
  if (/hasn't returned any results|no results/i.test(why)) return {};
  if (r.ok && !why) return d;
  console.error("[nearby]", r.status, why.slice(0, 200));
  if (r.status === 429 || /run out of searches|limit/i.test(why)) throw new BusinessError("The free searches of this month are used up, or there were too many in this hour. Please try again later.");
  if (r.status === 401 || /api key/i.test(why)) throw new BusinessError("The Google search is not set up right. Please contact your admin.", "waiting");
  throw new BusinessError("The Google search did not answer. Please try again.");
}
const s = (v: unknown, most = 200) => String(Array.isArray(v) ? v[0] ?? "" : v ?? "").slice(0, most);
const web = (v: unknown) => (/^https?:\/\//i.test(s(v, 500)) ? s(v, 500) : "");
const spot = (x: any) => ({ lat: Number(x?.gps_coordinates?.latitude), lng: Number(x?.gps_coordinates?.longitude) });
const real = (p: { lat: number; lng: number }) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;

/** Finds the own business by its name and city. */
export async function findBusiness(q: string): Promise<Home[]> {
  const d = await ask({ q }), rows: any[] = d.place_results?.place_id ? [d.place_results] : d.local_results || [];
  return rows.filter((x) => x.place_id && real(spot(x))).slice(0, 8).map((x) => ({ id: s(x.place_id), name: s(x.title), address: s(x.address, 300), kind: s(x.type), ...spot(x), stars: Number(x.rating) || 0, reviews: Number(x.reviews) || 0, at: new Date().toISOString() }));
}

/** The first 20 businesses Google Maps shows for these words, inside the circle. The own business is always in the list. */
export async function compareNearby(home: Home, query: string, km: number): Promise<Rival[]> {
  // The height of the map on the screen, in meters: a little more than the circle
  const d = await ask({ q: query, ll: `@${home.lat.toFixed(6)},${home.lng.toFixed(6)},${Math.round(km * 2200)}m` });
  const rows: any[] = d.local_results || (d.place_results?.place_id ? [d.place_results] : []);
  const list: Rival[] = rows.filter((x) => x.place_id && real(spot(x))).map((x, i) => ({
    id: s(x.place_id), name: s(x.title), stars: Number(x.rating) || 0, reviews: Number(x.reviews) || 0, km: Math.round(kmBetween(home, spot(x)) * 10) / 10, address: s(x.address, 300),
    website: web(x.website), phone: s(x.phone, 40), open: s(x.open_state, 80), position: Number(x.position) || i + 1, mine: x.place_id === home.id,
  })).filter((r, i, all) => (r.mine || r.km <= km) && all.findIndex((y) => y.id === r.id) === i);
  if (!list.some((r) => r.mine)) list.push({ id: home.id, name: home.name, stars: home.stars, reviews: home.reviews, km: 0, address: home.address, website: "", phone: "", open: "", position: 0, mine: true });
  return list;
}
/** The newest reviews of a business, or older ones after `next`. */
export async function loadReviews(placeId: string, next = ""): Promise<{ list: Review[]; next: string; stars: number; reviews: number; name: string; address: string }> {
  const d = await ask({ engine: "google_maps_reviews", place_id: placeId, sort_by: "newestFirst", ...(next ? { next_page_token: next, num: "20" } : {}) });
  const list: Review[] = (d.reviews || []).filter((x: any) => x?.review_id).map((x: any) => ({
    id: s(x.review_id, 300), name: s(x.user?.name, 100) || "Google user", stars: Number(x.rating) || 0, text: s(x.extracted_snippet?.original || x.snippet, 2000), at: Date.parse(x.iso_date) ? new Date(x.iso_date).toISOString() : "",
    reply: s(x.response?.extracted_snippet?.original || x.response?.snippet, 2000), link: web(x.link),
  }));
  return { list, next: s(d.serpapi_pagination?.next_page_token, 2000), stars: Number(d.place_info?.rating) || 0, reviews: Number(d.place_info?.reviews) || 0, name: s(d.place_info?.title), address: s(d.place_info?.address, 300) };
}
/** What the browser sends back after choosing the own business */
export function cleanHome(b: any): Home | null {
  const h = { id: s(b?.id), name: s(b?.name), address: s(b?.address, 300), kind: s(b?.kind), lat: Number(b?.lat), lng: Number(b?.lng), stars: Math.min(5, Math.max(0, Number(b?.stars) || 0)), reviews: Math.max(0, Math.round(Number(b?.reviews) || 0)), at: new Date().toISOString() };
  return h.id && h.name && real(h) ? h : null;
}
