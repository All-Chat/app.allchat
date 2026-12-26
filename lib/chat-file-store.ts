/**
 * Our own copy of the files in Live Chat. WhatsApp deletes a received file after about 7 days and a sent one after
 * about 30, so without a copy the download fails later. Kept in storage/chat-files for 180 days.
 */
import path from "path";
import { promises as fs } from "fs";

const DIR = path.join(process.cwd(), "storage", "chat-files");
const DAY = 24 * 3600_000;
const KEEP = 180 * DAY;
/** Never fill the server's disk: below this no more copies are made, and files still come from WhatsApp */
const MIN_FREE = 5 * 1024 ** 3;
const MOST = 100 * 1024 ** 2;
const GRAPH = "https://graph.facebook.com/v21.0";

export type ChatFile = { bytes: Buffer; mime: string };
export const isMediaId = (id: unknown) => /^\d{5,30}$/.test(String(id || ""));

let cleaned = 0;
/** Once a day, and never in the way of anyone */
async function clean() {
  if (Date.now() - cleaned < DAY) return;
  cleaned = Date.now();
  for (const f of await fs.readdir(DIR)) {
    const s = await fs.stat(path.join(DIR, f)).catch(() => null);
    if (s && Date.now() - s.mtimeMs > KEEP) await fs.unlink(path.join(DIR, f)).catch(() => {});
  }
}

export async function keptFile(id: string): Promise<ChatFile | null> {
  if (!isMediaId(id)) return null;
  try {
    const [bytes, mime] = await Promise.all([fs.readFile(path.join(DIR, id)), fs.readFile(path.join(DIR, `${id}.type`), "utf8")]);
    return bytes.length ? { bytes, mime } : null;
  } catch {
    return null;
  }
}

/** Saves a copy. A problem here never stops the message: it is only written to the log. */
export async function keepFile(id: unknown, bytes: Uint8Array, mime: string): Promise<void> {
  const name = String(id || "");
  if (!isMediaId(name) || !bytes.length || bytes.length > MOST) return;
  try {
    await fs.mkdir(DIR, { recursive: true });
    const disk = await fs.statfs(DIR);
    if (disk.bavail * disk.bsize < MIN_FREE) return console.warn("[chat-files] the disk is nearly full, no copy was kept");
    // Written under another name first, so a half file is never read
    const part = path.join(DIR, `${name}.${process.pid}.${Date.now()}.part`);
    await fs.writeFile(part, bytes);
    await fs.writeFile(path.join(DIR, `${name}.type`), mime || "application/octet-stream");
    await fs.rename(part, path.join(DIR, name));
    clean().catch(() => {});
  } catch (e) {
    console.error("[chat-files] copy:", (e as Error).message);
  }
}

/** Asks WhatsApp for the file, with each key until one is allowed to read it. "gone" = nobody can get it any more. */
export async function fetchFile(id: string, tokens: string[]): Promise<ChatFile | "gone" | "busy"> {
  let busy = false;
  for (const token of [...new Set(tokens.filter(Boolean))]) {
    const headers = { Authorization: `Bearer ${token}` };
    try {
      const info = await fetch(`${GRAPH}/${id}`, { headers, cache: "no-store", signal: AbortSignal.timeout(20_000) });
      if (!info.ok) {
        if (info.status === 429 || info.status >= 500) busy = true;
        continue;
      }
      const d = (await info.json()) as { url?: string; mime_type?: string };
      if (!d.url) continue;
      const file = await fetch(d.url, { headers, cache: "no-store", signal: AbortSignal.timeout(90_000) });
      if (!file.ok) {
        if (file.status === 429 || file.status >= 500) busy = true;
        continue;
      }
      return { bytes: Buffer.from(await file.arrayBuffer()), mime: d.mime_type || file.headers.get("content-type") || "application/octet-stream" };
    } catch {
      busy = true; // no answer
    }
  }
  return busy ? "busy" : "gone";
}

let running = 0;
const waiting: (() => void)[] = [];
/** A customer sent a file: copy it in the background, a few at a time. */
export function keepSoon(id: unknown, token: string): void {
  const name = String(id || "");
  if (!isMediaId(name) || !token || waiting.length > 500) return;
  const next = () => {
    running--;
    waiting.shift()?.();
  };
  const run = async () => {
    running++;
    try {
      if (await keptFile(name)) return;
      const f = await fetchFile(name, [token]);
      if (typeof f !== "string") await keepFile(name, f.bytes, f.mime);
    } finally {
      next();
    }
  };
  if (running < 3) void run();
  else waiting.push(() => void run());
}
