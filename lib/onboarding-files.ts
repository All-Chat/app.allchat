/** The papers sent with the onboarding form. Kept in storage/onboarding, never public: only the admin panel opens them. */
import crypto from "crypto";
import path from "path";
import { promises as fs } from "fs";
import { sniffImageType } from "@/lib/brand-assets";

export type SavedFile = { key: string; file: string; name: string; mime: string };
const DIR = path.join(process.cwd(), "storage", "onboarding");
/** Strangers can send files here, so never fill the server's disk */
const MIN_FREE = 5 * 1024 ** 3;

/** From the first bytes, not from the name. "" = not a PDF, JPG or PNG */
export function paperType(bytes: Buffer): string {
  if (bytes.subarray(0, 1024).includes("%PDF-")) return "application/pdf";
  const image = sniffImageType(bytes);
  return image === "png" ? "image/png" : image === "jpg" ? "image/jpeg" : "";
}

export const removeFiles = (files: SavedFile[]) => Promise.all(files.map((f) => fs.rm(path.join(DIR, path.basename(f.file)), { force: true })));
export const readPaper = (f: SavedFile) => fs.readFile(path.join(DIR, path.basename(f.file)));

/** All or nothing */
export async function saveFiles(files: { key: string; name: string; mime: string; bytes: Buffer }[]): Promise<SavedFile[]> {
  if (!files.length) return [];
  await fs.mkdir(DIR, { recursive: true });
  const disk = await fs.statfs(DIR);
  if (disk.bavail * disk.bsize < MIN_FREE) throw new Error("the disk is nearly full");
  const saved = files.map((f) => ({ key: f.key, name: f.name.slice(-150), mime: f.mime, file: crypto.randomBytes(16).toString("hex") }));
  try {
    for (const [i, f] of saved.entries()) await fs.writeFile(path.join(DIR, f.file), files[i].bytes);
  } catch (e) {
    await removeFiles(saved).catch(() => {});
    throw e;
  }
  return saved;
}
