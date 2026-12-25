import { chatTarget, fail, getChatScope } from "@/lib/chat-scope";
import { sendChat } from "@/lib/chat-send";
import { chatWindowEnd } from "@/lib/chat-window";
import { incrementUsage, limitGuard } from "@/lib/limits";

/**
 * { phone, number, text, choices } a message with buttons to tap (up to 3 short ones), or a list (up to 10)
 * { phone, number, text, ask: "location" } asks the customer for their location
 */
export async function POST(req: Request) {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const b = await req.json().catch(() => ({})), t = chatTarget(scope, b.phone, b.number);
  if ("error" in t) return fail(t.error!, t.status);
  const text = String(b.text || "").trim().slice(0, 1024);
  if (!text) return fail("Write the message.");
  const location = b.ask === "location";
  const list = [...new Set((Array.isArray(b.choices) ? b.choices : []).map((c: unknown) => String(c).replace(/\s+/g, " ").trim()).filter(Boolean))].slice(0, 10) as string[];
  if (!location && !list.length) return fail("Write at least one button.");
  const buttons = list.length <= 3 && list.every((c) => c.length <= 20);
  if (!location && !buttons && list.some((c) => c.length > 24)) return fail(list.length <= 3 ? "A button can have 20 letters." : "A choice can have 24 letters.");
  if (!(await chatWindowEnd(t.number.phoneNumberId, t.phone))) return fail("The customer has not written in the last 24 hours, so WhatsApp only allows a template now.");
  const blocked = await limitGuard(scope.userId, "chatButtons");
  if (blocked) return blocked;
  // Ids of our own, so no workflow takes them for one of its buttons by accident
  const id = (i: number) => `CHAT:${Date.now().toString(36)}:${i}`;
  const interactive = location
    ? { type: "location_request_message", body: { text }, action: { name: "send_location" } }
    : buttons
      ? { type: "button", body: { text }, action: { buttons: list.map((title, i) => ({ type: "reply", reply: { id: id(i), title } })) } }
      : { type: "list", body: { text }, action: { button: "Choose", sections: [{ title: "Answers", rows: list.map((title, i) => ({ id: id(i), title })) }] } };
  try {
    await sendChat({ userId: t.number.ownerId, phoneNumberId: t.number.phoneNumberId, token: t.number.token }, t.phone, { payload: { type: "interactive", interactive }, text: `${text}\n${location ? "[Send location]" : list.map((c) => `[${c}]`).join(" ")}`, charge: "Live Chat Message Charge", source: "chat", interactive: true, sentBy: scope.personId });
    await incrementUsage(scope.userId, "chatButtons");
    return Response.json({ success: true });
  } catch (e) { return fail(e instanceof Error ? e.message : "Could not send this. Please try again.", 502); }
}
