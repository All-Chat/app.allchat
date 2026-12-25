import crypto from "crypto";
import { cleanTarget } from "@/lib/link-tracking";

const ABC = "abcdefghijkmnpqrstuvwxyz23456789";
export const randomCode = (n = 6) => Array.from(crypto.randomBytes(n), (b) => ABC[b % ABC.length]).join("");
export const cleanCode = (raw: unknown) => String(raw ?? "").trim().toLowerCase().replace(/\s+/g, "-");
export const codeOk = (code: string) => /^[a-z0-9][a-z0-9-]{2,39}$/.test(code);

/** A full web address, also when https:// was left out. Never one of our own short links (that would go in circles). */
export function linkTarget(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  if (!s || s.length > 2000 || /\s/.test(s)) return null;
  const url = cleanTarget(/^[a-z][a-z\d+.-]*:/i.test(s) && !/^[\w.-]+\.[a-z]{2,}:\d+/i.test(s) ? s : `https://${s}`);
  if (!url) return null;
  const u = new URL(url);
  if (!u.hostname.includes(".") || u.username || /^\/l\/[^/]+\/?$/.test(u.pathname)) return null;
  return url;
}
export const indiaDay = (d = new Date()) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
