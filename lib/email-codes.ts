/* eslint-disable @typescript-eslint/no-explicit-any */
/** 6-digit codes by email: to confirm an email address, and to set a new password. */
import { createHmac, randomInt, timingSafeEqual } from "crypto";
import EmailCode from "@/models/EmailCode";
import { sendMail } from "@/lib/mailer";
import { findBrandOwnerForUser, toPublicBrand } from "@/lib/whitelabel";

const WORKS_MS = 10 * 60_000;
const TRIES = 5;
export type Purpose = "password" | "email";
const hashOf = (userId: string, purpose: Purpose, email: string, code: string) => createHmac("sha256", `code:${process.env.NEXTAUTH_SECRET || ""}`).update(`${userId}|${purpose}|${email}|${code}`).digest("hex");

/** Sends a new code. Returns "" or why not. At most one a minute and five an hour, and thirty an hour from one place. */
export async function sendCode(user: { _id: unknown; name: string }, email: string, purpose: Purpose, ip: string): Promise<string> {
  const userId = String(user._id);
  const recent: any[] = await EmailCode.find({ userId }).sort({ createdAt: -1 }).select("createdAt").lean();
  if (recent[0] && Date.now() - new Date(recent[0].createdAt).getTime() < 60_000) return "A code was sent a moment ago. Please wait one minute.";
  if (recent.length >= 5 || (ip && (await EmailCode.countDocuments({ ip })) >= 30)) return "Too many codes were sent. Please try again in an hour.";
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  // Only the newest code works
  await EmailCode.updateMany({ userId, purpose, used: false }, { $set: { used: true } });
  await EmailCode.create({ userId, purpose, email, ip, hash: hashOf(userId, purpose, email, code) });
  const brand = toPublicBrand((await findBrandOwnerForUser(userId).catch(() => null))?.whiteLabel).name || "AllChat";
  await sendMail(
    email,
    `${code} is your ${brand} code`,
    [`Hello,`, "", purpose === "password" ? `Somebody wants to set a new password for your ${brand} account "${user.name}".` : `Confirm this email address for your ${brand} account "${user.name}".`, "", `Your code: ${code}`, "", "It works for 10 minutes. Never give it to anyone, we will never ask you for it.", purpose === "password" ? "If this was not you, do nothing. Your password stays the same." : "If this was not you, do nothing."].join("\n"),
    brand,
  );
  return "";
}

/** The email address the code was sent to, or null. A code works once, and dies after five wrong tries. */
export async function checkCode(userId: string, purpose: Purpose, typed: string): Promise<string | null> {
  const code = String(typed || "").replace(/\D/g, "");
  if (code.length !== 6) return null;
  // The try is counted before looking, so many tries at the same moment don't help
  const c: any = await EmailCode.findOneAndUpdate({ userId, purpose, used: false, tries: { $lt: TRIES }, createdAt: { $gt: new Date(Date.now() - WORKS_MS) } }, { $inc: { tries: 1 } }, { sort: { createdAt: -1 }, returnDocument: "after" }).lean();
  if (!c || !timingSafeEqual(Buffer.from(c.hash, "hex"), Buffer.from(hashOf(userId, purpose, c.email, code), "hex"))) return null;
  return (await EmailCode.updateOne({ _id: c._id, used: false }, { $set: { used: true } })).modifiedCount ? c.email : null;
}
