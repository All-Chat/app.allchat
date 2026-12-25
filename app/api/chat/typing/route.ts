import { chatTarget, fail, getChatScope } from "@/lib/chat-scope";
import { markRead } from "@/lib/read-ticks";
import { chatOptions } from "@/lib/stop-words";

/** { phone, number }: the customer sees "typing…" for some seconds, when this is switched on in Chat Settings */
export async function POST(req: Request) {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const b = await req.json().catch(() => ({})), t = chatTarget(scope, b.phone, b.number);
  if ("error" in t) return fail(t.error!, t.status);
  if ((await chatOptions(scope.tenantId)).showTyping) await markRead(t.number, t.phone, true).catch((e) => console.log("[typing]", e?.message));
  return Response.json({ success: true });
}
