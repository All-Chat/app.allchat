/* eslint-disable @typescript-eslint/no-explicit-any */
/** What the workflow editor sends for an Instagram or Facebook workflow, checked. */
import MetaSocialAccount from "@/models/MetaSocialAccount";
import { getMetaActor } from "@/lib/meta-social";
import { socialPlatform } from "@/lib/social-channel";

/** "fb:<id>" or "ig:<id>" must be a connected account of this team. Returns its label, or null. */
export async function socialLabel(channelId: string): Promise<string | null> {
  const actor = await getMetaActor();
  if (!actor) return null;
  const platform = socialPlatform(channelId);
  const acc: any = await MetaSocialAccount.findOne({ userId: actor.ownerId, platform, accountId: channelId.slice(3), enabled: true }).lean();
  return acc ? (platform === "instagram" ? `Instagram · @${acc.username || acc.name}` : `Facebook · ${acc.name}`) : null;
}
export const NO_SOCIAL = "That Facebook or Instagram account isn't connected. Connect it in Social Media → Accounts.";

/** How an Instagram or Facebook workflow starts. */
export function commentSettings(raw: any) {
  return {
    posts: (Array.isArray(raw?.posts) ? raw.posts : []).filter((p: any) => p?.id).slice(0, 50).map((p: any) => ({ id: String(p.id), text: String(p.text || "").slice(0, 120), image: String(p.image || "").slice(0, 1000) })),
    replies: (Array.isArray(raw?.replies) ? raw.replies : []).map((r: any) => String(r || "").trim().slice(0, 500)).filter(Boolean).slice(0, 10),
    oncePerPerson: raw?.oncePerPerson !== false,
  };
}
