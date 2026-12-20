/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Two-factor authentication for the signed-in account.
 *   GET                                  -> { enabled, recoveryLeft }
 *   POST { action: "start" }             -> new secret: QR code + text key (not active yet)
 *   POST { action: "confirm", code }     -> turns 2FA on; returns 8 recovery codes (shown once)
 *   POST { action: "disable", code, password } -> turns 2FA off (needs a code and the password)
 *   POST { action: "recovery", code }    -> new recovery codes (needs a current code)
 */
import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import { decryptSecret, encryptSecret, generateSecret, hashRecovery, newRecoveryCodes, otpauthUrl, verifyTotp } from "@/lib/totp";
import { verifyPassword } from "@/lib/passwords";
import { logActivity } from "@/lib/activity";

async function me() {
  const session: any = await getServerSession(authOptions);
  const u = session?.user;
  // Only the account that really logged in can change its own 2FA
  if (!u?.id || (u.originalId && String(u.originalId) !== String(u.id))) return null;
  await connectDB();
  return User.findById(u.id);
}

const bad = (message: string, status = 400) => NextResponse.json({ success: false, message }, { status });

/** A current authenticator code, or one unused recovery code (which is then used up). */
async function codeOk(user: any, code: string): Promise<boolean> {
  if (!user.twoFactor?.secret) return false;
  if (verifyTotp(decryptSecret(user.twoFactor.secret), code)) return true;
  const h = hashRecovery(code);
  const list: string[] = user.twoFactor.recoveryCodes || [];
  if (list.includes(h)) {
    user.twoFactor.recoveryCodes = list.filter((x) => x !== h);
    await user.save();
    return true;
  }
  return false;
}

export async function GET() {
  const user: any = await me();
  if (!user) return bad("Unauthorized", 401);
  return NextResponse.json({ success: true, enabled: !!user.twoFactor?.enabled, recoveryLeft: (user.twoFactor?.recoveryCodes || []).length });
}

export async function POST(req: Request) {
  try {
    const user: any = await me();
    if (!user) return bad("Unauthorized", 401);
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "");
    const code = String(body.code || "").trim();
    const brand = "AllChat";

    if (action === "start") {
      if (user.twoFactor?.enabled) return bad("Two-factor authentication is already on.");
      const secret = generateSecret();
      user.set("twoFactor.pendingSecret", encryptSecret(secret));
      await user.save();
      const url = otpauthUrl(secret, user.name, brand);
      const qr = await QRCode.toDataURL(url, { margin: 1, width: 220 });
      return NextResponse.json({ success: true, qr, secret: secret.replace(/(.{4})/g, "$1 ").trim() });
    }

    if (action === "confirm") {
      const pending = user.twoFactor?.pendingSecret;
      if (!pending) return bad("Start the setup again.");
      const secret = decryptSecret(pending);
      if (!verifyTotp(secret, code)) return bad("That code didn't match. Check your phone's time is automatic and try the newest code.");
      const codes = newRecoveryCodes();
      user.set("twoFactor", { enabled: true, secret: pending, pendingSecret: null, recoveryCodes: codes.map(hashRecovery), enabledAt: new Date() });
      await user.save();
      logActivity({ userId: String(user._id), type: "security", status: "success", message: "Turned on two-factor authentication" });
      return NextResponse.json({ success: true, recoveryCodes: codes });
    }

    if (action === "disable") {
      if (!user.twoFactor?.enabled) return bad("Two-factor authentication is already off.");
      const pw = await verifyPassword(user.password, String(body.password || ""));
      if (!pw.ok) return bad("Wrong password.");
      if (!(await codeOk(user, code))) return bad("Wrong code.");
      user.set("twoFactor", { enabled: false, secret: null, pendingSecret: null, recoveryCodes: [], enabledAt: null });
      await user.save();
      logActivity({ userId: String(user._id), type: "security", status: "info", message: "Turned off two-factor authentication" });
      return NextResponse.json({ success: true });
    }

    if (action === "recovery") {
      if (!user.twoFactor?.enabled) return bad("Turn on two-factor authentication first.");
      if (!verifyTotp(decryptSecret(user.twoFactor.secret), code)) return bad("Wrong code.");
      const codes = newRecoveryCodes();
      user.set("twoFactor.recoveryCodes", codes.map(hashRecovery));
      await user.save();
      logActivity({ userId: String(user._id), type: "security", status: "info", message: "Made new 2FA recovery codes" });
      return NextResponse.json({ success: true, recoveryCodes: codes });
    }

    return bad("Unknown action");
  } catch (e: any) {
    console.error("[2fa]", e);
    return bad("Something went wrong", 500);
  }
}
