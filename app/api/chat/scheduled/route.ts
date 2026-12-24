import ScheduledMessage from "@/models/ScheduledMessage";
import { chatTarget, fail, getChatScope } from "@/lib/chat-scope";
import { incrementUsage, limitGuard } from "@/lib/limits";

const MAX_WAITING = 20;
const MAX_DAYS = 60;

/** Send later: { phone, number, text, sendAt } */
export async function POST(req: Request) {
  try {
    const scope = await getChatScope();
    if (!scope) return fail("Unauthorized", 401);
    const body = await req.json().catch(() => ({}));
    const t = chatTarget(scope, body.phone, body.number);
    if ("error" in t) return fail(t.error!, t.status);
    const text = String(body.text || "").trim();
    if (!text) return fail("Write a message first");
    if (text.length > 4000) return fail("The message is too long");
    const at = new Date(body.sendAt);
    const wait = at.getTime() - Date.now();
    if (!(wait > 30_000)) return fail("Choose a time that is still to come");
    if (wait > MAX_DAYS * 24 * 3600_000) return fail(`Choose a time in the next ${MAX_DAYS} days`);
    const chat = { phoneNumberId: t.number.phoneNumberId, phone: t.phone };
    if ((await ScheduledMessage.countDocuments({ ...chat, status: "pending" })) >= MAX_WAITING) return fail(`This chat already has ${MAX_WAITING} planned messages`);
    const blocked = await limitGuard(scope.userId, "scheduledMessages");
    if (blocked) return blocked;
    await ScheduledMessage.create({ ...chat, userId: t.number.ownerId, text, sendAt: at, createdBy: scope.userId, createdByName: scope.userName });
    await incrementUsage(scope.userId, "scheduledMessages");
    return Response.json({ success: true });
  } catch (e) {
    console.error("[chat/scheduled]", e);
    return fail("Could not save the message", 500);
  }
}

/** Cancel a waiting message, or clear one that failed. ?id= */
export async function DELETE(req: Request) {
  try {
    const scope = await getChatScope();
    if (!scope) return fail("Unauthorized", 401);
    const id = new URL(req.url).searchParams.get("id") || "";
    if (!/^[a-f\d]{24}$/i.test(id)) return fail("Message not found", 404);
    const mine = { _id: id, phoneNumberId: { $in: scope.numbers.map((n) => n.phoneNumberId) } };
    const r = await ScheduledMessage.updateOne({ ...mine, status: { $in: ["pending", "failed"] } }, { $set: { status: "cancelled" } });
    if (!r.modifiedCount) return fail("It is already being sent", 409);
    return Response.json({ success: true });
  } catch (e) {
    console.error("[chat/scheduled]", e);
    return fail("Could not cancel the message", 500);
  }
}
