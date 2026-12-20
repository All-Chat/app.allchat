/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Slows down password guessing.
 *   Per username: 5 wrong tries are allowed. The 5th locks it for 15 seconds; every
 *   further wrong try locks it again for double the time (30s, 60s, 2m, 4m … up to 1 hour).
 *   During a lock even the correct password is refused.
 *   Per IP address: the same, starting after 20 wrong tries (against many usernames).
 * A correct login clears the username's count; a day without failures starts fresh.
 * Stored in MongoDB so it works across all app processes; records expire on their own.
 */
import mongoose from "mongoose";

export const MAX_ATTEMPTS = 5;
const IP_MAX_ATTEMPTS = 20;
const FIRST_LOCK_SECONDS = 15;
const MAX_LOCK_SECONDS = 60 * 60;
const RESET_AFTER_MS = 24 * 60 * 60 * 1000;

const Schema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    fails: { type: Number, default: 0 },
    lockCount: { type: Number, default: 0 },
    lastFailAt: { type: Date, default: Date.now },
    lockedUntil: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false }
);
Schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
const LoginThrottle: any = mongoose.models.LoginThrottle || mongoose.model("LoginThrottle", Schema);

const keysFor = (name: string, ip: string) => ({
  user: `u:${String(name || "").trim().toLowerCase()}`,
  ip: ip ? `ip:${ip}` : "",
});

/** 15s, 30s, 60s … doubling, capped at 1 hour. */
export function lockSecondsFor(lockCount: number): number {
  return Math.min(MAX_LOCK_SECONDS, FIRST_LOCK_SECONDS * 2 ** Math.max(0, lockCount - 1));
}

/** First IP in x-forwarded-for (set by nginx), else x-real-ip. */
export function clientIp(headers: any): string {
  const get = (k: string) => (typeof headers?.get === "function" ? headers.get(k) : headers?.[k]) || "";
  const raw = String(get("x-forwarded-for") || get("x-real-ip") || "");
  return raw.split(",")[0].trim().slice(0, 64);
}

/** Seconds left if this username or IP is locked, else 0. */
export async function lockedSeconds(name: string, ip: string): Promise<number> {
  const k = keysFor(name, ip);
  const rows: any[] = await LoginThrottle.find({ key: { $in: [k.user, k.ip].filter(Boolean) }, lockedUntil: { $gt: new Date() } }).lean();
  if (!rows.length) return 0;
  const until = Math.max(...rows.map((r) => new Date(r.lockedUntil).getTime()));
  return Math.max(1, Math.ceil((until - Date.now()) / 1000));
}

type Bump = { left: number; lockSeconds: number };

/** Adds one failure for a key. left = tries before a lock; lockSeconds > 0 when this try locked it. */
async function bump(key: string, max: number): Promise<Bump> {
  if (!key) return { left: max, lockSeconds: 0 };
  const now = new Date();
  const row: any = await LoginThrottle.findOne({ key }).lean();
  const fresh = !row || now.getTime() - new Date(row.lastFailAt).getTime() > RESET_AFTER_MS;
  const fails = (fresh ? 0 : row.fails || 0) + 1;
  let lockCount = fresh ? 0 : row.lockCount || 0;
  let lockSeconds = 0;
  if (fails >= max) {
    lockCount += 1;
    lockSeconds = lockSecondsFor(lockCount);
  }
  await LoginThrottle.updateOne(
    { key },
    {
      $set: {
        fails,
        lockCount,
        lastFailAt: now,
        lockedUntil: lockSeconds ? new Date(now.getTime() + lockSeconds * 1000) : null,
        expiresAt: new Date(now.getTime() + RESET_AFTER_MS),
      },
    },
    { upsert: true }
  );
  return { left: Math.max(0, max - fails), lockSeconds };
}

/** Records a failed login. left = tries left for this username; lockSeconds > 0 when now locked. */
export async function recordFailure(name: string, ip: string): Promise<Bump> {
  const k = keysFor(name, ip);
  try {
    const [u, i] = await Promise.all([bump(k.user, MAX_ATTEMPTS), bump(k.ip, IP_MAX_ATTEMPTS)]);
    return { left: u.left, lockSeconds: Math.max(u.lockSeconds, i.lockSeconds) };
  } catch {
    return { left: MAX_ATTEMPTS, lockSeconds: 0 };
  }
}

export async function clearFailures(name: string) {
  await LoginThrottle.deleteOne({ key: keysFor(name, "").user }).catch(() => {});
}
