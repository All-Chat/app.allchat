/**
 * Uploaded white label logos and icons.
 * Kept in storage/brand-assets (not public/, which `next start` only serves
 * for files that existed at build time) and served by /api/brand-asset/[name].
 */
import path from "path";
import crypto from "crypto";
import { promises as fs } from "fs";

export const BRAND_ASSET_DIR = path.join(process.cwd(), "storage", "brand-assets");
export const BRAND_ASSET_MAX_BYTES = 2 * 1024 * 1024;

export const BRAND_ASSET_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
  ico: "image/x-icon",
};

/** Stored names are random, so they can't be guessed or used to reach other folders. */
export const BRAND_ASSET_NAME = /^[a-f0-9]{24}\.(png|jpg|webp|svg|ico)$/;

/** Works out the real file type from the first bytes, not from the name the browser sent. */
export function sniffImageType(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf.toString("ascii", 1, 4) === "PNG") return "png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
  if (buf[0] === 0 && buf[1] === 0 && buf[2] === 1 && buf[3] === 0) return "ico";
  const head = buf.toString("utf8", 0, Math.min(buf.length, 1024)).trimStart().toLowerCase();
  if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"))) return "svg";
  return null;
}

export async function saveBrandAsset(buf: Buffer): Promise<{ url?: string; error?: string }> {
  if (buf.length > BRAND_ASSET_MAX_BYTES) return { error: "Image is larger than 2 MB" };
  const ext = sniffImageType(buf);
  if (!ext) return { error: "Use a PNG, JPG, WEBP, SVG or ICO image" };
  const name = `${crypto.randomBytes(12).toString("hex")}.${ext}`;
  await fs.mkdir(BRAND_ASSET_DIR, { recursive: true });
  await fs.writeFile(path.join(BRAND_ASSET_DIR, name), buf);
  return { url: `/api/brand-asset/${name}` };
}
