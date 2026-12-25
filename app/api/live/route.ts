/* eslint-disable @typescript-eslint/no-explicit-any */
import ChatPresence from "@/models/ChatPresence";
import ChatTransfer from "@/models/ChatTransfer";
import ChatSetting from "@/models/ChatSetting";
import Contact from "@/models/Contact";
import Message from "@/models/Message";
import User from "@/models/User";
import WaCall from "@/models/WaCall";
import { fail, getChatScope, phoneForms } from "@/lib/chat-scope";
import { checkLimit } from "@/lib/limits";
import { ownNumbers } from "@/lib/number-owners";
import { chatOptions } from "@/lib/stop-words";

const RING = 60_000;

/** ?since=<ms>: chats with a new unread message since then, and calls that ring now. Asked by every open page (components/live). */
export async function GET(req: Request) {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const q = new URL(req.url).searchParams, now = Date.now(), asked = Number(q.get("since")) || now, chat = /^[\w:]{1,60}$/.test(q.get("chat") || "") ? q.get("chat")! : "";
  // Who has AllChat open, for sharing chats and for "Neha is in this chat too"
  await ChatPresence.updateOne({ _id: scope.personId }, { $set: { key: scope.tenantId, name: scope.userName, at: new Date(now), visible: q.get("visible") !== "0", chat, typing: q.get("typing") === "1" } }, { upsert: true }).catch(() => {});
  const since = new Date(Math.max(asked, now - 10 * 60_000));
  const numbers = await ownNumbers(scope);
  const [inPlan, me, opt, found, ringing, given, here]: any[] = await Promise.all([
    checkLimit(scope.userId, "messageAlerts").then((l) => l.allowed),
    User.findById(scope.userId).select("alerts.replySite").lean(),
    chatOptions(scope.tenantId),
    ChatSetting.find({ phoneNumberId: { $in: numbers }, unread: { $gt: 0 }, lastInAt: { $gt: since }, blockedAt: null }).sort({ lastInAt: -1 }).limit(20).select("phoneNumberId phone lastInAt").lean(),
    WaCall.find({ phoneNumberId: { $in: numbers }, status: "ringing", direction: "in", createdAt: { $gt: new Date(now - RING) } }).select("callId phoneNumberId phone name offer createdAt").lean(),
    ChatTransfer.find({ tenantId: scope.tenantId, transferredTo: { $ne: scope.userId } }).select("phone").lean(),
    chat ? ChatPresence.find({ key: scope.tenantId, chat, visible: true, _id: { $ne: scope.personId }, at: { $gt: new Date(now - 20_000) } }).select("name typing").lean() : [],
  ]);
  // Switched off by the person in Settings → Alerts, on every computer
  const off = me?.alerts?.replySite === false, allowed = inPlan && !off;
  // A chat that belongs to somebody else makes no sound here
  const theirs = new Set(given.map((g: any) => g.phone)), chats = found.filter((c: any) => !theirs.has(c.phone) && (!scope.only || scope.only.has(c.phone)));
  const items = !allowed ? [] : await Promise.all(chats.slice(0, 3).map(async (c: any) => {
    const [m, person]: any[] = await Promise.all([
      Message.findOne({ whatsappPhoneNumberId: c.phoneNumberId, phone: { $in: phoneForms(c.phone) }, direction: "in" }).sort({ createdAt: -1 }).select("text messageType").lean(),
      Contact.findOne({ userId: { $in: scope.userIds }, phone: { $in: phoneForms(c.phone) }, name: { $nin: ["", "Unknown"] } }).select("name").lean(),
    ]);
    return { phone: c.phone, number: c.phoneNumberId, name: person?.name || `+${c.phone}`, text: (m?.text || ({ image: "Photo", video: "Video", audio: "Voice note", sticker: "Sticker", document: "File" } as any)[m?.messageType] || "New message").slice(0, 140), at: +new Date(c.lastInAt) };
  }));
  // Calls ring for less than a minute, so accounts with calling look more often
  return Response.json({ success: true, now, allowed, off, items, more: allowed ? Math.max(0, chats.length - items.length) : 0, calls: ringing, here: here.map((h: any) => ({ name: h.name, typing: h.typing })), everyMs: opt.callNumbers?.length ? 4000 : chat ? 6000 : 10_000 }, { headers: { "Cache-Control": "private, no-store" } });
}
