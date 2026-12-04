/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { apiError, apiUserId, UNAUTHORIZED } from "@/lib/integrations/api-auth";
import { normalizePhone, sendTemplateForUser, sendTextForUser, upsertContact } from "@/lib/integrations/server";

/**
 * POST /api/v1/messages
 *  Template: { to, template: { name, language?, variables?: string[] }, name?, phoneNumberId? }
 *  Text:     { to, text, phoneNumberId? }  (only within 24h of the customer's last message)
 */
export async function POST(req: NextRequest) {
  const userId = await apiUserId(req);
  if (!userId) return UNAUTHORIZED();
  const body = await req.json().catch(() => null);
  if (!body) return apiError(400, "Send a JSON body");

  const to = normalizePhone(body.to, body.countryCode || "91");
  if (!to) return apiError(422, "to is missing or invalid (include the country code)");

  const template = typeof body.template === "string" ? { name: body.template } : body.template;
  try {
    if (template?.name) {
      await upsertContact(userId, to, body.name);
      const result = await sendTemplateForUser({
        userId,
        to,
        templateName: String(template.name),
        language: template.language,
        variables: Array.isArray(template.variables) ? template.variables.map(String) : undefined,
        contactName: body.name,
        phoneNumberId: body.phoneNumberId,
        source: "api",
      });
      return NextResponse.json({ success: true, messageId: result.wamid, to, template: result.template, charged: result.price });
    }
    if (typeof body.text === "string" && body.text.trim()) {
      const result = await sendTextForUser({ userId, to, text: body.text, phoneNumberId: body.phoneNumberId, source: "api" });
      return NextResponse.json({ success: true, messageId: result.wamid, to });
    }
    return apiError(400, "Send either template.name or text");
  } catch (err: any) {
    const message = err?.message || "Send failed";
    const status = /not found|not approved/i.test(message) ? 404 : /balance/i.test(message) ? 402 : 400;
    return apiError(status, message);
  }
}
