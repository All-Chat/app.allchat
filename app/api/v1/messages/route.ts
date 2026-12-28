/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import User from "@/models/User";
import { apiError, apiUserId, logged } from "@/lib/integrations/api-auth";
import { ownNumber } from "@/lib/integrations/api-direct";
import { gateway } from "@/lib/integrations/api-gateway";
import { API_KINDS, normalizePhone, sendAnyForUser, sendTemplateForUser, sendTextForUser, upsertContact } from "@/lib/integrations/server";

/** GET ?phone=: the messages of one chat */
export { gateway as GET };

/**
 * POST /api/v1/messages
 *  Template: { to, template: { name, language?, variables?: string[], components? }, name?, phoneNumberId? }
 *  Text:     { to, text, phoneNumberId? }  (only within 24h of the customer's last message)
 *  Others:   { to, type: "image", image: { link } } and so on, as in Meta's own API
 */
export const POST = logged(async (req: NextRequest) => {
  const userId = await apiUserId(req);
  if (typeof userId !== "string") return userId;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return apiError(400, "Send a JSON body");

  const to = normalizePhone(body.to, body.countryCode || "91");
  if (!to) return apiError(422, "to is missing or invalid (include the country code)");
  if (body.phoneNumberId && !ownNumber(await User.findById(userId).lean(), body.phoneNumberId))
    return apiError(403, "This WhatsApp number is not in your account. See GET /api/v1/numbers.");

  const template = typeof body.template === "string" ? { name: body.template } : body.template;
  // Meta writes { language: { code } } and { text: { body } }; both ways are fine
  const language = typeof template?.language === "object" ? template.language?.code : template?.language;
  const text = typeof body.text === "object" ? body.text?.body : body.text;
  const type = String(body.type || "");
  try {
    if (template?.name) {
      await upsertContact(userId, to, body.name);
      const result = await sendTemplateForUser({
        userId,
        to,
        templateName: String(template.name),
        language,
        variables: Array.isArray(template.variables) ? template.variables.map(String) : undefined,
        components: Array.isArray(template.components) ? template.components : undefined,
        contactName: body.name,
        phoneNumberId: body.phoneNumberId,
        source: "api",
      });
      return NextResponse.json({ success: true, messageId: result.wamid, to, template: result.template, charged: result.price });
    }
    if (API_KINDS.includes(type)) {
      const content = body[type];
      if (!content || typeof content !== "object") return apiError(400, `Send "${type}" with what the message should have`);
      const result = await sendAnyForUser({ userId, to, type, content, phoneNumberId: body.phoneNumberId, replyTo: body.replyTo ? String(body.replyTo) : undefined });
      return NextResponse.json({ success: true, messageId: result.wamid, to });
    }
    if (typeof text === "string" && text.trim()) {
      const result = await sendTextForUser({ userId, to, text, phoneNumberId: body.phoneNumberId, source: "api" });
      return NextResponse.json({ success: true, messageId: result.wamid, to });
    }
    return apiError(400, `Send template.name, text, or type with one of: ${API_KINDS.join(", ")}`);
  } catch (err: any) {
    const message = err?.message || "Send failed";
    const status = /not found|not approved/i.test(message) ? 404 : /balance/i.test(message) ? 402 : 400;
    return apiError(status, message);
  }
});
