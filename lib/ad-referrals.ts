/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Ad → chat → lead → order.
 * When someone taps a click-to-WhatsApp ad, Meta adds a `referral` block to their first
 * message. We save it once, then credit later leads and orders of that person to the ad.
 */
import AdReferral from "@/models/AdReferral";

const DAY = 24 * 60 * 60 * 1000;
/** A lead or order counts for the ad for this many days after the ad was tapped. */
export const CREDIT_DAYS = 30;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Save the ad a message came from. Safe to call again for the same message; never throws. */
export async function captureAdReferral(msg: any, num: any, name = "") {
  const r = msg?.referral;
  if (!r || typeof r !== "object" || !msg.id || !msg.from) return;
  try {
    await AdReferral.updateOne(
      { messageId: String(msg.id) },
      {
        $setOnInsert: {
          userId: num.userId,
          phoneNumberId: String(num.phoneNumberId),
          phone: String(msg.from).replace(/\D/g, ""),
          name: str(name, 200),
          firstText: str(msg.text?.body, 500),
          sourceType: str(r.source_type, 20) || "ad",
          sourceId: str(r.source_id, 100),
          sourceUrl: /^https?:\/\//i.test(r.source_url || "") ? str(r.source_url, 1000) : "",
          headline: str(r.headline, 500),
          body: str(r.body, 1000),
          ctwaClid: str(r.ctwa_clid, 500),
          clickedAt: msg.timestamp ? new Date(parseInt(msg.timestamp) * 1000) : new Date(),
        },
      },
      { upsert: true },
    );
  } catch (e: any) {
    if (e?.code !== 11000) console.error("[AD REFERRAL] Could not save:", e?.message);
  }
}

export const phoneKey = (p: unknown) => String(p ?? "").replace(/\D/g, "").slice(-10);

export type Click = { id: string; key: string; at: number };
export type Outcome = { phone: unknown; at: number };

/** The last ad tap before each outcome (within CREDIT_DAYS). One outcome is credited to one tap only. */
export function creditClicks<T extends Outcome>(clicks: Click[], outcomes: T[]): Map<string, T[]> {
  const byPhone = new Map<string, Click[]>();
  for (const c of clicks) if (c.key.length >= 8) byPhone.set(c.key, [...(byPhone.get(c.key) || []), c]);
  const out = new Map<string, T[]>();
  for (const o of outcomes) {
    let best: Click | null = null;
    for (const c of byPhone.get(phoneKey(o.phone)) || [])
      if (c.at <= o.at && o.at - c.at <= CREDIT_DAYS * DAY && (!best || c.at > best.at)) best = c;
    if (best) out.set(best.id, [...(out.get(best.id) || []), o]);
  }
  return out;
}
