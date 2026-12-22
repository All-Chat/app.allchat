import ChatSetting from "@/models/ChatSetting";
import { chatTarget, fail, getChatScope } from "@/lib/chat-scope";

/** Turn the AI Agent off or on for one chat. Checked by the webhook before every AI reply. */
export async function POST(req: Request) {
  try {
    const scope = await getChatScope();
    if (!scope) return fail("Unauthorized", 401);
    const body = await req.json().catch(() => ({}));
    if (typeof body.paused !== "boolean") return fail("paused must be true or false");
    const t = chatTarget(scope, body.phone, body.number);
    if ("error" in t) return fail(t.error!, t.status);
    await ChatSetting.updateOne(
      { phoneNumberId: t.number.phoneNumberId, phone: t.phone },
      { $set: { aiPaused: body.paused, pausedByName: body.paused ? scope.userName : "", pausedAt: body.paused ? new Date() : null } },
      { upsert: true },
    );
    return Response.json({ success: true, aiPaused: body.paused, pausedByName: body.paused ? scope.userName : "" });
  } catch (e) {
    console.error("[chat/ai-pause]", e);
    return fail("Could not change the AI setting", 500);
  }
}
