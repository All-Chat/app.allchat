/* eslint-disable @typescript-eslint/no-explicit-any */
/** Messenger + Instagram DMs: store incoming messages from the webhook and send replies. */
import MetaSocialAccount, { IMetaSocialAccount } from "@/models/MetaSocialAccount";
import SocialConversation from "@/models/SocialConversation";
import SocialMessage from "@/models/SocialMessage";
import { graph, accountToken, MetaError } from "@/lib/meta-social";

const HOUR = 3600 * 1000;
export const STANDARD_WINDOW_MS = 24 * HOUR;
export const HUMAN_AGENT_WINDOW_MS = 7 * 24 * HOUR;

async function profile(acc: IMetaSocialAccount, participantId: string) {
  try {
    const token = accountToken(acc);
    if (acc.platform === "instagram") {
      const p = await graph(`/${participantId}`, { token, params: { fields: "name,username,profile_pic" } });
      return { name: p.name || p.username || "Instagram user", username: p.username || "", pic: p.profile_pic || "" };
    }
    const p = await graph(`/${participantId}`, { token, params: { fields: "first_name,last_name,profile_pic" } });
    return { name: [p.first_name, p.last_name].filter(Boolean).join(" ") || "Messenger user", username: "", pic: p.profile_pic || "" };
  } catch {
    return { name: acc.platform === "instagram" ? "Instagram user" : "Messenger user", username: "", pic: "" };
  }
}

export function previewOf(text: string, attachments: { type: string }[]) {
  if (text) return text.slice(0, 140);
  if (attachments.length) return `📎 ${attachments[0].type || "attachment"}`;
  return "";
}

/** The conversation with a person, made when it doesn't exist yet. */
export async function conversationWith(acc: IMetaSocialAccount, participantId: string, knownName = "", when = new Date()) {
  const key = { userId: acc.userId, accountId: acc.accountId, participantId };
  const have = await SocialConversation.findOne(key);
  if (have) return have;
  const p = await profile(acc, participantId);
  try {
    return await SocialConversation.create({
      ...key,
      platform: acc.platform,
      participantName: p.username || p.pic ? p.name : knownName || p.name,
      participantUsername: p.username,
      participantPic: p.pic,
      lastMessageAt: when,
    });
  } catch (e: any) {
    if (e?.code === 11000) return SocialConversation.findOne(key); // made at the same moment
    throw e;
  }
}

/** A message somebody sent us that was not seen before: workflows and the AI may answer it. */
export type NewMessage = { acc: any; conv: any; text: string; payload: string; messageId: unknown; attachments: { type: string; url: string }[] };

/**
 * One `messaging` event from a page or instagram webhook entry. Returns the new incoming messages.
 * `ownAccountId` is the Page id or IG account id the entry belongs to.
 */
export async function handleMessagingEvent(platform: "facebook" | "instagram", ownAccountId: string, ev: any): Promise<NewMessage[]> {
  // A tap on a button of a card comes as a postback: saved like a typed answer
  const msg = ev.message || (ev.postback ? { mid: ev.postback.mid, text: ev.postback.title || "" } : null);
  const fresh: NewMessage[] = [];
  if (!msg || msg.is_deleted) return fresh;
  const payload = String(ev.postback?.payload || msg.quick_reply?.payload || "");
  const echo = !!msg.is_echo || ev.sender?.id === ownAccountId;
  const participantId = echo ? ev.recipient?.id : ev.sender?.id;
  if (!participantId) return fresh;

  const text = msg.text || "";
  const attachments = (msg.attachments || []).map((a: any) => ({ type: a.type, url: a.payload?.url || "" }));
  const when = new Date(ev.timestamp || Date.now());

  const accounts = await MetaSocialAccount.find({ platform, accountId: ownAccountId, enabled: true });
  for (const acc of accounts) {
    // Already stored (Meta retries, or this was our own reply echoed back)
    if (msg.mid && (await SocialMessage.exists({ mid: msg.mid }))) continue;

    const conv: any = await conversationWith(acc, participantId, "", when);
    if (!conv) continue;
    let stored: any;
    try {
      stored = await SocialMessage.create({
        userId: acc.userId,
        conversationId: String(conv._id),
        platform,
        accountId: ownAccountId,
        participantId,
        direction: echo ? "out" : "in",
        text,
        attachments,
        mid: msg.mid || null,
        status: echo ? "sent" : "received",
        sentByName: echo ? "Sent from Meta" : "",
        timestamp: when,
      });
    } catch (e: any) {
      if (e?.code === 11000) continue; // duplicate mid
      throw e;
    }
    const set: any = { lastMessage: previewOf(text, attachments), lastDirection: echo ? "out" : "in", lastMessageAt: when };
    const upd: any = { $set: set };
    if (!echo) {
      set.lastInboundAt = when;
      set.status = "open";
      upd.$inc = { unread: 1 };
    }
    await SocialConversation.updateOne({ _id: conv._id }, upd);
    if (!echo) {
      conv.lastInboundAt = when;
      fresh.push({ acc, conv, text, payload, messageId: stored._id, attachments });
    }
  }
  return fresh;
}

export function replyWindow(lastInboundAt?: Date | null) {
  if (!lastInboundAt) return { canSend: false, mode: "closed" as const, msLeft: 0 };
  const age = Date.now() - new Date(lastInboundAt).getTime();
  if (age < STANDARD_WINDOW_MS) return { canSend: true, mode: "standard" as const, msLeft: STANDARD_WINDOW_MS - age };
  if (age < HUMAN_AGENT_WINDOW_MS) return { canSend: true, mode: "human_agent" as const, msLeft: HUMAN_AGENT_WINDOW_MS - age };
  return { canSend: false, mode: "closed" as const, msLeft: 0 };
}

export async function sendReply(conversationId: string, ownerId: string, text: string, actor: { id: string; name: string }, imageUrl?: string, opts: { keepUnread?: boolean } = {}) {
  const conv = await SocialConversation.findOne({ _id: conversationId, userId: ownerId });
  if (!conv) throw new MetaError("Conversation not found", 404);
  const acc = await MetaSocialAccount.findOne({ userId: ownerId, accountId: conv.accountId, platform: conv.platform });
  if (!acc) throw new MetaError("This account is no longer connected.", 404);

  const win = replyWindow(conv.lastInboundAt);
  if (!win.canSend)
    throw new MetaError(
      "Meta only lets businesses reply within 7 days of the customer's last message. Wait for them to message again.",
      400
    );

  const message: any = imageUrl ? { attachment: { type: "image", payload: { url: imageUrl, is_reusable: false } } } : { text };
  const body: any = { recipient: { id: conv.participantId }, message };
  if (win.mode === "standard") body.messaging_type = "RESPONSE";
  else {
    body.messaging_type = "MESSAGE_TAG";
    body.tag = "HUMAN_AGENT";
  }

  const token = accountToken(acc);
  let mid: string | null = null;
  let error: string | null = null;
  try {
    const r = await graph(`/${acc.pageId}/messages`, { token, method: "POST", body });
    mid = r.message_id || null;
  } catch (e: any) {
    error = e?.message || "Send failed";
  }

  const m = await SocialMessage.create({
    userId: ownerId,
    conversationId: String(conv._id),
    platform: conv.platform,
    accountId: conv.accountId,
    participantId: conv.participantId,
    direction: "out",
    text: text || "",
    attachments: imageUrl ? [{ type: "image", url: imageUrl }] : [],
    mid,
    status: error ? "failed" : "sent",
    error,
    sentBy: actor.id,
    sentByName: actor.name,
    timestamp: new Date(),
  });
  if (!error) {
    await SocialConversation.updateOne(
      { _id: conv._id },
      { $set: { lastMessage: previewOf(text, imageUrl ? [{ type: "image" }] : []), lastDirection: "out", lastMessageAt: new Date(), ...(opts.keepUnread ? {} : { unread: 0 }) } }
    );
  }
  if (error) throw Object.assign(new MetaError(error), { saved: m });
  return m;
}
