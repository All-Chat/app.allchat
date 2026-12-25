/* eslint-disable @typescript-eslint/no-explicit-any */
import { rightGuard } from "@/lib/rights";
import Quotation from "@/models/Quotation";
import User from "@/models/User";
import { chatTarget, fail, getChatScope } from "@/lib/chat-scope";
import { cleanQuote, sendQuote } from "@/lib/quotes";
import { requestOrigin } from "@/lib/request-origin";

/** The newest quotations of the account, with totals. */
export async function GET() {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const [quotes, sums] = await Promise.all([
    Quotation.find({ key: scope.tenantId }).sort({ createdAt: -1 }).limit(500).select("-key -ownerId -teamOwnerId -createdBy").lean(),
    Quotation.aggregate([{ $match: { key: scope.tenantId } }, { $group: { _id: "$status", n: { $sum: 1 }, total: { $sum: "$total" } } }]),
  ]);
  return Response.json({ success: true, quotes, sums: Object.fromEntries(sums.map((s: any) => [s._id, { n: s.n, total: s.total }])) });
}

/** { phone, number, name, items, discount, tax, note, validUntil, payLink } makes a quotation and sends it. */
export async function POST(req: Request) {
  const forbidden = await rightGuard("payments");
  if (forbidden) return forbidden;
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const b = await req.json().catch(() => ({}));
  const t = chatTarget(scope, b.phone, b.number);
  if ("error" in t) return fail(t.error!, t.status);
  const clean = cleanQuote(b);
  if (typeof clean === "string") return fail(clean);
  try {
    const main: any = await User.findOne({ _id: { $in: scope.userIds }, isTenant: true }).select("name").lean();
    const q = await sendQuote({
      key: scope.tenantId, ownerId: t.number.ownerId, teamOwnerId: main ? String(main._id) : scope.userId, phoneNumberId: t.number.phoneNumberId, token: t.number.token, phone: t.phone,
      name: String(b.name || "").trim().slice(0, 100), business: main?.name || scope.userName, by: { id: scope.userId, personId: scope.personId, name: scope.userName },
    }, clean, requestOrigin(req));
    return Response.json({ success: true, no: q.no });
  } catch (e) {
    console.error("[quotes]", e);
    return fail(e instanceof Error ? e.message : "Could not send the quotation. Please try again.");
  }
}
