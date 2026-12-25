import User from "@/models/User";
import { numbersOf } from "@/lib/chat-scope";

/** The access token of a user's WhatsApp number, "" when it is not there any more. */
export async function accessTokenFor(userId: unknown, phoneNumberId: string): Promise<string> {
  const u = await User.findById(userId).select("whatsappPhoneNumberId whatsappAccessToken whatsappNumbers").lean();
  return numbersOf(u).find((n) => n.phoneNumberId === phoneNumberId)?.token || "";
}
