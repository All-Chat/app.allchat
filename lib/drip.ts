/* eslint-disable @typescript-eslint/no-explicit-any */
// ============================================================================
// DRIP CAMPAIGN ENGINE
// Runs inside workers/messageWorker.ts. Every tick it sends the next step to
// each enrolled contact whose time has come, then schedules the step after.
// Relative imports on purpose: this file is loaded by the tsx worker too.
// ============================================================================
import DripCampaign from "../models/DripCampaign";
import DripEnrollment from "../models/DripEnrollment";
import User from "../models/User";
import Message from "../models/Message";
import OptNumber from "../models/OptNumber";
import Transaction from "../models/Transaction";
import { getPriceForRecipient } from "./billing";
import { priceListReady } from "./price-list";
import { withTrackedButtons } from "./link-tracking";

const META_API_VERSION = process.env.WHATSAPP_GRAPH_API_VERSION || "v21.0";
const IST_OFFSET_MS = 330 * 60 * 1000; // India Standard Time (UTC+05:30)
const LOCK_MS = 5 * 60 * 1000;

export type DripStep = {
  id: string;
  type: "template" | "text";
  delayValue: number;
  delayUnit: "minutes" | "hours" | "days";
  sendTime?: string;
  templateName?: string;
  templateCategory?: string;
  languageCode?: string;
  headerFormat?: string;
  mediaUrl?: string;
  variables?: string[];
  bodyText?: string;
  text?: string;
};

// ---------- Scheduling ----------

/** When a step is due, counted from `base` (campaign start, or the previous step's send). */
export function computeNextRunAt(base: Date, step: Pick<DripStep, "delayValue" | "delayUnit" | "sendTime">): Date {
  const value = Math.max(0, Number(step.delayValue) || 0);
  const t = base.getTime();

  if (step.delayUnit === "minutes") return new Date(t + value * 60_000);
  if (step.delayUnit === "hours") return new Date(t + value * 3_600_000);

  // days
  const time = /^(\d{1,2}):(\d{2})$/.exec(step.sendTime || "");
  if (!time) return new Date(t + value * 86_400_000);

  // Work in India wall-clock time: shift into IST, set the clock, shift back.
  const ist = new Date(t + IST_OFFSET_MS + value * 86_400_000);
  ist.setUTCHours(Number(time[1]), Number(time[2]), 0, 0);
  const target = new Date(ist.getTime() - IST_OFFSET_MS);
  return target.getTime() < t ? new Date(t) : target; // "Day 0 at 10:00" after 10:00 → send now
}

export function normalizePhone(raw: any, countryCode = "91"): string {
  let s = String(raw ?? "").trim();
  if (!s) return "";
  if (/e/i.test(s) || s.includes(".")) {
    const parsed = parseFloat(s);
    if (!isNaN(parsed)) s = parsed.toFixed(0);
  }
  let clean = s.replace(/\D/g, "");
  if (clean.startsWith("0")) clean = clean.replace(/^0+/, "");
  if (clean && clean.length <= 10 && !clean.startsWith(countryCode)) clean = countryCode + clean;
  return clean;
}

/** Digits-only set of a user's opted-out numbers (full and last-10-digit forms). */
export async function getOptOutSet(userId: string): Promise<Set<string>> {
  const rows = await OptNumber.find({ userId: String(userId) }).select("phoneNumber").lean<any[]>();
  const set = new Set<string>();
  for (const r of rows) {
    const d = String(r.phoneNumber || "").replace(/\D/g, "");
    if (!d) continue;
    set.add(d);
    set.add(d.slice(-10));
  }
  return set;
}

export const isOptedOut = (set: Set<string>, phone: string) => set.has(phone) || set.has(phone.slice(-10));

// ---------- Credentials (same rules as /api/campaigns/start) ----------

export async function resolveSender(userId: string, phoneNumberId: string) {
  const user: any = await User.findById(userId).lean();
  if (!user) return null;
  let payer: any = user;
  if (user.parentTenantId) {
    const p = await User.findOne({ tenantId: user.parentTenantId }).lean();
    if (p) payer = p;
  }
  const match = (n: any) =>
    n.whatsappPhoneNumberId === phoneNumberId || n.phoneNumberId === phoneNumberId || n._id?.toString() === phoneNumberId;

  const num = user.whatsappNumbers?.find(match) || payer.whatsappNumbers?.find(match);
  const token =
    num?.whatsappAccessToken || user.whatsappAccessToken || payer.whatsappAccessToken || process.env.META_ACCESS_TOKEN || "";
  if (!phoneNumberId || !token) return null;
  return { user, payer, phoneNumberId, token, senderName: num?.name || "" };
}

// ---------- Sending ----------

/** Fill {{name}}, {{phone}} and {{col:Column}} (a column from the uploaded sheet). */
export function fillVars(value: string, enr: { name?: string; phone: string; fields?: Record<string, any> }) {
  return String(value || "")
    .replace(/\{\{\s*col:([^}]+?)\s*\}\}/gi, (_m, col) => {
      const v = enr.fields?.[String(col).trim()];
      return v != null && String(v).trim() !== "" ? String(v) : "-";
    })
    .replace(/\{\{\s*name\s*\}\}/gi, enr.name || "Customer")
    .replace(/\{\{\s*phone\s*\}\}/gi, enr.phone);
}

async function postMessage(phoneNumberId: string, token: string, payload: any) {
  try {
    const res = await fetch(`https://graph.facebook.com/${META_API_VERSION}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(await withTrackedButtons(phoneNumberId, payload)),
    });
    const data: any = await res.json().catch(() => ({}));
    const wamid = data?.messages?.[0]?.id || null;
    if (res.ok && wamid) return { ok: true as const, wamid };
    const err = data?.error;
    return { ok: false as const, error: err ? `${res.status}${err.code ? ` / ${err.code}` : ""}: ${err.message}` : `HTTP ${res.status}` };
  } catch (e: any) {
    return { ok: false as const, error: e?.message || "Network error" };
  }
}

function templateComponents(step: DripStep, vars: string[]) {
  const components: any[] = [];
  const fmt = String(step.headerFormat || "").toLowerCase();
  if (["image", "video", "document"].includes(fmt) && step.mediaUrl) {
    const media: any = step.mediaUrl.startsWith("http") ? { link: step.mediaUrl } : { id: step.mediaUrl };
    if (fmt === "document") media.filename = "document.pdf";
    components.push({ type: "header", parameters: [{ type: fmt, [fmt]: media }] });
  }
  if (vars.length) components.push({ type: "body", parameters: vars.map((text) => ({ type: "text", text })) });
  return components;
}

/** Charge one free-text message the same way the workflow webhook does. */
async function chargeTextMessage(user: any, payer: any, phone: string, campaignName: string, campaignId: string) {
  const self = await User.findById(user._id)
    .select("outgoingMessageBillingEnabled pricePerOutgoingMessage freeOutgoingMessages outgoingMessagesSent")
    .lean<any>();
  let enabled = self?.outgoingMessageBillingEnabled;
  let price = Number(self?.pricePerOutgoingMessage || 0);
  if (!enabled && payer._id.toString() !== user._id.toString()) {
    enabled = payer.outgoingMessageBillingEnabled;
    price = Number(payer.pricePerOutgoingMessage || 0);
  }
  await User.updateOne({ _id: user._id }, { $inc: { outgoingMessagesSent: 1 } });
  if (!enabled || price <= 0) return;
  const free = Number(self?.freeOutgoingMessages || 0);
  if (free > 0 && Number(self?.outgoingMessagesSent || 0) < free) return;
  await User.updateOne({ _id: payer._id }, { $inc: { balance: -price } });
  await Transaction.create({
    userId: payer._id, type: "debit", amount: price, status: "success",
    description: `Drip campaign message: ${campaignName}`,
    metadata: { phone, campaignName, dripCampaignId: campaignId, templateName: "Free text", source: "drip" },
  });
}

// ---------- Processing ----------

type Ctx = { campaign: any; sender: Awaited<ReturnType<typeof resolveSender>>; optOut: Set<string> };

async function loadCtx(cache: Map<string, Ctx>, campaignId: string): Promise<Ctx | null> {
  if (cache.has(campaignId)) return cache.get(campaignId)!;
  const campaign: any = await DripCampaign.findById(campaignId).lean();
  if (!campaign) return null;
  const sender = await resolveSender(String(campaign.userId), campaign.senderPhoneId);
  const ctx = { campaign, sender, optOut: await getOptOutSet(String(campaign.userId)) };
  cache.set(campaignId, ctx);
  return ctx;
}

async function finishStep(enr: any, ctx: Ctx, result: { status: "sent" | "failed" | "skipped"; wamid?: string | null; error?: string }) {
  const { campaign } = ctx;
  const i = enr.currentStep;
  const now = new Date();
  const next = i + 1;
  const done = next >= campaign.steps.length;

  await DripEnrollment.updateOne(
    { _id: enr._id },
    {
      $set: {
        currentStep: next,
        status: done ? "completed" : "active",
        nextRunAt: done ? now : computeNextRunAt(now, campaign.steps[next]),
        lockedAt: null,
        lastError: result.error || "",
      },
      $push: { history: { stepIndex: i, status: result.status, wamid: result.wamid || null, error: result.error || "", at: now } },
    }
  );
  const counter = result.status === "sent" ? "sentCount" : result.status === "failed" ? "failedCount" : "skippedCount";
  await DripCampaign.updateOne({ _id: campaign._id }, { $inc: { [`steps.${i}.${counter}`]: 1 } });
}

async function processEnrollment(enr: any, cache: Map<string, Ctx>) {
  const ctx = await loadCtx(cache, String(enr.campaignId));
  if (!ctx) {
    await DripEnrollment.updateOne({ _id: enr._id }, { $set: { status: "stopped", stopReason: "campaign_deleted", lockedAt: null } });
    return;
  }
  const { campaign, sender, optOut } = ctx;
  const step: DripStep | undefined = campaign.steps[enr.currentStep];

  if (!step) {
    await DripEnrollment.updateOne({ _id: enr._id }, { $set: { status: "completed", lockedAt: null } });
    return;
  }

  if (isOptedOut(optOut, enr.phone)) {
    await DripEnrollment.updateOne({ _id: enr._id }, { $set: { status: "stopped", stopReason: "opted_out", lockedAt: null } });
    await DripCampaign.updateOne({ _id: campaign._id }, { $inc: { optedOutCount: 1 } });
    return;
  }

  if (!sender) {
    // No WhatsApp credentials: retry in an hour instead of burning through the steps.
    const msg = "WhatsApp number not connected for this campaign";
    await DripEnrollment.updateOne({ _id: enr._id }, { $set: { lockedAt: null, nextRunAt: new Date(Date.now() + 3_600_000), lastError: msg } });
    await DripCampaign.updateOne({ _id: campaign._id }, { $set: { lastError: msg } });
    return;
  }

  // ----- Free text: only inside the 24h window -----
  if (step.type === "text") {
    const since = new Date(Date.now() - 24 * 3_600_000);
    const recent = await Message.exists({
      userId: campaign.userId,
      phone: { $in: [enr.phone, `+${enr.phone}`] },
      direction: "in",
      createdAt: { $gte: since },
    });
    if (!recent) {
      await finishStep(enr, ctx, { status: "skipped", error: "Contact hasn't messaged in the last 24 hours" });
      return;
    }
    const body = fillVars(step.text || "", enr);
    const r = await postMessage(sender.phoneNumberId, sender.token, {
      messaging_product: "whatsapp", to: enr.phone, type: "text", text: { body, preview_url: true },
    });
    if (r.ok) {
      await chargeTextMessage(sender.user, sender.payer, enr.phone, campaign.name, String(campaign._id));
      await Message.create({
        userId: campaign.userId, phone: enr.phone, text: body, direction: "out", messageType: "text",
        status: "sent", whatsappMessageId: r.wamid, metaMessageId: r.wamid, whatsappPhoneNumberId: sender.phoneNumberId,
      }).catch(() => {});
    }
    await finishStep(enr, ctx, r.ok ? { status: "sent", wamid: r.wamid } : { status: "failed", error: r.error });
    return;
  }

  // ----- Template -----
  const category = (step.templateCategory || "MARKETING").toUpperCase();
  await priceListReady();
  const price = Number(getPriceForRecipient(sender.payer, category, enr.phone)) || 0;
  if (price > 0 && Number(sender.payer.balance || 0) < price) {
    const msg = "Insufficient balance — waiting for recharge";
    await DripEnrollment.updateOne({ _id: enr._id }, { $set: { lockedAt: null, nextRunAt: new Date(Date.now() + 3_600_000), lastError: msg } });
    await DripCampaign.updateOne({ _id: campaign._id }, { $set: { lastError: msg } });
    return;
  }

  const vars = (step.variables || []).map((v) => fillVars(v, enr) || " ");
  const r = await postMessage(sender.phoneNumberId, sender.token, {
    messaging_product: "whatsapp",
    to: enr.phone,
    type: "template",
    template: { name: step.templateName, language: { code: step.languageCode || "en" }, components: templateComponents(step, vars) },
  });

  if (r.ok) {
    if (price > 0) {
      sender.payer.balance = Math.round((Number(sender.payer.balance || 0) - price) * 100) / 100;
      await User.updateOne({ _id: sender.payer._id }, { $inc: { balance: -price } });
      await Transaction.create({
        userId: sender.payer._id, type: "campaign", amount: price, status: "success",
        description: `Drip campaign: ${campaign.name}`,
        metadata: { phone: enr.phone, campaignName: campaign.name, dripCampaignId: String(campaign._id), templateName: step.templateName, wamid: r.wamid, source: "drip" },
      }).catch(() => {});
    }
    let bodyText = step.bodyText || "";
    vars.forEach((v, idx) => (bodyText = bodyText.replace(`{{${idx + 1}}}`, v)));
    await Message.create({
      userId: campaign.userId, phone: enr.phone, text: bodyText || `[Template: ${step.templateName}]`, direction: "out",
      messageType: "template", templateName: step.templateName, templateBodyText: bodyText, templateLanguage: step.languageCode,
      status: "sent", whatsappMessageId: r.wamid, metaMessageId: r.wamid, whatsappPhoneNumberId: sender.phoneNumberId,
    }).catch(() => {});
  }
  await finishStep(enr, ctx, r.ok ? { status: "sent", wamid: r.wamid } : { status: "failed", error: r.error });
}

// ---------- Editing a started campaign ----------

/**
 * Map one contact's progress from the old step list to the edited one.
 * Steps are matched by id. The contact continues with the step right after the
 * last step it already received (in the new order), so:
 *  - sent messages are never re-sent;
 *  - edited / inserted / added steps after that point are sent;
 *  - steps placed before that point are skipped for this contact.
 * Returns the new currentStep and the old→new index map for history (-1 = deleted).
 */
export function remapProgress(oldSteps: { id: string }[], newSteps: { id: string }[], currentStep: number) {
  const newIndex = new Map(newSteps.map((s, i) => [s.id, i]));
  const indexMap = oldSteps.map((s) => newIndex.get(s.id) ?? -1);
  const doneMax = Math.max(-1, ...indexMap.slice(0, currentStep));
  return { currentStep: doneMax + 1, indexMap };
}

// ---------- Replies per step ----------

export type StepReply = { text: string; type: string; at: Date };
export const MAX_REPLIES_PER_STEP = 5;

/**
 * For each enrollment, the first replies (max 5) the contact sent after each step.
 * A step's window runs from when it was sent until the next sent step (or now).
 * Failed/skipped steps don't open a window, so replies stay with the last message
 * the contact actually received. Reads the inbound messages the webhook already saves.
 * Returns enrollmentId → array indexed by step (missing = no replies).
 */
export async function collectStepReplies(
  userId: any,
  enrollments: any[],
  maxPerStep = MAX_REPLIES_PER_STEP
): Promise<Map<string, StepReply[][]>> {
  const result = new Map<string, StepReply[][]>();

  type Win = { step: number; from: number; to: number };
  const windows = new Map<string, Win[]>(); // enrollmentId → windows
  let earliest = Infinity;
  for (const e of enrollments) {
    const sent = (e.history || [])
      .filter((h: any) => h.status === "sent" && h.at)
      .map((h: any) => ({ step: h.stepIndex, at: new Date(h.at).getTime() }))
      .sort((a: any, b: any) => a.at - b.at);
    if (!sent.length) continue;
    const w = sent.map((s: any, i: number) => ({ step: s.step, from: s.at, to: sent[i + 1]?.at ?? Infinity }));
    windows.set(String(e._id), w);
    earliest = Math.min(earliest, w[0].from);
  }
  if (!windows.size) return result;

  const withWindows = enrollments.filter((e) => windows.has(String(e._id)));
  const byPhone = new Map<string, any[]>(); // digits → enrollments with that phone
  withWindows.forEach((e) => {
    const p = String(e.phone).replace(/\D/g, "");
    byPhone.set(p, [...(byPhone.get(p) || []), e]);
  });
  const phones = [...byPhone.keys()];

  for (let i = 0; i < phones.length; i += 1000) {
    const chunk = phones.slice(i, i + 1000);
    const msgs = await Message.find({
      userId,
      direction: "in",
      phone: { $in: [...chunk, ...chunk.map((p) => `+${p}`)] },
      createdAt: { $gte: new Date(earliest) },
    })
      .select("phone text messageType createdAt")
      .sort({ createdAt: 1 })
      .lean<any[]>();

    for (const m of msgs) {
      const t = new Date(m.createdAt).getTime();
      for (const e of byPhone.get(String(m.phone).replace(/\D/g, "")) || []) {
        const win = windows.get(String(e._id))!.find((w) => t >= w.from && t < w.to);
        if (!win) continue;
        const id = String(e._id);
        const perStep = result.get(id) || [];
        const list = (perStep[win.step] ||= []);
        if (list.length < maxPerStep) list.push({ text: m.text || `[${m.messageType || "message"}]`, type: m.messageType || "text", at: m.createdAt });
        result.set(id, perStep);
      }
    }
  }
  return result;
}

/** Send every due step. Returns how many enrollments were handled. */
export async function processDueDripEnrollments(maxPerTick = 300): Promise<number> {
  const activeIds = await DripCampaign.find({ status: "active" }).distinct("_id");
  if (!activeIds.length) return 0;

  const cache = new Map<string, Ctx>();
  let handled = 0;

  while (handled < maxPerTick) {
    const now = new Date();
    const enr: any = await DripEnrollment.findOneAndUpdate(
      {
        campaignId: { $in: activeIds },
        status: "active",
        nextRunAt: { $lte: now },
        $or: [{ lockedAt: null }, { lockedAt: { $lt: new Date(now.getTime() - LOCK_MS) } }],
      },
      { $set: { lockedAt: now } },
      { sort: { nextRunAt: 1 }, returnDocument: "after" }
    ).lean();
    if (!enr) break;
    handled++;

    try {
      await processEnrollment(enr, cache);
    } catch (e: any) {
      console.error(`[drip] enrollment ${enr._id} failed:`, e?.message || e);
      await DripEnrollment.updateOne(
        { _id: enr._id },
        { $set: { lockedAt: null, nextRunAt: new Date(Date.now() + 5 * 60_000), lastError: e?.message || "Error" } }
      ).catch(() => {});
    }
  }

  // Campaigns with nobody left in progress are finished — except campaigns linked
  // to a Google Sheet: those stay active (new rows can arrive) until stopped.
  for (const id of activeIds) {
    const remaining = await DripEnrollment.exists({ campaignId: id, status: "active" });
    if (!remaining) {
      await DripCampaign.updateOne(
        { _id: id, status: "active", $or: [{ "sheetSource.url": { $exists: false } }, { "sheetSource.url": "" }, { "sheetSource.url": null }] },
        { $set: { status: "completed", completedAt: new Date() } }
      );
    }
  }
  return handled;
}
