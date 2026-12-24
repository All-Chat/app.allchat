/**
 * A pass for paying from the login page. When a plan has ended nobody can log in, so after the right password the
 * browser gets this pass: it is good for one hour and only for looking at the plans and paying.
 */
import { createHmac, timingSafeEqual } from "crypto";

const sign = (text: string) => createHmac("sha256", `renew:${process.env.NEXTAUTH_SECRET || ""}`).update(text).digest("hex");

export function makeRenewToken(userId: string, now = Date.now()): string {
  const text = `${userId}.${now + 3600_000}`;
  return `${text}.${sign(text)}`;
}

/** The user id, or "" when the pass is wrong or too old. */
export function readRenewToken(token: string, now = Date.now()): string {
  const [id, until, mark] = String(token || "").split(".");
  if (!process.env.NEXTAUTH_SECRET || !/^[a-f\d]{24}$/i.test(id || "") || !/^\d+$/.test(until || "") || !/^[a-f\d]{64}$/.test(mark || "")) return "";
  if (!timingSafeEqual(Buffer.from(mark, "hex"), Buffer.from(sign(`${id}.${until}`), "hex"))) return "";
  return Number(until) > now ? id : "";
}
