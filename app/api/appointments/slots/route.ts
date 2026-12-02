import { NextRequest, NextResponse } from "next/server";
import { getAppointmentAuth } from "@/lib/appointments-auth";
import { getAppointmentSettings, getFreeSlots } from "@/lib/appointments";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// GET /api/appointments/slots?date=YYYY-MM-DD[&excludeId=...]
export async function GET(req: NextRequest) {
  const auth = await getAppointmentAuth();
  if (!auth) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  const date = req.nextUrl.searchParams.get("date") || "";
  const excludeId = req.nextUrl.searchParams.get("excludeId") || undefined;
  const settings = await getAppointmentSettings(auth.userId, auth.tenantId);
  const slots = await getFreeSlots(auth.userId, settings, date, excludeId);
  return NextResponse.json({ success: true, slots });
}
