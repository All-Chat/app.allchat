/* eslint-disable @typescript-eslint/no-explicit-any */
import { metaRoute, requirePage, MetaError } from "@/lib/meta-social";
import { generatePreviews, CreateCampaignInput } from "@/lib/meta-ads";
import { adContext } from "../_shared";

export const runtime = "nodejs";

/** Meta's own previews of the ad being built (Facebook Feed, Instagram Feed, Stories, Reels). Nothing is created. */
export const POST = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/meta-ads/create");
  const body = (await req.json().catch(() => ({}))) as CreateCampaignInput & { act?: string };
  const { token, account } = await adContext(actor.ownerId, body.act);
  try {
    return Response.json({ previews: await generatePreviews(account.id, token, body) });
  } catch (e: any) {
    if (e instanceof MetaError) return Response.json({ previews: [], error: e.message });
    throw e;
  }
});
