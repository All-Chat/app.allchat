/**
 * Files uploaded in the Social publisher and Ads creator.
 * Kept on this server and served at /api/meta/media/<name> so Meta can download them.
 * Names carry 16 random bytes so they can't be guessed.
 */
import path from "path";
import crypto from "crypto";
import { promises as fs } from "fs";
import { appBaseUrl } from "@/lib/meta-social";

export const SOCIAL_MEDIA_DIR = path.join(process.cwd(), "storage", "social-media");

export const SOCIAL_RULES = {
  image: { exts: ["jpg", "jpeg", "png", "webp"], maxMb: 8 },
  video: { exts: ["mp4", "mov"], maxMb: 300 },
};

const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  mp4: "video/mp4",
  mov: "video/quicktime",
};

const NAME = /^[a-f0-9]{32}\.(jpg|jpeg|png|webp|mp4|mov)$/;

export const extOf = (n: string) => (n.split(".").pop() || "").toLowerCase();
export const mimeOf = (n: string) => MIME[extOf(n)] || "application/octet-stream";
export const isSocialName = (n: string) => NAME.test(n);

export function kindOf(name: string): "image" | "video" | null {
  const e = extOf(name);
  if (SOCIAL_RULES.image.exts.includes(e)) return "image";
  if (SOCIAL_RULES.video.exts.includes(e)) return "video";
  return null;
}

export async function saveSocialMedia(originalName: string, bytes: Buffer) {
  const kind = kindOf(originalName);
  if (!kind) throw new Error("Use a JPG, PNG or WEBP photo, or an MP4 or MOV video.");
  const max = SOCIAL_RULES[kind].maxMb;
  if (bytes.length > max * 1024 * 1024) throw new Error(`${kind === "image" ? "Photos" : "Videos"} can be at most ${max} MB.`);
  await fs.mkdir(SOCIAL_MEDIA_DIR, { recursive: true });
  const name = `${crypto.randomBytes(16).toString("hex")}.${extOf(originalName)}`;
  await fs.writeFile(path.join(SOCIAL_MEDIA_DIR, name), bytes);
  return { name, kind, url: `${appBaseUrl()}/api/meta/media/${name}`, size: bytes.length };
}

export function socialMediaPath(name: string) {
  if (!isSocialName(name)) throw new Error("Invalid name");
  return path.join(SOCIAL_MEDIA_DIR, name);
}
