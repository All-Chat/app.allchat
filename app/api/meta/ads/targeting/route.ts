/* eslint-disable @typescript-eslint/no-explicit-any */
import { metaRoute, graph, MetaError, requirePage } from "@/lib/meta-social";
import { estimateReach, CreateCampaignInput } from "@/lib/meta-ads";
import { adContext } from "../_shared";

export const runtime = "nodejs";

/** Search interests or locations. ?type=interest|location&q= */
export const GET = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/meta-ads/create");
  const u = new URL(req.url);
  const q = (u.searchParams.get("q") || "").trim().slice(0, 60);
  if (q.length < 2) return Response.json({ results: [] });
  const { token } = await adContext(actor.ownerId, u.searchParams.get("act"));
  if (u.searchParams.get("type") === "location") {
    const r = await graph("/search", { token, params: { type: "adgeolocation", q, location_types: ["country", "region", "city"], limit: 12 } });
    return Response.json({
      results: (r.data || []).map((x: any) => ({
        key: x.key,
        type: x.type,
        name: x.name,
        label: [x.name, x.region, x.country_name].filter(Boolean).join(", "),
        countryCode: x.country_code,
      })),
    });
  }
  const r = await graph("/search", { token, params: { type: "adinterest", q, limit: 15 } });
  return Response.json({
    results: (r.data || []).map((x: any) => ({ id: x.id, name: x.name, size: x.audience_size_upper_bound || x.audience_size || 0, path: (x.path || []).join(" › ") })),
  });
});

/** Estimated audience size for a targeting draft. */
export const POST = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/meta-ads/create");
  const body = (await req.json().catch(() => ({}))) as CreateCampaignInput & { act?: string };
  const { token, account } = await adContext(actor.ownerId, body.act);
  try {
    return Response.json(await estimateReach(account.id, token, body));
  } catch (e: any) {
    if (e instanceof MetaError) return Response.json({ lower: 0, upper: 0, ready: false, error: e.message });
    throw e;
  }
});
