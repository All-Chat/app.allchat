/* eslint-disable @typescript-eslint/no-explicit-any */
/** Sends one WhatsApp message that is not a template, saves it for Live Chat and charges it like every normal message. */
import Message from "@/models/Message";
import { graphFetch } from "@/lib/commerce";
import { chargeNormalMessage } from "@/lib/normal-messages";

export type From = { userId: string; phoneNumberId: string; token: string };

export async function sendChat(from: From, phone: string, o: { payload: Record<string, unknown>; text: string; charge: string; source: string; interactive?: boolean; sentBy?: string }): Promise<string> {
  const data = await graphFetch(`${from.phoneNumberId}/messages`, from.token, { method: "POST", body: { messaging_product: "whatsapp", recipient_type: "individual", to: phone, ...o.payload } });
  const wamid = String(data?.messages?.[0]?.id || "");
  await Message.create({
    userId: from.userId, phone, text: o.text, direction: "out", messageType: o.interactive ? "interactive" : "text", whatsappMessageId: wamid || null,
    status: "sent", whatsappPhoneNumberId: from.phoneNumberId, source: o.source, ...(o.sentBy ? { sentBy: o.sentBy } : {}),
  }).catch((e: any) => console.error("[chat send] not saved:", e?.message));
  await chargeNormalMessage(from.userId, phone, o.charge, { from: o.source });
  return wamid;
}

export const sendChatText = (from: From, phone: string, text: string, charge: string, source: string) =>
  sendChat(from, phone, { payload: { type: "text", text: { body: text.slice(0, 4096), preview_url: false } }, text, charge, source });
