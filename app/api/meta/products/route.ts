/* eslint-disable @typescript-eslint/no-explicit-any */
import { metaRoute, getAccount, accountToken, graph, MetaError, requirePage, withPermission } from "@/lib/meta-social";

export const runtime = "nodejs";

/** Products that can be tagged in an Instagram post. ?accountId=&q= */
export const GET = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/social/publish");
  const u = new URL(req.url);
  const acc = await getAccount(actor.ownerId, String(u.searchParams.get("accountId")));
  if (acc.platform !== "instagram") throw new MetaError("Products can only be tagged on Instagram.");
  const token = accountToken(acc);
  const q = (u.searchParams.get("q") || "").trim().slice(0, 100);
  return withPermission("instagram_shopping_tag_products", async () => {
    const me = await graph(`/${acc.accountId}`, { token, params: { fields: "shopping_product_tag_eligibility" } });
    if (!me.shopping_product_tag_eligibility) return Response.json({ eligible: false, products: [] });
    const cats = await graph(`/${acc.accountId}/available_catalogs`, { token, longIds: true });
    const found = await Promise.all(
      (cats.data || []).slice(0, 5).map((c: any) => graph(`/${acc.accountId}/catalog_product_search`, { token, longIds: true, params: { catalog_id: c.catalog_id, q, limit: 25 } })),
    );
    return Response.json({
      eligible: true,
      products: found
        .flatMap((r: any) => r.data || [])
        // Instagram hides the tag of a product it has not approved
        .filter((p: any) => p.review_status === "approved")
        .map((p: any) => ({ id: String(p.product_id), name: p.product_name || "Product", image: p.image_url || "" })),
    });
  });
});
