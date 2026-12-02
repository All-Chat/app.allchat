/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import CustomerBirthday from "@/models/CustomerBirthday";
import { getAppointmentAuth } from "@/lib/appointments-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const unauthorized = () => NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

export async function GET() {
  const auth = await getAppointmentAuth();
  if (!auth) return unauthorized();
  const rows = await CustomerBirthday.find(auth.filter).sort({ month: 1, day: 1 }).limit(5000).lean();
  return NextResponse.json({
    success: true,
    birthdays: rows.map((r: any) => ({
      id: String(r._id),
      phone: r.phone,
      name: r.name,
      day: r.day,
      month: r.month,
      year: r.year,
      source: r.source,
      lastWishedYear: r.lastWishedYear,
      lastWishError: r.lastWishError,
    })),
  });
}

// POST { phone, name, day, month, year? }  (creates or updates by phone)
export async function POST(req: NextRequest) {
  const auth = await getAppointmentAuth();
  if (!auth) return unauthorized();
  const b = await req.json().catch(() => ({}));

  const phone = String(b.phone || "").replace(/\D/g, "");
  const day = Number(b.day);
  const month = Number(b.month);
  const year = b.year ? Number(b.year) : null;
  const dim = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (phone.length < 8) return NextResponse.json({ success: false, message: "Enter a valid phone number with country code" }, { status: 400 });
  if (!(month >= 1 && month <= 12 && day >= 1 && day <= dim[month - 1]))
    return NextResponse.json({ success: false, message: "Invalid birthday" }, { status: 400 });
  if (year !== null && (year < 1900 || year > new Date().getFullYear()))
    return NextResponse.json({ success: false, message: "Invalid birth year" }, { status: 400 });

  const doc = await CustomerBirthday.findOneAndUpdate(
    { userId: auth.userId, phone },
    {
      $set: { tenantId: auth.tenantId, name: String(b.name || "").trim() || "Customer", day, month, year },
      $setOnInsert: { source: "manual" },
    },
    { upsert: true, new: true }
  );
  return NextResponse.json({ success: true, id: String(doc._id) });
}

export async function DELETE(req: NextRequest) {
  const auth = await getAppointmentAuth();
  if (!auth) return unauthorized();
  const id = req.nextUrl.searchParams.get("id");
  const res = await CustomerBirthday.deleteOne({ _id: id, ...auth.filter });
  return NextResponse.json({ success: res.deletedCount > 0 });
}
