import { rightGuard } from "@/lib/rights";
import ChatPayment from "@/models/ChatPayment";
import User from "@/models/User";
import { cancelChatPayment, MAX_AMOUNT, refreshChatPayment, sendPaymentLink } from "@/lib/chat-payments";
import { chatTarget, fail, getChatScope } from "@/lib/chat-scope";
import { incrementUsage, limitGuard } from "@/lib/limits";

/** Create a Razorpay link and send it in the chat: { phone, number, amount, note, name } */
export async function POST(req: Request) {
  const forbidden = await rightGuard("payments");
  if (forbidden) return forbidden;
  try {
    const scope = await getChatScope();
    if (!scope) return fail("Unauthorized", 401);
    const body = await req.json().catch(() => ({}));
    const t = chatTarget(scope, body.phone, body.number);
    if ("error" in t) return fail(t.error!, t.status);
    const amount = Math.round(Number(body.amount) * 100) / 100;
    if (!(amount >= 1)) return fail("Enter an amount of ₹1 or more");
    if (amount > MAX_AMOUNT) return fail(`The most you can ask for is ₹${MAX_AMOUNT.toLocaleString("en-IN")}`);
    const blocked = await limitGuard(scope.userId, "paymentLinks");
    if (blocked) return blocked;
    const main = await User.findOne({ _id: { $in: scope.userIds }, isTenant: true }).select("_id").lean<{ _id: unknown }>();
    await sendPaymentLink({
      ownerId: t.number.ownerId,
      teamOwnerId: main ? String(main._id) : scope.userId,
      phoneNumberId: t.number.phoneNumberId,
      phone: t.phone,
      amount,
      note: String(body.note || "").replace(/\s+/g, " ").trim().slice(0, 200),
      name: String(body.name || "").trim().slice(0, 100),
      by: { id: scope.userId, name: scope.userName, personId: scope.personId },
    });
    await incrementUsage(scope.userId, "paymentLinks");
    return Response.json({ success: true });
  } catch (e) {
    console.error("[chat/payment]", e);
    return fail(e instanceof Error ? e.message : "Could not send the payment link");
  }
}

/** { id, action: "check" | "cancel" } */
export async function PATCH(req: Request) {
  try {
    const scope = await getChatScope();
    if (!scope) return fail("Unauthorized", 401);
    const { id, action } = await req.json().catch(() => ({}));
    if (!/^[a-f\d]{24}$/i.test(String(id))) return fail("Payment not found", 404);
    const p = await ChatPayment.findOne({ _id: id, phoneNumberId: { $in: scope.numbers.map((n) => n.phoneNumberId) } }).lean();
    if (!p) return fail("Payment not found", 404);
    if (action === "cancel") await cancelChatPayment(p);
    else await refreshChatPayment(p);
    const now = await ChatPayment.findById(id).select("status").lean<{ status: string }>();
    return Response.json({ success: true, status: now?.status });
  } catch (e) {
    console.error("[chat/payment]", e);
    return fail(e instanceof Error ? e.message : "Could not check the payment");
  }
}
