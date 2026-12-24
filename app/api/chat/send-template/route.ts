/* eslint-disable @typescript-eslint/no-explicit-any */
import Template from "@/models/Template";
import Transaction from "@/models/Transaction";
import User from "@/models/User";
import { sendTemplateForUser } from "@/lib/integrations/server";
import { chatTarget, fail, getChatScope } from "@/lib/chat-scope";
import { sampleHeaderParam } from "@/lib/commerce";
import { singleSendBlocked } from "@/lib/message-limit";
import { isTrackedButtonUrl } from "@/lib/link-tracking";

const parts = (t: any): any[] => (Array.isArray(t?.components) ? t.components : []);
const part = (t: any, type: string) => parts(t).find((c) => String(c.type).toUpperCase() === type);

/** Why a template can't be sent from the chat, or null when it can. */
function blockedReason(t: any): string | null {
  if (t.commerce || parts(t).some((c) => ["CAROUSEL", "LIMITED_TIME_OFFER"].includes(String(c.type).toUpperCase()))) return "Product and card templates can only be sent from a campaign";
  if (String(t.category).toUpperCase() === "AUTHENTICATION") return "OTP templates can't be sent from chat";
  const header = part(t, "HEADER");
  if (["IMAGE", "VIDEO", "DOCUMENT"].includes(String(header?.format).toUpperCase()) && !sampleHeaderParam(t)) return "This template's photo or file is missing";
  if (String(header?.format).toUpperCase() === "LOCATION" || /\{\{/.test(header?.text || "")) return "Templates with a changing header can't be sent from chat";
  if (/\{\{\s*[a-z_]/i.test(part(t, "BODY")?.text || "")) return "Templates with named boxes can't be sent from chat";
  const buttons: any[] = part(t, "BUTTONS")?.buttons || [];
  if (buttons.some((b) => (/\{\{/.test(b.url || "") && !isTrackedButtonUrl(b.url)) || !["QUICK_REPLY", "URL", "PHONE_NUMBER"].includes(String(b.type).toUpperCase())))
    return "Templates with a changing button can't be sent from chat";
  return null;
}

/** Approved templates of the chosen number's account. */
export async function GET(req: Request) {
  try {
    const scope = await getChatScope();
    if (!scope) return fail("Unauthorized", 401);
    const id = new URL(req.url).searchParams.get("number") || "";
    const number = scope.numbers.find((n) => n.phoneNumberId === id);
    if (!number) return fail("This WhatsApp number is not in your account", 403);
    const rows: any[] = await Template.find({ userId: number.ownerId, status: /^approved$/i }).sort({ updatedAt: -1 }).limit(300).lean();
    const templates = rows
      .filter((t) => !blockedReason(t))
      .map((t) => ({
        name: t.name,
        language: t.language,
        category: t.category,
        body: part(t, "BODY")?.text || "",
        header: part(t, "HEADER")?.text || part(t, "HEADER")?.format || "",
        footer: part(t, "FOOTER")?.text || "",
        buttons: (part(t, "BUTTONS")?.buttons || []).map((b: any) => b.text),
      }));
    return Response.json({ success: true, templates, hidden: rows.length - templates.length });
  } catch (e) {
    console.error("[chat/send-template]", e);
    return fail("Could not load templates", 500);
  }
}

/** Start (or restart) a chat with an approved template. Costs the normal template price. */
export async function POST(req: Request) {
  try {
    const scope = await getChatScope();
    if (!scope) return fail("Unauthorized", 401);
    const body = await req.json().catch(() => ({}));
    const t = chatTarget(scope, body.phone, body.number);
    if ("error" in t) return fail(t.error!, t.status);
    const template: any = await Template.findOne({ userId: t.number.ownerId, name: String(body.templateName || ""), language: String(body.language || "") }).lean();
    if (!template) return fail("Template not found", 404);
    const why = blockedReason(template);
    if (why) return fail(why);
    const variables = Array.isArray(body.variables) ? body.variables.map((v: unknown) => String(v ?? "").trim().slice(0, 1000)) : [];
    const needed = new Set((part(template, "BODY")?.text || "").match(/\{\{\s*[^}]+\s*\}\}/g) || []).size;
    if (variables.length < needed || variables.slice(0, needed).some((v: string) => !v)) return fail("Fill in every box of the template first");

    const blocked = await singleSendBlocked(t.number, t.phone);
    if (blocked) return fail(blocked, 409);

    const sent = await sendTemplateForUser({
      userId: t.number.ownerId,
      to: t.phone,
      templateName: template.name,
      language: template.language,
      variables,
      phoneNumberId: t.number.phoneNumberId,
      source: "chat",
      sentBy: scope.personId,
    });

    if (sent.price > 0) {
      const owner: any = await User.findById(t.number.ownerId).select("parentTenantId").lean();
      const payer: any = owner?.parentTenantId ? await User.findOne({ tenantId: owner.parentTenantId }).select("_id").lean() : null;
      await Transaction.create({
        userId: payer?._id || t.number.ownerId,
        type: "campaign",
        amount: sent.price,
        status: "success",
        description: `Live chat template: ${template.name}`,
        metadata: { phone: t.phone, templateName: template.name, wamid: sent.wamid, source: "chat" },
      }).catch((e: any) => console.warn("[chat/send-template] transaction log failed:", e?.message));
    }
    return Response.json({ success: true });
  } catch (e: any) {
    console.error("[chat/send-template]", e?.message);
    return fail(e?.message || "Could not send the template");
  }
}
