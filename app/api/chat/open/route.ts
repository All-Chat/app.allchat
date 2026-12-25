import ChatTransfer from "@/models/ChatTransfer";
import { assignChats } from "@/lib/assign";
import Contact from "@/models/Contact";
import Message from "@/models/Message";
import { digits, fail, getChatScope, phoneForms } from "@/lib/chat-scope";

/** Opens any contact in Live Chat: their name and the WhatsApp number they last talked to. */
export async function GET(req: Request) {
  try {
    const scope = await getChatScope();
    if (!scope) return fail("Unauthorized", 401);
    const q = new URL(req.url).searchParams;
    const phone = digits(q.get("phone"));
    if (phone.length < 8 || phone.length > 15) return fail("A valid phone number is required");

    if (scope.only && !scope.only.has(phone)) {
      // A new customer nobody takes care of: it becomes this person's chat
      if ((await ChatTransfer.exists({ tenantId: scope.tenantId, phone })) || (await Message.exists({ phone: { $in: phoneForms(phone) }, userId: { $in: scope.userIds } }))) return fail("This chat belongs to another person of your team.", 403);
      await assignChats(scope.tenantId, [phone], scope.userId, scope.userId);
    }
    const ids = scope.numbers.map((n) => n.phoneNumberId);
    const wanted = q.get("number") || "";
    const base = { phone: { $in: phoneForms(phone) }, whatsappPhoneNumberId: { $in: ids } };
    const pick = (extra: object) =>
      Message.findOne({ ...base, ...extra }).sort({ createdAt: -1 }).select("whatsappPhoneNumberId").lean<{ whatsappPhoneNumberId?: string }>();

    const [contact, inbound] = await Promise.all([
      Contact.findOne({ userId: { $in: scope.userIds }, phone: { $in: phoneForms(phone) }, name: { $nin: ["", "Unknown", null] } })
        .select("name")
        .lean<{ name?: string }>(),
      ids.includes(wanted) ? null : pick({ direction: "in" }),
    ]);
    const number = ids.includes(wanted) ? wanted : inbound?.whatsappPhoneNumberId || (await pick({}))?.whatsappPhoneNumberId || null;
    return Response.json({ success: true, phone, name: contact?.name || "", number });
  } catch (e) {
    console.error("[chat/open]", e);
    return fail("Could not open this chat", 500);
  }
}
