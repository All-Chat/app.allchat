/* eslint-disable @typescript-eslint/no-explicit-any */
/** Loyalty points: given for paid orders and payment links or by hand, used by the team when the customer buys. */
import { LoyaltyEntry, LoyaltyMember, LoyaltySettings } from "@/models/Loyalty";
import { accountKey, keyOfOwner } from "@/lib/account-key";
import { chatWindowEnd } from "@/lib/chat-window";
import { sendChatText, type From } from "@/lib/chat-send";
import { checkLimit, incrementUsage } from "@/lib/limits";
import { workflowFor } from "@/lib/stop-words";
import { pointsFor } from "@/lib/loyalty-math";
import { wordOf } from "@/lib/word";
import type { NumberOwner } from "@/lib/number-owners";

export async function loyaltySettings(key: string): Promise<any> {
  return (await LoyaltySettings.findOne({ key }).lean()) || new LoyaltySettings({ key }).toObject();
}

type Change = { key: string; ownerId: string; phone: string; name?: string; points: number; note: string; byName?: string; ref?: string };

/** Gives points once for each ref. Returns the new balance, or null when it was given before. */
export async function givePoints(c: Change): Promise<number | null> {
  if (!(await LoyaltyMember.exists({ key: c.key, phone: c.phone }))) {
    const limit = await checkLimit(c.ownerId, "loyaltyMembers");
    if (!limit.allowed) throw new Error(limit.message);
    const made = await LoyaltyMember.updateOne({ key: c.key, phone: c.phone }, { $setOnInsert: { name: c.name || "" } }, { upsert: true });
    if (made.upsertedCount) await incrementUsage(c.ownerId, "loyaltyMembers");
  }
  try {
    await LoyaltyEntry.create({ key: c.key, phone: c.phone, points: c.points, note: c.note, byName: c.byName || "", ...(c.ref ? { ref: c.ref } : {}) });
  } catch (e: any) {
    if (e?.code === 11000) return null;
    throw e;
  }
  const m: any = await LoyaltyMember.findOneAndUpdate({ key: c.key, phone: c.phone }, { $inc: { points: c.points, earned: c.points }, ...(c.name ? { $set: { name: c.name } } : {}) }, { returnDocument: "after" }).lean();
  return m.points;
}

/** Uses points. Never goes below 0, also when two people click at the same moment. */
export async function usePoints(c: Change): Promise<number> {
  const m: any = await LoyaltyMember.findOneAndUpdate({ key: c.key, phone: c.phone, points: { $gte: c.points } }, { $inc: { points: -c.points, used: c.points } }, { returnDocument: "after" }).lean();
  if (!m) throw new Error("This customer does not have so many points.");
  await LoyaltyEntry.create({ key: c.key, phone: c.phone, points: -c.points, note: c.note, byName: c.byName || "" });
  return m.points;
}

/** After something was paid. A problem here must never stop the payment, so it only writes to the log. */
export async function pointsForPayment(o: { from: From; phone: string; name?: string; amount: number; kind: "order" | "payment"; id: unknown; label: string }) {
  try {
    const key = await accountKey(o.from.userId);
    const s = await loyaltySettings(key);
    if (!s.on || !(o.kind === "order" ? s.fromOrders : s.fromPayments)) return;
    const points = pointsFor(o.amount, s.rupeesPerPoint);
    const phone = o.phone.replace(/\D/g, "");
    if (!points || !phone) return;
    const balance = await givePoints({ key, ownerId: o.from.userId, phone, name: o.name, points, note: o.label, ref: `${o.kind}:${o.id}` });
    if (balance === null || !s.notify || !o.from.token || !(await chatWindowEnd(o.from.phoneNumberId, phone))) return;
    await sendChatText(o.from, phone, `🎁 You got *${points} point${points === 1 ? "" : "s"}*. You have ${balance} now.`, "Loyalty Message Charge", "loyalty");
  } catch (e: any) {
    console.error("[loyalty]", e?.message);
  }
}

/** The order was cancelled: takes its points back, as far as the customer still has them. */
export async function takeBackForOrder(orderId: unknown, label: string) {
  try {
    const given: any = await LoyaltyEntry.findOne({ ref: `order:${orderId}` }).lean();
    if (!given) return;
    const m: any = await LoyaltyMember.findOne({ key: given.key, phone: given.phone }).select("points").lean();
    const back = Math.min(given.points, m?.points || 0);
    if (!back) return;
    await LoyaltyEntry.create({ key: given.key, phone: given.phone, points: -back, note: label, ref: `order-back:${orderId}` });
    await LoyaltyMember.updateOne({ key: given.key, phone: given.phone }, { $inc: { points: -back, earned: -back } });
  } catch (e: any) {
    if (e?.code !== 11000) console.error("[loyalty] take back:", e?.message);
  }
}

/** The customer writes "points": tells them how many they have. */
export async function handlePointsWord(phone: string, text: string, owners: NumberOwner[]): Promise<boolean> {
  const word = wordOf(text);
  if (!word || word.length > 40) return false;
  for (const o of owners) {
    const key = keyOfOwner(o);
    const s = await loyaltySettings(key);
    if (!s.on || wordOf(s.word) !== word) continue;
    if (await workflowFor(word, owners, o.phoneNumberId)) return false;
    const m: any = await LoyaltyMember.findOne({ key, phone: phone.replace(/\D/g, "") }).select("points").lean();
    const n = m?.points || 0;
    const worth = Math.floor(n * s.pointValue * 100) / 100;
    await sendChatText({ userId: String(o.userId), phoneNumberId: o.phoneNumberId, token: o.accessToken }, phone, n ? `🎁 You have *${n} point${n === 1 ? "" : "s"}*, worth ₹${worth.toLocaleString("en-IN")}.` : "You have no points yet. You collect points when you buy from us.", "Loyalty Message Charge", "loyalty").catch((e) => console.error("[loyalty] answer:", e?.message));
    return true;
  }
  return false;
}
