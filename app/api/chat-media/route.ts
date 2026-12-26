/* eslint-disable @typescript-eslint/no-explicit-any */
/** One file of a chat: ?id=<WhatsApp media id>, &download=1 to save it, &name=<file name> */
import path from "path";
import { promises as fs } from "fs";
import { fetchFile, isMediaId, keepFile, keptFile } from "@/lib/chat-file-store";
import { digits, getChatScope } from "@/lib/chat-scope";
import { fileResponse } from "@/lib/file-response";
import Message from "@/models/Message";

export const runtime = "nodejs";
export const maxDuration = 120;

const say = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
const LOCAL: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", mp4: "video/mp4", mp3: "audio/mpeg", ogg: "audio/ogg" };

export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams, id = String(q.get("id") || ""), download = q.get("download") === "1", range = req.headers.get("range");
    const scope = await getChatScope();
    if (!scope) return say("Please log in again.", 401);

    // Files of workflows and templates that were uploaded to this website
    if (/^\/(public\/)?uploads\//.test(id)) {
      const root = path.join(process.cwd(), "public", "uploads"), file = path.resolve(root, id.replace(/^\/(public\/)?uploads\//, ""));
      if (!file.startsWith(root + path.sep)) return say("File not found.", 404);
      const bytes = await fs.readFile(file).catch(() => null);
      return bytes ? fileResponse(bytes, LOCAL[path.extname(file).slice(1).toLowerCase()] || "application/octet-stream", q.get("name") || path.basename(file), download, range) : say("This file is no longer on the server.", 404);
    }
    if (!isMediaId(id)) return say("File not found.", 404);

    const mine = { $or: [{ userId: { $in: scope.userIds } }, { whatsappPhoneNumberId: { $in: scope.numbers.map((n) => n.phoneNumberId) } }] };
    const found: any[] = await Message.find({ mediaUrl: id, ...mine }).select("phone whatsappPhoneNumberId text messageType").limit(200).lean();
    // One file can be in many chats (a campaign); one that this person may see is enough
    const m = found.find((x) => !scope.only || scope.only.has(digits(x.phone)));
    if (found.length && !m) return say("This chat belongs to another person of your team.", 403);

    let file = m ? await keptFile(id) : null;
    if (!file) {
      // A file can only be read with the key of the number it was sent to or from, so that one goes first
      const own = scope.numbers.filter((n) => n.phoneNumberId === m?.whatsappPhoneNumberId).map((n) => n.token);
      const got = await fetchFile(id, [...own, ...scope.numbers.map((n) => n.token), ...(m ? [process.env.META_ACCESS_TOKEN || ""] : [])]);
      if (got === "busy") return say("WhatsApp did not answer. Please try again in a minute.", 503);
      if (got === "gone") return say("WhatsApp has deleted this file, because it is too old. Please ask for it to be sent again.", 410);
      file = got;
      if (m) await keepFile(id, got.bytes, got.mime);
    }
    const first = m?.messageType === "document" ? String(m.text || "").split("\n")[0].replace(/^\[.*\]$/, "") : "";
    return fileResponse(file.bytes, file.mime, q.get("name") || first || `${m?.messageType || "file"}-${id.slice(-6)}`, download, range);
  } catch (error) {
    console.error("[chat-media]", error);
    return say("The file could not be opened. Please try again.", 500);
  }
}
