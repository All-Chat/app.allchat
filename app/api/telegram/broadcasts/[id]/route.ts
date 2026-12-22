/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from "mongoose";
import { handOver } from "@/lib/work/hand-over";
import { TelegramBroadcast, TelegramChat } from "@/models/Telegram";
import { tgRoute, requireBot, requireLimit, countUsage, TgError } from "@/lib/telegram";
import { parseBroadcastInput, broadcastView, parseWhen } from "@/lib/telegram-broadcast";
import { removeTgMedia, copyTgMedia } from "@/lib/telegram-media";

export const runtime = "nodejs";
export const maxDuration = 800;

type Ctx = { params: Promise<{ id: string }> };

async function load(ownerId: string, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new TgError("Broadcast not found", 404);
  const b: any = await TelegramBroadcast.findOne({ _id: id, userId: ownerId });
  if (!b) throw new TgError("Broadcast not found", 404);
  return b;
}

export const GET = tgRoute(
  async (actor, _req: Request, { params }: Ctx) => Response.json({ broadcast: broadcastView(await load(actor.ownerId, (await params).id)) }),
  { pages: ["/telegram/broadcasts"] }
);

/** Edit a draft or scheduled broadcast (text, file, buttons, schedule time). */
export const PATCH = tgRoute(
  async (actor, req: Request, { params }: Ctx) => {
    const b = await load(actor.ownerId, (await params).id);
    if (!["draft", "scheduled"].includes(b.status)) throw new TgError("Only drafts and scheduled broadcasts can be edited.");
    const body = await req.json().catch(() => ({}));
    const input = await parseBroadcastInput(body, b.media);
    if (!input.keepMedia) {
      if (b.media?.name) await removeTgMedia(b.media.name);
      b.media = input.media ? { ...input.media, fileId: "" } : { kind: "", name: "", fileName: "", size: 0, fileId: "" };
    }
    b.text = input.text;
    b.buttons = input.buttons;
    b.clicks = input.buttons.map(() => 0);
    if (b.status === "scheduled" && body.scheduledAt) b.scheduledAt = parseWhen(body.scheduledAt);
    await b.save();
    return Response.json({ success: true, broadcast: broadcastView(b) });
  },
  { pages: ["/telegram/broadcasts"] }
);

/**
 * { action: "run" }        send a draft / scheduled one now, or resume a stopped one
 * { action: "schedule", scheduledAt }  schedule a draft (or move the time)
 * { action: "unschedule" } back to draft
 * { action: "stop" }       stop while sending (Run again resumes)
 * { action: "duplicate" }  copy into a new draft
 * { action: "edit_sent", text, buttons }  change the text / buttons for everyone who already got it
 */
export const POST = tgRoute(
  async (actor, req: Request, { params }: Ctx) => {
    const b = await load(actor.ownerId, (await params).id);
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "");

    if (action === "stop") {
      if (b.status === "scheduled") {
        b.status = "draft";
        b.scheduledAt = null;
        await b.save();
        return Response.json({ success: true, broadcast: broadcastView(b) });
      }
      if (b.status !== "sending") throw new TgError("This broadcast isn't sending.");
      await TelegramBroadcast.updateOne({ _id: b._id }, { $set: { stopRequested: true } });
      return Response.json({ success: true, stopping: true });
    }

    if (action === "unschedule") {
      if (b.status !== "scheduled") throw new TgError("This broadcast isn't scheduled.");
      b.status = "draft";
      b.scheduledAt = null;
      await b.save();
      return Response.json({ success: true, broadcast: broadcastView(b) });
    }

    if (action === "schedule") {
      if (!["draft", "scheduled"].includes(b.status)) throw new TgError("Only drafts can be scheduled.");
      const wasDraft = b.status === "draft";
      if (wasDraft) await requireLimit(actor.ownerId, "telegramBroadcasts");
      b.scheduledAt = parseWhen(body.scheduledAt);
      b.status = "scheduled";
      await b.save();
      if (wasDraft) countUsage(actor.ownerId, "telegramBroadcasts");
      return Response.json({ success: true, broadcast: broadcastView(b) });
    }

    if (action === "run") {
      if (!["draft", "scheduled", "stopped"].includes(b.status)) throw new TgError("This broadcast can't be sent again. Use Duplicate to send it once more.");
      if (await TelegramBroadcast.exists({ userId: actor.ownerId, status: "sending", _id: { $ne: b._id } })) throw new TgError("Another broadcast is still sending. Wait for it to finish.", 409);
      const bot: any = await requireBot(actor.ownerId);
      if (!(await TelegramChat.exists({ userId: actor.ownerId, botId: bot.botId, type: "private", blocked: false }))) throw new TgError("Nobody has started your bot yet.");
      if (b.status === "draft") {
        await requireLimit(actor.ownerId, "telegramBroadcasts");
        countUsage(actor.ownerId, "telegramBroadcasts");
      }
      await TelegramBroadcast.updateOne({ _id: b._id, status: b.status }, { $set: { status: "scheduled", scheduledAt: new Date() } });
      await handOver("telegram", "broadcast", { id: String(b._id) }, `tg:${b._id}`);
      return Response.json({ success: true });
    }

    if (action === "edit_sent") {
      if (!["done", "stopped", "failed"].includes(b.status)) throw new TgError("Only sent broadcasts can be edited for everyone. Drafts are edited normally.");
      if (b.edit?.status === "editing") throw new TgError("It's already being updated. Wait a moment.", 409);
      if (!b.sent) throw new TgError("Nobody got this broadcast, so there is nothing to edit.");
      // The file can't be swapped on messages already sent; text and buttons can
      const input = await parseBroadcastInput({ text: body.text, buttons: body.buttons, media: b.media?.kind ? { kind: b.media.kind, name: b.media.name || "" } : null }, b.media);
      await handOver("telegram", "edit", { id: String(b._id), input: { text: input.text, buttons: input.buttons } });
      return Response.json({ success: true, editing: true });
    }

    if (action === "duplicate") {
      // Its own copy of the file when it's still stored; otherwise reuse Telegram's copy
      const fileName = b.media?.name ? await copyTgMedia(b.media.name) : "";
      const copy: any = await TelegramBroadcast.create({
        userId: b.userId,
        botId: b.botId,
        text: b.text,
        // The file of a finished broadcast was cleaned up; reuse Telegram's copy when we have it
        media: b.media?.kind && (fileName || b.media.fileId) ? { kind: b.media.kind, name: fileName, fileName: b.media.fileName, size: b.media.size, fileId: fileName ? "" : b.media.fileId || "" } : undefined,
        buttons: b.buttons,
        clicks: (b.buttons || []).map(() => 0),
        status: "draft",
        createdBy: actor.actorId,
        createdByName: actor.actorName,
      });
      return Response.json({ success: true, broadcast: broadcastView(copy) });
    }

    throw new TgError("Unknown action");
  },
  { pages: ["/telegram/broadcasts"] }
);

/** Delete a draft / scheduled / finished broadcast from the list (messages already sent stay in the inbox). */
export const DELETE = tgRoute(
  async (actor, _req: Request, { params }: Ctx) => {
    const b = await load(actor.ownerId, (await params).id);
    if (b.status === "sending") throw new TgError("Stop the broadcast first.");
    if (b.media?.name) await removeTgMedia(b.media.name);
    await b.deleteOne();
    return Response.json({ success: true });
  },
  { pages: ["/telegram/broadcasts"] }
);
