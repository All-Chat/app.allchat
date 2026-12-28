/* eslint-disable @typescript-eslint/no-explicit-any */
import Media from "@/models/Media";
import Template from "@/models/Template";
import Transaction from "@/models/Transaction";
import User from "@/models/User";
import { sendTemplateForUser } from "@/lib/integrations/server";
import { chatTarget, fail, getChatScope } from "@/lib/chat-scope";
import { COMMERCE_GRAPH_VERSION, sampleHeaderParam } from "@/lib/commerce";
import { singleSendBlocked } from "@/lib/message-limit";
import { isTrackedButtonUrl } from "@/lib/link-tracking";
import TrackedButton from "@/models/TrackedButton";

const parts = (t: any): any[] => (Array.isArray(t?.components) ? t.components : []);
const part = (t: any, type: string) => parts(t).find((c) => String(c.type).toUpperCase() === type);

/** Templates whose offer code we know: WhatsApp wants it again with every message */
const knownCodes = (userId: unknown): Promise<string[]> => TrackedButton.distinct("templateName", { userId, kind: "code", active: true });

/** Why a template can't be sent from the chat, or null when it can. */
function blockedReason(t: any, codes: string[]): string | null {
  if (t.commerce || parts(t).some((c) => ["CAROUSEL", "LIMITED_TIME_OFFER"].includes(String(c.type).toUpperCase()))) return "Product and card templates can only be sent from a campaign";
  if (String(t.category).toUpperCase() === "AUTHENTICATION") return "OTP templates can't be sent from chat";
  const header = part(t, "HEADER");
  if (String(header?.format).toUpperCase() === "LOCATION" || /\{\{/.test(header?.text || "")) return "Templates with a changing header can't be sent from chat";
  if (/\{\{\s*[a-z_]/i.test(part(t, "BODY")?.text || "")) return "Templates with named boxes can't be sent from chat";
  const buttons: any[] = part(t, "BUTTONS")?.buttons || [];
  if (buttons.some((b) => (/\{\{/.test(b.url || "") && !isTrackedButtonUrl(b.url)) || !["QUICK_REPLY", "URL", "PHONE_NUMBER", "VOICE_CALL", "REQUEST_CONTACT_INFO", ...(codes.includes(t.name) ? ["COPY_CODE"] : [])].includes(String(b.type).toUpperCase())))
    return "Templates with a changing button can't be sent from chat";
  return null;
}

const MEDIA: Record<string, { most: number; types: RegExp; say: string }> = {
  image: { most: 5, types: /^image\/(jpeg|png)$/, say: "a JPG or PNG photo up to 5 MB" },
  video: { most: 16, types: /^video\/(mp4|3gpp)$/, say: "an MP4 video up to 16 MB" },
  document: { most: 50, types: /^application\/(pdf|msword|vnd\.)|^text\/plain$/, say: "a PDF, Word, Excel or PowerPoint file up to 50 MB" },
};
const mediaOf = (t: any) => { const f = String(part(t, "HEADER")?.format || "").toLowerCase(); return MEDIA[f] ? f : ""; };
/** The link to the saved photo while it still works; Meta writes its end into the link. */
function savedLink(t: any): string {
  const p: any = sampleHeaderParam(t)?.parameters[0];
  const link = String(p?.[p.type]?.link || ""), end = /[?&]oe=([0-9a-f]+)/i.exec(link);
  return end && parseInt(end[1], 16) * 1000 < Date.now() ? "" : link;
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
    const codes = await knownCodes(number.ownerId);
    const templates = rows
      .filter((t) => !blockedReason(t, codes))
      .map((t) => ({
        name: t.name,
        language: t.language,
        category: t.category,
        body: part(t, "BODY")?.text || "",
        media: mediaOf(t),
        /** It has a photo or file of its own, so a new one is not needed */
        saved: !!sampleHeaderParam(t),
        savedUrl: savedLink(t),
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
    // With a photo, video or file it comes as a form
    const form = String(req.headers.get("content-type")).includes("multipart/") ? await req.formData() : null;
    const body: any = form ? JSON.parse(String(form.get("data") || "{}")) : await req.json().catch(() => ({}));
    const file = form?.get("file") as File | null | undefined;
    const t = chatTarget(scope, body.phone, body.number);
    if ("error" in t) return fail(t.error!, t.status);
    const template: any = await Template.findOne({ userId: t.number.ownerId, name: String(body.templateName || ""), language: String(body.language || "") }).lean();
    if (!template) return fail("Template not found", 404);
    const why = blockedReason(template, await knownCodes(t.number.ownerId));
    if (why) return fail(why);
    const variables = Array.isArray(body.variables) ? body.variables.map((v: unknown) => String(v ?? "").trim().slice(0, 1000)) : [];
    const needed = new Set((part(template, "BODY")?.text || "").match(/\{\{\s*[^}]+\s*\}\}/g) || []).size;
    if (variables.length < needed || variables.slice(0, needed).some((v: string) => !v)) return fail("Fill in every box of the template first");

    const blocked = await singleSendBlocked(t.number, t.phone);
    if (blocked) return fail(blocked, 409);

    const kind = mediaOf(template);
    let headerMedia: { id: string; type: "image" | "video" | "document"; filename: string } | undefined;
    if (kind && file?.size) {
      const rule = MEDIA[kind];
      if (!rule.types.test(file.type) || file.size > rule.most * 1024 * 1024) return fail(`This template needs ${rule.say}.`);
      const up = new FormData();
      up.append("messaging_product", "whatsapp");
      up.append("type", file.type);
      up.append("file", file, file.name || kind);
      const r = await fetch(`https://graph.facebook.com/${COMMERCE_GRAPH_VERSION}/${t.number.phoneNumberId}/media`, { method: "POST", headers: { Authorization: `Bearer ${t.number.token}` }, body: up });
      const d: any = await r.json().catch(() => ({}));
      if (!d.id) return fail(d.error?.message || "WhatsApp did not take this file. Please try another one.", 502);
      headerMedia = { id: String(d.id), type: kind as "image", filename: file.name || "document.pdf" };
      await Media.create({ userId: t.number.ownerId, mediaId: headerMedia.id, type: kind, filename: headerMedia.filename }).catch(() => {});
    } else if (kind && !(body.useSaved === true && sampleHeaderParam(template))) return fail(`Please choose ${MEDIA[kind].say}.`);

    const sent = await sendTemplateForUser({
      userId: t.number.ownerId,
      to: t.phone,
      templateName: template.name,
      language: template.language,
      variables,
      phoneNumberId: t.number.phoneNumberId,
      source: "chat",
      headerMedia,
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
