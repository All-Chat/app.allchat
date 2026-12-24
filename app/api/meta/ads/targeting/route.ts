/* eslint-disable @typescript-eslint/no-explicit-any */
import { metaRoute, graph, MetaError, requirePage } from "@/lib/meta-social";
import { estimateReach, CreateCampaignInput } from "@/lib/meta-ads";
import { adContext } from "../_shared";
import { geocodePlace } from "@/lib/geo-lookup";
import { findSaved } from "@/lib/saved-places";
import { correctCity } from "@/lib/city-finder";
import { findBusinesses, googlePosition, googleStatus, googleSuggest, matchMeta, placeFromText } from "@/lib/places";

export const runtime = "nodejs";

const TEXT_TYPES = ["country", "region", "city", "subcity", "neighborhood", "geo_market"];

function mapLocation(x: any) {
  // e.g. "135001 · Yamunanagar, Haryana, India" for a PIN code, "Yamunanagar, Haryana, India" for a city
  const place = x.type === "zip" ? [x.primary_city, x.region, x.country_name] : [x.region, x.country_name];
  const parts = [x.name, ...place].filter((p, i, a) => p && a.indexOf(p) === i);
  return {
    key: String(x.key),
    type: x.type,
    name: x.name,
    label: parts.join(", "),
    countryCode: x.country_code || "",
    region: x.region || "",
    supportsRadius: x.type === "city",
  };
}

/**
 * Search for targeting options.
 *  ?type=location&q=   cities, states, countries, areas — or a PIN / ZIP code when q is a number (&cc=IN)
 *  ?type=place&q=      businesses, shops, landmarks ("Tata Motors Ambala", spelling mistakes are fine); &near=lat,lng
 *  ?type=placepos&id=  a chosen Google place: Meta's own city / state / PIN when it has one, else a circle
 *  ?type=maplink&url=  position from a pasted Google Maps link or "lat, lng"
 *  ?type=interest&q=   interests
 *  ?type=locale&q=     languages
 *  ?type=suggest&names=Fitness,Yoga   interests similar to the ones chosen
 *  ?type=coords&items=[{"type":"city","key":"123"}]   map positions of chosen locations
 */
export const GET = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/meta-ads/create");
  const u = new URL(req.url);
  const type = u.searchParams.get("type");
  const q = (u.searchParams.get("q") || "").trim().slice(0, 60);
  const { token } = await adContext(actor.ownerId, u.searchParams.get("act"));

  if (type === "coords") {
    let items: { type: string; key: string; label?: string; countryCode?: string }[] = [];
    try {
      items = JSON.parse(u.searchParams.get("items") || "[]");
    } catch {
      items = [];
    }
    items = items.filter((it) => it && it.key && it.type).slice(0, 30);
    const FIELD: Record<string, string> = { country: "countries", region: "regions", city: "cities", zip: "zips", neighborhood: "neighborhoods", subcity: "subcities" };
    const back: Record<string, string> = Object.fromEntries(Object.entries(FIELD).map(([k, v]) => [v, k]));
    const coords: Record<string, { lat: number; lng: number }> = {};
    const take = (field: string, key: string, v: any) => {
      const lat = Number(v?.latitude ?? v?.lat);
      const lng = Number(v?.longitude ?? v?.lng ?? v?.lon);
      if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) coords[`${back[field] || field}:${key}`] = { lat, lng };
    };

    // 1) Meta: number ids for cities / regions / areas, text for countries and PIN codes
    const params: Record<string, (string | number)[]> = {};
    for (const it of items) {
      const f = FIELD[it.type];
      if (!f) continue;
      const numeric = f !== "zips" && f !== "countries" && /^\d+$/.test(String(it.key));
      (params[f] ||= []).push(numeric ? Number(it.key) : String(it.key));
    }
    if (Object.keys(params).length) {
      try {
        const r: any = await graph("/search", { token, params: { type: "adgeolocationmeta", ...params } });
        const data = r?.data;
        if (Array.isArray(data)) {
          for (const v of data) take(FIELD[v?.type] || v?.type, String(v?.key), v);
        } else {
          for (const [field, group] of Object.entries<any>(data || {})) for (const [key, v] of Object.entries<any>(group || {})) take(field, String(v?.key ?? key), v);
        }
      } catch (e: any) {
        console.warn("[Meta ads] location positions from Meta failed:", e?.message);
      }
    }

    // 2) Anything Meta didn't place: look the name up on OpenStreetMap (place name only, one at a time)
    for (const it of items) {
      if (coords[`${it.type}:${it.key}`] || !it.label) continue;
      const pos = await geocodePlace(it.label, it.type, it.countryCode || (it.type === "zip" ? String(it.key).split(":")[0] : undefined));
      if (pos) coords[`${it.type}:${it.key}`] = pos;
    }
    return Response.json({ coords });
  }

  if (type === "place") {
    const cc = (u.searchParams.get("cc") || "IN").replace(/[^A-Za-z]/g, "").slice(0, 2) || "IN";
    const text = (u.searchParams.get("q") || "").trim().slice(0, 120);
    const [lat, lng] = (u.searchParams.get("near") || "").split(",").map((n) => parseFloat(n));
    const near = Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : undefined;
    const saved = text.length >= 2 ? await findSaved(actor.ownerId, text).catch(() => []) : [];
    if (text.length >= 2 && (await googleStatus()).on) {
      const found = await googleSuggest(text, cc, (u.searchParams.get("session") || "").slice(0, 36), near).catch(() => []);
      if (found.length) return Response.json({ results: [...saved, ...found], google: true });
    }
    if (text.length < 3) return Response.json({ results: saved });
    const free = await findBusinesses(text, cc, near).catch((e) => {
      if (saved.length) return { results: [] };
      throw e;
    });
    return Response.json({ ...free, results: [...saved, ...free.results] });
  }
  if (type === "placepos") {
    if (!(await googleStatus()).on) throw new MetaError("Google search is off right now. Search again.", 503);
    const p = await googlePosition(u.searchParams.get("id") || "", (u.searchParams.get("session") || "").slice(0, 36));
    const at = { lat: p.lat, lng: p.lng, countryCode: p.countryCode };
    if (p.kind === "country" && p.countryCode) return Response.json({ ...at, key: p.countryCode, type: "country", name: p.country, label: p.country });
    const hit = await matchMeta(p, async (kind, name) => {
      const r = await graph("/search", { token, params: { type: "adgeolocation", q: name, location_types: [kind], country_code: p.countryCode, limit: 25 } });
      return r.data || [];
    });
    if (hit) return Response.json({ ...at, ...mapLocation(hit) });
    // A small circle in the middle of a state would be wrong
    if (p.kind === "region" || p.kind === "country") throw new MetaError("Meta does not offer this state or country for ads. Pick its cities instead.", 404);
    return Response.json({ ...at, radius: p.kind === "city" ? 25 : p.district ? 40 : 5 });
  }
  if (type === "maplink") {
    return Response.json({ results: [await placeFromText((u.searchParams.get("url") || "").slice(0, 2000))] });
  }

  if (type === "suggest") {
    const names = (u.searchParams.get("names") || "").split(",").map((n) => n.trim()).filter(Boolean).slice(0, 10);
    if (!names.length) return Response.json({ results: [] });
    const r = await graph("/search", { token, params: { type: "adinterestsuggestion", interest_list: names, limit: 12 } });
    return Response.json({ results: (r.data || []).map((x: any) => ({ id: x.id, name: x.name, size: x.audience_size_upper_bound || x.audience_size || 0 })) });
  }

  if (type === "locale") {
    if (q.length < 2) return Response.json({ results: [] });
    const r = await graph("/search", { token, params: { type: "adlocale", q, limit: 12 } });
    return Response.json({ results: (r.data || []).map((x: any) => ({ key: x.key, name: x.name })) });
  }

  if (type === "location") {
    if (q.length < 2) return Response.json({ results: [] });
    const isCode = /^[A-Za-z]?\d[\dA-Za-z -]{2,9}$/.test(q) && /\d{3,}/.test(q);
    if (isCode) {
      // PIN / ZIP code: search postal codes, in the chosen country first (default India), then anywhere
      const cc = (u.searchParams.get("cc") || "IN").toUpperCase().slice(0, 2);
      const code = q.replace(/\s+/g, "");
      let r = await graph("/search", { token, params: { type: "adgeolocation", q: code, location_types: ["zip"], country_code: cc, limit: 10 } }).catch(() => ({ data: [] }));
      if (!(r.data || []).length) r = await graph("/search", { token, params: { type: "adgeolocation", q: code, location_types: ["zip"], limit: 10 } }).catch(() => ({ data: [] }));
      return Response.json({ results: (r.data || []).map(mapLocation), code: true });
    }
    const search = (text: string) => graph("/search", { token, params: { type: "adgeolocation", q: text, location_types: TEXT_TYPES, limit: 15 } });
    let r = await search(q);
    if (!(r.data || []).length && q.length >= 4) {
      // Misspelled city ("chandigar"): try again with the right spelling
      const city = await correctCity(q, (u.searchParams.get("cc") || "IN").toUpperCase().slice(0, 2)).catch(() => null);
      if (city) r = await search(city.name);
    }
    return Response.json({ results: (r.data || []).map(mapLocation) });
  }

  if (q.length < 2) return Response.json({ results: [] });
  const r = await graph("/search", { token, params: { type: "adinterest", q, limit: 15 } });
  return Response.json({
    results: (r.data || []).map((x: any) => ({ id: x.id, name: x.name, size: x.audience_size_upper_bound || x.audience_size || 0, path: (x.path || []).join(" › ") })),
  });
});

/** Audience size, daily reach for the budget and the minimum daily budget, for a targeting draft. */
export const POST = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/meta-ads/create");
  const body = (await req.json().catch(() => ({}))) as CreateCampaignInput & { act?: string };
  const { token, account } = await adContext(actor.ownerId, body.act);
  try {
    return Response.json(await estimateReach(account.id, token, body, account.currency));
  } catch (e: any) {
    if (e instanceof MetaError) return Response.json({ lower: 0, upper: 0, ready: false, error: e.message });
    throw e;
  }
});
