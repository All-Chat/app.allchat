/* eslint-disable @typescript-eslint/no-explicit-any */
import MetaSocialAccount from "@/models/MetaSocialAccount";
import { metaRoute, accountToken, graph, requirePage, requireCan, getAccount, MetaError, withPermission } from "@/lib/meta-social";
import SocialPost from "@/models/SocialPost";

export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * Everything already on your Facebook Pages and Instagram accounts — posts, photos,
 * carousels, videos, reels and live stories — straight from Meta, for the Content Calendar.
 *
 * ?accountIds=a,b   which connected accounts (default: all switched on)
 * ?since=&until=    ISO dates (calendar month). Without them: the latest ~50 per account.
 */

export type LibraryItem = {
  id: string;
  accountId: string;
  platform: "facebook" | "instagram";
  accountName: string;
  accountPicture: string;
  kind: "feed" | "reel" | "story" | "video";
  carousel: boolean;
  text: string;
  media: { type: "image" | "video"; url: string; thumb?: string }[];
  image: string;
  permalink: string;
  createdAt: string;
  likes: number;
  comments: number;
  shares: number;
};

// Short in-memory cache so moving between months doesn't hit Meta every time
const CACHE = new Map<string, { at: number; items: LibraryItem[]; errors: string[] }>();
const TTL = 2 * 60 * 1000;

const unix = (d: string | null) => (d ? Math.floor(new Date(d).getTime() / 1000) : undefined);

async function pages(path: string, token: string, params: Record<string, any>, max: number) {
  const out: any[] = [];
  let r: any = await graph(path, { token, params });
  while (r) {
    out.push(...(r.data || []));
    if (out.length >= max || !r.paging?.next) break;
    r = await graph(r.paging.next);
  }
  return out.slice(0, max);
}

async function instagram(acc: any, since?: number, until?: number, max = 50): Promise<LibraryItem[]> {
  const token = accountToken(acc);
  const base = { accountId: acc.accountId, platform: "instagram" as const, accountName: acc.username || acc.name, accountPicture: acc.picture || "" };
  const fields = "id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count,children{media_type,media_url,thumbnail_url}";
  const [media, stories] = await Promise.all([
    pages(`/${acc.accountId}/media`, token, { fields, limit: 50, since, until }, max),
    // Stories are only available while they are live (24 hours)
    pages(`/${acc.accountId}/stories`, token, { fields: "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp" }, 30).catch(() => []),
  ]);
  const one = (m: any) => ({
    type: (m.media_type === "VIDEO" ? "video" : "image") as "image" | "video",
    url: m.media_type === "VIDEO" ? m.media_url || m.thumbnail_url : m.media_url || m.thumbnail_url,
    thumb: m.thumbnail_url,
  });
  const map = (m: any, story = false): LibraryItem => {
    const children = (m.children?.data || []).map(one).filter((x: any) => x.url);
    const list = children.length ? children : [one(m)].filter((x) => x.url);
    return {
      ...base,
      id: m.id,
      kind: story || m.media_product_type === "STORY" ? "story" : m.media_product_type === "REELS" ? "reel" : m.media_type === "VIDEO" ? "video" : "feed",
      carousel: m.media_type === "CAROUSEL_ALBUM",
      text: m.caption || "",
      media: list,
      image: m.media_type === "VIDEO" ? m.thumbnail_url || "" : m.media_url || m.thumbnail_url || list[0]?.thumb || list[0]?.url || "",
      permalink: m.permalink || "",
      createdAt: m.timestamp,
      likes: m.like_count || 0,
      comments: m.comments_count || 0,
      shares: 0,
    };
  };
  const inRange = (t: string) => (!since || new Date(t).getTime() / 1000 >= since) && (!until || new Date(t).getTime() / 1000 <= until);
  return [...media.map((m) => map(m)), ...stories.filter((s) => inRange(s.timestamp)).map((s) => map(s, true))];
}

async function facebook(acc: any, since?: number, until?: number, max = 50): Promise<LibraryItem[]> {
  const token = accountToken(acc);
  const base = { accountId: acc.accountId, platform: "facebook" as const, accountName: acc.name, accountPicture: acc.picture || "" };
  const fields =
    "id,message,full_picture,permalink_url,created_time,status_type,attachments{media_type,type,media,url,subattachments{media_type,type,media}},reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0),shares";
  const [posts, reels, stories] = await Promise.all([
    pages(`/${acc.accountId}/published_posts`, token, { fields, limit: 50, since, until }, max),
    pages(`/${acc.accountId}/video_reels`, token, { fields: "id,description,permalink_url,created_time,picture,source,length", limit: 25, since, until }, 25).catch(() => []),
    pages(`/${acc.accountId}/stories`, token, { fields: "post_id,status,creation_time,media_type,url" }, 30).catch(() => []),
  ]);

  const att = (a: any) => {
    const isVideo = /video/i.test(a?.media_type || a?.type || "");
    const img = a?.media?.image?.src || "";
    return { type: (isVideo && a?.media?.source ? "video" : "image") as "image" | "video", url: isVideo && a?.media?.source ? a.media.source : img, thumb: img };
  };

  const seenVideo = new Set<string>();
  const out: LibraryItem[] = posts.map((p: any) => {
    const a = p.attachments?.data?.[0];
    const subs = (a?.subattachments?.data || []).map(att).filter((x: any) => x.url);
    const main = a ? [att(a)].filter((x) => x.url) : p.full_picture ? [{ type: "image" as const, url: p.full_picture, thumb: p.full_picture }] : [];
    const media = subs.length ? subs : main;
    const video = /video/i.test(a?.media_type || a?.type || "") || p.status_type === "added_video";
    const reel = /reel/i.test(a?.type || "") || /\/reel\//.test(p.permalink_url || "");
    if (video) seenVideo.add(String(p.id).split("_").pop() || "");
    return {
      ...base,
      id: p.id,
      kind: reel ? "reel" : video ? "video" : "feed",
      carousel: subs.length > 1,
      text: p.message || "",
      media,
      image: p.full_picture || media[0]?.thumb || media[0]?.url || "",
      permalink: p.permalink_url || "",
      createdAt: p.created_time,
      likes: p.reactions?.summary?.total_count || 0,
      comments: p.comments?.summary?.total_count || 0,
      shares: p.shares?.count || 0,
    };
  });

  for (const r of reels) {
    if (seenVideo.has(String(r.id))) continue;
    out.push({
      ...base,
      id: r.id,
      kind: "reel",
      carousel: false,
      text: r.description || "",
      media: [{ type: r.source ? "video" : "image", url: r.source || r.picture || "", thumb: r.picture }],
      image: r.picture || "",
      permalink: r.permalink_url ? (r.permalink_url.startsWith("http") ? r.permalink_url : `https://www.facebook.com${r.permalink_url}`) : "",
      createdAt: r.created_time,
      likes: 0,
      comments: 0,
      shares: 0,
    });
  }

  for (const s of stories) {
    if (s.status && s.status !== "PUBLISHED") continue;
    const t = s.creation_time ? new Date(Number(s.creation_time) * 1000 || s.creation_time).toISOString() : new Date().toISOString();
    out.push({
      ...base,
      id: s.post_id || `story_${t}`,
      kind: "story",
      carousel: false,
      text: "",
      media: [],
      image: "",
      permalink: s.url || "",
      createdAt: t,
      likes: 0,
      comments: 0,
      shares: 0,
    });
  }
  return out;
}

export const GET = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/social/calendar");
  const u = new URL(req.url);
  const ids = (u.searchParams.get("accountIds") || "").split(",").filter(Boolean);
  const since = unix(u.searchParams.get("since"));
  const until = unix(u.searchParams.get("until"));
  const fresh = u.searchParams.get("refresh") === "1";

  const q: any = { userId: actor.ownerId, enabled: true };
  if (ids.length) q.accountId = { $in: ids };
  const accounts = await MetaSocialAccount.find(q);

  const items: LibraryItem[] = [];
  const errors: string[] = [];
  await Promise.all(
    accounts.map(async (acc: any) => {
      const key = `${actor.ownerId}|${acc.accountId}|${since || ""}|${until || ""}`;
      const hit = CACHE.get(key);
      if (hit && !fresh && Date.now() - hit.at < TTL) {
        items.push(...hit.items);
        errors.push(...hit.errors);
        return;
      }
      try {
        const got = acc.platform === "instagram" ? await instagram(acc, since, until) : await facebook(acc, since, until);
        CACHE.set(key, { at: Date.now(), items: got, errors: [] });
        items.push(...got);
      } catch (e: any) {
        errors.push(`${acc.platform === "instagram" ? `@${acc.username || acc.name}` : acc.name}: ${e.message}`);
      }
    })
  );
  if (CACHE.size > 500) CACHE.clear();
  items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return Response.json({ items, errors });
});

/**
 * Delete a post / reel / video / story that is already on Facebook or Instagram
 * (including ones made outside AllChat). ?accountId=&id=
 */
export const DELETE = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/social/calendar");
  await requireCan(actor, "publish");
  const u = new URL(req.url);
  const id = String(u.searchParams.get("id") || "");
  if (!/^[\w.-]{3,80}$/.test(id) || id.startsWith("story_")) throw new MetaError("This item can't be deleted from AllChat. Delete it in the app.");
  const acc: any = await getAccount(actor.ownerId, String(u.searchParams.get("accountId")));
  const where = acc.platform === "instagram" ? "Instagram" : "Facebook";
  try {
    const del = () => graph(`/${id}`, { token: accountToken(acc), method: "DELETE" });
    await (acc.platform === "instagram" ? withPermission("instagram_manage_contents", del) : del());
  } catch (e: any) {
    throw new MetaError(`${where} didn't allow the delete (${e.message}). You can delete it in the ${where} app.`, e.status && e.status < 500 ? 400 : 502);
  }
  // Forget cached lists for this account, and mark it deleted on any AllChat post that pointed to it
  for (const k of CACHE.keys()) if (k.startsWith(`${actor.ownerId}|${acc.accountId}|`)) CACHE.delete(k);
  await SocialPost.updateMany(
    { userId: actor.ownerId, "targets.remoteId": id },
    { $set: { "targets.$.status": "deleted", "targets.$.remoteId": null, "targets.$.permalink": null, "targets.$.deletedAt": new Date() } }
  ).catch(() => {});
  return Response.json({ success: true });
});
