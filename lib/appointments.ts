/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Appointment booking engine (any service: test drives, dental visits, consultations...).
 *
 *  - Time & slot helpers (all dates are in the business timezone)
 *  - WhatsApp booking conversation (started by the workflow "appointment_node")
 *  - Background jobs: appointment reminders + birthday wishes
 *
 * The existing Activity Calendar (/calendar) does not use any of this.
 */
import mongoose from "mongoose";
import AppointmentSettings from "../models/AppointmentSettings";
import Appointment from "../models/Appointment";
import CustomerBirthday from "../models/CustomerBirthday";
import Session from "../models/Session";
import Message from "../models/Message";
import User from "../models/User";

const GRAPH = "https://graph.facebook.com/v21.0";
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const BOOKING_TTL_MS = 6 * 60 * 60 * 1000;

// ===========================================================================
// TIME HELPERS
// ===========================================================================
export function partsInTz(date: Date, tz: string) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const p: Record<string, string> = {};
  for (const part of fmt.formatToParts(date)) p[part.type] = part.value;
  const hour = Number(p.hour) % 24;
  return {
    year: Number(p.year),
    month: Number(p.month),
    day: Number(p.day),
    hour,
    minute: Number(p.minute),
    date: `${p.year}-${p.month}-${p.day}`,
    time: `${String(hour).padStart(2, "0")}:${p.minute}`,
  };
}

/** Convert a wall-clock date/time in `tz` to a real UTC Date. */
export function zonedToUtc(date: string, time: string, tz: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const offsetAt = (ms: number) => {
    const p = partsInTz(new Date(ms), tz);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - ms;
  };
  let ts = guess - offsetAt(guess);
  ts = guess - offsetAt(ts);
  return new Date(ts);
}

export function addDays(date: string, n: number) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function weekdayOf(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

const toMin = (t: string) => {
  const [h, m] = (t || "0:0").split(":").map(Number);
  return h * 60 + (m || 0);
};
const fromMin = (n: number) =>
  `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;

export function formatDateLabel(date: string, withYear = false) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    weekday: "short",
    day: "2-digit",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

export function formatTimeLabel(time: string) {
  const [h, m] = time.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function fillPlaceholders(text: string, vars: Record<string, string>) {
  return String(text || "").replace(/\{(\w+)\}/g, (all, key) =>
    vars[key] !== undefined ? vars[key] : all
  );
}

const isValidDateStr = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

// ===========================================================================
// SETTINGS
// ===========================================================================
/**
 * Per-node settings from the workflow "Book Appointment" node. They override the
 * page-level defaults for that one conversation (e.g. "Dental Check-up").
 */
export function nodeOverrides(step: any) {
  const o: any = {};
  const name = String(step?.serviceName || "").trim();
  if (name) o.serviceName = name.slice(0, 60);
  if (typeof step?.askDob === "boolean") o.askDob = step.askDob;
  const confirm = String(step?.confirmationMessage || "").trim();
  if (confirm) o.confirmationMessage = confirm;
  return o;
}

export function applyOverrides(settings: any, overrides: any) {
  return overrides ? { ...settings, ...overrides } : settings;
}

export async function getAppointmentSettings(userId: any, tenantId: string | null = null) {
  let settings: any = await AppointmentSettings.findOne({ userId }).lean();
  if (!settings) {
    try {
      settings = (await AppointmentSettings.create({ userId, tenantId })).toObject();
    } catch {
      settings = await AppointmentSettings.findOne({ userId }).lean();
    }
  }
  return settings;
}

// ===========================================================================
// SLOT ENGINE
// ===========================================================================
function baseTimes(settings: any): string[] {
  const start = toMin(settings.startTime || "10:00");
  const end = toMin(settings.endTime || "18:00");
  const step = Math.max(5, Number(settings.slotMinutes) || 30);
  const out: string[] = [];
  for (let t = start; t + step <= end; t += step) out.push(fromMin(t));
  return out;
}

export function isWholeDayBusy(settings: any, date: string) {
  return (settings.busyBlocks || []).some(
    (b: any) => b.date === date && (!b.start || !b.end)
  );
}

export function isDateOpen(settings: any, date: string) {
  return (
    (settings.workingDays || []).includes(weekdayOf(date)) &&
    !isWholeDayBusy(settings, date)
  );
}

function blockedByBusyHours(settings: any, date: string, time: string) {
  const step = Math.max(5, Number(settings.slotMinutes) || 30);
  const s = toMin(time);
  const e = s + step;
  return (settings.busyBlocks || []).some((b: any) => {
    if (b.date !== date || !b.start || !b.end) return false;
    return s < toMin(b.end) && e > toMin(b.start);
  });
}

async function bookedCounts(userId: any, dates: string[], excludeId?: any) {
  const match: any = {
    userId: new mongoose.Types.ObjectId(String(userId)),
    date: { $in: dates },
    status: "booked",
  };
  if (excludeId) match._id = { $ne: new mongoose.Types.ObjectId(String(excludeId)) };
  const rows = await Appointment.aggregate([
    { $match: match },
    { $group: { _id: { date: "$date", time: "$time" }, count: { $sum: 1 } } },
  ]);
  const map = new Map<string, number>();
  rows.forEach((r: any) => map.set(`${r._id.date} ${r._id.time}`, r.count));
  return map;
}

function freeTimesFor(settings: any, date: string, counts: Map<string, number>) {
  if (!isDateOpen(settings, date)) return [];
  const tz = settings.timezone || "Asia/Kolkata";
  const earliest = Date.now() + (Number(settings.minNoticeMinutes) || 0) * 60000;
  const capacity = Math.max(1, Number(settings.capacityPerSlot) || 1);
  return baseTimes(settings).filter((time) => {
    if (blockedByBusyHours(settings, date, time)) return false;
    if ((counts.get(`${date} ${time}`) || 0) >= capacity) return false;
    return zonedToUtc(date, time, tz).getTime() >= earliest;
  });
}

export async function getFreeSlots(userId: any, settings: any, date: string, excludeId?: any) {
  if (!isValidDateStr(date)) return [];
  const counts = await bookedCounts(userId, [date], excludeId);
  return freeTimesFor(settings, date, counts);
}

export async function getAvailableDates(userId: any, settings: any, limit = 10) {
  const tz = settings.timezone || "Asia/Kolkata";
  const today = partsInTz(new Date(), tz).date;
  const windowDays = Math.min(90, Math.max(1, Number(settings.bookingWindowDays) || 14));
  const dates: string[] = [];
  for (let i = 0; i <= windowDays; i++) dates.push(addDays(today, i));
  const counts = await bookedCounts(userId, dates);
  const out: { date: string; slots: string[] }[] = [];
  for (const date of dates) {
    const slots = freeTimesFor(settings, date, counts);
    if (slots.length) out.push({ date, slots });
    if (out.length >= limit) break;
  }
  return out;
}

/** Creates an appointment after re-checking the slot is still free. */
export async function createAppointment(opts: {
  userId: any;
  tenantId: string | null;
  settings: any;
  phone: string;
  customerName: string;
  date: string;
  time: string;
  source: "whatsapp" | "manual";
  notes?: string;
  workflowId?: any;
  phoneNumberId?: string | null;
  skipAvailabilityCheck?: boolean;
  serviceName?: string;
}) {
  const { settings } = opts;
  const tz = settings.timezone || "Asia/Kolkata";
  if (!opts.skipAvailabilityCheck) {
    const free = await getFreeSlots(opts.userId, settings, opts.date);
    if (!free.includes(opts.time)) return { ok: false as const, error: "Slot is no longer available" };
  }
  const startAt = zonedToUtc(opts.date, opts.time, tz);
  const hoursBefore = Number(settings.reminderHoursBefore) || 24;
  // Booked inside the reminder window → the confirmation already acts as the reminder.
  const insideWindow = startAt.getTime() - Date.now() <= hoursBefore * 3600000;

  const appt = await Appointment.create({
    userId: opts.userId,
    tenantId: opts.tenantId,
    phone: opts.phone,
    customerName: opts.customerName || "Customer",
    serviceName: opts.serviceName || settings.serviceName || "Appointment",
    date: opts.date,
    time: opts.time,
    startAt,
    durationMinutes: Number(settings.slotMinutes) || 30,
    source: opts.source,
    notes: opts.notes || "",
    workflowId: opts.workflowId || null,
    phoneNumberId: opts.phoneNumberId || null,
    reminderSentAt: insideWindow ? new Date() : null,
  });
  return { ok: true as const, appointment: appt };
}

// ===========================================================================
// PARSERS (free-text replies)
// ===========================================================================
function parseUserDate(text: string, tz: string): string | null {
  const t = text.trim().toLowerCase();
  const today = partsInTz(new Date(), tz);
  if (t === "today") return today.date;
  if (t === "tomorrow" || t === "tmrw") return addDays(today.date, 1);
  if (isValidDateStr(t)) return t;

  let day: number | null = null;
  let month: number | null = null;
  let year: number | null = null;

  const num = t.match(/^(\d{1,2})[\/\-. ](\d{1,2})(?:[\/\-. ](\d{2,4}))?$/);
  const named = t.match(/^(\d{1,2})(?:st|nd|rd|th)?\s*([a-z]{3,})\.?,?\s*(\d{2,4})?$/);
  const namedRev = t.match(/^([a-z]{3,})\.?\s*(\d{1,2})(?:st|nd|rd|th)?,?\s*(\d{2,4})?$/);
  if (num) {
    day = +num[1];
    month = +num[2];
    year = num[3] ? +num[3] : null;
  } else if (named) {
    day = +named[1];
    month = MONTHS.indexOf(named[2].slice(0, 3)) + 1;
    year = named[3] ? +named[3] : null;
  } else if (namedRev) {
    month = MONTHS.indexOf(namedRev[1].slice(0, 3)) + 1;
    day = +namedRev[2];
    year = namedRev[3] ? +namedRev[3] : null;
  }
  if (!day || !month || month < 1 || month > 12 || day > 31) return null;
  if (year !== null && year < 100) year += 2000;
  let y = year ?? today.year;
  let candidate = `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  if (year === null && candidate < today.date) {
    y += 1;
    candidate = `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  return candidate;
}

function parseUserTime(text: string): string | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, "");
  const m = t.match(/^(\d{1,2})(?:[:.](\d{2}))?(am|pm)?$/);
  if (!m) return null;
  let h = +m[1];
  const min = m[2] ? +m[2] : 0;
  if (m[3] === "pm" && h < 12) h += 12;
  if (m[3] === "am" && h === 12) h = 0;
  if (h > 23 || min > 59) return null;
  return fromMin(h * 60 + min);
}

export function parseDob(text: string): { day: number; month: number; year: number | null } | null {
  const t = text.trim().toLowerCase();
  let day: number, month: number, year: number | null = null;
  const num = t.match(/^(\d{1,2})[\/\-. ](\d{1,2})(?:[\/\-. ](\d{2,4}))?$/);
  const named = t.match(/^(\d{1,2})(?:st|nd|rd|th)?\s*([a-z]{3,})\.?,?\s*(\d{4})?$/);
  if (num) {
    day = +num[1];
    month = +num[2];
    year = num[3] ? +num[3] : null;
  } else if (named) {
    day = +named[1];
    month = MONTHS.indexOf(named[2].slice(0, 3)) + 1;
    year = named[3] ? +named[3] : null;
  } else return null;
  if (year !== null && year < 100) year += year > 30 ? 1900 : 2000;
  const dim = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (month < 1 || month > 12 || day < 1 || day > dim[month - 1]) return null;
  const thisYear = new Date().getUTCFullYear();
  if (year !== null && (year < 1900 || year > thisYear)) return null;
  return { day, month, year };
}

// ===========================================================================
// WHATSAPP SENDING
// ===========================================================================
export type BookingCtx = {
  userId: string;
  tenantId: string | null;
  accessToken: string;
  phoneNumberId: string;
  customerPhone: string;
  /** Called once per outgoing message (billing). */
  onCharge?: (description: string) => Promise<void>;
  /** Called after booking finishes to run the workflow's next step. */
  continueWith?: (nextStepId: string) => Promise<void>;
};

async function graphSend(accessToken: string, phoneNumberId: string, payload: any) {
  try {
    const res = await fetch(`${GRAPH}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", ...payload }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const error = data?.error?.message || `HTTP ${res.status}`;
      console.error("❌ [Appointments] WhatsApp send failed:", error);
      return { ok: false, error };
    }
    return { ok: true, id: data?.messages?.[0]?.id as string | undefined };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Network error" };
  }
}

async function logOutgoing(
  userId: any,
  phone: string,
  phoneNumberId: string,
  text: string,
  wamid?: string,
  extra: any = {}
) {
  try {
    await Message.create({
      userId,
      phone,
      text,
      direction: "out",
      messageType: "text",
      status: "sent",
      whatsappMessageId: wamid || null,
      whatsappPhoneNumberId: phoneNumberId,
      senderNumber: phoneNumberId,
      ...extra,
    });
  } catch (err) {
    console.error("[Appointments] Could not log message:", err);
  }
}

export type Row = { id: string; title: string; description?: string };

export async function say(ctx: BookingCtx, out: { text: string; rows?: Row[]; buttonLabel?: string; quick?: Row[] }) {
  let payload: any;
  let logText = out.text;
  if (out.rows && out.rows.length) {
    payload = {
      to: ctx.customerPhone,
      type: "interactive",
      interactive: {
        type: "list",
        body: { text: out.text.slice(0, 1024) },
        action: {
          button: (out.buttonLabel || "Choose").slice(0, 20),
          sections: [
            {
              title: (out.buttonLabel || "Options").slice(0, 24),
              rows: out.rows.slice(0, 10).map((r) => ({
                id: r.id,
                title: r.title.slice(0, 24),
                ...(r.description ? { description: r.description.slice(0, 72) } : {}),
              })),
            },
          ],
        },
      },
    };
    logText += "\n\n" + out.rows.map((r, i) => `${i + 1}. ${r.title}`).join("\n");
  } else if (out.quick && out.quick.length) {
    payload = {
      to: ctx.customerPhone,
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: out.text.slice(0, 1024) },
        action: {
          buttons: out.quick.slice(0, 3).map((b) => ({
            type: "reply",
            reply: { id: b.id, title: b.title.slice(0, 20) },
          })),
        },
      },
    };
  } else {
    payload = { to: ctx.customerPhone, type: "text", text: { body: out.text } };
  }
  const res = await graphSend(ctx.accessToken, ctx.phoneNumberId, payload);
  await logOutgoing(ctx.userId, ctx.customerPhone, ctx.phoneNumberId, logText, res.id);
  if (ctx.onCharge) await ctx.onCharge("Appointment Booking Message Charge").catch(() => {});
}

// ===========================================================================
// BOOKING CONVERSATION
// ===========================================================================
export async function saveState(phone: string, state: any) {
  await Session.updateOne({ phone }, { $set: { appointment: state, updatedAt: new Date() } });
}

export async function customerName(userId: any, phone: string) {
  try {
    const { default: Contact } = await import("../models/Contact");
    const c: any = await Contact.findOne({ userId, phone }).select("name").lean();
    if (c?.name && c.name !== "Unknown") return c.name;
  } catch {}
  return "there";
}

const CANCEL_HINT = "\n\n_Type *cancel* anytime to stop._";

async function sendDatePicker(ctx: BookingCtx, settings: any, state: any, prefix = "") {
  const dates = await getAvailableDates(ctx.userId, settings, 10);
  if (!dates.length) {
    await say(ctx, { text: settings.noSlotsMessage || "Sorry, no slots are available right now." });
    await saveState(ctx.customerPhone, null);
    return false;
  }
  state.stage = "date";
  state.dateOptions = dates.map((d) => d.date);
  await saveState(ctx.customerPhone, state);
  const service = settings.serviceName || "appointment";
  await say(ctx, {
    text:
      (prefix ? prefix + "\n\n" : "") +
      (state.intro || `Let's book your ${service}! 🗓️`) +
      "\n\nPlease choose a date:" +
      CANCEL_HINT,
    buttonLabel: "Choose date",
    rows: dates.map((d) => ({
      id: `appt_date_${d.date}`,
      title: formatDateLabel(d.date),
      description: `${d.slots.length} slot${d.slots.length === 1 ? "" : "s"} available`,
    })),
  });
  return true;
}

async function sendTimePicker(ctx: BookingCtx, settings: any, state: any, prefix = "") {
  const slots = await getFreeSlots(ctx.userId, settings, state.date);
  if (!slots.length) {
    return sendDatePicker(ctx, settings, state, "That date just got fully booked. 😕");
  }
  const offset = Math.min(Number(state.offset) || 0, Math.max(0, slots.length - 1));
  const pageSize = 8;
  const page = slots.slice(offset, offset + pageSize);
  const rows: Row[] = page.map((t) => ({ id: `appt_time_${t}`, title: formatTimeLabel(t) }));
  if (offset + pageSize < slots.length) rows.push({ id: "appt_more", title: "More times ➡️" });
  rows.push({ id: "appt_back", title: "⬅️ Change date" });

  state.stage = "time";
  state.offset = offset;
  state.timeOptions = page;
  await saveState(ctx.customerPhone, state);
  await say(ctx, {
    text:
      (prefix ? prefix + "\n\n" : "") +
      `📅 *${formatDateLabel(state.date, true)}*\nPick a time that suits you:` +
      CANCEL_HINT,
    buttonLabel: "Choose time",
    rows,
  });
  return true;
}

async function finishBooking(ctx: BookingCtx, settings: any, state: any) {
  const name = await customerName(ctx.userId, ctx.customerPhone);
  const result = await createAppointment({
    userId: ctx.userId,
    tenantId: ctx.tenantId,
    settings,
    phone: ctx.customerPhone,
    customerName: name === "there" ? "Customer" : name,
    date: state.date,
    time: state.time,
    source: "whatsapp",
    workflowId: state.workflowId,
    phoneNumberId: ctx.phoneNumberId,
  });
  if (!result.ok) {
    state.offset = 0;
    await sendTimePicker(ctx, settings, state, "Sorry, that slot was just taken. Please pick another one.");
    return;
  }
  await saveState(ctx.customerPhone, null);
  await say(ctx, {
    text: fillPlaceholders(settings.confirmationMessage, {
      name,
      date: formatDateLabel(state.date, true),
      time: formatTimeLabel(state.time),
      service: settings.serviceName || "appointment",
    }),
  });
  if (state.nextStepId && ctx.continueWith) await ctx.continueWith(state.nextStepId);
}

/** Entry point from the workflow engine (stepType "appointment_node"). */
export async function startAppointmentBooking(ctx: BookingCtx, step: any, workflowId: any) {
  const overrides = nodeOverrides(step);
  const settings = applyOverrides(await getAppointmentSettings(ctx.userId, ctx.tenantId), overrides);
  await Session.findOneAndUpdate(
    { phone: ctx.customerPhone },
    {
      $set: {
        userId: ctx.userId,
        workflowId,
        currentStepId: step.id,
        formId: null,
        formFieldIndex: 0,
        updatedAt: new Date(),
      },
    },
    { upsert: true }
  );

  // Default: built-in conversational assistant. "menu" keeps the simple date → time lists.
  if (step.bookingMode !== "menu") {
    const { startAiBooking } = await import("./appointment-ai");
    await startAiBooking(ctx, step, workflowId);
    return;
  }

  const state: any = {
    stage: "date",
    startedAt: Date.now(),
    workflowId: workflowId ? String(workflowId) : null,
    stepId: step.id,
    nextStepId: step.nextStepId || null,
    intro: (step.message || "").trim(),
    overrides,
  };
  await sendDatePicker(ctx, settings, state);
}

function replyOf(msg: any) {
  const id =
    msg?.interactive?.list_reply?.id ||
    msg?.interactive?.button_reply?.id ||
    msg?.button?.payload ||
    "";
  const text =
    msg?.text?.body ||
    msg?.interactive?.list_reply?.title ||
    msg?.interactive?.button_reply?.title ||
    msg?.button?.text ||
    "";
  return { id: String(id), text: String(text).trim() };
}

/**
 * Handles a customer reply while a booking is in progress.
 * Returns true when the message was consumed by the booking flow.
 */
export async function handleAppointmentReply(ctx: BookingCtx, session: any, msg: any) {
  const state = session?.appointment;
  if (!state?.stage) return false;

  if (state.mode === "ai") {
    const { handleAiReply } = await import("./appointment-ai");
    return handleAiReply(ctx, state, msg);
  }

  if (!state.startedAt || Date.now() - Number(state.startedAt) > BOOKING_TTL_MS) {
    await saveState(ctx.customerPhone, null);
    return false;
  }

  const { id, text } = replyOf(msg);
  if (!id && !text) return false;

  if (/^(cancel|stop|exit|quit)$/i.test(text) && !id) {
    await saveState(ctx.customerPhone, null);
    await say(ctx, { text: "❌ Booking cancelled. Message us anytime to book again." });
    return true;
  }

  const settings = applyOverrides(await getAppointmentSettings(ctx.userId, ctx.tenantId), state.overrides);
  const tz = settings.timezone || "Asia/Kolkata";

  // ---------------- DATE ----------------
  if (state.stage === "date") {
    let date: string | null = null;
    if (id.startsWith("appt_date_")) date = id.replace("appt_date_", "");
    else if (/^\d{1,2}$/.test(text) && state.dateOptions?.[+text - 1]) date = state.dateOptions[+text - 1];
    else date = parseUserDate(text, tz);

    if (!date || !(await getFreeSlots(ctx.userId, settings, date)).length) {
      await sendDatePicker(ctx, settings, state, "Sorry, that date isn't available. Please choose from the list.");
      return true;
    }
    state.date = date;
    state.offset = 0;
    await sendTimePicker(ctx, settings, state);
    return true;
  }

  // ---------------- TIME ----------------
  if (state.stage === "time") {
    if (id === "appt_back" || /^(back|change date)$/i.test(text)) {
      await sendDatePicker(ctx, settings, state);
      return true;
    }
    if (id === "appt_more" || /^more/i.test(text)) {
      state.offset = (Number(state.offset) || 0) + 8;
      await sendTimePicker(ctx, settings, state);
      return true;
    }
    let time: string | null = null;
    if (id.startsWith("appt_time_")) time = id.replace("appt_time_", "");
    else if (/^\d{1,2}$/.test(text) && state.timeOptions?.[+text - 1]) time = state.timeOptions[+text - 1];
    else time = parseUserTime(text);

    const free = await getFreeSlots(ctx.userId, settings, state.date);
    if (!time || !free.includes(time)) {
      await sendTimePicker(ctx, settings, state, "Sorry, that time isn't available. Please choose from the list.");
      return true;
    }
    state.time = time;

    if (settings.askDob) {
      const existing = await CustomerBirthday.findOne({ userId: ctx.userId, phone: ctx.customerPhone })
        .select("_id")
        .lean();
      if (!existing) {
        state.stage = "dob";
        await saveState(ctx.customerPhone, state);
        await say(ctx, {
          text:
            `Great, *${formatDateLabel(state.date)}* at *${formatTimeLabel(time)}* it is! 🎉\n\n` +
            "One last thing: share your date of birth (DD/MM/YYYY) so we can send you birthday wishes 🎂, or tap *Skip*.",
          quick: [{ id: "appt_skip_dob", title: "Skip" }],
        });
        return true;
      }
    }
    await finishBooking(ctx, settings, state);
    return true;
  }

  // ---------------- DATE OF BIRTH ----------------
  if (state.stage === "dob") {
    if (id === "appt_skip_dob" || /^skip$/i.test(text)) {
      await finishBooking(ctx, settings, state);
      return true;
    }
    const dob = parseDob(text);
    if (!dob) {
      state.dobTries = (Number(state.dobTries) || 0) + 1;
      if (state.dobTries >= 2) {
        await finishBooking(ctx, settings, state);
        return true;
      }
      await saveState(ctx.customerPhone, state);
      await say(ctx, {
        text: "Hmm, I couldn't read that date. Please send it like *25/08/1995*, or tap *Skip*.",
        quick: [{ id: "appt_skip_dob", title: "Skip" }],
      });
      return true;
    }
    const name = await customerName(ctx.userId, ctx.customerPhone);
    await CustomerBirthday.findOneAndUpdate(
      { userId: ctx.userId, phone: ctx.customerPhone },
      {
        $set: {
          tenantId: ctx.tenantId,
          name: name === "there" ? "Customer" : name,
          day: dob.day,
          month: dob.month,
          year: dob.year,
          source: "whatsapp",
          phoneNumberId: ctx.phoneNumberId,
        },
      },
      { upsert: true }
    );
    await finishBooking(ctx, settings, state);
    return true;
  }

  await saveState(ctx.customerPhone, null);
  return false;
}

// ===========================================================================
// BACKGROUND JOBS: REMINDERS + BIRTHDAYS
// ===========================================================================
async function resolveSender(userId: any, preferred?: string | null, fallback?: string | null) {
  const user: any = await User.findById(userId)
    .select("whatsappNumbers whatsappPhoneNumberId whatsappAccessToken")
    .lean();
  if (!user) return null;
  const nums: any[] = (user.whatsappNumbers || []).filter(
    (n: any) => n.whatsappPhoneNumberId && n.whatsappAccessToken
  );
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
  const m = await Message.findOne({ userId, phone, direction: "in", createdAt: { $gte: since } })
    .select("_id")
    .lean();
  return !!m;
}

/** Sends via approved template if configured, else free text inside the 24h window. */
export async function notifyCustomer(opts: {
  userId: any;
  phone: string;
  template?: { name?: string; language?: string; params?: string[] } | null;
  text: string;
  vars: Record<string, string>;
  preferredNumberId?: string | null;
  fallbackNumberId?: string | null;
}) {
  const sender = await resolveSender(opts.userId, opts.preferredNumberId, opts.fallbackNumberId);
  if (!sender) return { ok: false, error: "No connected WhatsApp number" };
  const body = fillPlaceholders(opts.text, opts.vars);

  if (opts.template?.name) {
    const params = (opts.template.params || []).filter((p) => p !== undefined);
    const payload: any = {
      to: opts.phone,
      type: "template",
      template: {
        name: opts.template.name,
        language: { code: opts.template.language || "en" },
        ...(params.length
          ? {
              components: [
                {
                  type: "body",
                  parameters: params.map((p) => ({
                    type: "text",
                    text: fillPlaceholders(p, opts.vars) || "-",
                  })),
                },
              ],
            }
          : {}),
      },
    };
    const res = await graphSend(sender.accessToken, sender.phoneNumberId, payload);
    if (res.ok) {
      await logOutgoing(opts.userId, opts.phone, sender.phoneNumberId, `[Template: ${opts.template.name}] ${body}`, res.id, {
        messageType: "template",
      });
    }
    return res;
  }

  if (!(await inServiceWindow(opts.userId, opts.phone))) {
    return { ok: false, error: "Outside 24h window and no template selected" };
  }
  const res = await graphSend(sender.accessToken, sender.phoneNumberId, {
    to: opts.phone,
    type: "text",
    text: { body },
  });
  if (res.ok) await logOutgoing(opts.userId, opts.phone, sender.phoneNumberId, body, res.id);
  return res;
}

async function runReminders() {
  const now = Date.now();
  const due = await Appointment.find({
    status: "booked",
    reminderSentAt: null,
    startAt: { $gt: new Date(now), $lte: new Date(now + 7 * 24 * 3600000) },
  })
    .limit(200)
    .lean();
  const settingsCache = new Map<string, any>();
  let sent = 0;

  for (const appt of due as any[]) {
    const key = String(appt.userId);
    if (!settingsCache.has(key)) settingsCache.set(key, await getAppointmentSettings(appt.userId, appt.tenantId));
    const settings = settingsCache.get(key);
    if (!settings.reminderEnabled) continue;
    const hours = Number(settings.reminderHoursBefore) || 24;
    if (new Date(appt.startAt).getTime() - now > hours * 3600000) continue;

    const claimed = await Appointment.findOneAndUpdate(
      { _id: appt._id, reminderSentAt: null },
      { $set: { reminderSentAt: new Date() } }
    );
    if (!claimed) continue;

    const res = await notifyCustomer({
      userId: appt.userId,
      phone: appt.phone,
      template: settings.reminderTemplate,
      text: settings.reminderMessage,
      vars: {
        name: appt.customerName,
        date: formatDateLabel(appt.date, true),
        time: formatTimeLabel(appt.time),
        service: appt.serviceName,
      },
      preferredNumberId: appt.phoneNumberId,
      fallbackNumberId: settings.defaultPhoneNumberId,
    });
    await Appointment.updateOne({ _id: appt._id }, { $set: { reminderError: res.ok ? null : res.error } });
    if (res.ok) sent++;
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
        vars: { name: person.name, date: "", time: "", service: settings.serviceName || "" },
        preferredNumberId: person.phoneNumberId,
        fallbackNumberId: settings.defaultPhoneNumberId,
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
