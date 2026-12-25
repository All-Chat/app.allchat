/* eslint-disable @typescript-eslint/no-explicit-any */
import ChatOptions from "@/models/ChatOptions";
import WaCall from "@/models/WaCall";
import { getActor } from "@/lib/account-key";
import { callPermission, endCall, openCall, rejectCall, startCall, switchCalling, takeCall } from "@/lib/calls";
import { chatTarget, fail, getChatScope } from "@/lib/chat-scope";
import { sendChat } from "@/lib/chat-send";
import { chatWindowEnd } from "@/lib/chat-window";
import { checkLimit, incrementUsage } from "@/lib/limits";
import { rightGuard } from "@/lib/rights";
import { ownNumbers } from "@/lib/number-owners";
import { chatOptions } from "@/lib/stop-words";

/** ?id=<call>: how one call is going. Without it: the newest calls and the numbers. */
export async function GET(req: Request) {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const numbers = await ownNumbers(scope), id = new URL(req.url).searchParams.get("id");
  if (id) {
    const c: any = await WaCall.findOne({ callId: id, phoneNumberId: { $in: numbers } }).select("status answer direction byId answeredAt").lean();
    return c ? Response.json({ success: true, status: c.status, answer: c.direction === "out" ? c.answer : "", mine: c.byId === scope.personId, answeredAt: c.answeredAt }) : fail("Call not found", 404);
  }
  const [calls, opt, out, me] = await Promise.all([
    WaCall.find({ phoneNumberId: { $in: numbers } }).sort({ createdAt: -1 }).limit(300).select("phoneNumberId phone name direction status byName seconds createdAt").lean(),
    chatOptions(scope.tenantId), checkLimit(scope.userId, "outgoingCalls"), getActor(),
  ]);
  return Response.json({ success: true, calls, canCall: out.allowed, canEdit: !!me?.isMain, numbers: scope.numbers.filter((n) => numbers.includes(n.phoneNumberId)).map((n) => ({ id: n.phoneNumberId, name: n.name, on: (opt.callNumbers || []).includes(n.phoneNumberId) })) });
}

const NO_PERMISSION = "NO_PERMISSION";

/**
 * { action: "take" | "open" | "reject" | "end", callId, sdp }
 * { action: "start" | "ask", phone, number, name, sdp }
 * { action: "switch", number, on }
 */
export async function POST(req: Request) {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const b = await req.json().catch(() => ({}));
  const by = { id: scope.personId, name: scope.userName }, sdp = String(b.sdp || "");
  const allowedNumbers = await ownNumbers(scope);
  try {
    if (b.action === "switch") {
      const me = await getActor(), n = scope.numbers.find((x) => x.phoneNumberId === b.number && allowedNumbers.includes(x.phoneNumberId));
      if (!me?.isMain) return fail("Only the main account can change this.", 403);
      if (!n) return fail("This WhatsApp number is not in your account", 403);
      await switchCalling(n, b.on === true);
      await ChatOptions.updateOne({ key: scope.tenantId }, b.on === true ? { $addToSet: { callNumbers: n.phoneNumberId } } : { $pull: { callNumbers: n.phoneNumberId } }, { upsert: true });
      return Response.json({ success: true });
    }
    if (b.action === "start" || b.action === "ask") {
      const no = await rightGuard("calls");
      if (no) return no;
      const t = chatTarget(scope, b.phone, b.number);
      if ("error" in t) return fail(t.error!, t.status);
      if (!allowedNumbers.includes(t.number.phoneNumberId)) return fail("This WhatsApp number is not in your account", 403);
      const limit = await checkLimit(scope.userId, "outgoingCalls");
      if (!limit.allowed) return fail(limit.message!, 429);
      const may = await callPermission(t.number, t.phone);
      if (b.action === "ask") {
        if (may.call) return fail("This customer already allows calls. You can call now.");
        if (!may.ask) return fail("WhatsApp lets you ask only once a day and twice a week. Please try again later.");
        if (!(await chatWindowEnd(t.number.phoneNumberId, t.phone))) return fail("The customer has not written in the last 24 hours, so WhatsApp won't allow this message now.");
        const text = "May we call you on WhatsApp? Please choose below.";
        await sendChat({ userId: t.number.ownerId, phoneNumberId: t.number.phoneNumberId, token: t.number.token }, t.phone, { payload: { type: "interactive", interactive: { type: "call_permission_request", action: { name: "call_permission_request" }, body: { text } } }, text: `${text}\n[Allow calls]`, charge: "Call Permission Message Charge", source: "chat", interactive: true, sentBy: scope.personId });
        return Response.json({ success: true });
      }
      if (!may.call) return Response.json({ success: false, code: NO_PERMISSION, canAsk: may.ask, message: "This customer has not allowed calls yet. WhatsApp asks them first." }, { status: 409 });
      if (!sdp) return fail("The call could not be started. Please try again.");
      const callId = await startCall(t.number, t.phone, String(b.name || "").slice(0, 100), sdp, by);
      await incrementUsage(scope.userId, "outgoingCalls");
      return Response.json({ success: true, callId });
    }
    const callId = String(b.callId || "");
    const c: any = callId && (await WaCall.findOne({ callId, phoneNumberId: { $in: allowedNumbers } }).select("phoneNumberId").lean());
    const n = c && scope.numbers.find((x) => x.phoneNumberId === c.phoneNumberId);
    if (!n) return fail("Call not found", 404);
    if (b.action === "take") await takeCall(callId, n, sdp, by);
    else if (b.action === "open") await openCall(callId, n, by);
    else if (b.action === "reject") await rejectCall(callId, n, by);
    else if (b.action === "end") await endCall(callId, n, by);
    else return fail("Unknown action");
    return Response.json({ success: true });
  } catch (e: any) {
    console.error("[calls]", e?.message);
    return fail(e?.message ? `This did not work: ${e.message}` : "This did not work. Please try again.", 502);
  }
}
