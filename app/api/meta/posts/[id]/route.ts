/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from "mongoose";
import { after } from "next/server";
import SocialPost from "@/models/SocialPost";
import MetaSocialAccount from "@/models/MetaSocialAccount";
import { metaRoute, MetaError, graph, accountToken, requirePage, requireCan, requireLimit, countUsage } from "@/lib/meta-social";
import { publishPost, validatePost } from "@/lib/meta-publish";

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
    after(() => publishPost(String(post._id)).catch(() => {}));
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
  if (action === "publish") after(() => publishPost(String(post._id)).catch(() => {}));
  return Response.json({ success: true, post });
});

/** Remove from AllChat. ?remote=1 also deletes the published post from Facebook/Instagram where Meta allows it. */
export const DELETE = metaRoute(async (actor, req: Request, { params }: Ctx) => {
  requirePage(actor, "/social/calendar", "/social/publish");
  await requireCan(actor, "publish");
  const post = await load(actor.ownerId, (await params).id);
  const remote = new URL(req.url).searchParams.get("remote") === "1";
  const notes: string[] = [];
  if (remote) {
    for (const t of post.targets) {
      if (!t.remoteId) continue;
      if (t.platform === "instagram") {
        notes.push(`${t.name}: Instagram doesn't allow deleting posts through the API — delete it in the Instagram app.`);
        continue;
      }
      const acc = await MetaSocialAccount.findOne({ userId: actor.ownerId, accountId: t.accountId });
      if (!acc) continue;
      try {
        await graph(`/${t.remoteId}`, { token: accountToken(acc), method: "DELETE" });
      } catch (e: any) {
        notes.push(`${t.name}: ${e.message}`);
      }
    }
  }
  await post.deleteOne();
  return Response.json({ success: true, notes });
});
