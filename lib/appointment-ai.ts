/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Built-in booking assistant for the "Book Appointment" workflow node.
 *
 * The customer chats naturally ("I'm free tomorrow evening", "sat 11am",
 * "reschedule", "cancel my appointment") and the assistant checks the real
 * calendar (working hours, busy days/hours, full slots), suggests times,
 * confirms, asks the name / date of birth when needed and books it.
 * No external AI service is used. Understanding lives in appointment-nlu.ts.
 */
import Appointment from "../models/Appointment";
import CustomerBirthday from "../models/CustomerBirthday";
import Session from "../models/Session";
import Workflow from "../models/Workflow";
import {
  type BookingCtx,
  type Row,
  say,
  saveState,
  customerName,
  getAppointmentSettings,
  nodeOverrides,
  applyOverrides,
  getAvailableDates,
  getFreeSlots,
  createAppointment,
  formatDateLabel,
  formatTimeLabel,
  fillPlaceholders,
  manageButtons,
  MANAGE_PREFIX,
  outcomesFromStep,
  runOutcome,
  parseDob,
  partsInTz,
  zonedToUtc,
} from "./appointments";
import { parseMessage, parseName, toMin, type When } from "./appointment-nlu";
import { meetingLine, removeAppointmentEvents } from "./meetings";

const TTL_MS = 6 * 60 * 60 * 1000;

type Option = { kind: "slot"; date: string; time: string } | { kind: "day"; date: string };

const shortDay = (date: string) => formatDateLabel(date).replace(",", ""); // "Sat 06 Dec"
const slotTitle = (date: string, time: string) => `${shortDay(date)}, ${formatTimeLabel(time)}`;
const nice = (label: string) => label.replace(/\b(\d{2}):(\d{2})\b/g, (_, h, m) => formatTimeLabel(`${h}:${m}`));
const firstName = (n: string) => (n && n !== "there" ? n.split(" ")[0] : "");

function spread<T>(list: T[], max: number): T[] {
  if (list.length <= max) return list;
  const out: T[] = [];
  for (let i = 0; i < max; i++) out.push(list[Math.round((i * (list.length - 1)) / (max - 1))]);
  return [...new Set(out)];
}

function fitsTime(time: string, w: When) {
  const m = toMin(time);
  if (w.from !== null && m < w.from) return false;
  if (w.to !== null && m >= w.to) return false;
  return true;
}

function nearest(slots: string[], target: string, n = 3) {
  const t = toMin(target);
  return [...slots].sort((a, b) => Math.abs(toMin(a) - t) - Math.abs(toMin(b) - t)).slice(0, n).sort();
}

/* -------------------------------------------------------------------------
   Sending helpers
   ------------------------------------------------------------------------- */
async function offer(ctx: BookingCtx, state: any, text: string, options: Option[], extra: Row[] = []) {
  state.options = options;
  state.stage = "chat";
  await saveState(ctx.customerPhone, state);
  const oneDay = new Set(options.map((o) => o.date)).size === 1;
  const rows: Row[] = options.map((o) =>
    o.kind === "slot"
      ? { id: `appt_pick_${o.date}_${o.time}`, title: oneDay ? formatTimeLabel(o.time) : slotTitle(o.date, o.time) }
      : { id: `appt_day_${o.date}`, title: shortDay(o.date) }
  );
  const all = [...rows, ...extra];
  const short = all.every((r) => r.title.length <= 20);
  if (all.length <= 3 && short) {
    await say(ctx, { text, quick: all });
  } else {
    await say(ctx, { text, rows: all.slice(0, 10), buttonLabel: options[0]?.kind === "day" ? "Choose a day" : "Choose a time" });
  }
}

async function askConfirm(ctx: BookingCtx, state: any, date: string, time: string, lead = "") {
  state.stage = "confirm";
  state.pending = { date, time };
  state.options = [];
  await saveState(ctx.customerPhone, state);
  const verb = state.rescheduleId ? "move your booking to" : "book";
  await say(ctx, {
    text: `${lead ? lead + " " : ""}Shall I ${verb} *${formatDateLabel(date, true)}* at *${formatTimeLabel(time)}*? ✅`,
    quick: [
      { id: "appt_yes", title: "Yes, book it" },
      { id: "appt_other", title: "Another time" },
    ],
  });
}

async function showDays(ctx: BookingCtx, settings: any, state: any, lead: string) {
  const avail = await getAvailableDates(ctx.userId, settings, 9);
  if (!avail.length) {
    await say(ctx, { text: settings.noSlotsMessage || "Sorry, we're fully booked right now." });
    await saveState(ctx.customerPhone, null);
    return;
  }
  await offer(
    ctx,
    state,
    `${lead}${lead ? "\n\n" : ""}Here are the days with free slots. Pick one, or just tell me when suits you.`,
    avail.map((d) => ({ kind: "day" as const, date: d.date }))
  );
}

async function showTimesForDay(ctx: BookingCtx, settings: any, state: any, date: string, lead = "") {
  const slots = await getFreeSlots(ctx.userId, settings, date, state.rescheduleId);
  if (!slots.length) return showDays(ctx, settings, state, `Sorry, ${formatDateLabel(date)} is fully booked or we're closed that day. 😕`);
  if (slots.length === 1) return askConfirm(ctx, state, date, slots[0], `Only one slot is left on ${formatDateLabel(date)}.`);
  await offer(
    ctx,
    state,
    `${lead}${lead ? "\n\n" : ""}Free times on *${formatDateLabel(date, true)}*. Pick one, or type a time like *4:30 pm*:`,
    spread(slots, 9).map((t) => ({ kind: "slot" as const, date, time: t })),
    [{ id: "appt_days", title: "📅 Other day" }]
  );
}

/* -------------------------------------------------------------------------
   Core: resolve "when" against the real calendar
   ------------------------------------------------------------------------- */
async function resolveWhen(ctx: BookingCtx, settings: any, state: any, when: When) {
  const window = await getAvailableDates(ctx.userId, settings, 90);
  const free = new Map(window.map((d) => [d.date, d.slots]));
  if (state.rescheduleId) {
    // the customer's own current slot counts as free when rescheduling
    const own: any = await Appointment.findById(state.rescheduleId).select("date time").lean();
    if (own) {
      const list = free.get(own.date) || (await getFreeSlots(ctx.userId, settings, own.date, state.rescheduleId));
      if (list.length && !list.includes(own.time)) list.push(own.time);
      if (list.length) free.set(own.date, list.sort());
    }
  }
  const lastBookable = window.length ? window[window.length - 1].date : "";
  const timeWanted = when.exactTime || when.from !== null || when.to !== null;
  const periodText = when.periodLabel ? nice(when.periodLabel) : when.exactTime ? formatTimeLabel(when.exactTime) : "";

  // ---- one specific date ----
  if (when.dates.length === 1) {
    const date = when.dates[0];
    const day = free.get(date) || [];
    const dayName = /^(today|tomorrow|the day after tomorrow|in \d+ days)$/.test(when.dateLabel)
      ? when.dateLabel
      : `on ${when.dateLabel || formatDateLabel(date)}`;
    if (!day.length) {
      const why =
        lastBookable && date > lastBookable
          ? `I can only book up to ${settings.bookingWindowDays} days ahead.`
          : `Sorry, we're fully booked or closed ${dayName}. 😕`;
      // suggest the same time on other days if they asked for one
      if (timeWanted) {
        const alt = altDaysForTime(free, when, date, 3);
        if (alt.length) return offer(ctx, state, `${why} These are the closest options ${periodText ? `(${periodText})` : ""}:`, alt, [{ id: "appt_days", title: "📅 Other days" }]);
      }
      return showDays(ctx, settings, state, why);
    }
    if (when.exactTime && !when.periodLabel.startsWith("around")) {
      if (day.includes(when.exactTime)) return askConfirm(ctx, state, date, when.exactTime, "Great news, that slot is free! 🎉");
      const near = nearest(day, when.exactTime);
      return offer(
        ctx,
        state,
        `${formatTimeLabel(when.exactTime)} ${dayName} is taken. The closest free times are:`,
        near.map((t) => ({ kind: "slot" as const, date, time: t }))
      );
    }
    if (timeWanted) {
      let matching = day.filter((t) => fitsTime(t, when));
      if (when.exactTime) matching = nearest(matching, when.exactTime, 9);
      if (matching.length === 1) return askConfirm(ctx, state, date, matching[0], `I found one free slot ${dayName} ${periodText}.`);
      if (matching.length) {
        return offer(
          ctx,
          state,
          `Here's what's free ${dayName} ${periodText}:`,
          spread(matching, 9).map((t) => ({ kind: "slot" as const, date, time: t })),
          [{ id: `appt_day_${date}`, title: "🕒 Other times" }]
        );
      }
      return showTimesForDay(ctx, settings, state, date, `Nothing is free ${dayName} ${periodText}.`);
    }
    return showTimesForDay(ctx, settings, state, date);
  }

  // ---- a range of dates (weekend / this week / next week) ----
  if (when.dates.length > 1) {
    const label = when.dateLabel || "those days";
    if (timeWanted) {
      const opts: Option[] = [];
      for (const d of when.dates) {
        let times = (free.get(d) || []).filter((t) => fitsTime(t, when));
        if (when.exactTime) times = nearest(times, when.exactTime, 1);
        if (times[0]) opts.push({ kind: "slot", date: d, time: times[0] });
      }
      if (opts.length === 1) return askConfirm(ctx, state, (opts[0] as any).date, (opts[0] as any).time, `The best match for ${label} ${periodText} is:`);
      if (opts.length) return offer(ctx, state, `Free slots ${label} ${periodText}:`, opts.slice(0, 9), [{ id: "appt_days", title: "📅 Other days" }]);
      return showDays(ctx, settings, state, `Nothing is free ${label} ${periodText}. 😕`);
    }
    const days = when.dates.filter((d) => (free.get(d) || []).length);
    if (days.length === 1) return showTimesForDay(ctx, settings, state, days[0], `Only ${formatDateLabel(days[0])} is open ${label}.`);
    if (days.length) return offer(ctx, state, `These days are open ${label}. Which works?`, days.map((d) => ({ kind: "day" as const, date: d })));
    return showDays(ctx, settings, state, `We're fully booked ${label}. 😕`);
  }

  // ---- no date, only a time / period / "earliest" ----
  if (timeWanted) {
    const alt = altDaysForTime(free, when, "", 6);
    if (alt.length === 1) return askConfirm(ctx, state, (alt[0] as any).date, (alt[0] as any).time, `The next free slot ${periodText} is:`);
    if (alt.length) return offer(ctx, state, `Next free slots ${periodText}:`, alt, [{ id: "appt_days", title: "📅 Other days" }]);
    return showDays(ctx, settings, state, `I couldn't find anything free ${periodText}.`);
  }
  // earliest
  const soon: Option[] = [];
  for (const d of window) {
    for (const t of d.slots) {
      soon.push({ kind: "slot", date: d.date, time: t });
      if (soon.length >= 3) break;
    }
    if (soon.length >= 3) break;
  }
  if (!soon.length) return showDays(ctx, settings, state, "");
  return offer(ctx, state, "Here are the earliest free slots:", soon, [{ id: "appt_days", title: "📅 Other days" }]);
}

function altDaysForTime(free: Map<string, string[]>, when: When, skipDate: string, max: number): Option[] {
  const out: Option[] = [];
  for (const [date, slots] of free) {
    if (date === skipDate) continue;
    let times = slots.filter((t) => fitsTime(t, when));
    if (when.exactTime) times = times.includes(when.exactTime) ? [when.exactTime] : nearest(times, when.exactTime, 1);
    if (times[0]) out.push({ kind: "slot", date, time: times[0] });
    if (out.length >= max) break;
  }
  return out;
}


/* -------------------------------------------------------------------------
   Booking completion
   ------------------------------------------------------------------------- */
async function proceedAfterSlot(ctx: BookingCtx, settings: any, state: any) {
  const name = await customerName(ctx.userId, ctx.customerPhone);
  if (!state.name && name === "there" && !state.rescheduleId) {
    state.stage = "name";
    await saveState(ctx.customerPhone, state);
    await say(ctx, { text: "Perfect! May I have your name, please? 🙂" });
    return;
  }
  if (settings.askDob && !state.rescheduleId && !state.dobAsked) {
    const known = await CustomerBirthday.findOne({ userId: ctx.userId, phone: ctx.customerPhone }).select("_id").lean();
    if (!known) {
      state.stage = "dob";
      state.dobAsked = true;
      await saveState(ctx.customerPhone, state);
      await say(ctx, {
        text: "One last thing: what's your date of birth (e.g. *25/08/1995*)? We'd love to send you birthday wishes 🎂",
        quick: [{ id: "appt_skip_dob", title: "Skip" }],
      });
      return;
    }
  }
  await book(ctx, settings, state);
}

async function book(ctx: BookingCtx, settings: any, state: any) {
  const { date, time } = state.pending || {};
  const profile = await customerName(ctx.userId, ctx.customerPhone);
  const name = state.name || (profile === "there" ? "Customer" : profile);
  const vars = {
    name: firstName(name) || name,
    date: formatDateLabel(date, true),
    time: formatTimeLabel(time),
    service: settings.serviceName || "appointment",
  };

  if (state.rescheduleId) {
    const free = await getFreeSlots(ctx.userId, settings, date, state.rescheduleId);
    const appt: any = await Appointment.findById(state.rescheduleId);
    if (!appt || appt.status !== "booked") {
      state.rescheduleId = null;
    } else if (!free.includes(time) && !(appt.date === date && appt.time === time)) {
      return showTimesForDay(ctx, settings, state, date, "Sorry, that slot was just taken.");
    } else {
      appt.date = date;
      appt.time = time;
      appt.startAt = zonedToUtc(date, time, settings.timezone || "Asia/Kolkata");
      appt.scheduledAt = new Date();
      appt.remindersSent = [];
      appt.reminderSentAt = null;
      appt.reminderError = null;
      await appt.save();
      await saveState(ctx.customerPhone, null);
      await say(ctx, {
        text: `🔄 Done! Your ${vars.service} is now on *${vars.date}* at *${vars.time}*. See you then, ${vars.name}!`,
        quick: manageButtons(appt._id),
      });
      await runOutcome(ctx, state, "rescheduled");
      return;
    }
  }

  const result = await createAppointment({
    userId: ctx.userId,
    tenantId: ctx.tenantId,
    settings,
    phone: ctx.customerPhone,
    customerName: name,
    date,
    time,
    source: "whatsapp",
    workflowId: state.workflowId,
    workflowStepId: state.stepId,
    phoneNumberId: ctx.phoneNumberId,
  });
  if (!result.ok) return showTimesForDay(ctx, settings, state, date, "Sorry, that slot was just taken. 😕");

  await saveState(ctx.customerPhone, null);
  const meetVars = { ...vars, meeting_link: result.appointment.meetingUrl || "" };
  const confirmText =
    fillPlaceholders(settings.confirmationMessage, meetVars) +
    (String(settings.confirmationMessage || "").includes("{meeting_link}") ? "" : meetingLine(result.appointment.meetingUrl));
  await say(ctx, { text: confirmText, quick: manageButtons(result.appointment._id) });
  await runOutcome(ctx, state, "booked");
}

async function upcomingFor(ctx: BookingCtx, settings: any) {
  const today = partsInTz(new Date(), settings.timezone || "Asia/Kolkata").date;
  return (await Appointment.findOne({
    userId: ctx.userId,
    phone: ctx.customerPhone,
    status: "booked",
    serviceName: settings.serviceName || "Appointment",
    date: { $gte: today },
    startAt: { $gte: new Date() },
  })
    .sort({ startAt: 1 })
    .lean()) as any;
}

/* -------------------------------------------------------------------------
   Entry points
   ------------------------------------------------------------------------- */
export async function startAiBooking(ctx: BookingCtx, step: any, workflowId: any) {
  const overrides = nodeOverrides(step);
  const settings = applyOverrides(await getAppointmentSettings(ctx.userId, ctx.tenantId), overrides);
  const state: any = {
    mode: "ai",
    stage: "chat",
    startedAt: Date.now(),
    workflowId: workflowId ? String(workflowId) : null,
    stepId: step.id,
    nextStepId: step.nextStepId || null,
    options: [],
    misses: 0,
    overrides,
    outcomes: outcomesFromStep(step),
  };
  const name = firstName(await customerName(ctx.userId, ctx.customerPhone));
  const service = settings.serviceName || "appointment";

  const existing = await upcomingFor(ctx, settings);
  if (existing) {
    state.stage = "manage";
    state.existingId = String(existing._id);
    await saveState(ctx.customerPhone, state);
    await say(ctx, {
      text: `Hi${name ? " " + name : ""}! 👋 You already have a ${existing.serviceName} on *${formatDateLabel(existing.date, true)}* at *${formatTimeLabel(existing.time)}*.\n\nWhat would you like to do?`,
      quick: [
        { id: "appt_resched", title: "Reschedule" },
        { id: "appt_cancel_existing", title: "Cancel it" },
        { id: "appt_new", title: "Book another" },
      ],
    });
    return;
  }

  await saveState(ctx.customerPhone, state);
  // Nodes created before per-node service names saved a fixed "test drive" opening line.
  // Treat those old defaults as "not customised" so the node's service name is used.
  const LEGACY_INTROS = ["Let's book your test drive! 🚗", "Hi {name}! Let's book your test drive 🚗"];
  const savedIntro = (step.message || "").trim();
  let intro = savedIntro && !LEGACY_INTROS.includes(savedIntro) ? savedIntro : "Hi {name}! Let's book your {service} 📅";
  if (!name) intro = intro.replace(/\s*\{name\}/g, "");
  await say(ctx, {
    text: `${fillPlaceholders(intro, { name, service })}\n\nWhen are you free? You can say things like *tomorrow evening*, *Saturday 11am* or *next week*.`,
    quick: [
      { id: "appt_earliest", title: "Earliest slot" },
      { id: "appt_days", title: "📅 Show dates" },
    ],
  });
}

/**
 * The customer tapped "Change time" or "Cancel booking" under a confirmation message.
 * Opens a short booking chat for that one appointment and lets the assistant take over
 * (reschedule → asks for a new day/time; cancel → asks "Are you sure?").
 */
export async function handleManageTap(ctx: BookingCtx, buttonId: string) {
  const m = buttonId.slice(MANAGE_PREFIX.length).match(/^(resched|cancel)_([a-f0-9]{24})$/i);
  if (!m) return false;
  const [, action, apptId] = m;
  const appt: any = await Appointment.findOne({ _id: apptId, userId: ctx.userId, phone: ctx.customerPhone }).lean();
  if (!appt || appt.status !== "booked" || (appt.startAt && new Date(appt.startAt).getTime() < Date.now())) {
    const why =
      appt?.status === "cancelled"
        ? "This booking was already cancelled."
        : "This booking is no longer active, so it can't be changed.";
    await say(ctx, { text: `${why} Message us anytime to book a new one. 🙂` });
    return true;
  }
  // The node that made this booking decides what runs after a change (tags, next steps).
  let step: any = null;
  if (appt.workflowId && appt.workflowStepId) {
    const wf: any = await Workflow.findOne({ _id: appt.workflowId, userId: ctx.userId }).select("steps").lean();
    step = wf?.steps?.[appt.workflowStepId] || null;
  }
  const outcomes = step ? outcomesFromStep(step) : { booked: [], rescheduled: [], cancelled: [] };
  const state: any = {
    mode: "ai",
    stage: "manage",
    startedAt: Date.now(),
    workflowId: appt.workflowId ? String(appt.workflowId) : null,
    stepId: appt.workflowStepId || null,
    nextStepId: null,
    outcomes,
    options: [],
    misses: 0,
    existingId: String(appt._id),
    overrides: { ...(step ? nodeOverrides(step) : {}), serviceName: appt.serviceName },
  };
  // A finished booking clears the chat state, so the session may be gone: upsert it.
  // workflowId lets the outcome steps (tags etc.) find their workflow.
  await Session.updateOne(
    { phone: ctx.customerPhone },
    {
      $set: {
        userId: ctx.userId,
        appointment: state,
        updatedAt: new Date(),
        ...(appt.workflowId ? { workflowId: appt.workflowId } : {}),
      },
    },
    { upsert: true }
  );
  return handleAiReply(ctx, state, {
    interactive: { button_reply: { id: action === "resched" ? "appt_resched" : "appt_cancel_existing" } },
  });
}

export async function handleAiReply(ctx: BookingCtx, state: any, msg: any) {
  if (!state.startedAt || Date.now() - Number(state.startedAt) > TTL_MS) {
    await saveState(ctx.customerPhone, null);
    return false;
  }
  const id: string =
    msg?.interactive?.list_reply?.id || msg?.interactive?.button_reply?.id || msg?.button?.payload || "";
  const text: string = (
    msg?.text?.body ||
    msg?.interactive?.list_reply?.title ||
    msg?.interactive?.button_reply?.title ||
    msg?.button?.text ||
    ""
  ).trim();
  if (!id && !text) return false;

  const settings = applyOverrides(await getAppointmentSettings(ctx.userId, ctx.tenantId), state.overrides);
  const tz = settings.timezone || "Asia/Kolkata";
  const today = partsInTz(new Date(), tz).date;
  const p = parseMessage(id ? "" : text, today);
  const service = settings.serviceName || "appointment";

  // ---------- button / list taps ----------
  if (id.startsWith("appt_pick_")) {
    const [date, time] = id.replace("appt_pick_", "").split("_");
    const freeNow = await getFreeSlots(ctx.userId, settings, date, state.rescheduleId);
    if (!freeNow.includes(time)) {
      await showTimesForDay(ctx, settings, state, date, "Oops, that slot was just taken. 😕");
      return true;
    }
    state.pending = { date, time };
    await proceedAfterSlot(ctx, settings, state);
    return true;
  }
  if (id.startsWith("appt_day_")) {
    await showTimesForDay(ctx, settings, state, id.replace("appt_day_", ""));
    return true;
  }
  if (id === "appt_days") {
    await showDays(ctx, settings, state, "");
    return true;
  }
  if (id === "appt_earliest") {
    await resolveWhen(ctx, settings, state, { ...p.when, earliest: true });
    return true;
  }

  // ---------- stage: existing appointment ----------
  if (state.stage === "manage" || state.stage === "cancel_confirm") {
    if (state.stage === "cancel_confirm") {
      if (id === "appt_cancel_yes" || p.intent === "yes") {
        const cancelled = await Appointment.findOneAndUpdate(
          { _id: state.existingId, phone: ctx.customerPhone },
          { $set: { status: "cancelled" } },
          { returnDocument: "after" }
        ).lean();
        removeAppointmentEvents(cancelled).catch(() => {});
        await saveState(ctx.customerPhone, null);
        await say(ctx, { text: `Your ${service} has been cancelled. ❌ Message us anytime to book again.` });
        await runOutcome(ctx, state, "cancelled");
        return true;
      }
      if (id === "appt_cancel_no" || p.intent === "no") {
        await saveState(ctx.customerPhone, null);
        await say(ctx, { text: "No problem, your booking stays as it is. 👍" });
        return true;
      }
    }
    if (id === "appt_resched" || p.intent === "reschedule") {
      state.rescheduleId = state.existingId;
      state.stage = "chat";
      await saveState(ctx.customerPhone, state);
      await say(ctx, {
        text: "Sure! When would suit you better? (e.g. *Friday 5pm*, *tomorrow morning*)",
        quick: [
          { id: "appt_earliest", title: "Earliest slot" },
          { id: "appt_days", title: "📅 Show dates" },
        ],
      });
      return true;
    }
    if (id === "appt_cancel_existing" || p.intent === "cancel_appointment") {
      state.stage = "cancel_confirm";
      await saveState(ctx.customerPhone, state);
      await say(ctx, {
        text: "Are you sure you want to cancel your booking?",
        quick: [
          { id: "appt_cancel_yes", title: "Yes, cancel" },
          { id: "appt_cancel_no", title: "No, keep it" },
        ],
      });
      return true;
    }
    if (id === "appt_new" || p.intent === "book_another" || p.intent === "no") {
      state.stage = "chat";
      await saveState(ctx.customerPhone, state);
      await say(ctx, { text: "Sure, when are you free for another one? 🙂" });
      return true;
    }
    if (p.intent === "when") {
      state.stage = "chat";
      await resolveWhen(ctx, settings, state, p.when);
      return true;
    }
    if (p.intent === "stop" || p.intent === "thanks") {
      await saveState(ctx.customerPhone, null);
      await say(ctx, { text: "Alright! See you at your appointment. 👋" });
      return true;
    }
    await say(ctx, {
      text: "Would you like to reschedule, cancel or book another?",
      quick: [
        { id: "appt_resched", title: "Reschedule" },
        { id: "appt_cancel_existing", title: "Cancel it" },
        { id: "appt_new", title: "Book another" },
      ],
    });
    return true;
  }

  // ---------- stage: name ----------
  if (state.stage === "name") {
    const name = parseName(text);
    if (!name) {
      await say(ctx, { text: "Sorry, I didn't catch that. What name should I put the booking under?" });
      return true;
    }
    state.name = name;
    try {
      const { default: Contact } = await import("../models/Contact");
      await Contact.findOneAndUpdate({ userId: ctx.userId, phone: ctx.customerPhone }, { $set: { name } }, { upsert: true });
    } catch {}
    await proceedAfterSlot(ctx, settings, state);
    return true;
  }

  // ---------- stage: date of birth ----------
  if (state.stage === "dob") {
    if (id === "appt_skip_dob" || /^(skip|no|nahi|later|not now)$/i.test(text)) {
      await book(ctx, settings, state);
      return true;
    }
    const dob = parseDob(text);
    if (!dob) {
      state.dobTries = (state.dobTries || 0) + 1;
      if (state.dobTries >= 2) {
        await book(ctx, settings, state);
        return true;
      }
      await saveState(ctx.customerPhone, state);
      await say(ctx, { text: "Please send it like *25/08/1995*, or tap *Skip*.", quick: [{ id: "appt_skip_dob", title: "Skip" }] });
      return true;
    }
    const profile = await customerName(ctx.userId, ctx.customerPhone);
    await CustomerBirthday.findOneAndUpdate(
      { userId: ctx.userId, phone: ctx.customerPhone },
      {
        $set: {
          tenantId: ctx.tenantId,
          name: state.name || (profile === "there" ? "Customer" : profile),
          day: dob.day,
          month: dob.month,
          year: dob.year,
          source: "whatsapp",
          phoneNumberId: ctx.phoneNumberId,
        },
      },
      { upsert: true }
    );
    await book(ctx, settings, state);
    return true;
  }

  // ---------- stage: confirm ----------
  if (state.stage === "confirm") {
    if (id === "appt_yes" || p.intent === "yes" || p.pick === 1) {
      await proceedAfterSlot(ctx, settings, state);
      return true;
    }
    if (id === "appt_other" || (p.intent === "no" && !p.when.dates.length && !p.when.exactTime)) {
      const sameDay = state.pending?.date || today;
      state.stage = "chat";
      state.pending = null;
      await saveState(ctx.customerPhone, state);
      await say(ctx, {
        text: "No problem! What other day or time works for you?",
        quick: [
          { id: `appt_day_${sameDay}`, title: "Same day" },
          { id: "appt_days", title: "📅 Show dates" },
        ],
      });
      return true;
    }
    // otherwise treat as a new request (e.g. "make it 5pm instead")
    if (p.intent === "when" && !p.when.dates.length && state.pending?.date) {
      p.when.dates = [state.pending.date];
    }
  }

  // ---------- stage: chat ----------
  if (p.intent === "stop") {
    await saveState(ctx.customerPhone, null);
    await say(ctx, { text: "Okay, I've stopped the booking. Just message us whenever you're ready! 👋" });
    return true;
  }
  if (p.intent === "cancel_appointment" || p.intent === "reschedule") {
    const existing = await upcomingFor(ctx, settings);
    if (!existing) {
      await say(ctx, { text: "I couldn't find an upcoming booking for this number. Would you like to make one? When are you free?" });
      return true;
    }
    state.existingId = String(existing._id);
    state.stage = "manage";
    return handleAiReply(ctx, state, { interactive: { button_reply: { id: p.intent === "reschedule" ? "appt_resched" : "appt_cancel_existing" } } });
  }
  if (p.pick !== null && state.options?.length) {
    const opt: Option | undefined = p.pick === -1 ? state.options[state.options.length - 1] : state.options[p.pick - 1];
    if (opt) {
      if (opt.kind === "day") await showTimesForDay(ctx, settings, state, opt.date);
      else return handleAiReply(ctx, state, { interactive: { list_reply: { id: `appt_pick_${opt.date}_${opt.time}` } } });
      return true;
    }
  }
  // a bare time while options for one day are on screen: "4:30" → that day
  if (p.intent === "when" && !p.when.dates.length && p.when.exactTime && state.options?.length) {
    const days = [...new Set(state.options.map((o: Option) => o.date))];
    if (days.length === 1) p.when.dates = days as string[];
  }
  if (p.intent === "when" || p.intent === "earliest") {
    state.misses = 0;
    await resolveWhen(ctx, settings, state, p.when);
    return true;
  }
  if (p.intent === "show_options") {
    await showDays(ctx, settings, state, "");
    return true;
  }
  if (p.intent === "yes" && state.options?.length === 1) {
    return handleAiReply(ctx, state, { text: { body: "1" } });
  }
  if (p.intent === "greeting") {
    await say(ctx, { text: `Hello! 😊 When would you like to come in for your ${service}?` });
    return true;
  }
  if (p.intent === "thanks") {
    await say(ctx, { text: "You're welcome! 😊 Just tell me a day or time that works and I'll check it for you." });
    return true;
  }
  if (p.intent === "question") {
    await say(ctx, {
      text: `Good question! Our team will answer that personally. Meanwhile, shall we lock in your ${service}? Tell me a day or time that suits you.`,
      quick: [
        { id: "appt_earliest", title: "Earliest slot" },
        { id: "appt_days", title: "📅 Show dates" },
      ],
    });
    return true;
  }

  // didn't understand
  state.misses = (state.misses || 0) + 1;
  if (state.misses >= 2) {
    state.misses = 0;
    await showDays(ctx, settings, state, "Let me make it easy. 🙂");
    return true;
  }
  await saveState(ctx.customerPhone, state);
  await say(ctx, {
    text: "Sorry, I didn't quite get that. 🙈 When are you free? For example *tomorrow 4pm*, *Saturday morning* or *next week*. Type *cancel* to stop.",
    quick: [
      { id: "appt_earliest", title: "Earliest slot" },
      { id: "appt_days", title: "📅 Show dates" },
    ],
  });
  return true;
}
