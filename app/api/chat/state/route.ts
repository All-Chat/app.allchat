/* eslint-disable @typescript-eslint/no-explicit-any */
import ChatSetting from "@/models/ChatSetting";
import { chatTarget, fail, getChatScope } from "@/lib/chat-scope";
import { askRating } from "@/lib/chat-rating";
import { chatOptions } from "@/lib/stop-words";
import { incrementUsage, limitGuard } from "@/lib/limits";
import { markRead } from "@/lib/read-ticks";
import { rightGuard } from "@/lib/rights";
import { graphFetch } from "@/lib/commerce";

/**
 * { phone, number, action }
 *   done / open      only for the team's own list. A new message from the customer opens the chat again by itself.
 *   read / unread    has somebody in the team seen the newest messages
 *   pin / unpin      to the top of the team's list; the customer does not see it
 *   block / unblock  at WhatsApp: a blocked person can't write to or call this number, and gets nothing from it.
 */
export async function POST(req: Request) {
  try {
    const scope = await getChatScope();
    if (!scope) return fail("Unauthorized", 401);
    const body = await req.json().catch(() => ({}));
    const t = chatTarget(scope, body.phone, body.number);
    if ("error" in t) return fail(t.error!, t.status);
    if (body.action === "block") { const no = await rightGuard("block"); if (no) return no; }
    const now = new Date();
    let set: Record<string, unknown>;
    if (body.action === "done") set = { doneAt: now, doneByName: scope.userName };
    else if (body.action === "open") set = { doneAt: null, doneByName: "" };
    else if (body.action === "read") {
      set = { unread: 0 };
      if ((await chatOptions(scope.tenantId)).readTicks) await markRead(t.number, t.phone).catch((e: any) => console.log("[chat/state] ticks:", e?.message));
    } else if (body.action === "later") {
      const until = new Date(body.until);
      if (isNaN(+until) || +until < +now + 60_000 || +until > +now + 366 * 86400_000) return fail("Choose a time that is still to come.");
      const blocked = await limitGuard(scope.userId, "chatSnoozes");
      if (blocked) return blocked;
      await incrementUsage(scope.userId, "chatSnoozes");
      set = { snoozeUntil: until, snoozeBy: scope.userId, snoozeNote: String(body.note || "").trim().slice(0, 200) };
    } else if (body.action === "now") set = { snoozeUntil: null, snoozeNote: "" };
    else if (body.action === "unread") set = { unread: 1 };
    else if (body.action === "pin") {
      if ((await ChatSetting.countDocuments({ phoneNumberId: t.number.phoneNumberId, pinnedAt: { $ne: null } })) >= 20) return fail("You can pin up to 20 chats. Please unpin one first.");
      set = { pinnedAt: now };
    } else if (body.action === "unpin") set = { pinnedAt: null };
    else if (body.action === "block" || body.action === "unblock") {
      const block = body.action === "block";
      let d: any;
      try {
        d = await graphFetch(`${t.number.phoneNumberId}/block_users`, t.number.token, { method: block ? "POST" : "DELETE", body: { messaging_product: "whatsapp", block_users: [{ user: `+${t.phone}` }] } });
      } catch (e: any) {
        const why = [e?.message, JSON.stringify(e?.meta || {})].join(" ");
        if (block && /24|re-?engage|131047/i.test(why)) return fail("WhatsApp only lets you block someone who wrote to you in the last 24 hours. You can block them when they write again.", 409);
        return fail(`WhatsApp did not accept this: ${e?.message || "please try again"}`, 502);
      }
      if (d?.block_users?.failed_users?.length) {
        return fail(block ? "WhatsApp could not block this person. You can only block someone who wrote to you in the last 24 hours." : "WhatsApp could not unblock this person. Please try again.", 409);
      }
      set = block ? { blockedAt: now, blockedByName: scope.userName, doneAt: now, doneByName: scope.userName } : { blockedAt: null, blockedByName: "" };
    } else return fail("Unknown action");
    await ChatSetting.updateOne({ phoneNumberId: t.number.phoneNumberId, phone: t.phone }, { $set: set }, { upsert: true });
    // The account can choose to ask for stars when a chat is finished. When that isn't possible, Done still counts.
    let asked = false;
    if (body.action === "done" && (await chatOptions(scope.tenantId)).ratingOn)
      asked = await askRating({
        key: scope.tenantId, phone: t.phone, name: String(body.name || "").slice(0, 100),
        from: { userId: t.number.ownerId, phoneNumberId: t.number.phoneNumberId, token: t.number.token }, by: { id: scope.userId, personId: scope.personId, name: scope.userName },
      }).then(() => true, (e) => { console.log("[rating] not asked:", e?.message); return false; });
    return Response.json({ success: true, asked });
  } catch (e) {
    console.error("[chat/state]", e);
    return fail("Could not save this. Please try again.", 500);
  }
}
