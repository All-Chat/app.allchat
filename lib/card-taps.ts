/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Which card of a carousel a customer tapped.
 * WhatsApp only sends back the hidden text (payload) of a reply button, so every card gets its own.
 * Link buttons are counted by lib/link-tracking.ts. Relative imports: the campaign worker loads this too.
 */
import CampaignReport from "../models/CampaignReport";

export type CardTap = { card: number; button: string; kind: "reply" | "link"; at: Date };

/** The hidden text of a reply button on card `index` (from 0). A text the user chose stays the same for workflows; over 120 letters there is no room for the card (Meta: 128). */
export const cardPayload = (index: number, own: string | undefined, rest: string) => (!own ? `card_${index}_${rest}` : own.length > 120 ? own : `${own}~card${index + 1}`);

/** Takes the card out of the hidden text again. card = 1 for the first card, 0 when it is not from a carousel. */
export function readCardPayload(payload: unknown): { payload: string; card: number } {
  const text = String(payload ?? "");
  const own = /^([\s\S]+)~card(\d{1,2})$/.exec(text);
  if (own) return { payload: own[1], card: Number(own[2]) };
  const auto = /^card_(\d)_/.exec(text);
  return { payload: text, card: auto ? Number(auto[1]) + 1 : 0 };
}

/** Gives workflows the button text the user chose, and returns the tapped card. Call before anything else reads the message. */
export function takeCard(msg: any): number {
  if (msg?.type !== "button" || !msg.button?.payload) return 0;
  const { payload, card } = readCardPayload(msg.button.payload);
  msg.button.payload = payload;
  return card;
}

export const cardTapUpdate = (tap: CardTap) => ({ $push: { cardTaps: { $each: [tap], $slice: -50 } } });

/** Saves a tapped reply button in the report of exactly the campaign message it belongs to. */
export async function saveCardTap(msg: any, card: number, userIds: any[]) {
  const wamid = msg?.context?.id;
  if (!card || !wamid) return;
  const at = msg.timestamp ? new Date(Number(msg.timestamp) * 1000) : new Date();
  await CampaignReport.updateOne({ sentWamid: String(wamid), userId: { $in: userIds } }, cardTapUpdate({ card, button: String(msg.button?.text || ""), kind: "reply", at }), { strict: false });
}
