/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Logging someone out from the admin panel. Logins are signed cookies, so the server can't delete them: instead the
 * account keeps the time of the forced logout, and every login from before that time is refused (lib/auth.ts).
 */
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";

const CHECK_MS = 10_000;
type Entry = { ended: number; readAt: number };
// One list for all parts of the app in this process, so a forced logout works at once
const g = globalThis as { __sessionEnds?: Map<string, Entry> };
const known = (g.__sessionEnds ||= new Map());

/** Time of the last forced logout, 0 = never. Read straight from the collection, at most every 10 seconds per user. */
async function endedAt(userId: string): Promise<number> {
  const k = known.get(userId);
  if (k && Date.now() - k.readAt < CHECK_MS) return k.ended;
  await connectDB();
  const u: any = await User.collection.findOne({ _id: new mongoose.Types.ObjectId(userId) }, { projection: { sessionsEndedAt: 1 } });
  const ended = u?.sessionsEndedAt ? new Date(u.sessionsEndedAt).getTime() : 0;
  if (known.size > 5000) known.clear();
  known.set(userId, { ended, readAt: Date.now() });
  return ended;
}

/** True when this login was ended by the admin. A database problem never logs people out. */
export async function loginEnded(userId: string, loginAt: unknown): Promise<boolean> {
  if (!mongoose.isValidObjectId(userId)) return false;
  try {
    const ended = await endedAt(userId);
    return ended > 0 && (Number(loginAt) || 0) <= ended;
  } catch (e) {
    console.warn("[session] could not check for a forced logout:", (e as Error)?.message);
    return false;
  }
}

/** Ends every login of this user, on all devices. */
export async function endLogins(userId: string): Promise<Date | null> {
  const now = new Date();
  const r = await User.collection.updateOne({ _id: new mongoose.Types.ObjectId(userId) }, { $set: { sessionsEndedAt: now } });
  if (!r.matchedCount) return null;
  known.set(userId, { ended: now.getTime(), readAt: Date.now() });
  return now;
}

export async function lastForcedLogout(userId: string): Promise<Date | null> {
  const u: any = await User.collection.findOne({ _id: new mongoose.Types.ObjectId(userId) }, { projection: { sessionsEndedAt: 1 } });
  return u?.sessionsEndedAt || null;
}
