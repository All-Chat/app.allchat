/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from "mongoose";
import { handOver } from "@/lib/work/hand-over";
import SocialPost from "@/models/SocialPost";
import MetaSocialAccount from "@/models/MetaSocialAccount";
import { metaRoute, MetaError, graph, accountToken, requirePage, requireCan, requireLimit, countUsage, withPermission } from "@/lib/meta-social";
import { validatePost } from "@/lib/meta-publish";

export const runtime = "nodejs";
export const maxDuration = 600;

type Ctx = { params: Promise<{ id: string }> };

async function load(ownerId: string, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new MetaError("Post not found", 404);
  const post = await SocialPost.findOne({ _id: id, userId: ownerId });
  if (!post) throw new MetaError("Post not found", 404);
  return post;
}

export const GET = metaRoute(async (actor, _req: Request, { params }: Ctx) => {
  requirePage(actor, "/social/calendar", "/social/publish");
  const post = await load(actor.ownerId, (await params).id);
  return Response.json({ post });
});

/**
 * Edit a draft or scheduled post, or act on it:
 *  { action: "publish" }   publish now
 *  { action: "retry" }     retry failed targets
 *  { action: "unschedule" } back to draft
 *  { action: "schedule", scheduledAt } / plain field edits
 */
export const PATCH = metaRoute(async (actor, req: Request, { params }: Ctx) => {
  requirePage(actor, "/social/calendar", "/social/publish");
  await requireCan(actor, "publish");
  const post = await load(actor.ownerId, (await params).id);
  const body = await req.json().catch(() => ({}));
  const action = body.action;

  if (action === "retry") {
    if (!["failed", "partial"].includes(post.status)) throw new MetaError("Only failed posts can be retried.");
    post.targets.forEach((t) => {
      if (t.status === "failed") {
        t.status = "pending";
        t.error = null;
      }
    });
    post.status = "scheduled";
    post.attempts = 0;
    post.markModified("targets");
    await post.save();
    await handOver("social", "publish", { postId: String(post._id) }, `post:${post._id}`);
    return Response.json({ success: true, post });
  }

  if (["publishing", "published", "partial"].includes(post.status)) throw new MetaError("This post has already been published and can't be edited here.");

  if (action === "unschedule") {
    post.status = "draft";
    post.scheduledAt = null;
    await post.save();
    return Response.json({ success: true, post });
  }

  // Field edits (drafts / scheduled posts)
  const ids: string[] = Array.isArray(body.accountIds) ? body.accountIds.map(String) : post.targets.map((t) => t.accountId);
  const accounts = await MetaSocialAccount.find({ userId: actor.ownerId, accountId: { $in: ids }, enabled: true }).lean();
  const merged = {
    postType: body.postType ?? post.postType,
    caption: body.caption ?? post.caption,
    link: body.link ?? post.link,
    media: body.media ?? post.media,
    captions: body.captions ?? post.captions,
    igOptions: body.igOptions ?? post.igOptions,
  };
  const v = validatePost(merged, accounts);
  if ((action === "publish" || action === "schedule" || post.status === "scheduled") && v.errors.length) throw new MetaError(v.errors.join(" "));
  // A draft becoming a real post counts toward the plan's Social Posts limit
  const goingOut = post.status === "draft" && (action === "publish" || action === "schedule");
  if (goingOut) await requireLimit(actor.ownerId, "socialPosts");

  post.postType = v.postType;
  post.caption = v.caption;
  post.captions = v.captions;
  post.igOptions = v.igOptions;
  post.link = String(merged.link || "");
  post.media = v.media;
  if (body.firstComment !== undefined) post.firstComment = String(body.firstComment).slice(0, 2200);
  post.targets = accounts.map((a) => ({ accountId: a.accountId, platform: a.platform, name: a.username ? `@${a.username}` : a.name, status: "pending" })) as any;

  if (action === "schedule" || (post.status === "scheduled" && body.scheduledAt)) {
    const at = new Date(body.scheduledAt);
    if (isNaN(at.getTime()) || at.getTime() < Date.now() + 60 * 1000) throw new MetaError("Schedule at least a minute from now.");
    post.scheduledAt = at;
    post.status = "scheduled";
  }
  if (action === "publish") {
    post.scheduledAt = new Date();
    post.status = "scheduled";
  }
  post.attempts = 0;
  await post.save();
  if (goingOut) countUsage(actor.ownerId, "socialPosts");
  if (action === "publish") await handOver("social", "publish", { postId: String(post._id) }, `post:${post._id}`);
  return Response.json({ success: true, post });
});

/**
 * Delete a post. ?from= says where:
 *  - "allchat"   (default) remove it from AllChat only; it stays live on Facebook/Instagram
 *  - "facebook"  delete it from the Facebook Page(s)
 *  - "instagram" delete it from the Instagram account(s)
 *  - "both"      delete it from Facebook and Instagram
 * After a platform delete the post stays in AllChat while it is still live somewhere else;
 * once nothing is live any more, it is removed from AllChat too. (?remote=1 = "both", for old clients.)
 */
export const DELETE = metaRoute(async (actor, req: Request, { params }: Ctx) => {
  requirePage(actor, "/social/calendar", "/social/publish");
  await requireCan(actor, "publish");
  const post = await load(actor.ownerId, (await params).id);
  const q = new URL(req.url).searchParams;
  const raw = q.get("from") || (q.get("remote") === "1" ? "both" : "allchat");
  const from = ["allchat", "facebook", "instagram", "both"].includes(raw) ? raw : "allchat";

  if (from === "allchat") {
    await post.deleteOne();
    return Response.json({ success: true, removed: true, deleted: [], notes: [] });
  }

  const platforms = from === "both" ? ["facebook", "instagram"] : [from];
  const notes: string[] = [];
  const deleted: string[] = [];
  for (const t of post.targets) {
    if (!t.remoteId || !platforms.includes(t.platform)) continue;
    const acc = await MetaSocialAccount.findOne({ userId: actor.ownerId, accountId: t.accountId });
    if (!acc) {
      notes.push(`${t.name}: this account is no longer connected, so delete it in the ${t.platform === "instagram" ? "Instagram" : "Facebook"} app.`);
      continue;
    }
    try {
      const del = () => graph(`/${t.remoteId}`, { token: accountToken(acc), method: "DELETE" });
      await (t.platform === "instagram" ? withPermission("instagram_manage_contents", del) : del());
      t.status = "deleted";
      t.remoteId = null;
      t.permalink = null;
      t.error = null;
      t.deletedAt = new Date();
      deleted.push(t.name);
    } catch (e: any) {
      const where = t.platform === "instagram" ? "Instagram" : "Facebook";
      notes.push(`${t.name}: ${where} didn't allow the delete (${e.message}). You can delete it in the ${where} app.`);
    }
  }

  const stillLive = post.targets.some((t) => !!t.remoteId);
  const hadFailures = notes.length > 0;
  if (!stillLive && !hadFailures) {
    await post.deleteOne();
    return Response.json({ success: true, removed: true, deleted, notes });
  }
  post.markModified("targets");
  await post.save();
  return Response.json({ success: true, removed: false, deleted, notes, post });
});
