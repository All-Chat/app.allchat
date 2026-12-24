/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Deleted accounts (AllChat admin only).
 * GET                                                     accounts that can be restored, or whose data is being removed
 * POST {action:"restore", userId, name, password}         bring the account back with the same id
 * POST {action:"wipe", userId, confirm:<username>}        remove its data too (also: try again after a failure)
 */
import { NextResponse } from "next/server";
import { adminAccess, adminDenied } from "@/lib/platform-admin-server";
import { connectDB } from "@/lib/mongodb";
import { DeletionError, listDeleted, restoreAccount, startWipe } from "@/lib/user-deletion";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const access = await adminAccess();
  if (access !== "ok") return NextResponse.json(adminDenied(access), { status: 403 });
  await connectDB();
  return NextResponse.json({ success: true, users: await listDeleted() });
}

export async function POST(req: Request) {
  const access = await adminAccess();
  if (access !== "ok") return NextResponse.json(adminDenied(access), { status: 403 });
  const b: any = await req.json().catch(() => ({}));
  const userId = String(b.userId || "");
  try {
    await connectDB();
    if (b.action === "restore") {
      const r = await restoreAccount(userId, b, "AllChat admin");
      return NextResponse.json({ success: true, message: `${r.name} is back with the same user ID.${r.note ? ` ${r.note}` : ""}` });
    }
    if (b.action === "wipe") {
      const row = (await listDeleted()).find((d) => d.userId === userId && d.complete);
      if (!row) throw new DeletionError("User not found", 404);
      if (String(b.confirm || "") !== row.name) throw new DeletionError("Type the username exactly to remove its data.");
      startWipe(userId);
      return NextResponse.json({ success: true, message: `Removing all data of ${row.name}.` });
    }
    throw new DeletionError("Unknown action");
  } catch (e: any) {
    if (e instanceof DeletionError) return NextResponse.json({ success: false, message: e.message }, { status: e.status });
    if (e?.code === 11000) return NextResponse.json({ success: false, message: "Username already exists" }, { status: 400 });
    console.error("[Deleted users]", e);
    return NextResponse.json({ success: false, message: "Something went wrong. Try again." }, { status: 500 });
  }
}
