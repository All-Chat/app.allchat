import Form from "@/models/Form";
import { chatTarget, fail, getChatScope } from "@/lib/chat-scope";
import { chatWindowEnd } from "@/lib/chat-window";
import { sendWhatsAppForm } from "@/lib/whatsapp-forms";

/** The forms of the team that can be sent in the chat. */
export async function GET() {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const forms = await Form.find({ userId: { $in: scope.userIds.map(String) } }).sort({ createdAt: -1 }).limit(200).select("name fields.label").lean();
  return Response.json({ success: true, forms: forms.map((f) => ({ _id: f._id, name: f.name, questions: f.fields.length })) });
}

/** { phone, number, formId } sends the form as a WhatsApp form. */
export async function POST(req: Request) {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const b = await req.json().catch(() => ({}));
  const t = chatTarget(scope, b.phone, b.number);
  if ("error" in t) return fail(t.error!, t.status);
  const form = /^[a-f\d]{24}$/i.test(String(b.formId)) ? await Form.findOne({ _id: b.formId, userId: { $in: scope.userIds.map(String) } }).lean() : null;
  if (!form) return fail("Choose a form.");
  if (!(await chatWindowEnd(t.number.phoneNumberId, t.phone))) return fail("The customer has not written in the last 24 hours, so WhatsApp won't allow a form now.");
  // The answer comes back to the account that owns the number
  if (String(form.userId) !== t.number.ownerId) return fail("This form belongs to another person of your team. Make it in the account that owns this WhatsApp number.");
  try {
    await sendWhatsAppForm(form, { userId: t.number.ownerId, phoneNumberId: t.number.phoneNumberId, token: t.number.token, wabaId: t.number.wabaId }, t.phone, { limitUser: scope.userId, sentBy: scope.personId });
    return Response.json({ success: true });
  } catch (e) {
    console.error("[chat/form]", e);
    return fail(e instanceof Error ? e.message : "The form could not be sent. Please try again.", 502);
  }
}
