/* eslint-disable @typescript-eslint/no-explicit-any */
import AdReferral from "@/models/AdReferral";
import Agent from "@/models/Agent";
import AiProvider from "@/models/AiProvider";
import ChatNote from "@/models/ChatNote";
import ChatSetting from "@/models/ChatSetting";
import ChatPayment from "@/models/ChatPayment";
import Ticket from "@/models/Ticket";
import { checkLimit } from "@/lib/limits";
import { chatOptions } from "@/lib/stop-words";
import Message from "@/models/Message";
import ScheduledMessage from "@/models/ScheduledMessage";
import { chatTarget, fail, getChatScope, phoneForms } from "@/lib/chat-scope";

const DAY = 24 * 60 * 60 * 1000;

/** Everything the chat screen shows besides messages: 24h window, AI switch, notes and ad source. */
export async function GET(req: Request) {
  try {
    const scope = await getChatScope();
    if (!scope) return fail("Unauthorized", 401);
    const q = new URL(req.url).searchParams;
    const t = chatTarget(scope, q.get("phone"), q.get("number"));
    if ("error" in t) return fail(t.error!, t.status);

    const chat = { phoneNumberId: t.number.phoneNumberId, phone: t.phone };
    const [last, setting, notes, ad, agent, provider, scheduled, payments, tickets, opt]: any[] = await Promise.all([
      Message.findOne({ phone: { $in: phoneForms(t.phone) }, whatsappPhoneNumberId: t.number.phoneNumberId, direction: "in" })
        .sort({ createdAt: -1 })
        .select("createdAt")
        .lean(),
      ChatSetting.findOne(chat).lean(),
      ChatNote.find({ tenantId: scope.tenantId, phone: t.phone }).sort({ createdAt: 1 }).limit(300).lean(),
      AdReferral.findOne(chat).sort({ clickedAt: -1 }).select("headline body sourceId sourceUrl sourceType clickedAt").lean(),
      Agent.exists({ userId: t.number.ownerId, active: true, "channels.whatsapp": { $ne: false } }),
      AiProvider.exists({ userId: t.number.ownerId, enabled: true }),
      ScheduledMessage.find({ ...chat, status: { $in: ["pending", "sending", "failed"] } }).sort({ sendAt: 1 }).limit(25).select("text sendAt status error createdByName").lean(),
      ChatPayment.find({ ...chat, $or: [{ status: "PENDING", linkId: { $ne: "" }, createdAt: { $gt: new Date(Date.now() - 30 * DAY) } }, { status: "PAID", paidAt: { $gt: new Date(Date.now() - DAY) } }] }).sort({ createdAt: -1 }).limit(5).select("amount note url status createdAt paidAt").lean(),
      Ticket.find({ key: scope.tenantId, phone: t.phone, status: { $ne: "solved" } }).sort({ urgent: -1, updatedAt: -1 }).limit(10).select("no title urgent").lean(),
      chatOptions(scope.tenantId),
    ]);

    const ends = last ? new Date(last.createdAt).getTime() + DAY : 0;
    return Response.json({
      success: true,
      windowEndsAt: ends > Date.now() ? new Date(ends).toISOString() : null,
      hasReplied: !!last,
      agentActive: !!agent,
      hasProvider: !!provider,
      aiPaused: !!setting?.aiPaused,
      pausedByName: setting?.pausedByName || "",
      // The customer wrote after it was marked as done: open again
      done: !!setting?.doneAt && !(last && new Date(last.createdAt) > new Date(setting.doneAt)),
      doneByName: setting?.doneByName || "",
      blocked: !!setting?.blockedAt,
      blockedByName: setting?.blockedByName || "",
      ad: ad || null,
      scheduled,
      payments,
      tickets,
      showTyping: !!opt.showTyping,
      later: setting?.snoozeUntil && +new Date(setting.snoozeUntil) > Date.now() ? { until: setting.snoozeUntil, note: setting.snoozeNote || "" } : null,
      canCall: !!opt.callNumbers?.includes(t.number.phoneNumberId) && (await checkLimit(scope.userId, "outgoingCalls")).allowed,
      notes: notes.map((n: any) => ({
        _id: String(n._id),
        text: n.text,
        authorName: n.authorName,
        mine: String(n.authorId) === scope.userId,
        createdAt: n.createdAt,
      })),
    });
  } catch (e) {
    console.error("[chat/context]", e);
    return fail("Could not load chat details", 500);
  }
}
