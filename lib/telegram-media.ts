/**
 * Files attached to Telegram broadcasts (photos, videos, GIFs, PDFs and other documents).
 * Kept on this server only until they are sent: Telegram gets the bytes once, returns a
 * file_id, and every other recipient is sent that file_id.
 */
import path from "path";
import crypto from "crypto";
import { promises as fs } from "fs";

export const TG_MEDIA_DIR = path.join(process.cwd(), "storage", "telegram-media");

export type TgMediaKind = "photo" | "video" | "animation" | "document";

const MB = 1024 * 1024;
const RULES: { kind: TgMediaKind; exts: string[]; max: number }[] = [
  { kind: "photo", exts: ["jpg", "jpeg", "png", "webp"], max: 10 * MB },
  { kind: "animation", exts: ["gif"], max: 50 * MB },
  { kind: "video", exts: ["mp4", "mov", "m4v"], max: 50 * MB },
  { kind: "document", exts: ["pdf", "doc", "docx", "xls", "xlsx", "csv", "ppt", "pptx", "txt", "zip", "mp3", "m4a", "ogg"], max: 50 * MB },
];

export const TG_ACCEPT = RULES.flatMap((r) => r.exts.map((e) => `.${e}`)).join(",");

const NAME = /^[a-f0-9]{32}\.[a-z0-9]{2,5}$/;
export const isTgMediaName = (n: string) => NAME.test(n);
export const tgMediaPath = (n: string) => path.join(TG_MEDIA_DIR, n);

export function ruleFor(fileName: string) {
  const ext = (fileName.split(".").pop() || "").toLowerCase();
  return { ext, rule: RULES.find((r) => r.exts.includes(ext)) || null };
}

export async function saveTgMedia(originalName: string, bytes: Buffer) {
  const { ext, rule } = ruleFor(originalName);
  if (!rule) throw new Error("This file type can't be sent. Use a photo (JPG, PNG), video (MP4), GIF, PDF or Office file.");
  if (bytes.length > rule.max) throw new Error(`Too big: ${rule.kind === "photo" ? "photos" : "files"} can be up to ${Math.round(rule.max / MB)} MB on Telegram.`);
  await fs.mkdir(TG_MEDIA_DIR, { recursive: true });
  const name = `${crypto.randomBytes(16).toString("hex")}.${ext}`;
  await fs.writeFile(tgMediaPath(name), bytes);
  const clean = originalName.replace(/[\\/:*?"<>|\r\n]+/g, "_").slice(0, 120) || `file.${ext}`;
  return { name, kind: rule.kind, fileName: clean, size: bytes.length };
}

export async function readTgMedia(name: string) {
  if (!isTgMediaName(name)) throw new Error("File not found");
  return fs.readFile(tgMediaPath(name));
}

/** Copy a stored file (so a duplicated draft has its own copy). Returns the new name, or "" if the file is gone. */
export async function copyTgMedia(name: string) {
  if (!isTgMediaName(name)) return "";
  const next = `${crypto.randomBytes(16).toString("hex")}.${name.split(".").pop()}`;
  try {
    await fs.copyFile(tgMediaPath(name), tgMediaPath(next));
    return next;
  } catch {
    return "";
  }
}

export async function removeTgMedia(name: string) {
  if (isTgMediaName(name)) await fs.unlink(tgMediaPath(name)).catch(() => {});
}
