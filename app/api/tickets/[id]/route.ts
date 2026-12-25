/* eslint-disable @typescript-eslint/no-explicit-any */
import Ticket from "@/models/Ticket";
import User from "@/models/User";
import { fail, getChatScope } from "@/lib/chat-scope";
import { rightGuard } from "@/lib/rights";
import { changeTicket, tellCustomer } from "@/lib/tickets";

const find = async (ctx: { params: Promise<{ id: string }> }, key: string) => {
  const { id } = await ctx.params;
  return /^[a-f\d]{24}$/i.test(id) ? { _id: id, key } : null;
};

/** { status, urgent, title, assignedTo, note, tell }: only what is sent is changed. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const match = await find(ctx, scope.tenantId), b = await req.json().catch(() => ({}));
  if (!match) return fail("Ticket not found", 404);
  let assigned: { id: string; name: string } | null | undefined;
  if (b.assignedTo !== undefined) {
    const u: any = scope.userIds.some((id) => String(id) === String(b.assignedTo)) ? await User.findById(b.assignedTo).select("name").lean() : null;
    if (b.assignedTo && !u) return fail("This person is not in your team.");
    assigned = u ? { id: String(u._id), name: u.name } : null;
  }
  const t = await changeTicket(match, {
    status: b.status, urgent: b.urgent, title: b.title === undefined ? undefined : String(b.title).replace(/\s+/g, " ").trim().slice(0, 200), assigned, note: String(b.note || "").trim().slice(0, 2000),
  }, scope.userName);
  if (!t) return fail("Ticket not found", 404);
  let told: boolean | undefined;
  if (b.tell === true && b.status === "solved") {
    const n = scope.numbers.find((x) => x.phoneNumberId === t.phoneNumberId);
    told = !!n && (await tellCustomer(t, { userId: n.ownerId, phoneNumberId: n.phoneNumberId, token: n.token }, `Good news: ticket *${t.no}* is solved.\n\n${t.title}\n\nWrite to us if something is still not right.`));
  }
  return Response.json({ success: true, ticket: t, told });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const no = await rightGuard("deleteChats");
  if (no) return no;
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const match = await find(ctx, scope.tenantId);
  if (!match || !(await Ticket.deleteOne(match)).deletedCount) return fail("Ticket not found", 404);
  return Response.json({ success: true });
}
