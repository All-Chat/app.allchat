/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Workflow "logic & action" steps, shared by both WhatsApp webhook routes.
 *
 * Every step here stores its settings in `step.config` and its exits in
 * `step.outputs`: { [handleId]: targetStepId[] }. A step runs, picks one exit
 * (handle), and the webhook then continues with that exit's targets (Tag and
 * Opt-out targets first, then the next flow step).
 */
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import Contact from "@/models/Contact";
import Tag from "@/models/Tag";
import Message from "@/models/Message";
import Transaction from "@/models/Transaction";
import Workflow from "@/models/Workflow";
import LeadType from "@/models/LeadType";
import DripCampaign from "@/models/DripCampaign";
import DripEnrollment from "@/models/DripEnrollment";
import { getPriceForRecipient } from "@/lib/billing";
import { priceListReady } from "@/lib/price-list";
import { withTrackedButtons } from "@/lib/link-tracking";
import { computeNextRunAt } from "@/lib/drip";
import { getScopeUserIds } from "@/lib/segments";
import { appendRowToGoogleSheet } from "@/lib/googleSheetSync";

const META_API_VERSION = process.env.WHATSAPP_GRAPH_API_VERSION || "v21.0";

export const ACTION_STEP_TYPES = [
  "condition_node",
  "business_hours_node",
  "split_node",
  "goto_node",
  "send_template_node",
  "drip_node",
  "remove_tag_node",
  "pipeline_node",
  "sheet_node",
  "webhook_node",
] as const;

export function isActionStep(stepType: string | undefined | null) {
  return !!stepType && (ACTION_STEP_TYPES as readonly string[]).includes(stepType);
}

export type ActionCtx = {
  userId: string;
  tenantId: string | null;
  accessToken: string;
  phoneNumberId: string;
  phone: string;
  workflow: any;
};

/** Which exit to follow, or a jump to another step / workflow. null = stop here. */
export type ActionResult = { handle: string } | { jump: { workflow: any; stepId: string } } | null;

// ---------------------------------------------------------------------------
// Loop guard: Go To steps can create loops. Allow at most 40 action steps per
// contact per minute, then stop the run.
// ---------------------------------------------------------------------------
const hops = new Map<string, { n: number; t: number }>();
function tooManyHops(key: string) {
  const now = Date.now();
  const h = hops.get(key);
  if (!h || now - h.t > 60_000) {
    hops.set(key, { n: 1, t: now });
    if (hops.size > 5000) hops.clear();
    return false;
  }
  h.n += 1;
  return h.n > 40;
}

/** Targets of one exit; Tag / Opt-out steps first so they run before the next message. */
export function exitTargets(step: any, steps: Record<string, any>, handle: string): string[] {
  const raw = step?.outputs?.[handle];
  const list: string[] = (Array.isArray(raw) ? raw : raw ? [raw] : []).filter((id: string) => steps[id]);
  const side = (id: string) => ["tag_node", "opt_in_node", "remove_tag_node"].includes(steps[id]?.stepType);
  return [...list.filter(side), ...list.filter((id) => !side(id))];
}

// ---------------------------------------------------------------------------
// Contact helpers
// ---------------------------------------------------------------------------
function last10(phone: string) {
  return String(phone || "").replace(/\D/g, "").slice(-10);
}

async function findContact(userId: string, phone: string) {
  const d = String(phone || "").replace(/\D/g, "");
  const l10 = last10(phone);
  const or: any[] = [{ phone: d }, { phone: `+${d}` }];
  if (l10.length === 10) or.push({ phone: new RegExp(`${l10}$`) });
  return Contact.findOne({ userId, $or: or });
}

async function lastIncomingText(userId: string, phone: string) {
  const d = String(phone || "").replace(/\D/g, "");
  const m: any = await Message.findOne({ userId, phone: { $in: [d, `+${d}`] }, direction: "in" })
    .sort({ createdAt: -1 })
    .select("text")
    .lean();
  return String(m?.text || "");
}

/** Fill {{name}}, {{phone}}, {{message}}, {{date}}, {{time}} and {{field:key}}. */
function fillVars(text: string, v: { name: string; phone: string; message: string; fields: Record<string, any> }) {
  const now = new Date();
  return String(text || "")
    .replace(/\{\{\s*field:([^}]+?)\s*\}\}/gi, (_m, k) => {
      const val = v.fields?.[String(k).trim()];
      return val == null ? "" : String(val);
    })
    .replace(/\{\{\s*name\s*\}\}/gi, v.name || "Customer")
    .replace(/\{\{\s*phone\s*\}\}/gi, v.phone)
    .replace(/\{\{\s*message\s*\}\}/gi, v.message)
    .replace(/\{\{\s*date\s*\}\}/gi, now.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }))
    .replace(/\{\{\s*time\s*\}\}/gi, now.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }));
}

async function loadVars(ctx: ActionCtx) {
  const contact: any = await findContact(ctx.userId, ctx.phone);
  return {
    contact,
    vars: {
      name: contact?.name && contact.name !== "Unknown" ? contact.name : "",
      phone: ctx.phone,
      message: await lastIncomingText(ctx.userId, ctx.phone),
      fields: (contact?.customFields as Record<string, any>) || {},
    },
  };
}

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------
/** One text rule of a Condition step. */
export function textTest(actual: string, op: string, expected: string) {
  const a = String(actual ?? "").trim().toLowerCase();
  const e = String(expected ?? "").trim().toLowerCase();
  switch (op) {
    case "equals": return a === e;
    case "not_equals": return a !== e;
    case "contains": return e !== "" && a.includes(e);
    case "not_contains": return e === "" || !a.includes(e);
    case "starts_with": return a.startsWith(e);
    case "is_empty": return a === "";
    case "not_empty": return a !== "";
    case "greater": return Number(a) > Number(e);
    case "less": return Number(a) < Number(e);
    default: return false;
  }
}

type Rule = { field: string; op: string; value?: string; key?: string };

async function runCondition(step: any, ctx: ActionCtx): Promise<ActionResult> {
  const cfg = step.config || {};
  const rules: Rule[] = Array.isArray(cfg.rules) ? cfg.rules : [];
  if (!rules.length) return { handle: "no" };
  const { contact, vars } = await loadVars(ctx);
  const tags: string[] = (contact?.tags || []).map((t: string) => t.toLowerCase());

  let pipelineIds: string[] | null = null;
  const inPipeline = async (leadTypeId: string) => {
    if (!pipelineIds) {
      const l10 = last10(ctx.phone);
      const scope = await getScopeUserIds(ctx.userId);
      const docs = await LeadType.find({ userId: { $in: scope }, "contacts.phone": new RegExp(`${l10}$`) }).select("_id").lean<any[]>();
      pipelineIds = docs.map((d) => String(d._id));
    }
    return pipelineIds.includes(String(leadTypeId));
  };

  const check = async (r: Rule): Promise<boolean> => {
    switch (r.field) {
      case "message": return textTest(vars.message, r.op, r.value || "");
      case "name": return textTest(vars.name, r.op, r.value || "");
      case "tag": {
        const has = tags.includes(String(r.value || "").toLowerCase());
        return r.op === "not_has" ? !has : has;
      }
      case "field": return textTest(vars.fields?.[r.key || ""], r.op, r.value || "");
      case "pipeline": {
        const inside = await inPipeline(r.value || "");
        return r.op === "not_in" ? !inside : inside;
      }
      default: return false;
    }
  };

  const results: boolean[] = [];
  for (const r of rules) results.push(await check(r));
  const pass = cfg.match === "any" ? results.some(Boolean) : results.every(Boolean);
  return { handle: pass ? "yes" : "no" };
}

function runBusinessHours(step: any): ActionResult {
  const cfg = step.config || {};
  const tz = cfg.timezone || "Asia/Kolkata";
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date());
  const day = (parts.find((p) => p.type === "weekday")?.value || "").slice(0, 3).toLowerCase();
  const hh = Number(parts.find((p) => p.type === "hour")?.value || 0);
  const mm = Number(parts.find((p) => p.type === "minute")?.value || 0);
  const now = hh * 60 + mm;
  const today = (cfg.days || {})[day];
  if (!today?.enabled) return { handle: "closed" };
  const toMin = (s: string) => {
    const [h, m] = String(s || "0:0").split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const open = toMin(today.open || "09:00");
  const close = toMin(today.close || "18:00");
  // Overnight hours (e.g. 20:00 → 02:00) wrap past midnight.
  const inside = open <= close ? now >= open && now < close : now >= open || now < close;
  return { handle: inside ? "open" : "closed" };
}

function runSplit(step: any): ActionResult {
  const pct = Math.min(100, Math.max(0, Number(step.config?.percentA ?? 50)));
  return { handle: Math.random() * 100 < pct ? "a" : "b" };
}

async function runGoto(step: any, ctx: ActionCtx): Promise<ActionResult> {
  const cfg = step.config || {};
  if (cfg.mode === "workflow") {
    if (!cfg.workflowId || !mongoose.isValidObjectId(cfg.workflowId)) return null;
    const wf: any = await Workflow.findOne({ _id: cfg.workflowId, userId: ctx.userId }).lean();
    if (!wf || !wf.rootStepId || !wf.steps?.[wf.rootStepId]) return null;
    return { jump: { workflow: wf, stepId: wf.rootStepId } };
  }
  if (!cfg.stepId || !ctx.workflow?.steps?.[cfg.stepId] || cfg.stepId === step.id) return null;
  return { jump: { workflow: ctx.workflow, stepId: cfg.stepId } };
}

async function getPayer(user: any) {
  if (user?.parentTenantId) return (await User.findOne({ tenantId: user.parentTenantId })) || user;
  return user;
}

async function runSendTemplate(step: any, ctx: ActionCtx): Promise<ActionResult> {
  const cfg = step.config || {};
  if (!cfg.templateName) return { handle: "failed" };
  const user: any = await User.findById(ctx.userId);
  if (!user) return { handle: "failed" };
  const payer: any = await getPayer(user);
  const category = String(cfg.category || "MARKETING").toUpperCase();
  await priceListReady();
  const price = Number(getPriceForRecipient(payer, category, ctx.phone)) || 0;
  if (price > 0 && Number(payer.balance || 0) < price) {
    console.warn(`[workflow] Send Template skipped for ${ctx.phone}: insufficient balance`);
    return { handle: "failed" };
  }

  const { vars } = await loadVars(ctx);
  const values: string[] = (cfg.variables || []).map((v: string) => fillVars(v, vars) || " ");
  const components: any[] = [];
  const fmt = String(cfg.headerFormat || "").toLowerCase();
  if (["image", "video", "document"].includes(fmt) && cfg.mediaUrl) {
    const media: any = String(cfg.mediaUrl).startsWith("http") ? { link: cfg.mediaUrl } : { id: cfg.mediaUrl };
    if (fmt === "document") media.filename = "document.pdf";
    components.push({ type: "header", parameters: [{ type: fmt, [fmt]: media }] });
  }
  if (values.length) components.push({ type: "body", parameters: values.map((text) => ({ type: "text", text })) });

  let wamid: string | null = null;
  try {
    const res = await fetch(`https://graph.facebook.com/${META_API_VERSION}/${ctx.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${ctx.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(await withTrackedButtons(ctx.phoneNumberId, {
        messaging_product: "whatsapp",
        to: ctx.phone,
        type: "template",
        template: { name: cfg.templateName, language: { code: cfg.languageCode || "en" }, components },
      })),
    });
    const data: any = await res.json().catch(() => ({}));
    wamid = data?.messages?.[0]?.id || null;
    if (!res.ok || !wamid) {
      console.error("[workflow] Send Template failed:", JSON.stringify(data?.error || data));
      return { handle: "failed" };
    }
  } catch (e: any) {
    console.error("[workflow] Send Template error:", e?.message);
    return { handle: "failed" };
  }

  if (price > 0) {
    await User.updateOne({ _id: payer._id }, { $inc: { balance: -price } });
    await Transaction.create({
      userId: payer._id, type: "campaign", amount: price, status: "success",
      description: `Workflow template: ${cfg.templateName}`,
      metadata: { phone: ctx.phone, templateName: cfg.templateName, wamid, source: "workflow", workflowId: String(ctx.workflow?._id || "") },
    }).catch(() => {});
  }
  let bodyText = String(cfg.bodyText || "");
  values.forEach((v, i) => (bodyText = bodyText.replace(`{{${i + 1}}}`, v)));
  await Message.create({
    userId: ctx.userId, phone: ctx.phone, text: bodyText || `[Template: ${cfg.templateName}]`, direction: "out",
    messageType: "template", templateName: cfg.templateName, templateBodyText: bodyText, templateLanguage: cfg.languageCode || "en",
    status: "sent", whatsappMessageId: wamid, metaMessageId: wamid, whatsappPhoneNumberId: ctx.phoneNumberId, senderNumber: ctx.phoneNumberId,
  }).catch(() => {});
  return { handle: "next" };
}

async function runDrip(step: any, ctx: ActionCtx): Promise<ActionResult> {
  const cfg = step.config || {};
  if (!cfg.campaignId || !mongoose.isValidObjectId(cfg.campaignId)) return { handle: "next" };
  const scope = await getScopeUserIds(ctx.userId);
  const campaign: any = await DripCampaign.findOne({ _id: cfg.campaignId, userId: { $in: scope } }).lean();
  if (!campaign) return { handle: "next" };
  const phone = String(ctx.phone).replace(/\D/g, "");

  if (cfg.action === "stop") {
    await DripEnrollment.updateOne(
      { campaignId: campaign._id, phone, status: "active" },
      { $set: { status: "stopped", stopReason: "workflow", lockedAt: null } }
    );
    return { handle: "next" };
  }

  if (!campaign.steps?.length || ["stopped", "completed"].includes(campaign.status)) return { handle: "next" };
  const existing: any = await DripEnrollment.findOne({ campaignId: campaign._id, phone }).lean();
  if (existing?.status === "active") return { handle: "next" }; // already running
  const { vars } = await loadVars(ctx);
  const nextRunAt = computeNextRunAt(new Date(), campaign.steps[0]);
  if (existing) {
    if (!cfg.restart) return { handle: "next" };
    await DripEnrollment.updateOne(
      { _id: existing._id },
      { $set: { status: "active", currentStep: 0, nextRunAt, stopReason: "", lockedAt: null, lastError: "" } }
    );
  } else {
    await DripEnrollment.create({
      campaignId: campaign._id, userId: campaign.userId, phone, name: vars.name, fields: vars.fields,
      currentStep: 0, nextRunAt, status: "active",
    });
    await DripCampaign.updateOne({ _id: campaign._id }, { $inc: { totalContacts: 1 } });
  }
  return { handle: "next" };
}

async function runRemoveTag(step: any, ctx: ActionCtx): Promise<ActionResult> {
  const tagId = step.config?.tagId;
  if (tagId && mongoose.isValidObjectId(tagId)) {
    const tag: any = await Tag.findById(tagId).lean();
    const contact: any = await findContact(ctx.userId, ctx.phone);
    if (tag && contact) await Contact.updateOne({ _id: contact._id }, { $pull: { tags: tag.name } });
  }
  return { handle: "next" };
}

async function runPipeline(step: any, ctx: ActionCtx): Promise<ActionResult> {
  const leadTypeId = step.config?.leadTypeId;
  if (!leadTypeId || !mongoose.isValidObjectId(leadTypeId)) return { handle: "next" };
  const scope = await getScopeUserIds(ctx.userId);
  const lt: any = await LeadType.findOne({ _id: leadTypeId, userId: { $in: scope } });
  if (!lt) return { handle: "next" };
  const l10 = last10(ctx.phone);
  if ((lt.contacts || []).some((c: any) => last10(c.phone) === l10)) return { handle: "next" };
  const { vars } = await loadVars(ctx);
  lt.contacts.push({
    name: vars.name || ctx.phone,
    phone: ctx.phone,
    notes: String(step.config?.note ? fillVars(step.config.note, vars) : "Added by workflow"),
    source: "WhatsApp",
  });
  await lt.save();
  return { handle: "next" };
}

async function runSheet(step: any, ctx: ActionCtx): Promise<ActionResult> {
  const cfg = step.config || {};
  const cols: { header: string; value: string }[] = Array.isArray(cfg.columns) && cfg.columns.length
    ? cfg.columns
    : [
        { header: "Date", value: "{{date}} {{time}}" },
        { header: "Name", value: "{{name}}" },
        { header: "Phone", value: "{{phone}}" },
        { header: "Last Message", value: "{{message}}" },
      ];
  try {
    const { vars } = await loadVars(ctx);
    await appendRowToGoogleSheet(ctx.userId, {
      spreadsheet: cfg.spreadsheet,
      tab: cfg.tab,
      headers: cols.map((c) => c.header || ""),
      row: cols.map((c) => fillVars(c.value || "", vars)),
    });
    return { handle: "next" };
  } catch (e: any) {
    console.error("[workflow] Add to Google Sheet failed:", e?.message);
    return { handle: "next" };
  }
}

/** Blocks requests to this server, the local network and cloud metadata addresses. */
function isBlockedHost(hostname: string) {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (h === "::1" || h === "0.0.0.0" || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80")) return true;
  const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

function readPath(obj: any, path: string) {
  return String(path || "")
    .split(".")
    .filter(Boolean)
    .reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

async function runWebhook(step: any, ctx: ActionCtx): Promise<ActionResult> {
  const cfg = step.config || {};
  let url: URL;
  try {
    url = new URL(String(cfg.url || ""));
  } catch {
    return { handle: "failed" };
  }
  if (!["http:", "https:"].includes(url.protocol) || isBlockedHost(url.hostname)) return { handle: "failed" };

  const { contact, vars } = await loadVars(ctx);
  const method = String(cfg.method || "POST").toUpperCase() === "GET" ? "GET" : "POST";
  const headers: Record<string, string> = {};
  for (const h of cfg.headers || []) if (h?.key) headers[String(h.key)] = fillVars(String(h.value || ""), vars);

  let body: string | undefined;
  if (method === "POST") {
    const raw = String(cfg.body || "").trim();
    body = raw
      ? fillVars(raw, { ...vars, message: JSON.stringify(vars.message).slice(1, -1), name: JSON.stringify(vars.name).slice(1, -1) })
      : JSON.stringify({ name: vars.name, phone: vars.phone, message: vars.message, fields: vars.fields, workflowId: String(ctx.workflow?._id || "") });
    if (!Object.keys(headers).some((k) => k.toLowerCase() === "content-type")) headers["Content-Type"] = "application/json";
  }

  try {
    const res = await fetch(url, { method, headers, body, redirect: "error", signal: AbortSignal.timeout(10_000) });
    const text = await res.text();
    if (cfg.saveField && contact) {
      let value: any = text;
      try {
        const json = JSON.parse(text);
        value = cfg.responsePath ? readPath(json, cfg.responsePath) : json;
      } catch {}
      if (value !== undefined) {
        const str = typeof value === "string" ? value : JSON.stringify(value);
        await Contact.updateOne({ _id: contact._id }, { $set: { [`customFields.${cfg.saveField}`]: str.slice(0, 2000), updatedAt: new Date() } });
      }
    }
    return { handle: res.ok ? "success" : "failed" };
  } catch (e: any) {
    console.error("[workflow] Webhook step failed:", e?.message);
    return { handle: "failed" };
  }
}

/** Run one logic/action step and say where to go next. */
export async function runActionStep(step: any, ctx: ActionCtx): Promise<ActionResult> {
  if (tooManyHops(`${ctx.userId}:${ctx.phone}`)) {
    console.warn(`[workflow] Stopped a possible loop for ${ctx.phone}`);
    return null;
  }
  await connectDB();
  try {
    switch (step.stepType) {
      case "condition_node": return await runCondition(step, ctx);
      case "business_hours_node": return runBusinessHours(step);
      case "split_node": return runSplit(step);
      case "goto_node": return await runGoto(step, ctx);
      case "send_template_node": return await runSendTemplate(step, ctx);
      case "drip_node": return await runDrip(step, ctx);
      case "remove_tag_node": return await runRemoveTag(step, ctx);
      case "pipeline_node": return await runPipeline(step, ctx);
      case "sheet_node": return await runSheet(step, ctx);
      case "webhook_node": return await runWebhook(step, ctx);
      default: return null;
    }
  } catch (e: any) {
    console.error(`[workflow] ${step.stepType} failed:`, e?.message);
    return null;
  }
}
