/**
 * The admin panel's own password.
 * POST { password }      unlock this browser; "left" = milliseconds until it locks again
 */
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { adminDenied, adminIdentity } from "@/lib/platform-admin-server";
import { checkPassword, passwordIsSet, unlockCookie, UNLOCK_COOKIE, UNLOCK_MS } from "@/lib/admin-password";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const options = { httpOnly: true, sameSite: "strict" as const, secure: process.env.NODE_ENV === "production", path: "/" };

export async function POST(req: Request) {
  const me = await adminIdentity();
  if (me.access !== "ok") return NextResponse.json(adminDenied(me.access), { status: 403 });
  if (!passwordIsSet()) return NextResponse.json({ success: false, message: "No admin password is set on this server. Add ADMIN_PANEL_PASSWORD to its .env.local and restart AllChat." }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  const answer = checkPassword(me.id, String(body?.password || ""));
  if (answer === "wait") return NextResponse.json({ success: false, message: "Too many wrong tries. Wait 15 minutes and try again." }, { status: 429 });
  if (answer === "wrong") return NextResponse.json({ success: false, message: "Wrong password." }, { status: 401 });
  // No maxAge: closing the browser locks the panel too
  (await cookies()).set(UNLOCK_COOKIE, unlockCookie(me.id), options);
  return NextResponse.json({ success: true, left: UNLOCK_MS });
}
