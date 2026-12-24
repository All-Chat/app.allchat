/**
 * The extra password for the admin panel (ADMIN_PANEL_PASSWORD in .env.local). It comes on top of the
 * admin login and two-factor authentication. Not set = the panel stays closed.
 * The page asks every time the panel is opened (components/admin/AdminGate.tsx). The right password gives the
 * browser a signed cookie for that admin, which every admin request needs; changing the password ends it.
 */
import { createHash, createHmac, timingSafeEqual } from "crypto";

export const UNLOCK_COOKIE = "allchat_admin_unlock";
export const UNLOCK_MS = 12 * 60 * 60 * 1000;
const MAX_WRONG = 5;
const WAIT_MS = 15 * 60 * 1000;

const password = () => (process.env.ADMIN_PANEL_PASSWORD || "").trim();
export const passwordIsSet = () => !!password();

const same = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

function sign(userId: string, until: number) {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("NEXTAUTH_SECRET is missing.");
  return createHmac("sha256", secret).update(`admin-unlock|${userId}|${until}|${password()}`).digest("hex");
}

export function unlockCookie(userId: string) {
  const until = Date.now() + UNLOCK_MS;
  return `${until}.${sign(userId, until)}`;
}

/** Time until this cookie ends, 0 = locked */
export function unlockedFor(cookie: string | undefined, userId: string): number {
  if (!passwordIsSet()) return 0;
  const [until, sig] = String(cookie || "").split(".");
  const left = Number(until) - Date.now();
  if (!sig || !(left > 0) || left > UNLOCK_MS || !same(sig, sign(userId, Number(until)))) return 0;
  return left;
}

const wrong = new Map<string, { count: number; until: number }>();

/** "ok", or why not. Five wrong tries = wait 15 minutes. */
export function checkPassword(userId: string, typed: string): "ok" | "wrong" | "wait" {
  const w = wrong.get(userId);
  if (w && w.until < Date.now()) wrong.delete(userId);
  else if (w && w.count >= MAX_WRONG) return "wait";
  if (same(typed, password())) {
    wrong.delete(userId);
    return "ok";
  }
  wrong.set(userId, { count: (wrong.get(userId)?.count || 0) + 1, until: Date.now() + WAIT_MS });
  return "wrong";
}
