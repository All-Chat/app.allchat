/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Optional password for a reseller's admin panel and a main account's (white label client's) Users page. The AllChat
 * admin sets or removes it in Admin Panel → Manage → Credentials; the owner can only change it, inside that panel.
 * It is separate from the login password. Not set = nothing is asked.
 */
import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "crypto";
import mongoose from "mongoose";
import User from "@/models/User";
import { hashPassword, verifyPassword } from "@/lib/passwords";

const COOKIE = "allchat_panel_unlock";
export const PANEL_MS = 12 * 60 * 60 * 1000;
const MAX_WRONG = 5;
const WAIT_MS = 15 * 60 * 1000;

/** The saved hash. The field is left out of normal reads (models/User.ts), so it is read on purpose here. */
export async function panelHash(userId: string): Promise<string> {
  const u: any = await User.collection.findOne({ _id: new mongoose.Types.ObjectId(userId) }, { projection: { panelPassword: 1, isReseller: 1, isTenant: 1 } });
  return u && (u.isReseller || u.isTenant) ? u.panelPassword || "" : "";
}

function sign(userId: string, until: number, hash: string) {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("NEXTAUTH_SECRET is missing.");
  // With the hash inside, a new password ends every earlier unlock
  return createHmac("sha256", secret).update(`panel-unlock|${userId}|${until}|${hash}`).digest();
}

/** True when this account has a panel password that was not typed in this browser. */
export async function panelLocked(userId: string): Promise<boolean> {
  const hash = await panelHash(userId);
  if (!hash) return false;
  const [until, sig] = String((await cookies()).get(COOKIE)?.value || "").split(".");
  const left = Number(until) - Date.now();
  if (!sig || !(left > 0) || left > PANEL_MS) return true;
  const want = sign(userId, Number(until), hash);
  const got = Buffer.from(sig, "hex");
  return got.length !== want.length || !timingSafeEqual(got, want);
}

export async function unlockPanel(userId: string, hash: string) {
  const until = Date.now() + PANEL_MS;
  (await cookies()).set(COOKIE, `${until}.${sign(userId, until, hash).toString("hex")}`, { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/" });
}

const wrong = new Map<string, { count: number; until: number }>();

/** Five wrong tries = wait 15 minutes. */
export async function checkPanelPassword(userId: string, hash: string, typed: string): Promise<"ok" | "wrong" | "wait"> {
  const w = wrong.get(userId);
  if (w && w.until < Date.now()) wrong.delete(userId);
  else if (w && w.count >= MAX_WRONG) return "wait";
  if ((await verifyPassword(hash, typed)).ok) {
    wrong.delete(userId);
    return "ok";
  }
  wrong.set(userId, { count: (wrong.get(userId)?.count || 0) + 1, until: Date.now() + WAIT_MS });
  return "wrong";
}

/** Sets a new panel password, or removes it with "". Returns the new hash. */
export async function setPanelPassword(userId: string, password: string): Promise<string> {
  const hash = password ? await hashPassword(password) : "";
  await User.collection.updateOne({ _id: new mongoose.Types.ObjectId(userId) }, { $set: { panelPassword: hash || null } });
  wrong.delete(userId);
  return hash;
}
