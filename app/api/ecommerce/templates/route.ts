/* eslint-disable @typescript-eslint/no-explicit-any */
/* ============================================================================
   COMMERCE TEMPLATES
   GET  -> list commerce templates (with live Meta status)
   POST -> build + submit a commerce template to Meta, save it with its
           product/card setup so it can be sent from Send Message / Campaigns.

   POST body: multipart/form-data
     payload : JSON (see CreatePayload)
     card_<i>: optional file for a media carousel card header
   ============================================================================ */

import { rightGuard } from "@/lib/rights";
import { NextRequest, NextResponse } from "next/server";
import { consentGiven, consentMissing, consentRecord } from "@/lib/consent";
import { logActivity } from "@/lib/activity";
import { getServerSession } from "next-auth";

import { connectDB } from "@/lib/mongodb";
import { authOptions } from "@/lib/auth";
import { checkLimit, decrementUsage, incrementUsage } from "@/lib/limits";
import { EDITABLE_STATUSES } from "@/lib/meta-templates";
import { activateTrackedButtons, discardTrackedButtons, prepareTrackedButtons } from "@/lib/link-tracking";

import User from "@/models/User";
import Template from "@/models/Template";
import Catalogue from "@/models/Catalogue";
import Product from "@/models/Product";
import CommerceMedia from "@/models/CommerceMedia";

import {
  COMMERCE_KINDS,
  CommerceCard,
  CommerceConfig,
  CommerceKind,
  graphFetch,
  productImageBuffer,
  resolveWhatsAppCredentials,
  signedCommerceMediaUrl,
  uploadTemplateSampleHandle,
} from "@/lib/commerce";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const IMAGE_TYPES = ["image/jpeg", "image/png"];
const VIDEO_TYPES = ["video/mp4"];
const MAX_IMAGE = 5 * 1024 * 1024;
const MAX_VIDEO = 15 * 1024 * 1024;

interface CardInput extends CommerceCard {
  /** Where the header sample comes from: product image, uploaded file or URL. */
  mediaSource?: "product" | "upload" | "url";
}

interface CreatePayload {
  /** Edit mode: our database id of the commerce template being changed. */
  editId?: string;
  name: string;
  language?: string;
  kind: CommerceKind;
  catalogueId?: string;
  bodyText: string;
  bodyExamples?: string[];
  headerText?: string;
  footerText?: string;
  buttonText?: string;
  cardHeaderFormat?: "IMAGE" | "VIDEO";
  cards?: CardInput[];
  /** Carousels: count who opens the links, per card. */
  trackCards?: boolean;
  thumbnailProductId?: string;
  sections?: { title: string; productIds: string[] }[];
}

function bad(message: string, status = 400, extra: Record<string, any> = {}) {
  return NextResponse.json({ success: false, message, ...extra }, { status });
}

function varCount(text?: string): number {
  const matches = String(text || "").match(/\{\{(\d+)\}\}/g) || [];
  const nums = matches.map((m) => Number(m.replace(/[{}]/g, "")));
  return nums.length ? Math.max(...nums) : 0;
}

function withExample(type: string, text: string, examples?: string[]) {
  const component: any = { type, text };
  const count = varCount(text);
  if (count > 0) {
    const values = (examples || []).slice(0, count).map((v) => String(v || "").trim());
    if (values.length < count || values.some((v) => !v)) {
      throw new Error(`Add a sample value for every variable in: "${text.slice(0, 40)}…"`);
    }
    component.example = { body_text: [values] };
  }
  return component;
}

async function getContext() {
  const session = await getServerSession(authOptions);
  const userId = (session?.user as any)?.id?.toString();
  if (!userId) return null;
  const user: any = await User.findById(userId).lean();
  if (!user) return null;
  const tenantId =
    (session?.user as any)?.parentTenantId ||
    (session?.user as any)?.tenantId ||
    null;
  return { userId, user, tenantId };
}

/* ------------------------------------------------------------------ GET */

export async function GET() {
  try {
    await connectDB();
    const ctx = await getContext();
    if (!ctx) return bad("Unauthorized", 401);

    const templates: any[] = await Template.find({
      userId: ctx.userId,
      commerce: { $ne: null },
      "commerce.kind": { $in: COMMERCE_KINDS },
    })
      .sort({ createdAt: -1 })
      .lean();

    // Refresh status from Meta (best effort).
    const { token, wabaId } = resolveWhatsAppCredentials(ctx.user);
    const statusByName = new Map<string, { status: string; reason?: string }>();

    if (token && wabaId && templates.length) {
      try {
        const data = await graphFetch(`${wabaId}/message_templates`, token, {
          query: { fields: "name,status,rejected_reason", limit: "200" },
        });
        for (const t of data?.data || []) {
          statusByName.set(t.name, { status: t.status, reason: t.rejected_reason });
        }
      } catch (error) {
        console.warn("Commerce template status refresh failed:", (error as Error).message);
      }
    }

    const updates: Promise<any>[] = [];
    const result = templates.map((t) => {
      const live = statusByName.get(t.name);
      const status = live?.status ? live.status.toLowerCase() : t.status;
      if (live?.status && status !== t.status) {
        updates.push(Template.updateOne({ _id: t._id }, { $set: { status } }));
      }
      return {
        _id: String(t._id),
        name: t.name,
        language: t.language,
        category: t.category,
        status,
        rejectedReason: live?.reason && live.reason !== "NONE" ? live.reason : null,
        commerce: t.commerce,
        components: t.components,
        metaTemplateId: t.metaTemplateId,
        createdAt: t.createdAt,
      };
    });
    await Promise.allSettled(updates);

    return NextResponse.json({ success: true, templates: result });
  } catch (error: any) {
    console.error("GET commerce templates error:", error);
    return bad(error?.message || "Could not load commerce templates.", 500);
  }
}

/* ----------------------------------------------------------------- POST */

export async function POST(request: NextRequest) {
  const forbidden = await rightGuard("templates");
  if (forbidden) return forbidden;
  try {
    await connectDB();
    const ctx = await getContext();
    if (!ctx) return bad("Unauthorized", 401);

    const { token, wabaId, phoneNumberId } = resolveWhatsAppCredentials(ctx.user);
    if (!token || !wabaId) {
      return bad("WhatsApp credentials not configured. Please update Settings.");
    }
    if (phoneNumberId && wabaId === phoneNumberId) {
      return bad("WABA ID and Phone Number ID must be different. Check Settings.");
    }

    const form = await request.formData();
    // Template content must be confirmed as lawful and policy-compliant
    if (!consentGiven(form.get("legalConsent"), "template")) return consentMissing("template");
    let payload: CreatePayload;
    try {
      payload = JSON.parse(String(form.get("payload") || ""));
    } catch {
      return bad("Invalid template payload.");
    }

    /* ---------- Edit mode: the saved commerce template being changed ---------- */
    let original: any = null;
    let originalMeta: any = null;
    if (payload.editId) {
      original = await Template.findOne({
        _id: payload.editId,
        userId: ctx.userId,
        commerce: { $ne: null },
      }).lean();
      if (!original) return bad("Template not found.", 404);
      // Confirm it still exists in this WhatsApp Business Account, and get its live status.
      const live = await graphFetch(`${wabaId}/message_templates`, token, {
        query: { name: original.name, fields: "id,name,status,language", limit: "100" },
      });
      originalMeta = (live?.data || []).find(
        (t: any) => String(t.id) === String(original.metaTemplateId)
      );
      if (!originalMeta) {
        return bad("This template no longer exists on Meta. Create it again as a new template.", 404);
      }
    }

    const editName = String(payload.name || "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_]/g, "_")
      .replace(/__+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 512);
    // Same name and language: Meta updates the template in place. Otherwise it's a
    // new template and the old one is deleted (Meta can't rename or change language).
    const editInPlace =
      !!original &&
      editName === original.name &&
      String(payload.language || "en").trim() === original.language;
    if (editInPlace) {
      const st = String(originalMeta.status || "").toUpperCase();
      if (!EDITABLE_STATUSES.includes(st)) {
        return bad(
          `Meta only allows editing approved, rejected or paused templates. This one is ${st || "in review"}. Change the name to save it as a new template instead.`
        );
      }
    }

    if (!editInPlace) {
      const limit = await checkLimit(ctx.userId, "templates");
      if (!limit.allowed) {
        return bad(
          `Template limit reached (${limit.currentUsage}/${limit.limit} per ${limit.period}).`,
          429,
          { limitExceeded: true }
        );
      }
    }

    const kind = payload.kind;
    if (!COMMERCE_KINDS.includes(kind)) return bad("Choose a template type.");

    const name = String(payload.name || "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_]/g, "_")
      .replace(/__+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 512);
    if (!name) return bad("Template name is required.");

    const language = String(payload.language || "en").trim();
    const bodyText = String(payload.bodyText || "").trim();
    if (!bodyText) return bad("Message body is required.");

    const existing: any = await Template.findOne({ userId: ctx.userId, name }).lean();
    if (existing && !(original && String(existing._id) === String(original._id))) {
      return bad(`A template named "${name}" already exists.`);
    }

    /* ---------- Catalogue + products ---------- */
    let catalogue: any = null;
    if (payload.catalogueId) {
      catalogue = await Catalogue.findOne({
        _id: payload.catalogueId,
        userId: ctx.userId,
      }).lean();
      if (!catalogue) return bad("Catalogue not found.");
    }

    const needsCatalog = kind !== "MEDIA_CAROUSEL";
    if (needsCatalog && !catalogue?.metaCatalogId) {
      return bad(
        "Pick a catalogue that has been synced to Meta (Catalogues → Sync to Meta)."
      );
    }

    const catalogueProductIds = new Set<string>(
      (catalogue?.productIds || []).map((id: any) => String(id))
    );

    const ensureInCatalogue = (productId?: string) => {
      if (!productId) return;
      if (catalogue && !catalogueProductIds.has(String(productId))) {
        throw new Error("Every product must belong to the selected catalogue.");
      }
    };

    const config: CommerceConfig = {
      kind,
      catalogueId: catalogue ? String(catalogue._id) : undefined,
      metaCatalogId: catalogue?.metaCatalogId || undefined,
    };

    const components: any[] = [];

    /* ---------- MEDIA CAROUSEL ---------- */
    if (kind === "MEDIA_CAROUSEL") {
      const cards = payload.cards || [];
      if (cards.length < 2 || cards.length > 10) return bad("A carousel needs 2 to 10 cards.");

      const format = payload.cardHeaderFormat === "VIDEO" ? "VIDEO" : "IMAGE";
      config.cardHeaderFormat = format;

      // All cards must share the same button layout.
      const layout = (c: CardInput) => (c.buttons || []).map((b) => b.type).join(",");
      const firstLayout = layout(cards[0]);
      if (!firstLayout) return bad("Each card needs at least one button.");
      if (cards.some((c) => layout(c) !== firstLayout)) {
        return bad("All cards must have the same number and type of buttons, in the same order.");
      }

      const productIds = cards.map((c) => c.productId).filter(Boolean) as string[];
      const products: any[] = productIds.length
        ? await Product.find({ _id: { $in: productIds }, userId: ctx.userId }).lean()
        : [];
      const productsById = new Map(products.map((p) => [String(p._id), p]));

      const metaCards: any[] = [];
      const savedCards: CommerceCard[] = [];

      for (let i = 0; i < cards.length; i++) {
        const card = cards[i];
        const cardBody = String(card.body || "").trim();
        if (!cardBody) return bad(`Card ${i + 1}: add card text.`);
        if (cardBody.length > 160) return bad(`Card ${i + 1}: card text is limited to 160 characters.`);
        ensureInCatalogue(card.productId);

        /* Header sample */
        let buffer: Buffer | null = null;
        let mimeType = "";
        let fileName = `card-${i + 1}`;
        let sendMediaUrl = "";
        const allowed = format === "IMAGE" ? IMAGE_TYPES : VIDEO_TYPES;
        const maxSize = format === "IMAGE" ? MAX_IMAGE : MAX_VIDEO;

        if (card.mediaSource === "upload") {
          const file = form.get(`card_${i}`);
          if (!(file instanceof File) || file.size === 0) {
            return bad(`Card ${i + 1}: choose a file to upload.`);
          }
          buffer = Buffer.from(await file.arrayBuffer());
          mimeType = (file.type || "").toLowerCase();
          fileName = file.name || fileName;
        } else if (card.mediaSource === "url") {
          const url = String(card.mediaUrl || "").trim();
          if (!/^https:\/\//i.test(url)) return bad(`Card ${i + 1}: enter a public https:// media URL.`);
          const res = await fetch(url, { redirect: "follow" });
          if (!res.ok) return bad(`Card ${i + 1}: could not download the media URL (HTTP ${res.status}).`);
          buffer = Buffer.from(await res.arrayBuffer());
          mimeType = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
          sendMediaUrl = url;
        } else {
          if (format !== "IMAGE") return bad(`Card ${i + 1}: video cards need an uploaded file or URL.`);
          const product = card.productId ? productsById.get(String(card.productId)) : null;
          if (!product) return bad(`Card ${i + 1}: pick a product or upload an image.`);
          const image = productImageBuffer(product);
          if (!image) return bad(`Card ${i + 1}: "${product.name}" has no stored image. Upload one instead.`);
          buffer = image.buffer;
          mimeType = image.mimeType === "image/jpg" ? "image/jpeg" : image.mimeType;
        }

        if (!allowed.includes(mimeType)) {
          return bad(
            `Card ${i + 1}: ${mimeType || "this file type"} is not supported. Use ${allowed.join(" or ")}` +
              (mimeType === "image/webp" ? " (WhatsApp does not accept WebP; upload a JPG/PNG)." : ".")
          );
        }
        if (!buffer || buffer.length > maxSize) {
          return bad(`Card ${i + 1}: file is larger than ${Math.round(maxSize / 1048576)} MB.`);
        }

        // Keep a copy we can serve to Meta at send time (uploads only; URLs are reused).
        if (card.mediaSource === "upload") {
          const media = await CommerceMedia.create({
            userId: ctx.userId,
            fileName,
            mimeType,
            size: buffer.length,
            data: buffer,
          });
          const link = signedCommerceMediaUrl(String(media._id));
          if (!link) return bad("Set APP_URL (https) so Meta can download card media when sending.", 500);
          sendMediaUrl = link;
        }

        const handle = await uploadTemplateSampleHandle(token, buffer, fileName, mimeType);

        /* Buttons */
        const metaButtons = (card.buttons || []).map((button, b) => {
          const text = String(button.text || "").trim().slice(0, 25);
          if (!text) throw new Error(`Card ${i + 1}: button ${b + 1} needs a label.`);
          if (button.type === "QUICK_REPLY") return { type: "QUICK_REPLY", text };
          if (button.type === "URL") {
            const url = String(button.url || "").trim();
            if (!/^https?:\/\//i.test(url)) throw new Error(`Card ${i + 1}: button ${b + 1} needs a valid URL.`);
            const out: any = { type: "URL", text, url };
            if (/\{\{1\}\}/.test(url)) {
              const suffix = button.urlSuffix || card.productId || "item";
              out.example = [url.replace("{{1}}", suffix)];
            }
            return out;
          }
          if (button.type === "PHONE_NUMBER") {
            const phone = `+${String(button.phone || "").replace(/\D/g, "")}`;
            if (!/^\+\d{8,15}$/.test(phone)) throw new Error(`Card ${i + 1}: write the phone number of button ${b + 1} with the country code.`);
            return { type: "PHONE_NUMBER", text, phone_number: phone };
          }
          throw new Error(`Card ${i + 1}: unsupported button type.`);
        });
        if (metaButtons.length > 2) return bad(`Card ${i + 1}: maximum 2 buttons per card.`);

        metaCards.push({
          components: [
            { type: "HEADER", format, example: { header_handle: [handle] } },
            withExample("BODY", cardBody, card.bodyExamples),
            { type: "BUTTONS", buttons: metaButtons },
          ],
        });

        savedCards.push({
          productId: card.productId || undefined,
          mediaUrl: sendMediaUrl || undefined,
          body: cardBody,
          bodyExamples: card.bodyExamples || [],
          buttons: card.buttons,
        });
      }

      config.cards = savedCards;
      components.push(withExample("BODY", bodyText, payload.bodyExamples));
      components.push({ type: "CAROUSEL", cards: metaCards });
    }

    /* ---------- PRODUCT CAROUSEL ---------- */
    if (kind === "PRODUCT_CAROUSEL") {
      const cards = payload.cards || [];
      if (cards.length < 2 || cards.length > 10) return bad("A product carousel needs 2 to 10 products.");

      const buttonType = cards[0]?.buttons?.[0]?.type === "URL" ? "URL" : "SPM";
      const metaCards: any[] = [];

      for (let i = 0; i < cards.length; i++) {
        const card = cards[i];
        if (!card.productId) return bad(`Card ${i + 1}: pick a product.`);
        ensureInCatalogue(card.productId);
        const button = card.buttons?.[0] || { type: buttonType, text: "View" };
        const text = String(button.text || "View").trim().slice(0, 25);

        let metaButton: any;
        if (buttonType === "URL") {
          const url = String(button.url || "").trim();
          if (!/^https?:\/\//i.test(url)) return bad(`Card ${i + 1}: the button needs a valid URL.`);
          metaButton = { type: "URL", text, url };
          if (/\{\{1\}\}/.test(url)) metaButton.example = [url.replace("{{1}}", card.productId)];
        } else {
          metaButton = { type: "SPM", text };
        }

        metaCards.push({
          components: [
            { type: "HEADER", format: "PRODUCT" },
            { type: "BUTTONS", buttons: [metaButton] },
          ],
        });
      }

      config.cards = cards.map((card) => ({
        productId: card.productId,
        buttons: card.buttons?.length ? card.buttons : [{ type: buttonType, text: "View" }],
      }));
      components.push(withExample("BODY", bodyText, payload.bodyExamples));
      components.push({ type: "CAROUSEL", cards: metaCards });
    }

    /* ---------- CATALOG ---------- */
    if (kind === "CATALOG") {
      ensureInCatalogue(payload.thumbnailProductId);
      config.thumbnailProductId = payload.thumbnailProductId || undefined;
      components.push(withExample("BODY", bodyText, payload.bodyExamples));
      if (payload.footerText?.trim()) {
        components.push({ type: "FOOTER", text: payload.footerText.trim().slice(0, 60) });
      }
      components.push({
        type: "BUTTONS",
        buttons: [{ type: "CATALOG", text: (payload.buttonText || "View catalog").slice(0, 25) }],
      });
    }

    /* ---------- MULTI-PRODUCT ---------- */
    if (kind === "MPM") {
      const headerText = String(payload.headerText || "").trim();
      if (!headerText) return bad("Multi-product templates need a header text.");
      if (/\{\{\d+\}\}/.test(headerText)) return bad("Header text cannot contain variables.");

      const sections = (payload.sections || [])
        .map((s) => ({
          title: String(s.title || "").trim().slice(0, 24),
          productIds: (s.productIds || []).map(String),
        }))
        .filter((s) => s.productIds.length > 0);

      if (!sections.length) return bad("Add at least one section with products.");
      if (sections.length > 10) return bad("Maximum 10 sections.");
      if (sections.some((s) => !s.title)) return bad("Every section needs a title.");
      const total = sections.reduce((sum, s) => sum + s.productIds.length, 0);
      if (total > 30) return bad("Multi-product messages can show at most 30 products.");
      sections.forEach((s) => s.productIds.forEach((id) => ensureInCatalogue(id)));

      config.sections = sections;
      config.thumbnailProductId = payload.thumbnailProductId || sections[0].productIds[0];
      ensureInCatalogue(config.thumbnailProductId);

      components.push({ type: "HEADER", format: "TEXT", text: headerText.slice(0, 60) });
      components.push(withExample("BODY", bodyText, payload.bodyExamples));
      if (payload.footerText?.trim()) {
        components.push({ type: "FOOTER", text: payload.footerText.trim().slice(0, 60) });
      }
      components.push({
        type: "BUTTONS",
        buttons: [{ type: "MPM", text: (payload.buttonText || "View items").slice(0, 25) }],
      });
    }

    /* ---------- Links of the cards: Meta approves our address, which notes the card ---------- */
    const trackedCodes: string[] = [];
    if (payload.trackCards && config.cards) {
      config.trackCards = true;
      const metaCards: any[] = components.find((c) => c.type === "CAROUSEL").cards;
      try {
        for (const [card, saved] of config.cards.entries()) {
          const buttons = (saved.buttons || []).map((b) => (b.type === "URL" ? { ...b, url: String(b.url).trim().replace("{{1}}", b.urlSuffix || saved.productId || "item"), trackClicks: true } : b));
          trackedCodes.push(...(await prepareTrackedButtons({ components: [{ type: "BUTTONS", buttons }], metaComponents: metaCards[card].components, userId: String(ctx.userId), wabaId, name, language, card })));
        }
      } catch (error: any) {
        await discardTrackedButtons(trackedCodes);
        return bad(error?.message || "Could not set up the counting of links.");
      }
    }

    /* ---------- Edit in place on Meta ---------- */
    if (editInPlace && original) {
      try {
        await graphFetch(String(original.metaTemplateId), token, {
          method: "POST",
          body: { components },
        });
      } catch (error: any) {
        console.error("Meta commerce template edit error:", error?.meta || error);
        await discardTrackedButtons(trackedCodes);
        return bad(error?.message || "Meta rejected the changes.", 400, { metaError: error?.meta || null });
      }
      await activateTrackedButtons({ codes: trackedCodes, wabaId, name, language });
      await Template.updateOne(
        { _id: original._id },
        { $set: { components, commerce: config, status: "pending" } }
      );
      return NextResponse.json({
        success: true,
        edited: true,
        message: "Template updated and sent to Meta for review.",
      });
    }

    /* ---------- Submit to Meta ---------- */
    const metaPayload = { name, language, category: "MARKETING", components };
    console.log("META COMMERCE TEMPLATE PAYLOAD:", JSON.stringify(metaPayload).slice(0, 4000));

    let metaData: any;
    try {
      metaData = await graphFetch(`${wabaId}/message_templates`, token, {
        method: "POST",
        body: metaPayload,
      });
    } catch (error: any) {
      console.error("Meta commerce template error:", error?.meta || error);
      await discardTrackedButtons(trackedCodes);
      return bad(error?.message || "Meta rejected the template.", 400, {
        metaError: error?.meta || null,
      });
    }

    await activateTrackedButtons({ codes: trackedCodes, wabaId, name, language });
    const template = await Template.create({
      consent: consentRecord(request, "template"),
      userId: ctx.userId,
      tenantId: ctx.tenantId,
      createdBy: ctx.userId,
      name,
      category: "MARKETING",
      language,
      components,
      status: String(metaData.status || "submitted").toLowerCase(),
      metaTemplateId: metaData.id,
      commerce: config,
    });

    await incrementUsage(ctx.userId, "templates");

    /* ---------- Edit as replacement: remove the old template ---------- */
    if (original) {
      try {
        await graphFetch(`${wabaId}/message_templates`, token, {
          method: "DELETE",
          query: { name: original.name, hsm_id: String(original.metaTemplateId) },
        });
      } catch (error: any) {
        return NextResponse.json({
          success: true,
          replaced: false,
          message: `New template "${name}" was submitted, but the old "${original.name}" could not be deleted: ${error?.message || "unknown error"}. Delete it from View Templates.`,
        });
      }
      await Template.deleteOne({ _id: original._id });
      await decrementUsage(ctx.userId, "templates");
      return NextResponse.json({
        success: true,
        replaced: true,
        message: `Saved as new template "${name}" (pending Meta approval). The old "${original.name}" was deleted.`,
      });
    }

    return NextResponse.json({
      success: true,
      message: "Template submitted to Meta. It can be sent once Meta approves it.",
      template: {
        _id: String(template._id),
        name,
        status: template.status,
        commerce: config,
      },
    });
  } catch (error: any) {
    console.error("POST commerce template error:", error);
    return bad(error?.message || "Could not create the template.", 500);
  }
}
