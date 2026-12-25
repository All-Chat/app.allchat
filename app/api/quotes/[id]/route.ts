/* eslint-disable @typescript-eslint/no-explicit-any */
import Quotation from "@/models/Quotation";
import { fail, getChatScope } from "@/lib/chat-scope";
import { quotePaid, resendQuote } from "@/lib/quotes";
import { requestOrigin } from "@/lib/request-origin";

/** { action: "again" | "cancel" | "paid" } */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const { id } = await ctx.params;
  const { action } = await req.json().catch(() => ({}));
  const q: any = /^[a-f\d]{24}$/i.test(id) ? await Quotation.findOne({ _id: id, key: scope.tenantId }).lean() : null;
  if (!q) return fail("Quotation not found", 404);
  try {
    if (action === "again") {
      const n = scope.numbers.find((x) => x.phoneNumberId === q.phoneNumberId);
      if (!n) return fail("This WhatsApp number is not in your account any more.");
      await resendQuote(q, n.token, requestOrigin(req), scope.personId);
    } else if (action === "cancel") {
      if (q.status === "paid") return fail("This quotation is already paid.");
      await Quotation.updateOne({ _id: q._id, status: { $ne: "paid" } }, { $set: { status: "cancelled" } });
    } else if (action === "paid") await quotePaid(q._id);
    else return fail("Unknown action");
    return Response.json({ success: true });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "This did not work. Please try again.");
  }
}
