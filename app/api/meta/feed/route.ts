/* eslint-disable @typescript-eslint/no-explicit-any */
import { metaRoute, getAccount, accountToken, graph, requirePage } from "@/lib/meta-social";

export const runtime = "nodejs";

/** Recent posts of one account, straight from Meta, with comment and like counts. */
export const GET = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/social/comments", "/social/insights", "/meta-ads/create");
  const u = new URL(req.url);
  const acc = await getAccount(actor.ownerId, String(u.searchParams.get("accountId")));
  const token = accountToken(acc);
  const after = u.searchParams.get("after") || undefined;

  if (acc.platform === "instagram") {
    const r = await graph(`/${acc.accountId}/media`, {
      token,
      params: {
        fields: "id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count",
        limit: 24,
        after,
      },
    });
    return Response.json({
      posts: (r.data || []).map((m: any) => ({
        id: m.id,
        text: m.caption || "",
        image: m.media_type === "VIDEO" ? m.thumbnail_url : m.media_url,
        type: m.media_product_type === "REELS" ? "reel" : m.media_type?.toLowerCase(),
        permalink: m.permalink,
        createdAt: m.timestamp,
        likes: m.like_count || 0,
        comments: m.comments_count || 0,
      })),
      next: r.paging?.cursors?.after && r.paging?.next ? r.paging.cursors.after : null,
    });
  }

  const r = await graph(`/${acc.accountId}/published_posts`, {
    token,
    params: {
      fields: "id,message,full_picture,permalink_url,created_time,status_type,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0),shares",
      limit: 24,
      after,
    },
  });
  return Response.json({
    posts: (r.data || []).map((p: any) => ({
      id: p.id,
      text: p.message || "",
      image: p.full_picture || "",
      type: p.status_type || "post",
      permalink: p.permalink_url,
      createdAt: p.created_time,
      likes: p.reactions?.summary?.total_count || 0,
      comments: p.comments?.summary?.total_count || 0,
      shares: p.shares?.count || 0,
    })),
    next: r.paging?.cursors?.after && r.paging?.next ? r.paging.cursors.after : null,
  });
});
