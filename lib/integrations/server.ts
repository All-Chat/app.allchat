/* eslint-disable @typescript-eslint/no-explicit-any */
/* ============================================================================
   INTEGRATIONS ENGINE (server only)
   ----------------------------------------------------------------------------
   - Connections:  one IntegrationConnection per account + app.
   - Outgoing:     emitEvent() POSTs AllChat events to each connected app's URL
                   (signed JSON for webhooks/Zapier/Make…, readable alerts for
                   Slack and Microsoft Teams).
   - Inbound:      handleInbound() turns a lead posted by Zapier, Make, Google
                   Forms, Typeform, Jotform… into a contact, tags it, adds it
                   to a lead stage and can send a WhatsApp template.
   - Sending:      sendTemplateForUser() / sendTextForUser() used by the
                   inbound flow and the REST API (balance checked + deducted).
   ============================================================================ */

import crypto from "crypto";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import IntegrationConnection from "@/models/IntegrationConnection";
import Contact from "@/models/Contact";
import LeadType from "@/models/LeadType";
import Message from "@/models/Message";
import Template from "@/models/Template";
import User from "@/models/User";
import { withTrackedButtons } from "@/lib/link-tracking";
import { resolveWhatsAppCredentials, sampleHeaderParam, uploadComponentMedia, COMMERCE_GRAPH_VERSION } from "@/lib/commerce";
import { chargeNormalMessage } from "@/lib/normal-messages";
import { fullNumber } from "@/lib/phone";
import { hasSufficientBalanceForCategory, deductBalance } from "@/lib/billing";
import { handOver } from "@/lib/work/hand-over";
import { setupKindFor, type EventType } from "@/lib/integrations/definitions";
import { blockedApps, isAppBlocked } from "../integration-access";

export const APP_NAMES: Record<string, string> = {
  zapier: "Zapier",
  make: "Make",
  pabbly: "Pabbly Connect",
  n8n: "n8n",
  "google-forms": "Google Forms",
  "google-lead-forms": "Google Ads Lead Forms",
  typeform: "Typeform",
  jotform: "Jotform",
  webhooks: "Webhooks",
  slack: "Slack",
  "ms-teams": "Microsoft Teams",
};

/* ------------------------------------------------------------------ helpers */

export function randomToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function sha256(value: string) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

/** Get (or create) the connection for an app, including its secrets. */
export async function getOrCreateConnection(userId: string, appId: string) {
  await connectDB();
  const existing = await IntegrationConnection.findOne({ userId, appId }).select("+token +signingSecret");
  if (existing) return existing;
  return IntegrationConnection.create({
    userId,
    appId,
    enabled: false,
    token: randomToken(),
    signingSecret: `whsec_${randomToken(24)}`,
  });
}

/**
 * Outgoing URLs must be public https endpoints (plain http allowed in development),
 * so an account cannot make the server call itself or the private network.
 */
export function checkOutgoingUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "Enter a full URL starting with https://";
  }
  const dev = process.env.NODE_ENV === "development";
  if (url.protocol !== "https:" && !(dev && url.protocol === "http:")) return "The URL must start with https://";
  if (url.username || url.password) return "The URL must not contain a username or password";

  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!dev) {
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
      return "Private addresses are not allowed";
    }
    if (isPrivateIp(host)) return "Private addresses are not allowed";
  }
  return null;
}

function isPrivateIp(host: string) {
  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return (
      a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
    );
  }
  if (host.includes(":")) {
    return host === "::1" || host === "::" || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80") || host.startsWith("::ffff:");
  }
  return false;
}

/** Digits only, with the default country code added to bare local numbers. */
export function normalizePhone(raw: any, defaultCountryCode = "91"): string {
  const digits = fullNumber(raw, defaultCountryCode);
  return digits.length >= 8 && digits.length <= 15 ? digits : "";
}

/* ------------------------------------------------------------- outgoing */

const listCache = new Map<string, { at: number; list: any[] }>();
const CACHE_MS = 30_000;

/** Drop the cached connection list after settings change. */
export function invalidateConnections(userId: string) {
  listCache.delete(String(userId));
}

async function outgoingConnections(userId: string) {
  const key = String(userId);
  const hit = listCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.list;
  await connectDB();
  const list = await IntegrationConnection.find({ userId, enabled: true, "config.url": { $nin: ["", null] } })
    .select("+signingSecret appId config")
    .lean();
  listCache.set(key, { at: Date.now(), list });
  return list;
}

/**
 * Send an AllChat event to every connected app that subscribed to it.
 * Never throws and never waits for the receivers: call it without await.
 */
export function emitEvent(userId: any, type: EventType, data: Record<string, any>) {
  if (!userId) return;
  void (async () => {
    try {
      const list = await outgoingConnections(String(userId));
      const blocked = await blockedApps(String(userId));
      await Promise.all(
        list
          .filter((c: any) => (c.config?.events || []).includes(type) && !blocked.has(c.appId))
          // The integrations worker sends it, so a slow receiver never holds up the website
          .map((c: any) => handOver("integrations", "event", { connectionId: String(c._id), type, data }))
      );
    } catch (err: any) {
      console.warn("[integrations] emit failed:", err?.message);
    }
  })();
}

/** One handed-over event (integrations worker). Skipped if the app was switched off meanwhile. */
export async function deliverEvent(connectionId: string, type: string, data: Record<string, any>) {
  const conn = await IntegrationConnection.findOne({ _id: connectionId, enabled: true, "config.url": { $nin: ["", null] } })
    .select("+signingSecret appId config")
    .lean();
  if (conn) await deliver(conn, type, data);
}

/** POST one event to one connection and record the result. */
export async function deliver(conn: any, type: string, data: Record<string, any>) {
  const kind = setupKindFor(conn.appId);
  const payload = { id: `evt_${randomToken(12)}`, event: type, createdAt: new Date().toISOString(), data };
  const body =
    kind === "notify"
      ? JSON.stringify(conn.appId === "ms-teams" ? teamsCard(type, data) : { text: slackText(type, data) })
      : JSON.stringify(payload);

  const headers: Record<string, string> = { "Content-Type": "application/json", "User-Agent": "AllChat-Webhooks/1.0" };
  if (kind !== "notify") {
    headers["X-AllChat-Event"] = type;
    headers["X-AllChat-Signature"] = `sha256=${crypto.createHmac("sha256", conn.signingSecret || "").update(body).digest("hex")}`;
  }

  let ok = false;
  let status = "";
  let error = "";
  try {
    const urlError = checkOutgoingUrl(conn.config?.url || "");
    if (urlError) throw new Error(urlError);
    const res = await fetch(conn.config.url, {
      method: "POST",
      headers,
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });
    ok = res.ok;
    status = `HTTP ${res.status}`;
    if (!ok) error = (await res.text().catch(() => "")).slice(0, 300) || status;
  } catch (err: any) {
    status = "error";
    error = err?.name === "TimeoutError" ? "Timed out after 8 seconds" : err?.message || "Request failed";
  }

  await IntegrationConnection.updateOne(
    { _id: conn._id },
    {
      $set: { "stats.lastOutboundAt": new Date(), "stats.lastStatus": status, "stats.lastError": ok ? "" : error },
      $inc: { "stats.outboundCount": 1 },
    }
  ).catch(() => {});

  return { ok, status, error };
}

const EVENT_TITLES: Record<string, string> = {
  "message.received": "💬 New WhatsApp message",
  "message.status": "📨 Message status update",
  "order.created": "🛒 New WhatsApp order",
  "form.submitted": "📝 New form response",
  "lead.received": "🎯 New lead",
  test: "✅ AllChat test notification",
};

function summaryLines(type: string, data: Record<string, any>): string[] {
  const lines: string[] = [];
  const who = [data.name, data.phone ? `+${String(data.phone).replace(/^\+/, "")}` : ""].filter(Boolean).join(" · ");
  if (who) lines.push(who);
  if (type === "message.received" && data.text) lines.push(`“${String(data.text).slice(0, 300)}”`);
  if (type === "message.status") lines.push(`Status: ${data.status}${data.error ? ` (${data.error})` : ""}`);
  if (type === "order.created") lines.push(`Order ${data.orderNumber || ""} · ${data.summary || ""}`.trim());
  if (type === "form.submitted" && data.formName) lines.push(`Form: ${data.formName}`);
  if (type === "lead.received" && data.source) lines.push(`Source: ${data.source}`);
  if (type === "test") lines.push(data.message || "Your AllChat connection works.");
  return lines;
}

function slackText(type: string, data: Record<string, any>) {
  return [`*${EVENT_TITLES[type] || type}*`, ...summaryLines(type, data)].join("\n");
}

function teamsCard(type: string, data: Record<string, any>) {
  return {
    type: "message",
    attachments: [
      {
        contentType: "application/vnd.microsoft.card.adaptive",
        content: {
          $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
          type: "AdaptiveCard",
          version: "1.4",
          body: [
            { type: "TextBlock", text: EVENT_TITLES[type] || type, weight: "Bolder", size: "Medium" },
            ...summaryLines(type, data).map((t) => ({ type: "TextBlock", text: t, wrap: true })),
          ],
        },
      },
    ],
  };
}

/* ---------------------------------------------------------------- sending */

export async function credentialsFor(userId: string, phoneNumberId?: string) {
  const user: any = await User.findById(userId).lean();
  if (!user) throw new Error("Account not found");
  const creds = resolveWhatsAppCredentials(user, phoneNumberId || undefined);
  if (!creds.phoneNumberId || !creds.token) throw new Error("No WhatsApp number is connected to this account");
  return creds;
}

async function graphSend(phoneNumberId: string, token: string, payload: any) {
  const res = await fetch(`https://graph.facebook.com/${COMMERCE_GRAPH_VERSION}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", ...(await withTrackedButtons(phoneNumberId, payload)) }),
  });
  const data = await res.json().catch(() => ({}));
  const wamid = data?.messages?.[0]?.id;
  if (!res.ok || !wamid) {
    const details = data?.error?.error_data?.details;
    throw new Error(`${data?.error?.message || `WhatsApp send failed (HTTP ${res.status})`}${details ? ` — ${details}` : ""}`);
  }
  return String(wamid);
}

/**
 * The photo, video or file saved with the template, uploaded to WhatsApp first. Meta's link to it ends after some weeks,
 * and a message with an old link is accepted and then not delivered. An old link is asked for again.
 */
async function savedHeader(template: any, phoneNumberId: string, token: string): Promise<any | null> {
  const saved = sampleHeaderParam(template);
  if (!saved) return null;
  const upload = async (t: any) => (await uploadComponentMedia([sampleHeaderParam(t)], phoneNumberId, token))[0];
  try {
    return await upload(template);
  } catch {
    try {
      if (!template.metaTemplateId) throw new Error("no Meta id");
      const r = await fetch(`https://graph.facebook.com/${COMMERCE_GRAPH_VERSION}/${template.metaTemplateId}?fields=components`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) });
      const now: any = await r.json();
      const header = await upload(now);
      const at = (template.components || []).findIndex((c: any) => String(c.type).toUpperCase() === "HEADER");
      const example = now.components.find((c: any) => String(c.type).toUpperCase() === "HEADER")?.example;
      if (at >= 0 && example) await Template.updateOne({ _id: template._id }, { $set: { [`components.${at}.example`]: example } }).catch(() => {});
      return header;
    } catch (e: any) {
      console.warn(`[templates] saved file of ${template.name}:`, e?.message);
      throw new Error("The photo or file saved with this template can't be loaded any more. Please choose a new one.");
    }
  }
}

/** Text in a template's body, to count its {{n}} placeholders. */
function templateBody(template: any): string {
  const comps: any[] = Array.isArray(template?.components) ? template.components : [];
  return comps.find((c) => String(c.type).toUpperCase() === "BODY")?.text || "";
}

/**
 * Send an approved template the account owns. Body placeholders are filled from
 * `variables` in order; missing ones fall back to the contact name, then "-".
 * The template's category price is checked first and deducted after sending.
 */
export async function sendTemplateForUser(opts: {
  userId: string;
  to: string;
  templateName: string;
  language?: string;
  variables?: string[];
  contactName?: string;
  phoneNumberId?: string;
  sentBy?: string;
  source: string;
  /** A picture, video or file uploaded to WhatsApp for the header, in place of the one saved with the template */
  headerMedia?: { id: string; type: "image" | "video" | "document"; filename?: string };
  /** Optional button parameters: quick-reply payloads, or a URL button's {{1}} suffix. */
  buttons?: ({ index: number; type: "quick_reply"; payload: string } | { index: number; type: "url"; text: string })[];
  /** REST API: the parts exactly as Meta wants them, in place of everything above */
  components?: any[];
}) {
  await connectDB();
  const filter: any = { userId: opts.userId, name: opts.templateName };
  if (opts.language) filter.language = opts.language;
  const template: any = await Template.findOne(filter).sort({ updatedAt: -1 }).lean();
  if (!template) throw new Error(`Template "${opts.templateName}" was not found in this account`);
  if (String(template.status).toUpperCase() !== "APPROVED") throw new Error(`Template "${opts.templateName}" is not approved yet`);

  const balance = await hasSufficientBalanceForCategory(opts.userId, template.category || "MARKETING", opts.to);
  if (!balance.sufficient) throw new Error("Insufficient wallet balance to send this template");

  const body = templateBody(template);
  const placeholders = Array.from(new Set((body.match(/\{\{\s*(\d+)\s*\}\}/g) || []).map((m) => m.replace(/\D/g, ""))));
  const vars = opts.variables || [];
  const parameters = placeholders
    .sort((a, b) => Number(a) - Number(b))
    .map((_, i) => ({ type: "text", text: String(vars[i] ?? (i === 0 ? opts.contactName : "") ?? "").trim() || "-" }));

  const { phoneNumberId, token } = await credentialsFor(opts.userId, opts.phoneNumberId);
  const header = opts.components
    ? null
    : opts.headerMedia
    ? { type: "header", parameters: [{ type: opts.headerMedia.type, [opts.headerMedia.type]: { id: opts.headerMedia.id, ...(opts.headerMedia.type === "document" ? { filename: opts.headerMedia.filename || "document.pdf" } : {}) } }] }
    : await savedHeader(template, phoneNumberId, token);
  const media = header?.parameters[0] as any;
  const language = template.language || opts.language || "en_US";
  const wamid = await graphSend(phoneNumberId, token, {
    to: opts.to,
    type: "template",
    template: {
      name: template.name,
      language: { code: language },
      components: opts.components || [
        ...(header ? [header] : []),
        ...(parameters.length ? [{ type: "body", parameters }] : []),
        ...(opts.buttons || []).map((b) =>
          b.type === "quick_reply"
            ? { type: "button", sub_type: "quick_reply", index: String(b.index), parameters: [{ type: "payload", payload: b.payload }] }
            : { type: "button", sub_type: "url", index: String(b.index), parameters: [{ type: "text", text: b.text }] }
        ),
      ],
    },
  });

  if (balance.price > 0) await deductBalance(opts.userId, balance.price);

  const filled = placeholders.reduce((text, n, i) => text.split(new RegExp(`\\{\\{\\s*${n}\\s*\\}\\}`)).join(parameters[i].text), body);
  await Message.create({
    userId: opts.userId,
    phone: opts.to,
    text: filled || `[Template: ${template.name}]`,
    direction: "out",
    messageType: "template",
    templateName: template.name,
    templateLanguage: language,
    templateBodyText: filled,
    ...(media ? { mediaUrl: String(media[media.type].id), templateHeaderType: media.type } : {}),
    whatsappMessageId: wamid,
    status: "sent",
    whatsappPhoneNumberId: phoneNumberId,
    source: opts.source,
    ...(opts.sentBy ? { sentBy: opts.sentBy } : {}),
  }).catch((e: any) => console.warn("[integrations] message log failed:", e?.message));

  return { wamid, price: balance.price, template: template.name };
}

/** Free-form text; WhatsApp only delivers it within 24 hours of the customer's last message. */
export async function sendTextForUser(opts: { userId: string; to: string; text: string; phoneNumberId?: string; source: string; sentBy?: string }) {
  await connectDB();
  const { phoneNumberId, token } = await credentialsFor(opts.userId, opts.phoneNumberId);
  const text = opts.text.slice(0, 4096);
  const wamid = await graphSend(phoneNumberId, token, { to: opts.to, type: "text", text: { preview_url: true, body: text } });
  await Message.create({
    userId: opts.userId,
    phone: opts.to,
    text,
    direction: "out",
    messageType: "text",
    whatsappMessageId: wamid,
    status: "sent",
    whatsappPhoneNumberId: phoneNumberId,
    source: opts.source,
    ...(opts.sentBy ? { sentBy: opts.sentBy } : {}),
  }).catch((e: any) => console.warn("[integrations] message log failed:", e?.message));
  if (opts.source === "api") await chargeNormalMessage(opts.userId, opts.to, "REST API Message Charge", { from: "api" });
  // From Live Chat: planned messages and payment links
  if (opts.source.startsWith("chat")) await chargeNormalMessage(opts.userId, opts.to, opts.source === "chat-payment" ? "Live Chat Payment Link Charge" : "Live Chat Message Charge", { from: opts.source });
  return { wamid };
}

/** What the REST API may send besides templates and text. Each is written as in Meta's own API. */
export const API_KINDS = ["image", "video", "audio", "document", "sticker", "location", "contacts", "interactive"];

/** Any normal message from the REST API; WhatsApp only delivers it within 24 hours of the customer's last message. */
export async function sendAnyForUser(opts: { userId: string; to: string; type: string; content: any; phoneNumberId?: string; replyTo?: string }) {
  await connectDB();
  const { phoneNumberId, token } = await credentialsFor(opts.userId, opts.phoneNumberId);
  const c = opts.content;
  const wamid = await graphSend(phoneNumberId, token, { to: opts.to, type: opts.type, [opts.type]: c, ...(opts.replyTo ? { context: { message_id: opts.replyTo } } : {}) });
  const place = opts.type === "location" ? [c.name, c.address, `${c.latitude}, ${c.longitude}`].filter(Boolean).join(" · ") : "";
  await Message.create({
    userId: opts.userId,
    phone: opts.to,
    text: String(c.caption || c.body?.text || place || (opts.type === "contacts" ? "[Contact card]" : "")),
    direction: "out",
    messageType: opts.type === "location" || opts.type === "contacts" ? "text" : opts.type,
    ...(c.id || c.link ? { mediaUrl: String(c.id || c.link) } : {}),
    ...(opts.replyTo ? { replyToId: opts.replyTo } : {}),
    whatsappMessageId: wamid,
    status: "sent",
    whatsappPhoneNumberId: phoneNumberId,
    source: "api",
  }).catch((e: any) => console.warn("[integrations] message log failed:", e?.message));
  await chargeNormalMessage(opts.userId, opts.to, "REST API Message Charge", { from: "api" });
  return { wamid };
}

/* ---------------------------------------------------------------- contacts */

export async function upsertContact(userId: string, phone: string, name?: string, tags: string[] = []) {
  await connectDB();
  const cleanTags = Array.from(new Set(tags.map((t) => String(t).trim()).filter(Boolean))).slice(0, 20);
  const update: any = { $setOnInsert: { userId, phone, createdAt: new Date() } };
  if (name && name.trim()) update.$set = { name: name.trim().slice(0, 120) };
  else update.$setOnInsert.name = "Unknown";
  if (cleanTags.length) update.$addToSet = { tags: { $each: cleanTags } };
  const before = await Contact.findOne({ userId, phone }).select("_id").lean();
  const contact = await Contact.findOneAndUpdate({ userId, phone }, update, { upsert: true, new: true }).lean();
  return { contact, created: !before };
}

async function addToLeadStage(userId: string, leadTypeId: string, phone: string, name: string, source: string) {
  if (!mongoose.Types.ObjectId.isValid(leadTypeId)) return false;
  const res = await LeadType.updateOne(
    { _id: leadTypeId, userId, "contacts.phone": { $ne: phone } },
    { $push: { contacts: { name: name || phone, phone, source: "Other", customSource: source, notes: `Added by ${source}` } } }
  );
  return res.modifiedCount > 0;
}

/* ---------------------------------------------------------------- inbound */

type Flat = { key: string; value: string }[];

/** Flatten any JSON payload into "path → text" pairs. */
function flatten(input: any, prefix = "", out: Flat = []): Flat {
  if (input === null || input === undefined) return out;
  if (Array.isArray(input)) {
    input.forEach((v, i) => flatten(v, `${prefix}[${i}]`, out));
  } else if (typeof input === "object") {
    // Jotform-style compound answers: {first, last} names and {full} phone numbers.
    if (typeof input.full === "string" && input.full.trim()) {
      out.push({ key: prefix.toLowerCase(), value: input.full });
      return out;
    }
    if (typeof input.first === "string" && typeof input.last === "string") {
      out.push({ key: prefix.toLowerCase(), value: `${input.first} ${input.last}`.trim() });
      return out;
    }
    for (const [k, v] of Object.entries(input)) flatten(v, prefix ? `${prefix}.${k}` : k, out);
  } else {
    out.push({ key: prefix.toLowerCase(), value: String(input) });
  }
  return out;
}

function pick(flat: Flat, patterns: RegExp[]): string {
  for (const re of patterns) {
    const hit = flat.find((f) => re.test(f.key.split(/[.[\]]/).filter(Boolean).pop() || "") && f.value.trim());
    if (hit) return hit.value.trim();
  }
  return "";
}

/** Typeform webhook → simple key/values using each question's title. */
function fromTypeform(body: any): Record<string, any> | null {
  const fr = body?.form_response;
  if (!fr?.answers) return null;
  const titles: Record<string, string> = {};
  for (const f of fr.definition?.fields || []) titles[f.id] = f.title || f.ref || f.id;
  const out: Record<string, any> = { _form: fr.definition?.title || "Typeform" };
  for (const a of fr.answers) {
    const title = titles[a.field?.id] || a.field?.ref || a.type;
    let value: any = a[a.type];
    if (a.type === "choice") value = a.choice?.label;
    if (a.type === "choices") value = (a.choices?.labels || []).join(", ");
    if (a.type === "phone_number") out.phone = a.phone_number;
    if (a.type === "email") out.email = a.email;
    out[title] = value;
  }
  return out;
}

/**
 * Google Ads lead form webhook: { google_key, lead_id, form_id, campaign_id, is_test,
 * user_column_data: [{ column_id: "PHONE_NUMBER", column_name, string_value }, …] }.
 * https://developers.google.com/google-ads/webhook/docs/implementation
 */
export function fromGoogleAds(body: any): Record<string, any> | null {
  if (!Array.isArray(body?.user_column_data)) return null;
  const out: Record<string, any> = { _form: `Google Ads form ${body.form_id ?? ""}`.trim() };
  for (const col of body.user_column_data) {
    const id = String(col?.column_id || "").toUpperCase();
    const value = col?.string_value ?? "";
    if (id === "PHONE_NUMBER" || id === "WORK_PHONE") out.phone = out.phone || value;
    else if (id === "EMAIL" || id === "WORK_EMAIL") out.email = out.email || value;
    else if (id === "FULL_NAME") out.name = value;
    else if (id === "FIRST_NAME") out.first_name = value;
    else if (id === "LAST_NAME") out.last_name = value;
    out[col?.column_name || id || "field"] = value;
  }
  return out;
}

/** The "Key" to paste into Google Ads; Google sends it back as google_key with every lead. */
export function googleAdsKey(signingSecret: string) {
  return sha256(`google-ads:${signingSecret}`).slice(0, 32);
}

/** Read the request body whatever the sender used: JSON, form-encoded or multipart (Jotform). */
export async function readInboundBody(req: Request): Promise<Record<string, any>> {
  const type = req.headers.get("content-type") || "";
  if (type.includes("application/json")) return (await req.json().catch(() => ({}))) || {};
  if (type.includes("form")) {
    const form = await req.formData().catch(() => null);
    const out: Record<string, any> = {};
    form?.forEach((v, k) => {
      if (typeof v === "string") out[k] = v;
    });
    // Jotform sends answers as a JSON string in "rawRequest".
    if (typeof out.rawRequest === "string") {
      try {
        Object.assign(out, JSON.parse(out.rawRequest));
      } catch {
        /* keep raw */
      }
      delete out.rawRequest;
    }
    return out;
  }
  const text = await req.text().catch(() => "");
  try {
    return JSON.parse(text);
  } catch {
    return Object.fromEntries(new URLSearchParams(text));
  }
}

export interface InboundResult {
  ok: boolean;
  status: number;
  message: string;
  contact?: { phone: string; name: string; created: boolean };
  addedToLeadStage?: boolean;
  templateSent?: boolean;
  templateError?: string;
}

/** Handle a lead posted to /api/integrations/inbound/<token>. */
export async function handleInbound(token: string, rawBody: Record<string, any>): Promise<InboundResult> {
  await connectDB();
  const conn: any = await IntegrationConnection.findOne({ token }).select("+token +signingSecret");
  if (!conn) return { ok: false, status: 404, message: "Unknown integration URL" };
  if (!conn.enabled) return { ok: false, status: 403, message: "This integration is turned off in AllChat" };
  if (await isAppBlocked(String(conn.userId), conn.appId)) {
    await recordInbound(conn, "rejected", "This app isn't available on the account's plan");
    return { ok: false, status: 403, message: "This integration isn't available on this AllChat account's plan" };
  }

  const appName = APP_NAMES[conn.appId] || conn.appId;

  // Google Ads: check the key, and don't create contacts or send templates for test leads.
  const isGoogleAds = conn.appId === "google-lead-forms";
  if (isGoogleAds) {
    if (String(rawBody?.google_key || "") !== googleAdsKey(conn.signingSecret)) {
      await recordInbound(conn, "rejected", "Wrong Google Ads key");
      return { ok: false, status: 401, message: "Wrong key. Copy the Key from AllChat into the Google Ads webhook settings." };
    }
    if (rawBody?.is_test) {
      await recordInbound(conn, "test lead received", "");
      return { ok: true, status: 200, message: "Test lead received. Real leads will be added as contacts." };
    }
  }

  const body = (isGoogleAds ? fromGoogleAds(rawBody) : null) || fromTypeform(rawBody) || rawBody;
  const flat = flatten(body);

  const phoneRaw = pick(flat, [/^(phone|phone_?number|mobile|mobile_?number|whatsapp|whatsapp_?number|wa_?id|contact_?number|cell)$/, /phone|mobile|whatsapp|contact/]);
  const phone = normalizePhone(phoneRaw, conn.config?.defaultCountryCode || "91");
  if (!phone) {
    await recordInbound(conn, "rejected", isGoogleAds ? "The lead form has no phone number question" : "No valid phone number in the request");
    // Google Ads keeps retrying anything but 200, so answer 200 and show the problem in AllChat.
    if (isGoogleAds) return { ok: false, status: 200, message: "Lead had no phone number. Add a Phone number question to your Google Ads lead form." };
    return { ok: false, status: 422, message: "No valid phone number found. Send a field named phone (with country code)." };
  }

  const first = pick(flat, [/^(first_?name|firstname|fname)$/]);
  const last = pick(flat, [/^(last_?name|lastname|lname|surname)$/]);
  const name = pick(flat, [/^(name|full_?name|fullname|customer_?name|contact_?name|your_?name)$/, /name/]) || [first, last].filter(Boolean).join(" ");
  const email = pick(flat, [/^(email|e_?mail|email_?address)$/, /email/]);

  const bodyTags = typeof body.tags === "string" ? body.tags.split(",") : Array.isArray(body.tags) ? body.tags : [];
  const tags = [...(conn.config?.tags || []), ...bodyTags.map(String)];

  const { created } = await upsertContact(String(conn.userId), phone, name, tags);

  let addedToLeadStage = false;
  const leadTypeId = String(body.leadTypeId || conn.config?.leadTypeId || "");
  if (leadTypeId) addedToLeadStage = await addToLeadStage(String(conn.userId), leadTypeId, phone, name, appName).catch(() => false);

  let templateSent = false;
  let templateError = "";
  const templateName = String(body.templateName || body.template || conn.config?.templateName || "").trim();
  if (templateName) {
    try {
      const vars = Array.isArray(body.variables) ? body.variables.map(String) : undefined;
      await sendTemplateForUser({
        userId: String(conn.userId),
        to: phone,
        templateName,
        language: body.templateLanguage || conn.config?.templateLanguage || undefined,
        variables: vars,
        contactName: name,
        phoneNumberId: conn.config?.phoneNumberId || undefined,
        source: `integration:${conn.appId}`,
      });
      templateSent = true;
    } catch (err: any) {
      templateError = err?.message || "Template send failed";
    }
  }

  await recordInbound(conn, templateError ? "received (template failed)" : "received", templateError);

  emitEvent(conn.userId, "lead.received", { source: appName, phone, name, email, tags, created });

  return {
    ok: true,
    status: 200,
    message: "Lead received",
    contact: { phone, name: name || "Unknown", created },
    addedToLeadStage,
    templateSent,
    ...(templateError ? { templateError } : {}),
  };
}

async function recordInbound(conn: any, status: string, error: string) {
  await IntegrationConnection.updateOne(
    { _id: conn._id },
    {
      $set: { "stats.lastInboundAt": new Date(), "stats.lastStatus": status, "stats.lastError": error },
      $inc: { "stats.inboundCount": 1 },
    }
  ).catch(() => {});
}
