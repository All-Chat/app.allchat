/* eslint-disable @typescript-eslint/no-explicit-any */
/** Away message: one automatic answer when the business is closed and nothing else answered. */
import ChatSetting from "@/models/ChatSetting";
import { keyOfOwner } from "@/lib/account-key";
import { sendChatText } from "@/lib/chat-send";
import { checkLimit, incrementUsage } from "@/lib/limits";
import { chatOptions } from "@/lib/stop-words";
import { businessHours } from "@/lib/workflow-logic";
import type { NumberOwner } from "@/lib/number-owners";

/** The same customer gets it again only after this time */
const AGAIN = 8 * 3600_000;

export const isClosed = (o: any) => (!!o.awayUntil && +new Date(o.awayUntil) > Date.now()) || businessHours({ timezone: o.awayZone, days: o.awayDays }) === "closed";

/** Returns true when it was sent. */
export async function sendAway(from: unknown, owners: NumberOwner[]): Promise<boolean> {
  const phone = String(from || "").replace(/\D/g, "");
  for (const o of owners) {
    const opt = await chatOptions(keyOfOwner(o));
    if (!opt.awayOn || !opt.awayText.trim() || !isClosed(opt)) continue;
    const userId = String(o.userId);
    if (!(await checkLimit(userId, "awayMessages")).allowed) return false;
    // Claimed first: two quick messages get one answer
    const now = new Date(), chat = { phoneNumberId: o.phoneNumberId, phone };
    const mine = await ChatSetting.updateOne({ ...chat, blockedAt: null, $or: [{ awayAt: null }, { awayAt: { $lt: new Date(+now - AGAIN) } }] }, { $set: { awayAt: now } });
    if (!mine.modifiedCount) return false;
    try {
      await sendChatText({ userId, phoneNumberId: o.phoneNumberId, token: o.accessToken }, phone, opt.awayText, "Away Message Charge", "away");
    } catch (e: any) {
      await ChatSetting.updateOne({ ...chat, awayAt: now }, { $set: { awayAt: null } });
      console.error("[away]", e?.message);
      return false;
    }
    await incrementUsage(userId, "awayMessages");
    return true;
  }
  return false;
}
