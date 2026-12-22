/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from "mongoose";
import { TelegramMessage } from "@/models/Telegram";
import { tgRoute, requireBot, tg, botToken, TgError } from "@/lib/telegram";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Photo / file / voice note a customer sent, streamed through AllChat
 * (the bot token stays on the server). Telegram lets bots download files up to 20 MB.
 */
export const GET = tgRoute(
  async (actor, _req: Request, { params }: Ctx) => {
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) throw new TgError("File not found", 404);
    const msg: any = await TelegramMessage.findOne({ _id: id, userId: actor.ownerId }).lean();
    if (!msg?.fileId) throw new TgError("File not found", 404);
    const bot = await requireBot(actor.ownerId);
    const token = botToken(bot);
    let file: any;
    try {
      file = await tg(token, "getFile", { file_id: msg.fileId });
    } catch (e: any) {
      throw new TgError(/too big/i.test(e.message) ? "This file is bigger than 20 MB, so Telegram doesn't let bots download it." : e.message, 400);
    }
    const res = await fetch(`https://api.telegram.org/file/bot${token}/${file.file_path}`, { cache: "no-store" });
    if (!res.ok || !res.body) throw new TgError("Couldn't download the file from Telegram.", 502);
    const name = (msg.fileName || file.file_path.split("/").pop() || "file").replace(/["\r\n]/g, "");
    return new Response(res.body, {
      headers: {
        "Content-Type": msg.mimeType || res.headers.get("content-type") || "application/octet-stream",
        "Content-Disposition": `inline; filename="${name}"`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  },
  { pages: ["/telegram"] }
);
