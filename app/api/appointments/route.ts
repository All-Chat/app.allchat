/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import Appointment from "@/models/Appointment";
import { getAppointmentAuth } from "@/lib/appointments-auth";
import { limitGuard, incrementUsage } from "@/lib/limits";
import { removeAppointmentEvents } from "@/lib/meetings";
import {
  createAppointment,
  getAppointmentSettings,
  getFreeSlots,
  zonedToUtc,
} from "@/lib/appointments";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const isDate = (s: any) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const isTime = (s: any) => typeof s === "string" && /^\d{2}:\d{2}$/.test(s);
const unauthorized = () => NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

function serialize(a: any) {
  return {
    id: String(a._id),
    phone: a.phone,
    customerName: a.customerName,
    serviceName: a.serviceName,
    date: a.date,
    time: a.time,
    startAt: a.startAt,
    durationMinutes: a.durationMinutes,
    status: a.status,
    source: a.source,
    notes: a.notes || "",
    reminderSentAt: a.reminderSentAt,
    remindersSent: (a.remindersSent || []).map((r: any) => ({
      label: r.label,
      at: r.at,
      ok: r.ok,
      skipped: !!r.skipped,
      error: r.error,
    })),
    reminderError: a.reminderError,
    createdAt: a.createdAt,
  };
}

// GET /api/appointments?from=YYYY-MM-DD&to=YYYY-MM-DD[&status=booked][&q=search]
export async function GET(req: NextRequest) {
  const auth = await getAppointmentAuth();
  if (!auth) return unauthorized();

  const sp = req.nextUrl.searchParams;
  const from = sp.get("from");
  const to = sp.get("to");
  const status = sp.get("status");
  const q = (sp.get("q") || "").trim();
  const service = sp.get("service");

  const query: any = { ...auth.filter };
  if (isDate(from) || isDate(to)) {
    query.date = {};
    if (isDate(from)) query.date.$gte = from;
    if (isDate(to)) query.date.$lte = to;
  }
  if (status && status !== "all") query.status = status;
  if (service && service !== "all") query.serviceName = service;
  if (q) {
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    query.$or = [{ customerName: rx }, { phone: rx }, { notes: rx }];
  }

  const [rows, services] = await Promise.all([
    Appointment.find(query).sort({ date: 1, time: 1 }).limit(2000).lean(),
    Appointment.distinct("serviceName", auth.filter),
  ]);
  return NextResponse.json({
    success: true,
    appointments: rows.map(serialize),
    services: (services as string[]).filter(Boolean).sort(),
  });
}

// POST /api/appointments  { phone, customerName, date, time, notes, force }
export async function POST(req: NextRequest) {
  const auth = await getAppointmentAuth();
  if (!auth) return unauthorized();
  const body = await req.json().catch(() => ({}));

  const phone = String(body.phone || "").replace(/\D/g, "");
  if (phone.length < 8) return NextResponse.json({ success: false, message: "Enter a valid phone number with country code" }, { status: 400 });
  if (!isDate(body.date) || !isTime(body.time))
    return NextResponse.json({ success: false, message: "Pick a date and time" }, { status: 400 });

  const blocked = await limitGuard(String(auth.userId), "appointments");
  if (blocked) return blocked;

  const settings = await getAppointmentSettings(auth.userId, auth.tenantId);
  const result = await createAppointment({
    userId: auth.userId,
    tenantId: auth.tenantId,
    settings,
    phone,
    customerName: String(body.customerName || "").trim() || "Customer",
    date: body.date,
    time: body.time,
    source: "manual",
    notes: String(body.notes || ""),
    serviceName: String(body.serviceName || "").trim().slice(0, 60) || undefined,
    phoneNumberId: settings.defaultPhoneNumberId || null,
    skipAvailabilityCheck: !!body.force,
  });
  if (!result.ok) return NextResponse.json({ success: false, message: result.error }, { status: 409 });
  await incrementUsage(String(auth.userId), "appointments");
  return NextResponse.json({ success: true, appointment: serialize(result.appointment.toObject()) });
}

// PATCH /api/appointments  { id, status?, date?, time?, notes?, customerName?, force? }
export async function PATCH(req: NextRequest) {
  const auth = await getAppointmentAuth();
  if (!auth) return unauthorized();
  const body = await req.json().catch(() => ({}));

  const appt: any = await Appointment.findOne({ _id: body.id, ...auth.filter });
  if (!appt) return NextResponse.json({ success: false, message: "Appointment not found" }, { status: 404 });

  if (body.status) {
    if (!["booked", "completed", "cancelled", "no_show"].includes(body.status))
      return NextResponse.json({ success: false, message: "Invalid status" }, { status: 400 });
    if (body.status === "cancelled" && appt.status !== "cancelled") removeAppointmentEvents(appt.toObject()).catch(() => {});
    appt.status = body.status;
  }
  if (typeof body.notes === "string") appt.notes = body.notes;
  if (typeof body.customerName === "string" && body.customerName.trim()) appt.customerName = body.customerName.trim();

  const reschedule = (isDate(body.date) && body.date !== appt.date) || (isTime(body.time) && body.time !== appt.time);
  if (reschedule) {
    const settings = await getAppointmentSettings(auth.userId, auth.tenantId);
    const date = isDate(body.date) ? body.date : appt.date;
    const time = isTime(body.time) ? body.time : appt.time;
    if (!body.force) {
      const free = await getFreeSlots(appt.userId, settings, date, appt._id);
      if (!free.includes(time))
        return NextResponse.json({ success: false, message: "That slot is not available" }, { status: 409 });
    }
    appt.date = date;
    appt.time = time;
    appt.startAt = zonedToUtc(date, time, settings.timezone || "Asia/Kolkata");
    appt.scheduledAt = new Date();
    appt.remindersSent = [];
    appt.reminderSentAt = null;
    appt.reminderError = null;
    if (appt.status !== "booked" && !body.status) appt.status = "booked";
  }

  await appt.save();
  return NextResponse.json({ success: true, appointment: serialize(appt.toObject()) });
}

// DELETE /api/appointments?id=...
export async function DELETE(req: NextRequest) {
  const auth = await getAppointmentAuth();
  if (!auth) return unauthorized();
  const id = req.nextUrl.searchParams.get("id");
  const existing = await Appointment.findOne({ _id: id, ...auth.filter }).lean();
  if (existing) removeAppointmentEvents(existing).catch(() => {});
  const res = await Appointment.deleteOne({ _id: id, ...auth.filter });
  return NextResponse.json({ success: res.deletedCount > 0 });
}
