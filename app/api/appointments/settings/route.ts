/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import AppointmentSettings from "@/models/AppointmentSettings";
import { getAppointmentAuth } from "@/lib/appointments-auth";
import { getAppointmentSettings } from "@/lib/appointments";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const TIME = /^\d{2}:\d{2}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function numbersOf(user: any) {
  const list: { phoneNumberId: string; name: string }[] = [];
  for (const n of user.whatsappNumbers || []) {
    if (n.whatsappPhoneNumberId)
      list.push({ phoneNumberId: n.whatsappPhoneNumberId, name: n.name || n.displayPhoneNumber || n.whatsappPhoneNumberId });
  }
  if (user.whatsappPhoneNumberId && !list.some((n) => n.phoneNumberId === user.whatsappPhoneNumberId))
    list.push({ phoneNumberId: user.whatsappPhoneNumberId, name: "Default" });
  return list;
}

export async function GET() {
  const auth = await getAppointmentAuth();
  if (!auth) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  const settings = await getAppointmentSettings(auth.userId, auth.tenantId);
  return NextResponse.json({ success: true, settings, numbers: numbersOf(auth.user) });
}

function cleanTemplate(t: any) {
  return {
    name: String(t?.name || "").trim(),
    language: String(t?.language || "en").trim() || "en",
    params: Array.isArray(t?.params) ? t.params.map((p: any) => String(p ?? "")).slice(0, 10) : [],
  };
}

export async function PUT(req: NextRequest) {
  const auth = await getAppointmentAuth();
  if (!auth) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const set: any = {};

  const str = (k: string, max = 1000) => {
    if (typeof b[k] === "string") set[k] = b[k].slice(0, max);
  };
  const num = (k: string, min: number, max: number) => {
    if (b[k] !== undefined && b[k] !== null && !isNaN(Number(b[k])))
      set[k] = Math.min(max, Math.max(min, Math.round(Number(b[k]))));
  };
  const bool = (k: string) => {
    if (typeof b[k] === "boolean") set[k] = b[k];
  };

  str("serviceName", 60);
  str("timezone", 60);
  str("confirmationMessage");
  str("noSlotsMessage");
  str("reminderMessage");
  str("birthdayMessage");
  num("slotMinutes", 5, 480);
  num("capacityPerSlot", 1, 100);
  num("bookingWindowDays", 1, 90);
  num("minNoticeMinutes", 0, 7 * 24 * 60);
  num("reminderHoursBefore", 1, 168);
  num("birthdaySendHour", 0, 23);
  bool("askDob");
  bool("reminderEnabled");
  bool("birthdayEnabled");

  if (set.timezone) {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: set.timezone });
    } catch {
      return NextResponse.json({ success: false, message: "Unknown timezone" }, { status: 400 });
    }
  }
  if (typeof b.startTime === "string" && TIME.test(b.startTime)) set.startTime = b.startTime;
  if (typeof b.endTime === "string" && TIME.test(b.endTime)) set.endTime = b.endTime;
  const current: any = await getAppointmentSettings(auth.userId, auth.tenantId);
  if ((set.startTime ?? current.startTime) >= (set.endTime ?? current.endTime))
    return NextResponse.json({ success: false, message: "Closing time must be after opening time" }, { status: 400 });
  if (Array.isArray(b.workingDays))
    set.workingDays = [...new Set(b.workingDays.map(Number).filter((d: number) => d >= 0 && d <= 6))];
  if (b.defaultPhoneNumberId !== undefined) set.defaultPhoneNumberId = b.defaultPhoneNumberId || null;
  if (b.reminderTemplate !== undefined) set.reminderTemplate = cleanTemplate(b.reminderTemplate);
  if (b.birthdayTemplate !== undefined) set.birthdayTemplate = cleanTemplate(b.birthdayTemplate);

  if (Array.isArray(b.busyBlocks)) {
    set.busyBlocks = b.busyBlocks
      .filter((x: any) => x && DATE.test(String(x.date)))
      .map((x: any) => {
        const start = TIME.test(String(x.start || "")) ? x.start : "";
        const end = TIME.test(String(x.end || "")) ? x.end : "";
        const ranged = start && end && start < end;
        return {
          date: x.date,
          start: ranged ? start : "",
          end: ranged ? end : "",
          reason: String(x.reason || "").slice(0, 120),
        };
      })
      .slice(0, 1000);
  }

  const settings = await AppointmentSettings.findOneAndUpdate(
    { userId: auth.userId },
    { $set: { ...set, tenantId: auth.tenantId } },
    { new: true }
  ).lean();
  return NextResponse.json({ success: true, settings });
}
