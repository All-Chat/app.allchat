import { metaRoute, MetaError, requirePage } from "@/lib/meta-social";
import { savePlace } from "@/lib/saved-places";

export const runtime = "nodejs";

/** Remember a company picked for an ad: { name, detail, lat, lng } */
export const POST = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/meta-ads/create");
  const b = await req.json().catch(() => ({}));
  const name = String(b?.name || "").trim().slice(0, 120);
  const [lat, lng] = [b?.lat, b?.lng];
  if (!name || typeof lat !== "number" || typeof lng !== "number" || !(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) throw new MetaError("Unknown place.", 400);
  await savePlace(actor.ownerId, name, String(b?.detail || "").trim().slice(0, 200), lat, lng);
  return Response.json({ success: true });
});
