/* eslint-disable @typescript-eslint/no-explicit-any */
/** Tells WhatsApp that we read the customer's newest message (blue ticks), and if wanted that we are typing. */
import Message from "@/models/Message";
import { phoneForms } from "@/lib/chat-scope";
import { graphFetch } from "@/lib/commerce";

export async function markRead(number: { phoneNumberId: string; token: string }, phone: string, typing = false): Promise<void> {
  const m: any = await Message.findOne({ phone: { $in: phoneForms(phone) }, whatsappPhoneNumberId: number.phoneNumberId, direction: "in", whatsappMessageId: { $nin: [null, ""] } }).sort({ createdAt: -1 }).select("whatsappMessageId createdAt").lean();
  if (!m || (typing && Date.now() - +new Date(m.createdAt) > 24 * 3600_000)) return;
  await graphFetch(`${number.phoneNumberId}/messages`, number.token, { method: "POST", body: { messaging_product: "whatsapp", status: "read", message_id: m.whatsappMessageId, ...(typing ? { typing_indicator: { type: "text" } } : {}) } });
}
