import Message from "@/models/Message";
import { chatTarget, fail, getChatScope, phoneForms } from "@/lib/chat-scope";
import { graphFetch } from "@/lib/commerce";

/** { phone, number, messageId, emoji }: the customer sees this reaction. emoji "" takes it away. */
export async function POST(req: Request) {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const body = await req.json().catch(() => ({}));
  const t = chatTarget(scope, body.phone, body.number);
  if ("error" in t) return fail(t.error!, t.status);
  const id = String(body.messageId || ""), emoji = String(body.emoji || "").trim();
  if (emoji && (emoji.length > 16 || !/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(emoji))) return fail("Choose an emoji");
  const mine = { whatsappMessageId: id, phone: { $in: phoneForms(t.phone) }, whatsappPhoneNumberId: t.number.phoneNumberId };
  if (!id || !(await Message.exists(mine))) return fail("This message was not found", 404);
  try {
    await graphFetch(`${t.number.phoneNumberId}/messages`, t.number.token, { method: "POST", body: { messaging_product: "whatsapp", recipient_type: "individual", to: t.phone, type: "reaction", reaction: { message_id: id, emoji } } });
  } catch (e) {
    const why = `${(e as Error)?.message} ${JSON.stringify((e as { meta?: unknown })?.meta || {})}`;
    if (/131047|re-?engage|24 hours/i.test(why)) return fail("The customer last wrote more than 24 hours ago, so WhatsApp does not allow a reaction now.", 409);
    return fail(`WhatsApp did not accept this reaction: ${(e as Error)?.message || "please try again"}`, 502);
  }
  // Straight into the database: a running server with an older message model would drop the emoji without a word
  await Message.collection.updateMany(mine, { $set: { reactionOut: emoji } });
  return Response.json({ success: true });
}
