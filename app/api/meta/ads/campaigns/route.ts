import { metaRoute, MetaError, requirePage, requireCan, canDo, requireLimit, countUsage } from "@/lib/meta-social";
import { listCampaigns, createFullCampaign, DATE_PRESETS, CreateCampaignInput } from "@/lib/meta-ads";
import { logActivity } from "@/lib/activity";
import { adContext } from "../_shared";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Campaigns of an ad account with their numbers. ?act=&preset= */
export const GET = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/meta-ads", "/meta-ads/create");
  const u = new URL(req.url);
  const { token, account, canManage } = await adContext(actor.ownerId, u.searchParams.get("act"));
  const preset = DATE_PRESETS.includes(u.searchParams.get("preset") || "") ? u.searchParams.get("preset")! : "last_30d";
  const campaigns = await listCampaigns(account.id, token, preset, account.currency);
  return Response.json({ account, canManage: canManage && (await canDo(actor, "manageAds")), preset, campaigns });
});

/** Create campaign + ad set + creative + ad (always PAUSED). */
export const POST = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/meta-ads/create");
  await requireCan(actor, "manageAds");
  const body = (await req.json().catch(() => ({}))) as CreateCampaignInput & { act?: string };
  const { token, account, canManage } = await adContext(actor.ownerId, body.act);
  if (!canManage) throw new MetaError("Your Facebook login can read ads but not create them (ads_management missing).", 403);
  await requireLimit(actor.ownerId, "metaAdCampaigns");
  const r = await createFullCampaign(account.id, token, account.currency, body);
  countUsage(actor.ownerId, "metaAdCampaigns");
  logActivity({ userId: actor.actorId, type: "meta_ads", status: "success", message: `Created Meta campaign "${body.name}" (paused)`, meta: { campaignId: r.campaignId, act: account.id } });
  return Response.json({ success: true, ...r });
});
