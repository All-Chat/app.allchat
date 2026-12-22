/* eslint-disable @typescript-eslint/no-explicit-any */
import { metaRoute, MetaError, graph, requirePage, requireCan } from "@/lib/meta-social";
import { campaignAds, campaignRegions, DATE_PRESETS, toMinor } from "@/lib/meta-ads";
import { logActivity } from "@/lib/activity";
import { adContext } from "../../_shared";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };
const ID = /^\d{5,25}$/;

async function owned(token: string, id: string, actId: string) {
  if (!ID.test(id)) throw new MetaError("Campaign not found", 404);
  const c = await graph(`/${id}`, { token, params: { fields: "id,name,account_id,daily_budget,lifetime_budget,status" } });
  if (`act_${c.account_id}` !== actId) throw new MetaError("This campaign belongs to another ad account.", 403);
  return c;
}

/** The ads inside a campaign, with their numbers. */
export const GET = metaRoute(async (actor, req: Request, { params }: Ctx) => {
  requirePage(actor, "/meta-ads");
  const { id } = await params;
  const u = new URL(req.url);
  const { token, account } = await adContext(actor.ownerId, u.searchParams.get("act"));
  await owned(token, id, account.id);
  const preset = DATE_PRESETS.includes(u.searchParams.get("preset") || "") ? u.searchParams.get("preset")! : "last_30d";
  const [ads, regions] = await Promise.all([campaignAds(id, token, preset), campaignRegions(id, token, preset).catch(() => [])]);
  return Response.json({ ads, regions });
});

/** { status: "ACTIVE"|"PAUSED" } and/or { name } and/or { budget } (same type as it was set with). Also works for an ad id with ?level=ad. */
export const PATCH = metaRoute(async (actor, req: Request, { params }: Ctx) => {
  requirePage(actor, "/meta-ads", "/meta-ads/create");
  await requireCan(actor, "manageAds");
  const { id } = await params;
  const b = await req.json().catch(() => ({}));
  const { token, account, canManage } = await adContext(actor.ownerId, b.act);
  if (!canManage) throw new MetaError("Your Facebook login can't edit ads (ads_management missing).", 403);

  if (b.level === "ad") {
    if (!ID.test(id)) throw new MetaError("Ad not found", 404);
    const ad = await graph(`/${id}`, { token, params: { fields: "account_id" } });
    if (`act_${ad.account_id}` !== account.id) throw new MetaError("This ad belongs to another ad account.", 403);
    if (b.status !== "ACTIVE" && b.status !== "PAUSED") throw new MetaError("Unknown status");
    await graph(`/${id}`, { token, method: "POST", body: { status: b.status } });
    return Response.json({ success: true });
  }

  const c = await owned(token, id, account.id);
  const update: any = {};
  if (b.status === "ACTIVE" || b.status === "PAUSED") update.status = b.status;
  if (typeof b.name === "string" && b.name.trim()) update.name = b.name.trim().slice(0, 400);
  if (b.budget !== undefined) {
    const n = Number(b.budget);
    if (!(n > 0)) throw new MetaError("Enter a budget above 0.");
    if (c.daily_budget) update.daily_budget = toMinor(n, account.currency);
    else if (c.lifetime_budget) update.lifetime_budget = toMinor(n, account.currency);
    else throw new MetaError("This campaign's budget is set on its ad sets. Change it in Meta Ads Manager.");
  }
  if (!Object.keys(update).length) throw new MetaError("Nothing to change");
  await graph(`/${id}`, { token, method: "POST", body: update });

  // Going live: make sure the ad sets and ads inside are on too (we create them paused).
  if (update.status === "ACTIVE" && b.cascade !== false) {
    const [sets, ads] = await Promise.all([
      graph(`/${id}/adsets`, { token, params: { fields: "id,status", limit: 50 } }),
      graph(`/${id}/ads`, { token, params: { fields: "id,status", limit: 50 } }),
    ]);
    for (const x of [...(sets.data || []), ...(ads.data || [])]) {
      if (x.status === "PAUSED") await graph(`/${x.id}`, { token, method: "POST", body: { status: "ACTIVE" } }).catch(() => {});
    }
  }
  logActivity({
    userId: actor.actorId,
    type: "meta_ads",
    status: "info",
    message: `Meta campaign "${c.name}": ${Object.entries(update).map(([k, v]) => `${k}=${v}`).join(", ")}`,
  });
  return Response.json({ success: true });
});

export const DELETE = metaRoute(async (actor, req: Request, { params }: Ctx) => {
  requirePage(actor, "/meta-ads");
  await requireCan(actor, "manageAds");
  const { id } = await params;
  const { token, account, canManage } = await adContext(actor.ownerId, new URL(req.url).searchParams.get("act"));
  if (!canManage) throw new MetaError("Your Facebook login can't delete ads (ads_management missing).", 403);
  const c = await owned(token, id, account.id);
  await graph(`/${id}`, { token, method: "DELETE" });
  logActivity({ userId: actor.actorId, type: "meta_ads", status: "info", message: `Deleted Meta campaign "${c.name}"` });
  return Response.json({ success: true });
});
