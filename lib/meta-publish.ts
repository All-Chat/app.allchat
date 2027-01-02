/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Publishing to Facebook Pages and Instagram.
 * Media must be at a public https URL: Meta downloads it from there.
 */
import { handOver } from "@/lib/work/hand-over";
import MetaSocialAccount from "@/models/MetaSocialAccount";
import SocialPost, { ISocialPost } from "@/models/SocialPost";
import { graph, accountToken, GRAPH_VERSION, MetaError, IG_CAPTION_MAX, IG_HASHTAG_MAX, hashtagCount, withPermission } from "@/lib/meta-social";
import { IG_COLLAB_MAX, IG_MENTION_MAX, IG_PEOPLE_MAX, IG_PRODUCTS_TOTAL, igProductMax, mentionCount } from "@/lib/ig-limits";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Media = ISocialPost["media"][number];
type Result = { remoteId: string; permalink?: string | null };

// ------------------------------- Facebook -------------------------------

async function fbUnpublishedPhoto(pageId: string, token: string, url: string) {
  const r = await graph(`/${pageId}/photos`, { token, method: "POST", body: { url, published: false } });
  return r.id as string;
}

async function fbReelLike(pageId: string, token: string, edge: "video_reels" | "video_stories", url: string, description?: string) {
  const start = await graph(`/${pageId}/${edge}`, { token, method: "POST", body: { upload_phase: "start" } });
  const videoId = start.video_id;
  const up = await fetch(`https://rupload.facebook.com/video-upload/${GRAPH_VERSION}/${videoId}`, {
    method: "POST",
    headers: { Authorization: `OAuth ${token}`, file_url: url },
  });
  const upData = await up.json().catch(() => ({}));
  if (!up.ok || upData?.error) throw new MetaError(upData?.error?.message || "Video upload to Facebook failed");
  const finish = await graph(`/${pageId}/${edge}`, {
    token,
    method: "POST",
    body: { upload_phase: "finish", video_id: videoId, video_state: "PUBLISHED", description },
  });
  return (finish.post_id || videoId) as string;
}

async function fbPermalink(id: string, token: string) {
  try {
    const r = await graph(`/${id}`, { token, params: { fields: "permalink_url" } });
    return r.permalink_url ? (String(r.permalink_url).startsWith("http") ? r.permalink_url : `https://www.facebook.com${r.permalink_url}`) : null;
  } catch {
    return null;
  }
}

export const captionFor = (post: Pick<ISocialPost, "caption" | "captions">, platform: "facebook" | "instagram") =>
  (post.captions?.[platform] || "").trim() ? post.captions![platform]! : post.caption || "";

async function publishFacebook(pageId: string, token: string, post: ISocialPost): Promise<Result> {
  const media: Media[] = post.media || [];
  const message = captionFor(post, "facebook") || undefined;
  let id: string;

  if (post.postType === "story") {
    const m = media[0];
    if (!m) throw new MetaError("A story needs one photo or video.");
    if (m.type === "image") {
      const photoId = await fbUnpublishedPhoto(pageId, token, m.url);
      const r = await graph(`/${pageId}/photo_stories`, { token, method: "POST", body: { photo_id: photoId } });
      id = r.post_id || r.id || photoId;
    } else {
      id = await fbReelLike(pageId, token, "video_stories", m.url);
    }
  } else if (post.postType === "reel") {
    const m = media.find((x) => x.type === "video");
    if (!m) throw new MetaError("A reel needs a video.");
    id = await fbReelLike(pageId, token, "video_reels", m.url, message);
  } else if (post.postType === "video" || media.some((m) => m.type === "video")) {
    const m = media.find((x) => x.type === "video")!;
    if (!m) throw new MetaError("Add a video to publish a video post.");
    const r = await graph(`/${pageId}/videos`, { token, method: "POST", body: { file_url: m.url, description: message } });
    id = r.id;
  } else if (media.length === 1) {
    const r = await graph(`/${pageId}/photos`, { token, method: "POST", body: { url: media[0].url, message } });
    id = r.post_id || r.id;
  } else if (media.length > 1) {
    const ids = [];
    for (const m of media.slice(0, 10)) ids.push(await fbUnpublishedPhoto(pageId, token, m.url));
    const r = await graph(`/${pageId}/feed`, {
      token,
      method: "POST",
      body: { message, attached_media: ids.map((media_fbid) => ({ media_fbid })) },
    });
    id = r.id;
  } else {
    if (!message && !post.link) throw new MetaError("Write something or add a photo.");
    const r = await graph(`/${pageId}/feed`, { token, method: "POST", body: { message, link: post.link || undefined } });
    id = r.id;
  }

  if (post.firstComment && post.postType !== "story") {
    await graph(`/${id}/comments`, { token, method: "POST", body: { message: post.firstComment } }).catch(() => {});
  }
  return { remoteId: id, permalink: await fbPermalink(id, token) };
}

// ------------------------------- Instagram ------------------------------

async function igWaitReady(containerId: string, token: string) {
  // Videos are processed by Meta first; this can take a few minutes.
  for (let i = 0; i < 60; i++) {
    const r = await graph(`/${containerId}`, { token, params: { fields: "status_code,status" } });
    if (r.status_code === "FINISHED") return;
    if (r.status_code === "ERROR" || r.status_code === "EXPIRED")
      throw new MetaError(`Instagram could not process the media: ${r.status || r.status_code}`);
    await sleep(i < 5 ? 2000 : 5000);
  }
  throw new MetaError("Instagram took too long to process the video. Try a shorter or smaller file.");
}

async function igContainer(igId: string, token: string, body: Record<string, any>) {
  try {
    const make = () => graph(`/${igId}/media`, { token, method: "POST", body });
    const r = await (body.product_tags ? withPermission("instagram_shopping_tag_products", make) : make());
    return r.id as string;
  } catch (e: any) {
    if (body.user_tags && e instanceof MetaError && /tag|user/i.test(e.message))
      throw new MetaError(`${e.message} Check the people you tagged (${body.user_tags.map((t: any) => `@${t.username}`).join(", ")}): the username must be right and the account public.`);
    throw e;
  }
}

/** People tagged on a photo (with a position) or a video (without). */
function userTags(m: Media): Record<string, any> {
  const tags = (m.tags || []).slice(0, IG_PEOPLE_MAX);
  if (!tags.length) return {};
  return { user_tags: tags.map((t) => (m.type === "image" ? { username: t.username, x: t.x ?? 0.5, y: t.y ?? 0.5 } : { username: t.username })) };
}

function productTags(m: Media): Record<string, any> {
  if (!m.products?.length) return {};
  return { product_tags: m.products.map((p) => (m.type === "image" ? { product_id: p.id, x: p.x ?? 0.5, y: p.y ?? 0.5 } : { product_id: p.id })) };
}

async function publishInstagram(igId: string, token: string, post: ISocialPost): Promise<Result> {
  const media: Media[] = post.media || [];
  if (!media.length) throw new MetaError("Instagram posts need at least one photo or video.");
  const caption = captionFor(post, "instagram") || undefined;
  const opts = post.igOptions || {};
  const collaborators = (opts.collaborators || []).filter(Boolean).slice(0, IG_COLLAB_MAX);
  const extra: Record<string, any> = collaborators.length ? { collaborators } : {};
  const alt = (opts.altText || "").trim();
  let container: string;

  if (post.postType === "story") {
    const m = media[0];
    container = await igContainer(igId, token, { media_type: "STORIES", ...(m.type === "image" ? { image_url: m.url } : { video_url: m.url }), ...userTags(m) });
  } else if (post.postType === "reel" || post.postType === "video") {
    const m = media.find((x) => x.type === "video");
    if (!m) throw new MetaError("A reel needs a video.");
    const cover = opts.coverUrl ? { cover_url: opts.coverUrl } : opts.thumbOffset ? { thumb_offset: opts.thumbOffset } : {};
    container = await igContainer(igId, token, { media_type: "REELS", video_url: m.url, caption, share_to_feed: opts.shareToFeed !== false, ...cover, ...extra, ...userTags(m), ...productTags(m) });
  } else if (media.length > 1) {
    const children: string[] = [];
    for (const m of media.slice(0, 10)) {
      const c = await igContainer(
        igId,
        token,
        m.type === "image"
          ? { image_url: m.url, is_carousel_item: true, ...(alt ? { alt_text: alt } : {}), ...userTags(m), ...productTags(m) }
          : { media_type: "VIDEO", video_url: m.url, is_carousel_item: true, ...productTags(m) }
      );
      if (m.type === "video") await igWaitReady(c, token);
      children.push(c);
    }
    container = await igContainer(igId, token, { media_type: "CAROUSEL", children: children.join(","), caption, ...extra });
  } else {
    const m = media[0];
    container = await igContainer(
      igId,
      token,
      m.type === "image"
        ? { image_url: m.url, caption, ...(alt ? { alt_text: alt } : {}), ...extra, ...userTags(m), ...productTags(m) }
        : { media_type: "REELS", video_url: m.url, caption, share_to_feed: opts.shareToFeed !== false, ...extra, ...userTags(m), ...productTags(m) }
    );
  }

  await igWaitReady(container, token);
  const pub = await graph(`/${igId}/media_publish`, { token, method: "POST", body: { creation_id: container } });
  const mediaId = pub.id as string;

  if (post.firstComment && post.postType !== "story") {
    await graph(`/${mediaId}/comments`, { token, method: "POST", body: { message: post.firstComment } }).catch(() => {});
  }
  let permalink: string | null = null;
  try {
    permalink = (await graph(`/${mediaId}`, { token, params: { fields: "permalink" } })).permalink || null;
  } catch {
    /* ignore */
  }
  return { remoteId: mediaId, permalink };
}

// ------------------------------- Runner ---------------------------------

/** Publish one post to every target that is still pending. Safe to call twice: it claims the post first. */
export async function publishPost(postId: string) {
  const post = await SocialPost.findOneAndUpdate(
    { _id: postId, status: { $in: ["scheduled", "publishing"] }, attempts: { $lt: 3 } },
    { $set: { status: "publishing" }, $inc: { attempts: 1 } },
    { new: true }
  );
  if (!post) return null;

  for (const t of post.targets) {
    if (t.status === "published" || t.status === "deleted") continue;
    try {
      const acc = await MetaSocialAccount.findOne({ userId: post.userId, accountId: t.accountId, platform: t.platform });
      if (!acc) throw new MetaError("This account is no longer connected.");
      const token = accountToken(acc);
      const r = t.platform === "facebook" ? await publishFacebook(acc.accountId, token, post) : await publishInstagram(acc.accountId, token, post);
      t.status = "published";
      t.remoteId = r.remoteId;
      t.permalink = r.permalink || null;
      t.error = null;
      t.publishedAt = new Date();
    } catch (e: any) {
      t.status = "failed";
      t.error = e?.message || "Publishing failed";
    }
  }
  const ok = post.targets.filter((t) => t.status === "published" || t.status === "deleted").length;
  post.status = ok === post.targets.length ? "published" : ok > 0 ? "partial" : "failed";
  if (ok) post.publishedAt = new Date();
  post.markModified("targets");
  await post.save();
  return post;
}

/** Called every minute from instrumentation.ts. */
export async function publishDuePosts() {
  // A post stuck in "publishing" for 20+ minutes (server restart) is marked failed, not retried, to avoid double posts.
  await SocialPost.updateMany(
    { status: "publishing", updatedAt: { $lt: new Date(Date.now() - 20 * 60 * 1000) } },
    { $set: { status: "failed" } }
  );
  const due = await SocialPost.find({ status: "scheduled", scheduledAt: { $lte: new Date() } }).select("_id").limit(20).lean();
  // One job each, so a slow video doesn't hold up the other posts
  for (const p of due) await handOver("social", "publish", { postId: String(p._id) }, `post:${p._id}`);
  return due.length;
}

const at = (n: any) => (Number.isFinite(Number(n)) ? Math.max(0, Math.min(1, Number(n))) : 0.5);

/** Products once per post; a position only on photos. */
function cleanProducts(m: any, max: number, seen: Set<string>) {
  let n = 0;
  return (Array.isArray(m.products) ? m.products : [])
    .map((p: any) => ({ id: String(p?.id || ""), name: String(p?.name || "").slice(0, 150), ...(m.type === "image" ? { x: at(p?.x), y: at(p?.y) } : {}) }))
    .filter((p: any) => /^\d{1,40}$/.test(p.id) && n < max && !seen.has(p.id) && seen.add(p.id) && ++n);
}

/** Usernames once each; a position only on photos. */
function cleanTags(m: any) {
  const seen = new Set<string>();
  return (Array.isArray(m.tags) ? m.tags : [])
    .map((t: any) => ({ username: String(t?.username || "").replace(/^@/, "").trim().toLowerCase(), ...(m.type === "image" ? { x: at(t?.x), y: at(t?.y) } : {}) }))
    .filter((t: any) => /^[a-z0-9._]{1,30}$/.test(t.username) && !seen.has(t.username) && seen.add(t.username))
    .slice(0, IG_PEOPLE_MAX);
}

/** Clean and check a post before saving. Returns the errors that block publishing. */
export function validatePost(body: any, accounts: any[]) {
  const postType = ["feed", "reel", "story", "video"].includes(body.postType) ? body.postType : "feed";
  const files = (Array.isArray(body.media) ? body.media : []).filter((m: any) => m && /^https:\/\//.test(m.url) && ["image", "video"].includes(m.type)).slice(0, 10);
  const igCount = accounts.filter((a) => a.platform === "instagram").length;
  const seenProducts = new Set<string>();
  const media = files.map((m: any) => ({
    url: String(m.url),
    type: m.type,
    name: String(m.name || "").slice(0, 120),
    tags: cleanTags(m),
    products: postType === "story" || !igCount ? [] : cleanProducts(m, igProductMax(files.length), seenProducts),
  }));
  const productCount = media.reduce((n: number, m: any) => n + m.products.length, 0);
  const caption = String(body.caption || "");
  const captions = {
    facebook: String(body.captions?.facebook || "").slice(0, 63206),
    instagram: String(body.captions?.instagram || ""),
  };
  const igOptions = {
    altText: String(body.igOptions?.altText || "").trim().slice(0, 1000),
    collaborators: (Array.isArray(body.igOptions?.collaborators) ? body.igOptions.collaborators : [])
      .map((c: any) => String(c).replace(/^@/, "").trim())
      .filter((c: string) => /^[A-Za-z0-9._]{1,30}$/.test(c))
      .slice(0, IG_COLLAB_MAX),
    shareToFeed: body.igOptions?.shareToFeed !== false,
    coverUrl: /^https:\/\//.test(String(body.igOptions?.coverUrl || "")) ? String(body.igOptions.coverUrl).slice(0, 1000) : "",
    thumbOffset: Math.max(0, Math.min(15 * 60 * 1000, Math.round(Number(body.igOptions?.thumbOffset) || 0))),
  };
  const igCaption = captions.instagram.trim() ? captions.instagram : caption;
  const fbCaption = captions.facebook.trim() ? captions.facebook : caption;
  const errors: string[] = [];
  const hasIG = accounts.some((a) => a.platform === "instagram");

  if (!accounts.length) errors.push("Choose at least one Page or Instagram account.");
  if (productCount > IG_PRODUCTS_TOTAL) errors.push(`You can tag up to ${IG_PRODUCTS_TOTAL} products in one post.`);
  if (productCount && igCount > 1) errors.push("Products belong to one Instagram shop, so choose only that Instagram account.");
  if (hasIG) {
    if (!media.length) errors.push("Instagram needs a photo or video.");
    if (igCaption.length > IG_CAPTION_MAX) errors.push(`Instagram captions can be at most ${IG_CAPTION_MAX} characters.`);
    if (hashtagCount(igCaption) > IG_HASHTAG_MAX) errors.push(`Instagram allows at most ${IG_HASHTAG_MAX} hashtags.`);
    if (mentionCount(igCaption) > IG_MENTION_MAX) errors.push(`Instagram allows at most ${IG_MENTION_MAX} @names in a caption.`);
  }
  if ((postType === "reel" || postType === "video") && !media.some((m: any) => m.type === "video")) errors.push("Add a video for a reel or video post.");
  if (postType === "story" && media.length !== 1) errors.push("A story needs exactly one photo or video.");
  if (postType === "feed" && !media.length && !fbCaption.trim() && !igCaption.trim() && !body.link) errors.push("Write something or add media.");
  if (body.link && !/^https?:\/\//.test(body.link)) errors.push("The link must start with http:// or https://");
  return { postType, media, caption, captions, igOptions, errors };
}

