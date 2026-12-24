/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * New WhatsApp numbers: the steps before they can be used (AllChat admin only: 2FA on, login < 12 h).
 * GET                                            all numbers, newest first
 * POST {action:"check", userId, numberId}        ask Meta what is already done
 * POST {action:"run", userId, numberId, step, pin?, again?}   run one step
 */
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { adminAccess, adminDenied } from "@/lib/platform-admin-server";
import { connectDB } from "@/lib/mongodb";
import { checkNumber, publicSetup, runStep, SETUP_STEPS, type SetupStep } from "@/lib/number-setup";
import User from "@/models/User";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const isId = (v: any): v is string => typeof v === "string" && /^[a-f\d]{24}$/i.test(v) && mongoose.isValidObjectId(v);
const bad = (message: string, status = 400) => NextResponse.json({ success: false, message }, { status });

export async function GET() {
  const access = await adminAccess();
  if (access !== "ok") return NextResponse.json(adminDenied(access), { status: 403 });
  await connectDB();
  const users: any[] = await User.find({ "whatsappNumbers.0": { $exists: true } }).select("name whatsappNumbers").lean();
  const numbers = users
    .flatMap((u) => u.whatsappNumbers.filter((n: any) => !n.sharedFrom).map((n: any) => publicSetup(u, n)))
    .sort((a, b) => new Date(b.addedAt || 0).getTime() - new Date(a.addedAt || 0).getTime());
  return NextResponse.json({ success: true, numbers });
}

export async function POST(req: Request) {
  const access = await adminAccess();
  if (access !== "ok") return NextResponse.json(adminDenied(access), { status: 403 });
  const b: any = await req.json().catch(() => ({}));
  if (!isId(b.userId) || !isId(b.numberId)) return bad("Number not found.", 404);
  await connectDB();

  let result: Record<string, any>;
  if (b.action === "check") {
    try {
      result = { ok: true, ...(await checkNumber(b.userId, b.numberId)) };
    } catch (e: any) {
      return bad(e?.message || "Could not check this number.");
    }
  } else if (b.action === "run" && SETUP_STEPS.includes(b.step)) {
    const pin = String(b.pin || "").trim();
    if (pin && !/^\d{6}$/.test(pin)) return bad("The PIN must be 6 digits.");
    result = await runStep(b.userId, b.numberId, b.step as SetupStep, pin, b.again === true);
  } else return bad("Unknown action.");

  const user: any = await User.findById(b.userId).select("name whatsappNumbers").lean();
  const n = user?.whatsappNumbers?.find((x: any) => String(x._id) === b.numberId);
  return NextResponse.json({ success: true, result, number: n ? publicSetup(user, n) : null });
}
