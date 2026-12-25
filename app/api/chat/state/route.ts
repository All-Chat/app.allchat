/* eslint-disable @typescript-eslint/no-explicit-any */
import ChatSetting from "@/models/ChatSetting";
import { chatTarget, fail, getChatScope } from "@/lib/chat-scope";
import { graphFetch } from "@/lib/commerce";

/**
 * { phone, number, action }
 *   done / open      only for the team's own list. A new message from the customer opens the chat again by itself.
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
    const now = new Date();
    let set: Record<string, unknown>;
    if (body.action === "done") set = { doneAt: now, doneByName: scope.userName };
    else if (body.action === "open") set = { doneAt: null, doneByName: "" };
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
    return Response.json({ success: true });
  } catch (e) {
    console.error("[chat/state]", e);
    return fail("Could not save this. Please try again.", 500);
  }
}
