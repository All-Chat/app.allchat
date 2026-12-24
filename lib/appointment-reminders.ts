/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Appointment reminders (any number, before or after the appointment, in minutes /
 * hours / days) and birthday wishes. Sent with an approved WhatsApp template
 * (header text/media, body and URL-button variables) or, inside the 24-hour
 * customer-service window, as plain text.
 *
 * Run every minute by workers/messageWorker.ts. Every send is claimed atomically,
 * so running in several processes never sends twice.
 */
import AppointmentSettings from "../models/AppointmentSettings";
import Appointment from "../models/Appointment";
import CustomerBirthday from "../models/CustomerBirthday";
import Message from "../models/Message";
import User from "../models/User";
import Template from "../models/Template";
import Transaction from "../models/Transaction";
import LeadType from "../models/LeadType";
import StaffReminder from "../models/Reminder";
import { getPriceForRecipient } from "./billing";
import { priceListReady } from "./price-list";
import {
  formatDateLabel,
  formatTimeLabel,
  fillPlaceholders,
  partsInTz,
  graphSend,
  logOutgoing,
} from "./appointments";
import { metaMediaIdFor } from "./appointment-media";

export type TemplateRef = {
  name?: string;
  language?: string;
  category?: string; // MARKETING | UTILITY | AUTHENTICATION (sets the price)
  params?: string[]; // body {{1}}, {{2}}...
  headerType?: string; // "" | TEXT | IMAGE | VIDEO | DOCUMENT
  headerParams?: string[];
  buttonParams?: { index: number; value: string }[];
  media?: { file?: string; url?: string; filename?: string } | null;
};

export type ReminderRule = {
  id: string;
  enabled: boolean;
  amount: number;
  unit: "minutes" | "hours" | "days";
  direction: "before" | "after";
  message: string;
  template: TemplateRef;
  // Follow-up options ("after" reminders)
  sendMessage?: boolean;
  onlyCompleted?: boolean;
  staffTask?: { enabled: boolean; leadTypeId: string; note: string } | null;
};

const UNIT_MS = { minutes: 60000, hours: 3600000, days: 86400000 } as const;
const AFTER_GRACE_MS = 24 * 3600000; // an "after" reminder is dropped if more than a day late

/** The reminders in force: the new list, or the old single "X hours before" setting. */
export function effectiveReminders(settings: any): ReminderRule[] {
  if (settings?.remindersConfigured) {
    return (settings.reminders || []).filter((r: any) => r && r.enabled !== false && Number(r.amount) >= 0);
  }
  if (settings?.reminderEnabled === false) return [];
  return [
    {
      id: "default",
      enabled: true,
      amount: Number(settings?.reminderHoursBefore) || 24,
      unit: "hours",
      direction: "before",
      message: settings?.reminderMessage || "",
      template: settings?.reminderTemplate || {},
    },
  ];
}

export function reminderLabel(r: Pick<ReminderRule, "amount" | "unit" | "direction">) {
  const n = Number(r.amount);
  const unit = n === 1 ? r.unit.replace(/s$/, "") : r.unit;
  return `${n} ${unit} ${r.direction}`;
}

export function reminderDueAt(rule: ReminderRule, appt: any) {
  const off = Number(rule.amount) * (UNIT_MS[rule.unit] || UNIT_MS.hours);
  const start = new Date(appt.startAt).getTime();
  if (rule.direction === "after") return start + (Number(appt.durationMinutes) || 30) * 60000 + off;
  return start - off;
}

/** wait | due | skip (booked inside the reminder window) | expired | done */
export function reminderState(rule: ReminderRule, appt: any, now = Date.now()) {
  const sent = (appt.remindersSent || []).some((s: any) => s.reminderId === rule.id);
  const legacyDone = rule.id === "default" && !!appt.reminderSentAt;
  if (sent || legacyDone) return "done";
  const due = reminderDueAt(rule, appt);
  const start = new Date(appt.startAt).getTime();
  if (rule.direction === "before") {
    if (appt.status !== "booked") return "expired";
    if (now < due) return "wait";
    if (now >= start) return "expired";
    const scheduledAt = new Date(appt.scheduledAt || appt.createdAt || 0).getTime();
    if (scheduledAt > due) return "skip"; // booked after this reminder would have gone out
    return "due";
  }
  if (!["booked", "completed"].includes(appt.status)) return "expired";
  if (now < due) return "wait";
  if (now > due + AFTER_GRACE_MS) return "expired";
  if (rule.onlyCompleted && appt.status !== "completed") return "wait"; // until staff marks it Completed
  return "due";
}

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------
async function resolveSender(userId: any, preferred?: string | null, fallback?: string | null) {
  const user: any = await User.findById(userId)
    .select("whatsappNumbers whatsappPhoneNumberId whatsappAccessToken")
    .lean();
  if (!user) return null;
  const nums: any[] = (user.whatsappNumbers || []).filter((n: any) => n.whatsappPhoneNumberId && n.whatsappAccessToken);
  for (const want of [preferred, fallback]) {
    if (!want) continue;
    const hit = nums.find((n) => n.whatsappPhoneNumberId === want);
    if (hit) return { phoneNumberId: hit.whatsappPhoneNumberId, accessToken: hit.whatsappAccessToken };
    if (user.whatsappPhoneNumberId === want && user.whatsappAccessToken)
      return { phoneNumberId: want, accessToken: user.whatsappAccessToken };
  }
  const active = nums.find((n) => n.isActive) || nums[0];
  if (active) return { phoneNumberId: active.whatsappPhoneNumberId, accessToken: active.whatsappAccessToken };
  if (user.whatsappPhoneNumberId && user.whatsappAccessToken)
    return { phoneNumberId: user.whatsappPhoneNumberId, accessToken: user.whatsappAccessToken };
  return null;
}

async function inServiceWindow(userId: any, phone: string) {
  const since = new Date(Date.now() - 23.5 * 3600000);
  return !!(await Message.findOne({ userId, phone, direction: "in", createdAt: { $gte: since } }).select("_id").lean());
}

// ---------------------------------------------------------------------------
// Billing: same rules as drip campaigns and the workflow webhook
// ---------------------------------------------------------------------------
/** The account that pays: the parent tenant for sub-users, otherwise the user. */
async function loadPayer(userId: any) {
  await priceListReady();
  const user: any = await User.findById(userId).lean();
  if (!user) return null;
  let payer: any = user;
  if (user.parentTenantId) {
    const parent = await User.findOne({ tenantId: user.parentTenantId }).lean();
    if (parent) payer = parent;
  }
  return { user, payer };
}

async function templateCategory(userId: any, tpl: TemplateRef) {
  if (tpl.category) return String(tpl.category).toUpperCase();
  const t: any = await Template.findOne({ userId, name: tpl.name }).select("category").lean();
  return String(t?.category || "MARKETING").toUpperCase();
}

/** Price of one template send, and whether the payer can afford it right now. */
export async function templateCost(userId: any, tpl?: TemplateRef | null, phone?: string) {
  if (!tpl?.name) return { price: 0, affordable: true, category: "" };
  const who = await loadPayer(userId);
  if (!who) return { price: 0, affordable: false, category: "" };
  const category = await templateCategory(userId, tpl);
  const price = Number(getPriceForRecipient(who.payer, category, phone)) || 0;
  return { price, affordable: price <= 0 || Number(who.payer.balance || 0) >= price, category };
}

type ChargeMeta = { kind?: string; service?: string; reminder?: string; source?: string; [k: string]: any };

async function chargeTemplate(userId: any, phone: string, tpl: TemplateRef, purpose: string, wamid?: string, meta: ChargeMeta = {}) {
  const who = await loadPayer(userId);
  if (!who) return 0;
  const category = await templateCategory(userId, tpl);
  const price = Number(getPriceForRecipient(who.payer, category, phone)) || 0;
  if (price <= 0) return 0;
  await User.updateOne({ _id: who.payer._id }, { $inc: { balance: -price } });
  await Transaction.create({
    userId: who.payer._id,
    type: "campaign",
    amount: price,
    status: "success",
    description: purpose,
    metadata: { phone, templateName: tpl.name, category, wamid: wamid || null, source: "appointments", ...meta },
  }).catch(() => {});
  return price;
}

/** Plain-text send: outgoing-message price with the free quota, like the workflow webhook. */
async function chargeText(userId: any, phone: string, purpose: string, meta: ChargeMeta = {}) {
  const who = await loadPayer(userId);
  if (!who) return 0;
  const self = who.user;
  let enabled = self.outgoingMessageBillingEnabled;
  let price = Number(self.pricePerOutgoingMessage || 0);
  if (!enabled && String(who.payer._id) !== String(self._id)) {
    enabled = who.payer.outgoingMessageBillingEnabled;
    price = Number(who.payer.pricePerOutgoingMessage || 0);
  }
  await User.updateOne({ _id: self._id }, { $inc: { outgoingMessagesSent: 1 } });
  if (!enabled || price <= 0) return 0;
  const free = Number(self.freeOutgoingMessages || 0);
  if (free > 0 && Number(self.outgoingMessagesSent || 0) < free) return 0;
  await User.updateOne({ _id: who.payer._id }, { $inc: { balance: -price } });
  await Transaction.create({
    userId: who.payer._id,
    type: "debit",
    amount: price,
    status: "success",
    description: purpose,
    metadata: { phone, source: "appointments", ...meta },
  }).catch(() => {});
  return price;
}

const MEDIA_TYPES = ["IMAGE", "VIDEO", "DOCUMENT"];

/** Builds the WhatsApp template "components" array. Pure, so it can be tested. */
export function buildTemplateComponents(tpl: TemplateRef, vars: Record<string, string>, mediaObj: any | null) {
  const fill = (t: string) => fillPlaceholders(t || "", vars).trim() || "-";
  const components: any[] = [];
  const ht = String(tpl.headerType || "").toUpperCase();
  if (MEDIA_TYPES.includes(ht) && mediaObj) {
    const key = ht.toLowerCase();
    components.push({ type: "header", parameters: [{ type: key, [key]: mediaObj }] });
  } else if (ht === "TEXT" && (tpl.headerParams || []).length) {
    components.push({ type: "header", parameters: tpl.headerParams!.map((p) => ({ type: "text", text: fill(p) })) });
  }
  if ((tpl.params || []).length) {
    components.push({ type: "body", parameters: tpl.params!.map((p) => ({ type: "text", text: fill(p) })) });
  }
  for (const b of tpl.buttonParams || []) {
    if (!String(b?.value || "").trim()) continue;
    components.push({
      type: "button",
      sub_type: "url",
      index: String(b.index),
      parameters: [{ type: "text", text: fill(b.value) }],
    });
  }
  return components;
}

/** Sends a template when one is set, otherwise plain text if the 24-hour window is open. */
export async function notifyCustomer(opts: {
  userId: any;
  phone: string;
  template?: TemplateRef | null;
  text: string;
  vars: Record<string, string>;
  preferredNumberId?: string | null;
  fallbackNumberId?: string | null;
  /** Shown in Transactions, e.g. "Appointment reminder (1 day before)" */
  purpose?: string;
  meta?: ChargeMeta;
}): Promise<{ ok: boolean; error?: string; charged?: number }> {
  const purpose = opts.purpose || "Appointment message";
  const sender = await resolveSender(opts.userId, opts.preferredNumberId, opts.fallbackNumberId);
  if (!sender) return { ok: false, error: "No connected WhatsApp number" };
  const body = fillPlaceholders(opts.text || "", opts.vars);
  const tpl = opts.template;

  if (tpl?.name) {
    const ht = String(tpl.headerType || "").toUpperCase();
    let mediaObj: any = null;
    if (MEDIA_TYPES.includes(ht)) {
      const media = tpl.media || {};
      try {
        if (media.file) mediaObj = { id: await metaMediaIdFor(sender.accessToken, sender.phoneNumberId, media.file) };
        else if (media.url) mediaObj = { link: media.url };
      } catch (err: any) {
        return { ok: false, error: `Media: ${err?.message || err}` };
      }
      if (!mediaObj) return { ok: false, error: `Template "${tpl.name}" needs a header ${ht.toLowerCase()}: add one in Settings` };
      if (ht === "DOCUMENT") mediaObj.filename = media.filename || "Document";
    }
    const components = buildTemplateComponents(tpl, opts.vars, mediaObj);
    const res = await graphSend(sender.accessToken, sender.phoneNumberId, {
      to: opts.phone,
      type: "template",
      template: {
        name: tpl.name,
        language: { code: tpl.language || "en" },
        ...(components.length ? { components } : {}),
      },
    });
    if (!res.ok) return { ok: false, error: res.error };
    await logOutgoing(opts.userId, opts.phone, sender.phoneNumberId, `[Template: ${tpl.name}] ${body}`.trim(), res.id, {
      messageType: "template",
      templateName: tpl.name,
    });
    const charged = await chargeTemplate(opts.userId, opts.phone, tpl, purpose, res.id, opts.meta);
    return { ok: true, charged };
  }

  if (!body.trim()) return { ok: false, error: "No template selected and no message text" };
  if (!(await inServiceWindow(opts.userId, opts.phone))) {
    return { ok: false, error: "Outside the 24h window and no template selected" };
  }
  const res = await graphSend(sender.accessToken, sender.phoneNumberId, { to: opts.phone, type: "text", text: { body } });
  if (!res.ok) return { ok: false, error: res.error };
  await logOutgoing(opts.userId, opts.phone, sender.phoneNumberId, body, res.id);
  const charged = await chargeText(opts.userId, opts.phone, purpose, opts.meta);
  return { ok: true, charged };
}

// ---------------------------------------------------------------------------
// Staff follow-up: put the customer in a lead pipeline and add a reminder for
// the team (shown in the bell / Reminder Center), due now.
// ---------------------------------------------------------------------------
async function createStaffFollowUp(appt: any, rule: ReminderRule) {
  const lt: any = await LeadType.findOne({ _id: rule.staffTask!.leadTypeId });
  if (!lt) return;
  const last10 = String(appt.phone || "").replace(/\D/g, "").slice(-10);
  let contact = (lt.contacts || []).find((c: any) => String(c.phone || "").replace(/\D/g, "").slice(-10) === last10);
  if (!contact) {
    lt.contacts.push({ name: appt.customerName || appt.phone, phone: appt.phone, notes: `${appt.serviceName} on ${appt.date}`, source: "WhatsApp" });
    await lt.save();
    contact = lt.contacts[lt.contacts.length - 1];
  }
  const fill = (s: string) =>
    String(s || "")
      .replace(/\{name\}/g, appt.customerName || "")
      .replace(/\{service\}/g, appt.serviceName || "")
      .replace(/\{date\}/g, formatDateLabel(appt.date, true))
      .replace(/\{time\}/g, formatTimeLabel(appt.time))
      .replace(/\{phone\}/g, appt.phone || "");
  const now = new Date();
  await StaffReminder.create({
    userId: appt.userId,
    tenantId: appt.tenantId || lt.tenantId || null,
    createdBy: appt.userId,
    leadTypeId: lt._id,
    contactId: contact._id,
    contactName: appt.customerName || appt.phone,
    phone: appt.phone,
    message: fill(rule.staffTask!.note) || `Follow up with ${appt.customerName || appt.phone} about their ${appt.serviceName} (${formatDateLabel(appt.date, true)})`,
    followUpAt: now,
    notifications: [{ label: "Appointment follow-up", offsetMinutes: 0, notifyAt: now, status: "pending" }],
    status: "active",
  });
}

// ---------------------------------------------------------------------------
// Jobs
// ---------------------------------------------------------------------------
async function runReminders() {
  const now = Date.now();
  const allSettings: any[] = await AppointmentSettings.find({
    $or: [{ remindersConfigured: true }, { reminderEnabled: { $ne: false } }],
  }).lean();
  let sent = 0;

  for (const settings of allSettings) {
    const rules = effectiveReminders(settings);
    if (!rules.length) continue;
    const before = Math.max(0, ...rules.filter((r) => r.direction === "before").map((r) => r.amount * UNIT_MS[r.unit]));
    const after = Math.max(0, ...rules.filter((r) => r.direction === "after").map((r) => r.amount * UNIT_MS[r.unit]));
    const appts: any[] = await Appointment.find({
      userId: settings.userId,
      status: { $in: ["booked", "completed"] },
      startAt: { $gte: new Date(now - after - AFTER_GRACE_MS - 86400000), $lte: new Date(now + before + 60000) },
    })
      .limit(1000)
      .lean();

    for (const appt of appts) {
      for (const rule of rules) {
        const state = reminderState(rule, appt, now);
        if (state !== "due" && state !== "skip") continue;

        const sendsMessage = rule.direction !== "after" || rule.sendMessage !== false;
        if (state === "due" && sendsMessage) {
          const cost = await templateCost(appt.userId, rule.template, (appt as any).phone);
          if (!cost.affordable) {
            // Not claimed, so it is tried again every minute until recharged (or too late).
            await Appointment.updateOne(
              { _id: appt._id },
              { $set: { reminderError: `Insufficient balance for "${reminderLabel(rule)}" reminder: will send after recharge` } }
            );
            continue;
          }
        }

        const claimed = await Appointment.findOneAndUpdate(
          { _id: appt._id, "remindersSent.reminderId": { $ne: rule.id } },
          {
            $push: {
              remindersSent: {
                reminderId: rule.id,
                label: reminderLabel(rule),
                at: new Date(),
                ok: state === "skip" ? null : false,
                skipped: state === "skip",
                error: null,
              },
            },
          }
        );
        if (!claimed || state === "skip") continue;

        if (rule.direction === "after" && rule.staffTask?.enabled) {
          await createStaffFollowUp(appt, rule).catch((e) => console.error("[appointments] staff follow-up failed:", e?.message));
        }

        const res = !sendsMessage ? { ok: true as const, error: null } : await notifyCustomer({
          userId: appt.userId,
          phone: appt.phone,
          template: rule.template,
          text: rule.message,
          vars: {
            name: appt.customerName,
            date: formatDateLabel(appt.date, true),
            time: formatTimeLabel(appt.time),
            service: appt.serviceName,
            phone: appt.phone,
          },
          preferredNumberId: appt.phoneNumberId,
          fallbackNumberId: settings.defaultPhoneNumberId,
          purpose: `Appointment reminder (${reminderLabel(rule)}): ${appt.serviceName}`,
          meta: { kind: "reminder", service: appt.serviceName, reminder: reminderLabel(rule) },
        });
        if (res.ok) await Appointment.updateOne({ _id: appt._id, reminderError: /^Insufficient balance/ }, { $set: { reminderError: null } });
        await Appointment.updateOne(
          { _id: appt._id, "remindersSent.reminderId": rule.id },
          { $set: { "remindersSent.$.ok": res.ok, "remindersSent.$.error": res.ok ? null : res.error || "Failed" } }
        );
        if (rule.id === "default") {
          await Appointment.updateOne({ _id: appt._id }, { $set: { reminderSentAt: new Date(), reminderError: res.ok ? null : res.error } });
        }
        if (res.ok) sent++;
      }
    }
  }
  return sent;
}

async function runBirthdays() {
  const allSettings: any[] = await AppointmentSettings.find({ birthdayEnabled: true }).lean();
  let sent = 0;
  for (const settings of allSettings) {
    const today = partsInTz(new Date(), settings.timezone || "Asia/Kolkata");
    if (today.hour < (Number(settings.birthdaySendHour) || 0)) continue;

    const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    const dayMatch: any[] = [{ month: today.month, day: today.day }];
    if (today.month === 2 && today.day === 28 && !isLeap(today.year)) dayMatch.push({ month: 2, day: 29 });

    const people: any[] = await CustomerBirthday.find({
      userId: settings.userId,
      $or: dayMatch,
      lastWishedYear: { $ne: today.year },
    })
      .limit(500)
      .lean();

    for (const person of people) {
      const cost = await templateCost(settings.userId, settings.birthdayTemplate, person.phone);
      if (!cost.affordable) {
        await CustomerBirthday.updateOne(
          { _id: person._id },
          { $set: { lastWishError: "Insufficient balance: will send after recharge (today only)" } }
        );
        continue;
      }
      const claimed = await CustomerBirthday.findOneAndUpdate(
        { _id: person._id, lastWishedYear: { $ne: today.year } },
        { $set: { lastWishedYear: today.year } }
      );
      if (!claimed) continue;
      const res = await notifyCustomer({
        userId: settings.userId,
        phone: person.phone,
        template: settings.birthdayTemplate,
        text: settings.birthdayMessage,
        vars: { name: person.name, date: "", time: "", service: settings.serviceName || "", phone: person.phone },
        preferredNumberId: person.phoneNumberId,
        fallbackNumberId: settings.defaultPhoneNumberId,
        purpose: `Birthday wish: ${person.name}`,
        meta: { kind: "birthday" },
      });
      await CustomerBirthday.updateOne({ _id: person._id }, { $set: { lastWishError: res.ok ? null : res.error } });
      if (res.ok) sent++;
    }
  }
  return sent;
}

export async function runAppointmentJobs() {
  const reminders = await runReminders().catch((e) => {
    console.error("[Appointments] Reminder job error:", e?.message || e);
    return 0;
  });
  const birthdays = await runBirthdays().catch((e) => {
    console.error("[Appointments] Birthday job error:", e?.message || e);
    return 0;
  });
  return { reminders, birthdays };
}

