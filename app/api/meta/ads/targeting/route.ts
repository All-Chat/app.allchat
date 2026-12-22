/* eslint-disable @typescript-eslint/no-explicit-any */
import { metaRoute, graph, MetaError, requirePage } from "@/lib/meta-social";
import { estimateReach, CreateCampaignInput } from "@/lib/meta-ads";
import { adContext } from "../_shared";
import { geocodePlace } from "@/lib/geo-lookup";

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
    const r = await graph("/search", { token, params: { type: "adgeolocation", q, location_types: TEXT_TYPES, limit: 15 } });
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
