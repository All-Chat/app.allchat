/* eslint-disable @typescript-eslint/no-explicit-any */
import Message from "@/models/Message";
import { phoneForms } from "@/lib/chat-scope";

/** WhatsApp lets a business write freely for 24 hours after the customer's last message. When that ends, or null. */
export async function chatWindowEnd(phoneNumberId: string, phone: string): Promise<Date | null> {
  const last: any = await Message.findOne({ phone: { $in: phoneForms(phone) }, whatsappPhoneNumberId: phoneNumberId, direction: "in" })
    .sort({ createdAt: -1 })
    .select("createdAt")
    .lean();
  const end = last ? new Date(last.createdAt).getTime() + 24 * 3600_000 : 0;
  return end > Date.now() ? new Date(end) : null;
}
