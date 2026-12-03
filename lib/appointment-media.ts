/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Media for appointment reminder / birthday templates (header image, video, document).
 *
 * Files are kept on this server (storage/appointment-media) rather than only on Meta,
 * because Meta deletes uploaded media after ~30 days and reminders keep running for
 * months. Right before a send, the file is uploaded to WhatsApp for that number and the
 * returned media id is cached for a while.
 */
import path from "path";
import { promises as fs } from "fs";

export const MEDIA_DIR = path.join(process.cwd(), "storage", "appointment-media");

export const MEDIA_RULES: Record<string, { exts: string[]; maxMb: number }> = {
  IMAGE: { exts: ["jpg", "jpeg", "png"], maxMb: 5 },
  VIDEO: { exts: ["mp4", "3gp"], maxMb: 16 },
  DOCUMENT: { exts: ["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt"], maxMb: 100 },
};

const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  mp4: "video/mp4",
  "3gp": "video/3gpp",
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain",
};

export const extOf = (name: string) => (name.split(".").pop() || "").toLowerCase();
export const mimeOf = (name: string) => MIME[extOf(name)] || "application/octet-stream";

/** Stored names look like "<userId>-<timestamp>-<safe original name>". */
const SAFE_NAME = /^[a-f0-9]{24}-\d{10,}-[A-Za-z0-9._-]{1,120}$/;

export function isOwnedMedia(name: string, userId: string) {
  return SAFE_NAME.test(name) && name.startsWith(`${userId}-`);
}

export function mediaPath(name: string) {
  if (!SAFE_NAME.test(name)) throw new Error("Invalid media name");
  return path.join(MEDIA_DIR, name);
}

export async function saveMedia(userId: string, originalName: string, bytes: Buffer) {
  await fs.mkdir(MEDIA_DIR, { recursive: true });
  const ext = extOf(originalName);
  const base = originalName
    .replace(/\.[^.]+$/, "")
    .replace(/[^A-Za-z0-9_-]+/g, "_")
    .slice(0, 60) || "file";
  const name = `${userId}-${Date.now()}-${base}.${ext}`;
  await fs.writeFile(mediaPath(name), bytes);
  return name;
}

export async function readMedia(name: string) {
  return fs.readFile(mediaPath(name));
}

// phoneNumberId:file -> { id, at }
const metaIdCache = new Map<string, { id: string; at: number }>();
const CACHE_MS = 20 * 24 * 3600 * 1000; // Meta keeps media ~30 days

/** Uploads a stored file to WhatsApp for this number (cached) and returns the media id. */
export async function metaMediaIdFor(accessToken: string, phoneNumberId: string, name: string) {
  const key = `${phoneNumberId}:${name}`;
  const hit = metaIdCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.id;

  const bytes = await readMedia(name);
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", mimeOf(name));
  form.append("file", new Blob([new Uint8Array(bytes)], { type: mimeOf(name) }), name.split("-").slice(2).join("-"));
  const res = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/media`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
    body: form,
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data?.id) throw new Error(data?.error?.message || `Media upload failed (HTTP ${res.status})`);
  metaIdCache.set(key, { id: data.id, at: Date.now() });
  return data.id as string;
}
