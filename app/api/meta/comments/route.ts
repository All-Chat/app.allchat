/* eslint-disable @typescript-eslint/no-explicit-any */
import { metaRoute, getAccount, accountToken, graph, MetaError, requirePage, requireCan, requireLimit, countUsage, withPermission } from "@/lib/meta-social";

export const runtime = "nodejs";

function mapFb(c: any): any {
  return {
    id: c.id,
    text: c.message || "",
    from: c.from?.name || "Facebook user",
    fromId: c.from?.id || "",
    picture: c.from?.picture?.data?.url || "",
    createdAt: c.created_time,
    likes: c.like_count || 0,
    liked: !!c.user_likes,
    hidden: !!c.is_hidden,
    canHide: c.can_hide !== false,
    replies: (c.comments?.data || []).map(mapFb),
  };
}

function mapIg(c: any): any {
  return {
    id: c.id,
    text: c.text || "",
    from: c.username ? `@${c.username}` : c.from?.username ? `@${c.from.username}` : "Instagram user",
    fromId: c.from?.id || "",
    picture: "",
    createdAt: c.timestamp,
    likes: c.like_count || 0,
    hidden: !!c.hidden,
    canHide: true,
    replies: (c.replies?.data || []).map(mapIg),
  };
}

/** Comments on one post. ?accountId=&objectId= */
export const GET = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/social/comments");
  const u = new URL(req.url);
  const acc = await getAccount(actor.ownerId, String(u.searchParams.get("accountId")));
  const objectId = u.searchParams.get("objectId");
  if (!objectId) throw new MetaError("objectId is required");
  const token = accountToken(acc);
  if (acc.platform === "instagram") {
    const r = await graph(`/${objectId}/comments`, {
      token,
      params: { fields: "id,text,username,from,timestamp,like_count,hidden,replies{id,text,username,from,timestamp,like_count,hidden}", limit: 50 },
    });
    return Response.json({ comments: (r.data || []).map(mapIg) });
  }
  const r = await graph(`/${objectId}/comments`, {
    token,
    params: {
      fields: "id,message,from{name,id,picture},created_time,like_count,user_likes,is_hidden,can_hide,comments{id,message,from{name,id,picture},created_time,like_count,user_likes,is_hidden,can_hide}",
      filter: "toplevel",
      order: "reverse_chronological",
      limit: 50,
    },
  });
  return Response.json({ comments: (r.data || []).map(mapFb) });
});

/** Reply to a comment, or comment on a post. { accountId, commentId? , objectId?, message, private? } */
export const POST = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/social/comments");
  await requireCan(actor, "engage");
  const b = await req.json().catch(() => ({}));
  const acc = await getAccount(actor.ownerId, String(b.accountId));
  const message = String(b.message || "").trim();
  if (!message) throw new MetaError("Write a reply first.");
  if (message.length > 8000) throw new MetaError("That reply is too long.");
  await requireLimit(actor.ownerId, "socialReplies");
  const token = accountToken(acc);

  // Private reply: sends the commenter a DM (once per comment, within 7 days).
  if (b.private && b.commentId) {
    const r = await graph(`/${acc.pageId}/messages`, { token, method: "POST", body: { recipient: { comment_id: b.commentId }, message: { text: message } } });
    countUsage(actor.ownerId, "socialReplies");
    return Response.json({ success: true, id: r.message_id });
  }
  if (acc.platform === "instagram") {
    const path = b.commentId ? `/${b.commentId}/replies` : `/${b.objectId}/comments`;
    const r = await graph(path, { token, method: "POST", body: { message } });
    countUsage(actor.ownerId, "socialReplies");
    return Response.json({ success: true, id: r.id });
  }
  const r = await graph(`/${b.commentId || b.objectId}/comments`, { token, method: "POST", body: { message } });
  countUsage(actor.ownerId, "socialReplies");
  return Response.json({ success: true, id: r.id });
});

/** Like a post or comment as the account, or take the like back. { accountId, objectId | commentId, like } */
export const PUT = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/social/comments");
  await requireCan(actor, "engage");
  const b = await req.json().catch(() => ({}));
  const acc = await getAccount(actor.ownerId, String(b.accountId));
  const id = String(b.commentId || b.objectId || "");
  if (!/^\w{3,80}$/.test(id)) throw new MetaError("Choose a post or comment first.");
  const method = b.like === false ? "DELETE" : "POST";
  const token = accountToken(acc);
  if (acc.platform === "instagram")
    await withPermission("instagram_manage_engagement", () => graph(`/${acc.accountId}/likes`, { token, method, params: b.commentId ? { comment_id: id } : { media_id: id } }));
  else await graph(`/${id}/likes`, { token, method });
  return Response.json({ success: true });
});

/** Hide or show a comment. { accountId, commentId, hidden } */
export const PATCH = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/social/comments");
  await requireCan(actor, "engage");
  const b = await req.json().catch(() => ({}));
  const acc = await getAccount(actor.ownerId, String(b.accountId));
  const token = accountToken(acc);
  await graph(`/${b.commentId}`, { token, method: "POST", body: acc.platform === "instagram" ? { hide: !!b.hidden } : { is_hidden: !!b.hidden } });
  return Response.json({ success: true });
});

/** Delete a comment. ?accountId=&commentId= */
export const DELETE = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/social/comments");
  await requireCan(actor, "engage");
  const u = new URL(req.url);
  const acc = await getAccount(actor.ownerId, String(u.searchParams.get("accountId")));
  const commentId = u.searchParams.get("commentId");
  if (!commentId) throw new MetaError("commentId is required");
  await graph(`/${commentId}`, { token: accountToken(acc), method: "DELETE" });
  return Response.json({ success: true });
});
