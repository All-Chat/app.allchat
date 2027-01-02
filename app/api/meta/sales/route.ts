/* eslint-disable @typescript-eslint/no-explicit-any */
import { accountKey } from "@/lib/account-key";
import { chatTarget, getChatScope, type ChatScope } from "@/lib/chat-scope";
import { accountToken, getAccount, metaRoute, MetaError, requireCan, requireOwner, requirePage } from "@/lib/meta-social";
import { adClick, retrySale, startTracking, trackSale, type Source } from "@/lib/sales-tracking";
import MetaSocialAccount from "@/models/MetaSocialAccount";
import SalesEvent from "@/models/SalesEvent";
import SalesTracking, { type SalesChannel } from "@/models/SalesTracking";
import SocialConversation from "@/models/SocialConversation";

export const runtime = "nodejs";

const PAGE = "/social/sales";
const ID = /^[a-f\d]{24}$/i;

async function scopeOf(): Promise<ChatScope> {
  const scope = await getChatScope();
  if (!scope) throw new MetaError("Please sign in again.", 401);
  return scope;
}

/** A WhatsApp number, Page or Instagram account of this account, with its key for Meta. */
async function source(ownerId: string, channel: SalesChannel, sourceId: string): Promise<Source> {
  if (channel === "whatsapp") {
    const n = (await scopeOf()).numbers.find((x) => x.phoneNumberId === sourceId);
    if (!n) throw new MetaError("This WhatsApp number is not in your account.", 404);
    return { channel, sourceId, ownId: n.wabaId, token: n.token };
  }
  const acc = await getAccount(ownerId, sourceId);
  if (acc.platform !== (channel === "instagram" ? "instagram" : "facebook")) throw new MetaError("Choose an account first.");
  return { channel, sourceId, ownId: sourceId, token: accountToken(acc) };
}

/** What can be tracked, and the last 100 sales told to Meta. */
export const GET = metaRoute(async (actor) => {
  requirePage(actor, PAGE);
  const [team, scope, accounts] = await Promise.all([
    accountKey(actor.ownerId),
    scopeOf(),
    MetaSocialAccount.find({ userId: actor.ownerId, enabled: true }).select("accountId platform name username").sort({ platform: 1, name: 1 }).lean(),
  ]);
  const [on, events] = await Promise.all([
    SalesTracking.find({ team, enabled: true }).lean(),
    SalesEvent.find({ team }).sort({ createdAt: -1 }).limit(100).select("-person").lean(),
  ]);
  const sources = [
    ...scope.numbers.map((n) => ({ channel: "whatsapp", id: n.phoneNumberId, name: n.name })),
    ...accounts.map((a) => ({ channel: a.platform === "instagram" ? "instagram" : "messenger", id: a.accountId, name: a.username ? `@${a.username}` : a.name })),
  ];
  return Response.json({ isOwner: actor.isOwner, sources: sources.map((s) => ({ ...s, enabled: on.some((o) => o.channel === s.channel && o.sourceId === s.id) })), events });
});

/** Switch tracking on or off. { channel, id, enabled } */
export const PATCH = metaRoute(async (actor, req: Request) => {
  requirePage(actor, PAGE);
  requireOwner(actor, "change sales tracking");
  const b = await req.json().catch(() => ({}));
  if (!["whatsapp", "messenger", "instagram"].includes(b.channel)) throw new MetaError("Choose an account first.");
  const team = await accountKey(actor.ownerId);
  const sourceId = String(b.id || "");
  if (b.enabled === true) await startTracking(team, await source(actor.ownerId, b.channel, sourceId));
  else await SalesTracking.updateOne({ team, channel: b.channel, sourceId }, { $set: { enabled: false } });
  return Response.json({ success: true });
});

/**
 * Tell Meta about a sale or lead by hand.
 * { conversationId, ... } for Messenger and Instagram, or { phone, number, ... } for WhatsApp, with
 * { event: "Purchase" | "LeadSubmitted", value, currency, key }. Or { retry: id } for one that failed.
 */
export const POST = metaRoute(async (actor, req: Request) => {
  requirePage(actor, PAGE, "/social/inbox");
  await requireCan(actor, "engage");
  const b = await req.json().catch(() => ({}));
  const team = await accountKey(actor.ownerId);

  if (b.retry) {
    if (!ID.test(String(b.retry))) throw new MetaError("That sale was not found.", 404);
    const error = await retrySale(team, String(b.retry), (channel, id) => source(actor.ownerId, channel, id));
    if (error) throw new MetaError(error);
    return Response.json({ success: true });
  }

  const event = b.event === "LeadSubmitted" ? "LeadSubmitted" : "Purchase";
  const value = Number(b.value) || 0;
  const currency = String(b.currency || "INR").toUpperCase();
  if (event === "Purchase" && !(value > 0)) throw new MetaError("Write the amount of the sale.");
  if (value < 0 || value > 1e9) throw new MetaError("Check the amount.");
  if (!/^[A-Z]{3}$/.test(currency)) throw new MetaError("Write the currency with 3 letters, like INR.");
  const at = new Date();

  let from: Source, person: string, name: string;
  if (b.conversationId) {
    const conv: any = ID.test(String(b.conversationId)) ? await SocialConversation.findOne({ _id: b.conversationId, userId: actor.ownerId }).lean() : null;
    if (!conv) throw new MetaError("Conversation not found", 404);
    from = await source(actor.ownerId, conv.platform === "instagram" ? "instagram" : "messenger", conv.accountId);
    person = conv.participantId;
    name = conv.participantName;
  } else {
    const t = chatTarget(await scopeOf(), b.phone, b.number);
    if ("error" in t) throw new MetaError(t.error || "Check the phone number.", t.status);
    from = await source(actor.ownerId, "whatsapp", t.number.phoneNumberId);
    person = await adClick(from.sourceId, t.phone, at);
    if (!person) throw new MetaError("This customer didn't come from an ad in the last 30 days, so Meta can't use this sale.");
    name = t.phone;
  }
  // The form sends the same key when its button is pressed twice
  const key = `manual:${/^[\w-]{8,60}$/.test(String(b.key || "")) ? b.key : crypto.randomUUID()}`;
  const error = await trackSale(team, from, { key, event, person, name, value, currency, label: `Added by ${actor.actorName || "your team"}`, at });
  if (error) throw new MetaError(`Saved, but Meta did not take it: ${error}`);
  return Response.json({ success: true });
});
