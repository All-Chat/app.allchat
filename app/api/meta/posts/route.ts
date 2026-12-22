/* eslint-disable @typescript-eslint/no-explicit-any */
import { after } from "next/server";
import SocialPost from "@/models/SocialPost";
import MetaSocialAccount from "@/models/MetaSocialAccount";
import { metaRoute, MetaError, requirePage, requireCan, requireLimit, countUsage } from "@/lib/meta-social";
import { publishPost, validatePost } from "@/lib/meta-publish";

export const runtime = "nodejs";
export const maxDuration = 600;

/** List posts. ?from=&to= (ISO) for the calendar, ?status= to filter. */
export const GET = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/social/calendar", "/social/publish");
  const u = new URL(req.url);
  const q: any = { userId: actor.ownerId };
  const status = u.searchParams.get("status");
  if (status) q.status = { $in: status.split(",") };
  const from = u.searchParams.get("from");
  const to = u.searchParams.get("to");
  if (from || to) {
    const range: any = {};
    if (from) range.$gte = new Date(from);
    if (to) range.$lte = new Date(to);
    q.$or = [{ scheduledAt: range }, { publishedAt: range }, { scheduledAt: null, createdAt: range }];
  }
  const posts = await SocialPost.find(q).sort({ scheduledAt: -1, createdAt: -1 }).limit(Number(u.searchParams.get("limit")) || 300).lean();
  return Response.json({ posts });
});

/** Create a post: action = "publish" (now), "schedule" (needs scheduledAt) or "draft". */
export const POST = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/social/publish");
  await requireCan(actor, "publish");
  const body = await req.json().catch(() => ({}));
  const ids: string[] = Array.isArray(body.accountIds) ? body.accountIds.map(String) : [];
  const accounts = await MetaSocialAccount.find({ userId: actor.ownerId, accountId: { $in: ids }, enabled: true }).lean();
  const action = ["publish", "schedule", "draft"].includes(body.action) ? body.action : "draft";
  const { postType, media, caption, captions, igOptions, errors } = validatePost(body, accounts);
  if (action !== "draft" && errors.length) throw new MetaError(errors.join(" "));
  if (action !== "draft") await requireLimit(actor.ownerId, "socialPosts");

  let scheduledAt: Date | null = null;
  if (action === "schedule") {
    scheduledAt = new Date(body.scheduledAt);
    if (isNaN(scheduledAt.getTime())) throw new MetaError("Pick a date and time to schedule.");
    if (scheduledAt.getTime() < Date.now() + 60 * 1000) throw new MetaError("Schedule at least a minute from now.");
    if (scheduledAt.getTime() > Date.now() + 180 * 86400 * 1000) throw new MetaError("You can schedule up to 6 months ahead.");
  }

  const post = await SocialPost.create({
    userId: actor.ownerId,
    createdBy: actor.actorId,
    createdByName: actor.actorName,
    postType,
    caption,
    captions,
    igOptions,
    link: String(body.link || ""),
    firstComment: String(body.firstComment || "").slice(0, 2200),
    media,
    targets: accounts.map((a) => ({ accountId: a.accountId, platform: a.platform, name: a.username ? `@${a.username}` : a.name })),
    status: action === "draft" ? "draft" : action === "schedule" ? "scheduled" : "publishing",
    scheduledAt: action === "schedule" ? scheduledAt : action === "publish" ? new Date() : null,
  });

  if (action !== "draft") countUsage(actor.ownerId, "socialPosts");
  if (action === "publish") {
    // Instagram videos can take minutes to process: answer now, publish in the background.
    await SocialPost.updateOne({ _id: post._id }, { $set: { status: "scheduled" } });
    after(() => publishPost(String(post._id)).catch((e) => console.error("[Social] publish:", e?.message)));
  }
  return Response.json({ success: true, post });
});
