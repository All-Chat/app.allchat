/* eslint-disable @typescript-eslint/no-explicit-any */
import { metaRoute, getAccount, accountToken, graph, MetaError, requirePage, withPermission } from "@/lib/meta-social";

export const runtime = "nodejs";

/** Public Instagram posts with a hashtag. ?accountId=&tag=&kind=top|recent&after= (Meta: 30 different hashtags in 7 days) */
export const GET = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/social/hashtags");
  const u = new URL(req.url);
  const acc = await getAccount(actor.ownerId, String(u.searchParams.get("accountId")));
  if (acc.platform !== "instagram") throw new MetaError("Choose an Instagram account.");
  const tag = (u.searchParams.get("tag") || "").trim().replace(/^#/, "").toLowerCase();
  if (!/^[\p{L}\p{M}\p{N}_]{1,100}$/u.test(tag)) throw new MetaError("Type one hashtag, without spaces or emojis.");
  const token = accountToken(acc);
  const user_id = acc.accountId;
  return withPermission("Instagram Public Content Access", async () => {
    const found = await graph("/ig_hashtag_search", { token, params: { user_id, q: tag } });
    const id = found.data?.[0]?.id;
    if (!id) return Response.json({ posts: [], next: null });
    const r = await graph(`/${id}/${u.searchParams.get("kind") === "recent" ? "recent_media" : "top_media"}`, {
      token,
      params: { user_id, fields: "id,caption,media_type,media_url,permalink,like_count,comments_count,timestamp,children{media_url,media_type}", limit: 24, after: u.searchParams.get("after") },
    });
    return Response.json({
      posts: (r.data || []).map((m: any) => {
        const pic = m.media_type === "CAROUSEL_ALBUM" ? m.children?.data?.find((c: any) => c.media_type === "IMAGE") : m;
        return {
          id: m.id,
          text: m.caption || "",
          media: pic?.media_url || "",
          video: pic?.media_type === "VIDEO",
          permalink: m.permalink,
          likes: m.like_count ?? null, // null = the owner hides it
          comments: m.comments_count || 0,
          createdAt: m.timestamp || null,
        };
      }),
      next: r.paging?.next ? r.paging.cursors?.after || null : null,
    });
  });
});
