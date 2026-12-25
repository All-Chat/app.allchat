/* eslint-disable @typescript-eslint/no-explicit-any */
import Ticket from "@/models/Ticket";
import User from "@/models/User";
import { chatTarget, fail, getChatScope } from "@/lib/chat-scope";
import { makeTicket, tellCustomer } from "@/lib/tickets";

const STATES = ["open", "waiting", "solved"];

/** ?status=open|waiting|solved|mine|all&q=…: the tickets, how many there are, and the team. */
export async function GET(req: Request) {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const p = new URL(req.url).searchParams, status = p.get("status") || "open", q = (p.get("q") || "").trim().slice(0, 80);
  const match: Record<string, any> = { key: scope.tenantId };
  if (STATES.includes(status)) match.status = status;
  if (status === "late") Object.assign(match, { status: { $ne: "solved" }, lateAt: { $ne: null } });
  if (status === "mine") Object.assign(match, { assignedTo: scope.personId, status: { $ne: "solved" } });
  if (q) {
    const word = new RegExp(q.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&"), "i"), digits = q.replace(/\D/g, "");
    match.$or = [{ title: word }, { name: word }, ...(digits ? [{ no: Number(digits.slice(0, 9)) }] : []), ...(digits.length > 3 ? [{ phone: new RegExp(digits) }] : [])];
  }
  const [tickets, counts, mine, late, team] = await Promise.all([
    Ticket.find(match).sort({ urgent: -1, updatedAt: -1 }).limit(300).lean(),
    Ticket.aggregate([{ $match: { key: scope.tenantId } }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
    Ticket.countDocuments({ key: scope.tenantId, assignedTo: scope.personId, status: { $ne: "solved" } }),
    Ticket.countDocuments({ key: scope.tenantId, status: { $ne: "solved" }, lateAt: { $ne: null } }),
    User.find({ _id: { $in: scope.userIds } }).select("name").sort({ createdAt: 1 }).lean(),
  ]);
  return Response.json({ success: true, tickets, counts: { mine, late, ...Object.fromEntries(counts.map((c: any) => [c._id, c.n])) }, team: team.map((u: any) => ({ id: String(u._id), name: u.name || "Team member" })) });
}

/** { phone, number, name, title, urgent, assignedTo, tell } */
export async function POST(req: Request) {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const b = await req.json().catch(() => ({}));
  const t = chatTarget(scope, b.phone, b.number);
  if ("error" in t) return fail(t.error!, t.status);
  const title = String(b.title || "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!title) return fail("Write what the customer needs.");
  try {
    const who: any = scope.userIds.some((id) => String(id) === String(b.assignedTo)) ? await User.findById(b.assignedTo).select("name").lean() : null;
    const ticket = await makeTicket({
      key: scope.tenantId, phoneNumberId: t.number.phoneNumberId, phone: t.phone, name: String(b.name || "").trim().slice(0, 100), title, urgent: b.urgent === true,
      by: { id: scope.userId, name: scope.userName }, assigned: who ? { id: String(who._id), name: who.name } : null,
    });
    const told = b.tell === true && (await tellCustomer(ticket, { userId: t.number.ownerId, phoneNumberId: t.number.phoneNumberId, token: t.number.token }, `We wrote down your request. Your ticket number is *${ticket.no}*.\n\n${title}`));
    return Response.json({ success: true, no: ticket.no, told });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Could not make the ticket. Please try again.");
  }
}
