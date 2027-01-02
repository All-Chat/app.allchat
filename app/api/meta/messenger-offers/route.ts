import MessengerOffer from "@/models/MessengerOffer";
import { adContext } from "@/app/api/meta/ads/_shared";
import { toMinor } from "@/lib/meta-ads";
import { handOver } from "@/lib/work/hand-over";
import { replyWindow } from "@/lib/meta-inbox";
import { accountToken, countUsage, getAccount, graph, metaRoute, MetaError, requireCan, requireLimit, requirePage, withPermission } from "@/lib/meta-social";
import { askForOffers, messengerChat, OFFERS, subscribers } from "@/lib/messenger-messages";

export const runtime = "nodejs";

const PAGE = "/social/messenger";

async function pageOf(ownerId: string, id: unknown) {
  const acc = await getAccount(ownerId, String(id));
  if (acc.platform !== "facebook") throw new MetaError("Choose a Facebook Page.");
  return acc;
}

/** Offers of a Page. With people=1 also how many people asked for offers. ?accountId=&people=1 */
export const GET = metaRoute(async (actor, req: Request) => {
  requirePage(actor, PAGE);
  const p = new URL(req.url).searchParams;
  const page = await pageOf(actor.ownerId, p.get("accountId"));
  const [offers, people] = await Promise.all([
    MessengerOffer.find({ userId: actor.ownerId, pageId: page.accountId }).sort({ createdAt: -1 }).limit(50).lean(),
    p.get("people") === "1" ? subscribers(page.accountId, accountToken(page)).then((t) => t.length) : null,
  ]);
  return Response.json({ offers, people });
});

/**
 * Sends an offer to everybody who asked for offers.
 * { accountId, adAccountId, title, text, imageUrl, buttonText, url, budget, agree: true } : budget in the ad account's money
 * { conversationId, title } : asks one person, who wrote in the last 24 hours, if they want offers
 */
export const POST = metaRoute(async (actor, req: Request) => {
  const b = await req.json().catch(() => ({}));
  const title = String(b.title || "").trim();

  if (b.conversationId) {
    requirePage(actor, PAGE, "/social/inbox");
    await requireCan(actor, "engage");
    const chat = await messengerChat(actor.ownerId, String(b.conversationId));
    if (replyWindow(chat.conv.lastInboundAt).mode !== "standard") throw new MetaError("You can ask this only within 24 hours after the customer's last message.");
    if (!title || title.length > 65) throw new MetaError("Write what they will get, in at most 65 letters.");
    await requireLimit(actor.ownerId, "socialReplies");
    await askForOffers(chat, title, { id: actor.actorId, name: actor.actorName });
    countUsage(actor.ownerId, "socialReplies");
    return Response.json({ success: true });
  }

  requirePage(actor, PAGE);
  await requireCan(actor, "manageAds"); // it spends money
  const page = await pageOf(actor.ownerId, b.accountId);
  const text = String(b.text || "").trim();
  const buttonText = String(b.buttonText || "").trim();
  const url = String(b.url || "").trim();
  const imageUrl = String(b.imageUrl || "").trim();
  const budget = Number(b.budget);
  if (!title || title.length > 80) throw new MetaError("The title is needed, with at most 80 letters.");
  if (text.length > 80) throw new MetaError("The text can have at most 80 letters.");
  if (!buttonText || buttonText.length > 20) throw new MetaError("The button text is needed, with at most 20 letters.");
  if (!/^https:\/\/\S+\.\S+$/.test(url)) throw new MetaError("The link must start with https://");
  if (imageUrl && !/^https:\/\//.test(imageUrl)) throw new MetaError("The photo address must start with https://");
  if (!(budget > 0)) throw new MetaError("Choose the most you want to spend.");
  if (b.agree !== true) throw new MetaError("Tick the box that you agree to the costs.");

  const { token, account, canManage } = await adContext(actor.ownerId, b.adAccountId);
  if (!canManage) throw new MetaError("Ads permissions were not granted. Reconnect Facebook and allow ads access.", 403);
  const people = (await subscribers(page.accountId, accountToken(page))).length;
  if (!people) throw new MetaError("Nobody asked for offers from this Page yet. Ask people in the Social Inbox first.");
  await requireLimit(actor.ownerId, "messengerOffers", people);

  const campaign = await withPermission(OFFERS, () =>
    graph(`/${account.id}/message_campaign`, { token, method: "POST", body: { name: `AllChat: ${title}`, page_id: page.accountId, lifetime_budget: toMinor(budget, account.currency) } }),
  );
  const offer = await MessengerOffer.create({
    userId: actor.ownerId, createdByName: actor.actorName, pageId: page.accountId, adAccountId: account.id, campaignId: String(campaign.id),
    title, text, imageUrl, buttonText, url, budget, currency: account.currency, total: people,
  });
  await handOver("social", "offer", { offerId: String(offer._id) }, `offer:${offer._id}`);
  return Response.json({ success: true, people });
});

/** Stops an offer that is still being sent. { id } */
export const PATCH = metaRoute(async (actor, req: Request) => {
  requirePage(actor, PAGE);
  await requireCan(actor, "manageAds");
  const { id } = await req.json().catch(() => ({}));
  if (!/^[a-f\d]{24}$/i.test(String(id))) throw new MetaError("That offer was not found.", 404);
  const r = await MessengerOffer.updateOne({ _id: id, userId: actor.ownerId, status: "sending" }, { $set: { status: "stopped", note: `Stopped by ${actor.actorName || "your team"}.` } });
  if (!r.matchedCount) throw new MetaError("This offer is not being sent any more.");
  return Response.json({ success: true });
});
