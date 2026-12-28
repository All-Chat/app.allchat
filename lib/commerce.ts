/* eslint-disable @typescript-eslint/no-explicit-any */
/* ============================================================================
   META WHATSAPP COMMERCE HELPERS
   ----------------------------------------------------------------------------
   Shared by the commerce template builder, Send Message, the campaign worker,
   live-chat product messages and the catalogue <-> WhatsApp link settings.

   Commerce template kinds:
   - MEDIA_CAROUSEL   : 2-10 cards, each with an image/video header, body text
                        and 1-2 buttons (quick reply / URL).
   - PRODUCT_CAROUSEL : 2-10 product cards pulled from a Meta catalogue.
   - CATALOG          : body + "View catalog" button (opens WhatsApp catalog).
   - MPM              : multi-product message, "View items" button opening up
                        to 30 products in up to 10 sections.

   Products are synced to Meta with retailer_id = String(product._id), so the
   product id stored here doubles as Meta's product_retailer_id.
   ============================================================================ */

import { createHmac, randomBytes } from "crypto";
import { cardPayload } from "./card-taps";
import { offerComponents, type Offer } from "./offers";
import { boxesIn, FILLED_KINDS, formShape, paymentButton, type Payment } from "./template-kinds";

export type CommerceKind =
  | "MEDIA_CAROUSEL"
  | "PRODUCT_CAROUSEL"
  | "CATALOG"
  | "MPM"
  /** Limited-time offer, made on its own page (app/api/offers) */
  | "LTO"
  /** Form, payment and order update, made in Create Templates (lib/template-kinds.ts) */
  | "FLOW"
  | "ORDER_DETAILS"
  | "ORDER_STATUS";

export const COMMERCE_KINDS: CommerceKind[] = [
  "MEDIA_CAROUSEL",
  "PRODUCT_CAROUSEL",
  "CATALOG",
  "MPM",
];

export interface CommerceCardButton {
  type: "QUICK_REPLY" | "URL" | "PHONE_NUMBER" | "SPM";
  text: string;
  /** URL buttons: base URL, may end in {{1}} for a dynamic suffix. */
  url?: string;
  /** Example / default value for the {{1}} URL suffix. */
  urlSuffix?: string;
  /** PHONE_NUMBER: the number that is called. */
  phone?: string;
  /** Quick reply payload sent back in the webhook. */
  payload?: string;
}

export interface CommerceCard {
  /** Product the card is about (retailer id). */
  productId?: string;
  /** Media carousel: public media URL used when sending (overrides product image). */
  mediaUrl?: string;
  /** Media carousel: card body text (may contain {{n}}). */
  body?: string;
  /** Sample / default values for card body variables. */
  bodyExamples?: string[];
  buttons?: CommerceCardButton[];
}

export interface CommerceSection {
  title: string;
  productIds: string[];
}

export interface CommerceConfig {
  kind: CommerceKind;
  /** AllChat Catalogue document id. */
  catalogueId?: string;
  /** Meta product catalog id. */
  metaCatalogId?: string;
  /** Media carousel: IMAGE or VIDEO, shared by every card. */
  cardHeaderFormat?: "IMAGE" | "VIDEO";
  cards?: CommerceCard[];
  /** Carousels: count who opens the links, per card. */
  trackCards?: boolean;
  /** CATALOG / MPM: product shown as the message thumbnail. */
  thumbnailProductId?: string;
  /** MPM: product sections. */
  sections?: CommerceSection[];
  /** LTO: the countdown, code and photo. */
  offer?: Offer;
  /** FLOW: Meta's id of the flow. */
  flowId?: string;
  /** FLOW in older templates: a form, and its questions when the template was made. */
  formId?: string;
  formShape?: string;
  /** Place of the form button among the buttons. */
  formButton?: number;
  /** ORDER_DETAILS: what the customer pays. */
  payment?: Payment;
  /** ORDER_STATUS: the news about the order. */
  orderState?: string;
}

/** Who gets the message, for templates that differ per person. */
export interface SendTo {
  phoneNumberId: string;
  phone: string;
  /** The photo, video or file chosen for this message */
  header?: any;
}

/* ---------------------------------------------------------------------------
   Product image URLs (public, HMAC-signed, served by
   /api/ecommerce/meta/product-image/[id])
   --------------------------------------------------------------------------- */

export function getPublicBaseUrl(): string | null {
  const value =
    process.env.APP_URL ||
    process.env.NEXTAUTH_URL ||
    process.env.NEXT_PUBLIC_APP_URL;

  if (!value) return null;
  return value.replace(/\/+$/, "");
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function signedProductImageUrl(
  productId: string,
  index = 0
): string | null {
  const baseUrl = getPublicBaseUrl();
  const secret =
    process.env.META_IMAGE_SIGNING_SECRET || process.env.NEXTAUTH_SECRET;

  if (!baseUrl || !secret) return null;

  const signature = createHmac("sha256", secret)
    .update(`${productId}:${index}`)
    .digest("hex");

  return (
    `${baseUrl}/api/ecommerce/meta/product-image/${productId}` +
    `?index=${index}&sig=${signature}`
  );
}

/** Public URL Meta can download for a product's first image. */
export function productImageLink(product: any): string | null {
  const existing = String(product?.imageUrl || "").trim();
  if (existing && isHttpUrl(existing)) return existing;
  if (!product?._id) return null;
  return signedProductImageUrl(String(product._id), 0);
}

/** Decode a product's stored image to a buffer (for Meta resumable upload). */
export function productImageBuffer(
  product: any,
  index = 0
): { buffer: Buffer; mimeType: string } | null {
  const image = product?.images?.[index];
  let data = String(image?.data || product?.imageUrl || "").trim();
  if (!data) return null;

  let mimeType = String(image?.mimeType || "image/jpeg").toLowerCase();

  if (data.startsWith("data:")) {
    const match = data.match(/^data:([a-zA-Z0-9/.+-]+);base64,([\s\S]*)$/);
    if (!match) return null;
    mimeType = match[1].toLowerCase();
    data = match[2];
  } else if (isHttpUrl(data)) {
    return null;
  }

  const buffer = Buffer.from(data, "base64");
  if (!buffer.length) return null;

  return { buffer, mimeType };
}

/* ---------------------------------------------------------------------------
   Template parameters at SEND time
   --------------------------------------------------------------------------- */

function textParams(values: string[]) {
  return values.map((value) => ({ type: "text", text: String(value) }));
}

function countVars(text?: string): number {
  if (!text) return 0;
  const matches = text.match(/\{\{(\d+)\}\}/g) || [];
  const nums = matches.map((m) => Number(m.replace(/[{}]/g, "")));
  return nums.length ? Math.max(...nums) : 0;
}

export interface BuildSendOptions {
  /** Values for {{n}} in the top-level template body. */
  bodyVariables?: string[];
  /** Resolve a card's media link (media carousel). */
  resolveCardMedia?: (card: CommerceCard, index: number) => string | null;
  /** Optional overrides for the products to show. */
  productIds?: string[];
  thumbnailProductId?: string;
  sections?: CommerceSection[];
}

/**
 * Build the `template.components` array for sending a commerce template,
 * using the product/card setup stored on the template.
 */
export function buildCommerceSendComponents(
  config: CommerceConfig,
  options: BuildSendOptions = {}
): any[] {
  const components: any[] = [];
  const bodyVariables = (options.bodyVariables || []).filter(
    (value) => value != null && String(value).trim() !== ""
  );

  if (config.kind === "LTO" && config.offer) return offerComponents(config.offer, bodyVariables);

  if (bodyVariables.length) {
    components.push({ type: "body", parameters: textParams(bodyVariables) });
  }

  const cards = config.cards || [];

  if (config.kind === "MEDIA_CAROUSEL") {
    const format = (config.cardHeaderFormat || "IMAGE").toLowerCase();

    components.push({
      type: "carousel",
      cards: cards.map((card, cardIndex) => {
        const link =
          options.resolveCardMedia?.(card, cardIndex) || card.mediaUrl || "";

        const cardComponents: any[] = [
          {
            type: "header",
            parameters: [
              {
                type: format,
                [format]: /^\d+$/.test(link) ? { id: link } : { link },
              },
            ],
          },
        ];

        const cardVars = countVars(card.body);
        if (cardVars > 0) {
          const values = (card.bodyExamples || []).slice(0, cardVars);
          while (values.length < cardVars) values.push("-");
          cardComponents.push({ type: "body", parameters: textParams(values) });
        }

        (card.buttons || []).forEach((button, buttonIndex) => {
          if (button.type === "QUICK_REPLY") {
            cardComponents.push({
              type: "button",
              sub_type: "quick_reply",
              index: buttonIndex,
              parameters: [
                {
                  type: "payload",
                  payload: cardPayload(cardIndex, button.payload, card.productId || button.text),
                },
              ],
            });
          } else if (button.type === "URL" && /\{\{1\}\}/.test(button.url || "")) {
            cardComponents.push({
              type: "button",
              sub_type: "url",
              index: buttonIndex,
              parameters: [
                {
                  type: "text",
                  text: button.urlSuffix || card.productId || "",
                },
              ],
            });
          }
        });

        return { card_index: cardIndex, components: cardComponents };
      }),
    });
  }

  if (config.kind === "PRODUCT_CAROUSEL") {
    const productIds =
      options.productIds && options.productIds.length
        ? options.productIds
        : cards.map((card) => card.productId || "");

    components.push({
      type: "carousel",
      cards: productIds.map((productId, cardIndex) => {
        const card = cards[cardIndex] || cards[0] || {};
        const cardComponents: any[] = [
          {
            type: "header",
            parameters: [
              {
                type: "product",
                product: {
                  product_retailer_id: productId,
                  catalog_id: config.metaCatalogId,
                },
              },
            ],
          },
        ];

        (card.buttons || []).forEach((button, buttonIndex) => {
          if (button.type === "URL" && /\{\{1\}\}/.test(button.url || "")) {
            cardComponents.push({
              type: "button",
              sub_type: "url",
              index: buttonIndex,
              parameters: [
                { type: "text", text: button.urlSuffix || productId },
              ],
            });
          }
        });

        return { card_index: cardIndex, components: cardComponents };
      }),
    });
  }

  if (config.kind === "CATALOG") {
    const thumb = options.thumbnailProductId || config.thumbnailProductId;
    components.push({
      type: "button",
      sub_type: "CATALOG",
      index: 0,
      parameters: [
        {
          type: "action",
          action: thumb ? { thumbnail_product_retailer_id: thumb } : {},
        },
      ],
    });
  }

  if (config.kind === "MPM") {
    const sections = (options.sections || config.sections || [])
      .map((section) => ({
        title: section.title.slice(0, 24),
        product_items: section.productIds.map((id) => ({
          product_retailer_id: id,
        })),
      }))
      .filter((section) => section.product_items.length > 0);

    const thumb =
      options.thumbnailProductId ||
      config.thumbnailProductId ||
      sections[0]?.product_items[0]?.product_retailer_id;

    components.push({
      type: "button",
      sub_type: "mpm",
      index: 0,
      parameters: [
        {
          type: "action",
          action: {
            thumbnail_product_retailer_id: thumb,
            sections,
          },
        },
      ],
    });
  }

  return components;
}

/** Resolve media links for a media carousel: card URL, else product image. */
export function makeCardMediaResolver(productsById: Map<string, any>) {
  return (card: CommerceCard) => {
    if (card.mediaUrl) return card.mediaUrl;
    if (card.productId) {
      const product = productsById.get(String(card.productId));
      return product ? productImageLink(product) : signedProductImageUrl(String(card.productId));
    }
    return null;
  };
}

/**
 * Look up a commerce template by name for the given owner and build its send
 * components. Returns null when the template is not a commerce template.
 */
export async function buildCommerceComponentsForTemplate(
  ownerUserId: string,
  templateName: string,
  bodyVariables: string[] = [],
  to?: SendTo
): Promise<{ components: any[]; config: CommerceConfig; template: any } | null> {
  const cacheKey = `${ownerUserId}:${String(templateName).toLowerCase()}`;
  const cached = templateCache.get(cacheKey);
  let template: any;

  if (cached && cached.expires > Date.now()) {
    template = cached.template;
  } else {
    template = await loadCommerceTemplate(ownerUserId, templateName);
    templateCache.set(cacheKey, { template, expires: Date.now() + 60_000 });
  }

  if (!template?.commerce?.kind) return null;

  const config = template.commerce as CommerceConfig;
  // Without a person this only asks whether the template has a setup
  if (FILLED_KINDS.includes(config.kind))
    return { components: to ? await filledComponents(template, config, ownerUserId, bodyVariables, to) : [], config, template };
  let resolveCardMedia: BuildSendOptions["resolveCardMedia"];

  if (config.kind === "MEDIA_CAROUSEL") {
    resolveCardMedia = makeCardMediaResolver(template.__products || new Map());
  }

  return {
    components: buildCommerceSendComponents(config, {
      bodyVariables,
      resolveCardMedia,
    }),
    config,
    template,
  };
}

/** Form, payment and order update templates. Throws a readable reason when this person can't get the message. */
async function filledComponents(template: any, config: CommerceConfig, ownerUserId: string, bodyVariables: string[], to: SendTo) {
  const variables = bodyVariables.filter((v) => v != null && String(v).trim() !== "").map(String);
  const components: any[] = [
    ...(to.header ? [to.header] : []),
    ...(variables.length ? [{ type: "body", parameters: textParams(variables) }] : []),
  ];

  if (config.kind === "FLOW") {
    // The form at WhatsApp stays as it was, so answers of a changed form would land under the wrong questions
    if (!config.flowId && (!template.__form || formShape(template.__form) !== config.formShape))
      throw new Error("The form of this template was changed or deleted. Please make a new template with the form.");
    components.push({
      type: "button", sub_type: "flow", index: String(config.formButton || 0),
      parameters: [{ type: "action", action: { flow_token: `${config.flowId ? `flow:${config.flowId}` : `form:${config.formId}`}:${randomBytes(6).toString("hex")}` } }],
    });
  }

  if (config.kind === "ORDER_DETAILS" && config.payment) {
    const body = (template.components || []).find((c: any) => String(c.type).toUpperCase() === "BODY")?.text;
    components.push(paymentButton(config.payment, variables, boxesIn(body), `pay_${randomBytes(12).toString("hex")}`));
  }

  if (config.kind === "ORDER_STATUS") {
    const { latestReference } = await import("./payment-requests");
    const reference = await latestReference(ownerUserId, to.phoneNumberId, to.phone);
    if (!reference) throw new Error("Not sent: this person has not got a payment message from this number yet.");
    components.push({
      type: "order_status",
      parameters: [{ type: "order_status", order_status: { reference_id: reference, order: { status: config.orderState } } }],
    });
  }

  return components;
}

const templateCache = new Map<string, { template: any; expires: number }>();

async function loadCommerceTemplate(ownerUserId: string, templateName: string) {
  const { default: Template } = await import("../models/Template");
  const template: any = await Template.findOne({
    userId: ownerUserId,
    name: String(templateName).toLowerCase(),
    commerce: { $ne: null },
  })
    .sort({ createdAt: -1 })
    .lean();

  if (!template?.commerce?.kind) return null;

  const config = template.commerce as CommerceConfig;

  if (config.kind === "MEDIA_CAROUSEL") {
    const ids = (config.cards || [])
      .filter((card) => !card.mediaUrl && card.productId)
      .map((card) => card.productId);

    const productsById = new Map<string, any>();
    if (ids.length) {
      const { default: Product } = await import("../models/Product");
      const products: any[] = await Product.find({ _id: { $in: ids } })
        .select("imageUrl")
        .lean();
      products.forEach((p) => productsById.set(String(p._id), p));
    }
    template.__products = productsById;
  }

  if (config.kind === "FLOW" && !config.flowId) {
    const { default: Form } = await import("../models/Form");
    template.__form = await Form.findOne({ _id: config.formId, userId: ownerUserId }).select("fields").lean();
  }

  return template;
}

/* ---------------------------------------------------------------------------
   Session (non-template) interactive product messages
   --------------------------------------------------------------------------- */

export function buildSingleProductMessage(
  to: string,
  catalogId: string,
  productId: string,
  bodyText?: string,
  footerText?: string
) {
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "interactive",
    interactive: {
      type: "product",
      ...(bodyText ? { body: { text: bodyText } } : {}),
      ...(footerText ? { footer: { text: footerText } } : {}),
      action: { catalog_id: catalogId, product_retailer_id: productId },
    },
  };
}

export function buildMultiProductMessage(
  to: string,
  catalogId: string,
  headerText: string,
  bodyText: string,
  sections: CommerceSection[],
  footerText?: string
) {
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "interactive",
    interactive: {
      type: "product_list",
      header: { type: "text", text: headerText.slice(0, 60) },
      body: { text: bodyText.slice(0, 1024) },
      ...(footerText ? { footer: { text: footerText.slice(0, 60) } } : {}),
      action: {
        catalog_id: catalogId,
        sections: sections.map((section) => ({
          title: section.title.slice(0, 24),
          product_items: section.productIds.map((id) => ({
            product_retailer_id: id,
          })),
        })),
      },
    },
  };
}

export function buildCatalogMessage(
  to: string,
  bodyText: string,
  thumbnailProductId?: string,
  footerText?: string
) {
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "interactive",
    interactive: {
      type: "catalog_message",
      body: { text: bodyText.slice(0, 1024) },
      ...(footerText ? { footer: { text: footerText.slice(0, 60) } } : {}),
      action: {
        name: "catalog_message",
        ...(thumbnailProductId
          ? { parameters: { thumbnail_product_retailer_id: thumbnailProductId } }
          : {}),
      },
    },
  };
}

/* ---------------------------------------------------------------------------
   Credentials
   --------------------------------------------------------------------------- */

export function resolveWhatsAppCredentials(user: any, explicitPhoneId?: string) {
  const numbers: any[] = Array.isArray(user?.whatsappNumbers)
    ? user.whatsappNumbers
    : [];

  let phoneNumberId = String(explicitPhoneId || "").trim();
  let token = "";
  let wabaId = "";

  const match = phoneNumberId
    ? numbers.find(
        (n) =>
          n.whatsappPhoneNumberId === phoneNumberId ||
          n.phoneNumberId === phoneNumberId
      )
    : null;

  if (match) {
    token = match.whatsappAccessToken || match.accessToken || "";
    wabaId = match.wabaId || "";
  }

  if (!phoneNumberId) {
    phoneNumberId = user?.whatsappPhoneNumberId || "";
  }

  if (!phoneNumberId && numbers.length) {
    const active = numbers.find((n) => n.isActive) || numbers[0];
    phoneNumberId = active.whatsappPhoneNumberId || active.phoneNumberId || "";
    token = token || active.whatsappAccessToken || active.accessToken || "";
    wabaId = wabaId || active.wabaId || "";
  }

  token =
    token || user?.whatsappAccessToken || process.env.META_ACCESS_TOKEN || "";
  wabaId =
    wabaId || user?.wabaId || process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || "";
  phoneNumberId = phoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID || "";

  return { phoneNumberId, token, wabaId };
}

export const COMMERCE_GRAPH_VERSION =
  process.env.META_GRAPH_API_VERSION || "v23.0";

export async function graphFetch(
  path: string,
  token: string,
  init: { method?: string; body?: any; query?: Record<string, string> } = {}
) {
  const params = new URLSearchParams(init.query || {});
  const url =
    `https://graph.facebook.com/${COMMERCE_GRAPH_VERSION}/${path.replace(/^\//, "")}` +
    (params.toString() ? `?${params.toString()}` : "");

  const response = await fetch(url, {
    method: init.method || "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });

  const text = await response.text();
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }

  if (!response.ok || data?.error) {
    const message =
      data?.error?.error_user_msg ||
      data?.error?.message ||
      `Meta request failed (${response.status})`;
    const error: any = new Error(message);
    error.meta = data?.error || data;
    throw error;
  }

  return data;
}

/* ---------------------------------------------------------------------------
   Template sample upload (Meta resumable upload -> header_handle)
   --------------------------------------------------------------------------- */

export async function uploadTemplateSampleHandle(
  token: string,
  buffer: Buffer,
  fileName: string,
  mimeType: string,
  tokenAppId?: string
): Promise<string> {
  // The upload must go to the app that made the token
  const appId = tokenAppId || (await (await import("@/lib/meta-app")).tokenAppId(token));
  if (!appId) throw new Error("META_APP_ID is missing in environment variables.");

  const params = new URLSearchParams({
    file_name: fileName,
    file_length: String(buffer.length),
    file_type: mimeType,
  });

  const sessionRes = await fetch(
    `https://graph.facebook.com/${COMMERCE_GRAPH_VERSION}/${appId}/uploads?${params.toString()}`,
    { method: "POST", headers: { Authorization: `Bearer ${token}` } }
  );
  const sessionData = await sessionRes.json();
  if (!sessionRes.ok || !sessionData.id) {
    throw new Error(
      sessionData?.error?.error_user_msg ||
        sessionData?.error?.message ||
        "Could not start Meta sample upload."
    );
  }

  const uploadRes = await fetch(
    `https://graph.facebook.com/${COMMERCE_GRAPH_VERSION}/${sessionData.id}`,
    {
      method: "POST",
      headers: {
        Authorization: `OAuth ${token}`,
        file_offset: "0",
        "Content-Type": "application/octet-stream",
      },
      body: new Uint8Array(buffer),
    }
  );
  const uploadData = await uploadRes.json();
  if (!uploadRes.ok || !uploadData.h) {
    throw new Error(
      uploadData?.error?.error_user_msg ||
        uploadData?.error?.message ||
        "Meta sample upload failed."
    );
  }

  return uploadData.h as string;
}

/* ---------------------------------------------------------------------------
   Card media stored in our DB (served publicly with a signature so Meta can
   fetch it at send time).
   --------------------------------------------------------------------------- */

export function commerceMediaSignature(mediaId: string): string | null {
  const secret =
    process.env.META_IMAGE_SIGNING_SECRET || process.env.NEXTAUTH_SECRET;
  if (!secret) return null;
  return createHmac("sha256", secret).update(`media:${mediaId}`).digest("hex");
}

export function signedCommerceMediaUrl(mediaId: string): string | null {
  const baseUrl = getPublicBaseUrl();
  const sig = commerceMediaSignature(mediaId);
  if (!baseUrl || !sig) return null;
  return `${baseUrl}/api/ecommerce/meta/media/${mediaId}?sig=${sig}`;
}

/* ---------------------------------------------------------------------------
   Fallback: build send components from the template definition Meta returns
   (GET message_templates). Used when no commerce setup is saved for a
   template, e.g. carousels created before the setup was stored, or outside
   AllChat. Card/header media fall back to the sample Meta stored on approval.
   --------------------------------------------------------------------------- */

function sampleMediaUrl(headerComponent: any): string {
  const handle = headerComponent?.example?.header_handle?.[0];
  return typeof handle === "string" && /^https?:\/\//.test(handle) ? handle : "";
}

function mediaParam(format: string, link: string) {
  const type = format.toLowerCase();
  const media: any = /^\d+$/.test(link) ? { id: link } : { link };
  if (type === "document") media.filename = "document.pdf";
  return { type, [type]: media };
}

function exampleValues(component: any): string[] {
  const values = component?.example?.body_text?.[0];
  return Array.isArray(values) ? values.map(String) : [];
}

function buttonParams(buttons: any[], fallbackSuffix: string, cardIndex: number) {
  const out: any[] = [];
  (buttons || []).forEach((button: any, index: number) => {
    const type = String(button.type || "").toUpperCase();
    if (type === "QUICK_REPLY") {
      out.push({
        type: "button",
        sub_type: "quick_reply",
        index,
        parameters: [{ type: "payload", payload: cardPayload(cardIndex, button.text, `button_${index}`) }],
      });
    } else if (type === "URL" && /\{\{1\}\}/.test(button.url || "")) {
      const example = String(button.example?.[0] || "");
      const prefix = String(button.url).split("{{1}}")[0];
      const suffix = example.startsWith(prefix) ? example.slice(prefix.length) : fallbackSuffix;
      out.push({
        type: "button",
        sub_type: "url",
        index,
        parameters: [{ type: "text", text: suffix || fallbackSuffix || "1" }],
      });
    }
  });
  return out;
}

/** Carousel template defined at Meta, no saved setup: fill cards from Meta's samples. */
export function buildCarouselComponentsFromMeta(
  metaTemplate: any,
  bodyVariables: string[] = []
): any[] | null {
  const comps: any[] = metaTemplate?.components || [];
  const carousel = comps.find((c) => String(c.type).toUpperCase() === "CAROUSEL");
  if (!carousel?.cards?.length) return null;

  const components: any[] = [];
  const body = comps.find((c) => String(c.type).toUpperCase() === "BODY");
  const needed = countVars(body?.text);
  if (needed > 0) {
    const values = bodyVariables.filter((v) => v != null && String(v).trim() !== "").slice(0, needed);
    const examples = exampleValues(body);
    while (values.length < needed) values.push(examples[values.length] || "-");
    components.push({ type: "body", parameters: textParams(values) });
  }

  components.push({
    type: "carousel",
    cards: carousel.cards.map((card: any, cardIndex: number) => {
      const cardComps: any[] = card.components || [];
      const header = cardComps.find((c) => String(c.type).toUpperCase() === "HEADER");
      const cardBody = cardComps.find((c) => String(c.type).toUpperCase() === "BODY");
      const buttons = cardComps.find((c) => String(c.type).toUpperCase() === "BUTTONS")?.buttons || [];
      const out: any[] = [];

      const format = String(header?.format || "").toUpperCase();
      if (format === "PRODUCT") {
        throw new Error(
          "This product carousel has no saved product setup. Recreate it in E-commerce → WhatsApp Templates."
        );
      }
      if (["IMAGE", "VIDEO"].includes(format)) {
        const link = sampleMediaUrl(header);
        if (!link) {
          throw new Error(
            `Card ${cardIndex + 1} has no media to send. Recreate the template in E-commerce → WhatsApp Templates.`
          );
        }
        out.push({ type: "header", parameters: [mediaParam(format, link)] });
      }

      const cardVars = countVars(cardBody?.text);
      if (cardVars > 0) {
        const examples = exampleValues(cardBody);
        const values = Array.from({ length: cardVars }, (_, i) => examples[i] || "-");
        out.push({ type: "body", parameters: textParams(values) });
      }

      out.push(...buttonParams(buttons, String(cardIndex + 1), cardIndex));
      return { card_index: cardIndex, components: out };
    }),
  });

  return components;
}

/** Media header template sent without media: use the sample Meta stored on approval. */
export function sampleHeaderParam(metaTemplate: any): any | null {
  const header = (metaTemplate?.components || []).find(
    (c: any) => String(c.type).toUpperCase() === "HEADER"
  );
  const format = String(header?.format || "").toUpperCase();
  if (!["IMAGE", "VIDEO", "DOCUMENT"].includes(format)) return null;
  const link = sampleMediaUrl(header);
  return link ? { type: "header", parameters: [mediaParam(format, link)] } : null;
}

/* ---------------------------------------------------------------------------
   Upload card media to WhatsApp before sending.
   Sending a `link` makes WhatsApp download the file later; if that fails the
   message is accepted and then reported "failed" in the webhook. Uploading
   first gives a media id that always works and surfaces errors immediately.
   Media ids are valid for 30 days; cache them for 7.
   --------------------------------------------------------------------------- */

const mediaIdCache = new Map<string, { id: string; expires: number }>();

async function downloadMedia(link: string, token: string) {
  let res = await fetch(link, { redirect: "follow", cache: "no-store" });
  if (!res.ok && /facebook|fbcdn|whatsapp|lookaside/.test(link)) {
    res = await fetch(link, {
      redirect: "follow",
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}` },
    });
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const type = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const buffer = Buffer.from(await res.arrayBuffer());
  if (!buffer.length) throw new Error("empty file");
  return { buffer, type };
}

export async function toWhatsAppMediaId(
  link: string,
  format: string,
  phoneNumberId: string,
  token: string
): Promise<string> {
  if (/^\d+$/.test(link)) return link;

  const key = `${phoneNumberId}:${link}`;
  const cached = mediaIdCache.get(key);
  if (cached && cached.expires > Date.now()) return cached.id;

  const { buffer, type } = await downloadMedia(link, token);
  const kind = format.toLowerCase();
  const mime =
    type && type !== "application/octet-stream" && type !== "binary/octet-stream"
      ? type
      : kind === "video"
        ? "video/mp4"
        : kind === "document"
          ? "application/pdf"
          : buffer[0] === 0x89
            ? "image/png"
            : "image/jpeg";

  if (kind === "image" && !["image/jpeg", "image/png"].includes(mime)) {
    throw new Error(`WhatsApp only accepts JPG/PNG images (got ${mime}).`);
  }

  const ext = mime.split("/")[1]?.replace("jpeg", "jpg") || "bin";
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", mime);
  form.append("file", new Blob([new Uint8Array(buffer)], { type: mime }), `card.${ext}`);

  const res = await fetch(
    `https://graph.facebook.com/${COMMERCE_GRAPH_VERSION}/${phoneNumberId}/media`,
    { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.id) {
    throw new Error(data?.error?.message || `WhatsApp media upload failed (HTTP ${res.status}).`);
  }

  mediaIdCache.set(key, { id: String(data.id), expires: Date.now() + 7 * 24 * 3600e3 });
  return String(data.id);
}

/**
 * Replace every media `link` in carousel card headers (and a top-level media
 * header) with an uploaded WhatsApp media id. Throws a readable error naming
 * the card whose media could not be fetched.
 */
export async function uploadComponentMedia(
  components: any[],
  phoneNumberId: string,
  token: string
): Promise<any[]> {
  const convert = async (param: any, label: string) => {
    const type = String(param?.type || "");
    if (!["image", "video", "document"].includes(type)) return param;
    const link = param[type]?.link;
    if (!link) {
      if (param[type]?.id) return param;
      throw new Error(`${label} has no media.`);
    }
    try {
      const id = await toWhatsAppMediaId(link, type, phoneNumberId, token);
      const { link: _drop, ...rest } = param[type];
      void _drop;
      return { ...param, [type]: { ...rest, id } };
    } catch (error: any) {
      throw new Error(`${label}: could not load its ${type} (${error?.message || "download failed"}).`);
    }
  };

  return Promise.all(
    components.map(async (component) => {
      if (component.type === "header") {
        return {
          ...component,
          parameters: await Promise.all(
            (component.parameters || []).map((p: any) => convert(p, "Header"))
          ),
        };
      }
      if (component.type === "carousel") {
        return {
          ...component,
          cards: await Promise.all(
            (component.cards || []).map(async (card: any) => ({
              ...card,
              components: await Promise.all(
                (card.components || []).map(async (c: any) =>
                  c.type === "header"
                    ? {
                        ...c,
                        parameters: await Promise.all(
                          (c.parameters || []).map((p: any) =>
                            convert(p, `Card ${Number(card.card_index) + 1}`)
                          )
                        ),
                      }
                    : c
                ),
              ),
            }))
          ),
        };
      }
      return component;
    })
  );
}
