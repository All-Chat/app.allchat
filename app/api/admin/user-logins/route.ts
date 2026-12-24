/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * When and from which device a user logged in, and logging them out (AllChat admin only, not resellers).
 * GET ?userId=&page=1&failed=1     failed=1 also lists tries that did not work
 * POST { userId }                  log this user out on every device
 */
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { adminAccess, adminDenied } from "@/lib/platform-admin-server";
import { connectDB } from "@/lib/mongodb";
import { deviceOf } from "@/lib/device-name";
import { endLogins, lastForcedLogout } from "@/lib/session-end";
import { logActivity } from "@/lib/activity";
import ActivityLog from "@/models/ActivityLog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const PER_PAGE = 20;

export async function GET(req: Request) {
  const access = await adminAccess();
  if (access !== "ok") return NextResponse.json(adminDenied(access), { status: 403 });
  const q = new URL(req.url).searchParams;
  const userId = q.get("userId") || "";
  if (!mongoose.isValidObjectId(userId)) return NextResponse.json({ success: false, message: "User not found" }, { status: 404 });
  const page = Math.max(1, Math.floor(Number(q.get("page"))) || 1);

  await connectDB();
  const good = { userId, type: "login", status: "success" };
  const filter = q.get("failed") === "1" ? { userId, type: "login" } : good;
  const [rows, total, logins, loggedOutAt] = await Promise.all([
    ActivityLog.find(filter).sort({ createdAt: -1 }).skip((page - 1) * PER_PAGE).limit(PER_PAGE).lean(),
    ActivityLog.countDocuments(filter),
    ActivityLog.countDocuments(good),
    lastForcedLogout(userId),
  ]);
  return NextResponse.json({
    success: true,
    logins: (rows as any[]).map((l) => {
      const device = deviceOf(l.meta || {});
      return { id: String(l._id), at: l.createdAt, ok: l.status === "success", reason: l.status === "success" ? "" : String(l.message || "").replace(/^Login failed: /, ""), ...device, ip: String(l.meta?.ip || ""), site: String(l.meta?.host || "") };
    }),
    totalLogins: logins,
    loggedOutAt,
    page,
    pages: Math.max(1, Math.ceil(total / PER_PAGE)),
  });
}

export async function POST(req: Request) {
  const access = await adminAccess();
  if (access !== "ok") return NextResponse.json(adminDenied(access), { status: 403 });
  const b = await req.json().catch(() => ({}));
  const userId = String(b?.userId || "");
  if (!mongoose.isValidObjectId(userId)) return NextResponse.json({ success: false, message: "User not found" }, { status: 404 });
  await connectDB();
  const at = await endLogins(userId);
  if (!at) return NextResponse.json({ success: false, message: "User not found" }, { status: 404 });
  logActivity({ userId, type: "security", status: "info", actorName: "AllChat admin", message: "Logged out on all devices by AllChat admin" });
  return NextResponse.json({ success: true, loggedOutAt: at });
}
