/**
 * Password storage. New passwords are saved as bcrypt hashes. Old accounts still have
 * plain-text passwords: they keep working and are converted to a hash at their next login.
 */
import bcrypt from "bcryptjs";
import crypto from "crypto";

const ROUNDS = 10;
const isHash = (s: unknown) => typeof s === "string" && /^\$2[aby]\$\d{2}\$/.test(s);

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(String(plain), ROUNDS);
}

/** Checks a login password. needsUpgrade = it matched an old plain-text password. */
export async function verifyPassword(stored: unknown, input: string): Promise<{ ok: boolean; needsUpgrade: boolean }> {
  if (!stored || typeof input !== "string") return { ok: false, needsUpgrade: false };
  if (isHash(stored)) return { ok: await bcrypt.compare(input, String(stored)), needsUpgrade: false };
  // Legacy plain text: constant-time compare
  const a = Buffer.from(String(stored));
  const b = Buffer.from(input);
  const ok = a.length === b.length && crypto.timingSafeEqual(a, b);
  return { ok, needsUpgrade: ok };
}

/** Basic rule for new passwords. Returns an error message, or "" when fine. */
export function passwordProblem(p: string): string {
  if (!p || p.length < 8) return "Password must be at least 8 characters";
  if (p.length > 128) return "Password is too long";
  return "";
}
