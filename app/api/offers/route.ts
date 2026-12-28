/* eslint-disable @typescript-eslint/no-explicit-any */
import { rightGuard } from "@/lib/rights";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { fail } from "@/lib/chat-scope";
import { graphFetch, resolveWhatsAppCredentials, signedCommerceMediaUrl, uploadTemplateSampleHandle } from "@/lib/commerce";
import { consentGiven, consentMissing, consentRecord } from "@/lib/consent";
import { incrementUsage, limitGuard } from "@/lib/limits";
import { cleanOffer, type Offer } from "@/lib/offers";
import { isTemplateLanguage } from "@/lib/template-languages";
import CommerceMedia from "@/models/CommerceMedia";
import Template from "@/models/Template";
import User from "@/models/User";

const MEDIA: Record<string, { type: "image" | "video"; most: number }> = { "image/jpeg": { type: "image", most: 5 }, "image/png": { type: "image", most: 5 }, "video/mp4": { type: "video", most: 15 } };

/** Sends a limited-time offer template to Meta. Form: data (JSON: name, language, number, examples + the offer), file (photo or video, optional). */
export async function POST(req: Request) {
  const forbidden = await rightGuard("templates");
  if (forbidden) return forbidden;
  await connectDB();
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return fail("Unauthorized", 401);
  const form = await req.formData();
  if (!consentGiven(form.get("legalConsent"), "template")) return consentMissing("template");
  let b: any;
  try { b = JSON.parse(String(form.get("data") || "")); } catch { return fail("Something was wrong with the form. Please try again."); }

  const offer = cleanOffer(b);
  if (typeof offer === "string") return fail(offer);
  const name = String(b.name || "").toLowerCase().trim().replace(/[^a-z0-9_]+/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "").slice(0, 512);
  if (!name) return fail("Write a name for the template.");
  const language = isTemplateLanguage(b.language) ? String(b.language) : "en";
  const count = new Set(offer.body.match(/\{\{\s*\d+\s*\}\}/g) || []).size;
  const examples = (Array.isArray(b.examples) ? b.examples : []).slice(0, count).map((v: unknown) => String(v ?? "").trim());
  if (examples.length < count || examples.some((v: string) => !v)) return fail("Write an example for every box in the message. Meta needs it to check the template.");
  if (await Template.exists({ userId, name })) return fail(`You already have a template with the name "${name}". Please choose another name.`);
  const blocked = (await limitGuard(userId, "templates")) || (await limitGuard(userId, "offerTemplates"));
  if (blocked) return blocked;

  const user: any = await User.findById(userId).lean();
  const number = String(b.number || "");
  if (number && !user?.whatsappNumbers?.some((n: any) => n.whatsappPhoneNumberId === number)) return fail("Choose one of your own WhatsApp numbers.");
  const { token, wabaId } = resolveWhatsAppCredentials(user, number || undefined);
  if (!token || !wabaId) return fail("Your WhatsApp number is not connected. Please check Settings.");

  let mediaId = "";
  try {
    const components: any[] = [];
    let media: Offer["media"];
    const file = form.get("file");
    if (file instanceof File && file.size) {
      const rule = MEDIA[file.type];
      if (!rule) return fail("Choose a JPG or PNG photo, or an MP4 video.");
      if (file.size > rule.most * 1024 * 1024) return fail(`This file is too big. The most is ${rule.most} MB.`);
      const buffer = Buffer.from(await file.arrayBuffer());
      const saved = await CommerceMedia.create({ userId, fileName: file.name, mimeType: file.type, size: buffer.length, data: buffer });
      mediaId = String(saved._id);
      const link = signedCommerceMediaUrl(mediaId);
      if (!link) throw new Error("The address of this site (APP_URL) is not set, so the photo can't be sent.");
      media = { type: rule.type, link };
      components.push({ type: "HEADER", format: rule.type.toUpperCase(), example: { header_handle: [await uploadTemplateSampleHandle(token, buffer, file.name, file.type)] } });
    }
    components.push(
      { type: "LIMITED_TIME_OFFER", limited_time_offer: { text: offer.text, has_expiration: true } },
      { type: "BODY", text: offer.body, ...(count ? { example: { body_text: [examples] } } : {}) },
      { type: "BUTTONS", buttons: [{ type: "COPY_CODE", example: offer.code }, { type: "URL", text: offer.buttonText, url: offer.url }] },
    );
    const made = await graphFetch(`${wabaId}/message_templates`, token, { method: "POST", body: { name, language, category: "MARKETING", components } });
    const s: any = session.user;
    await Template.create({
      consent: consentRecord(req, "template"), userId, tenantId: s.parentTenantId || s.tenantId || null, createdBy: userId, name, category: "MARKETING", language, components,
      status: String(made.status || "submitted").toLowerCase(), metaTemplateId: made.id, commerce: { kind: "LTO", offer: { ...offer, media } },
    });
    await incrementUsage(userId, "templates");
    await incrementUsage(userId, "offerTemplates");
    return Response.json({ success: true, name });
  } catch (e: any) {
    if (mediaId) await CommerceMedia.deleteOne({ _id: mediaId }).catch(() => {});
    console.error("[offers]", e?.meta || e);
    return fail(e?.message || "Meta did not accept the template. Please try again.", 502);
  }
}
