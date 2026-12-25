/* eslint-disable @typescript-eslint/no-explicit-any */
/** Tickets: things a customer asked for that stay on the list until they are solved. */
import Ticket from "@/models/Ticket";
import { nextNumber } from "@/models/Counter";
import { chatWindowEnd } from "@/lib/chat-window";
import { sendChatText, type From } from "@/lib/chat-send";
import { checkLimit, incrementUsage } from "@/lib/limits";

export const STATUS_NAME: Record<string, string> = { open: "Open", waiting: "Waiting for the customer", solved: "Solved" };
const MOST_NOTES = 300;

export async function makeTicket(o: { key: string; phoneNumberId: string; phone: string; name: string; title: string; urgent: boolean; by: { id: string; name: string }; assigned: { id: string; name: string } | null; note?: string }) {
  const limit = await checkLimit(o.by.id, "tickets");
  if (!limit.allowed) throw new Error(limit.message);
  const t: any = await Ticket.create({
    key: o.key, no: await nextNumber(`ticket:${o.key}`), phoneNumberId: o.phoneNumberId, phone: o.phone, name: o.name, title: o.title, urgent: o.urgent,
    createdByName: o.by.name, assignedTo: o.assigned?.id || "", assignedName: o.assigned?.name || "", notes: [{ text: "Ticket made", byName: o.by.name, at: new Date(), system: true }, ...(o.note ? [{ text: o.note, byName: o.name || "Customer", at: new Date(), system: false }] : [])],
  });
  await incrementUsage(o.by.id, "tickets");
  return t;
}

/** Tells the customer, when WhatsApp allows it. False = not sent. */
export async function tellCustomer(t: any, from: From, text: string): Promise<boolean> {
  if (!from.token || !(await chatWindowEnd(t.phoneNumberId, t.phone))) return false;
  return sendChatText(from, t.phone, text, "Ticket Message Charge", "chat-ticket").then(() => true, (e) => (console.error("[ticket] message:", e?.message), false));
}

type Change = { status?: string; urgent?: boolean; title?: string; assigned?: { id: string; name: string } | null; note?: string };
/** Saves the changes and writes down who did what. */
export async function changeTicket(match: Record<string, unknown>, c: Change, byName: string): Promise<any> {
  const t: any = await Ticket.findOne(match).lean();
  if (!t) return null;
  const set: Record<string, unknown> = {}, said: string[] = [];
  if (c.status && STATUS_NAME[c.status] && c.status !== t.status) { set.status = c.status; set.solvedAt = c.status === "solved" ? new Date() : null; if (c.status === "open") { set.openedAt = new Date(); set.lateAt = null; } said.push(c.status === "open" && t.status === "solved" ? "Opened again" : STATUS_NAME[c.status]); }
  if (typeof c.urgent === "boolean" && c.urgent !== t.urgent) { set.urgent = c.urgent; said.push(c.urgent ? "Marked as urgent" : "Not urgent any more"); }
  if (c.title && c.title !== t.title) { set.title = c.title; said.push(`New title: ${c.title}`); }
  if (c.assigned !== undefined && (c.assigned?.id || "") !== t.assignedTo) { set.assignedTo = c.assigned?.id || ""; set.assignedName = c.assigned?.name || ""; said.push(c.assigned ? `Given to ${c.assigned.name}` : "Given to nobody"); }
  const at = new Date();
  const notes = [...said.map((text) => ({ text, byName, at, system: true })), ...(c.note ? [{ text: c.note, byName, at, system: false }] : [])];
  if (!notes.length) return t;
  return Ticket.findOneAndUpdate(match, { $set: set, $push: { notes: { $each: notes, $slice: -MOST_NOTES } } }, { returnDocument: "after" }).lean();
}
