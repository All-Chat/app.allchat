/* eslint-disable @typescript-eslint/no-explicit-any */
/** Everything AllChat knows about one customer, for the panel in Live Chat. */
import ChatPayment from "@/models/ChatPayment";
import ChatTransfer from "@/models/ChatTransfer";
import Contact from "@/models/Contact";
import CustomField from "@/models/CustomField";
import LeadType from "@/models/LeadType";
import { LoyaltyMember } from "@/models/Loyalty";
import Message from "@/models/Message";
import OptNumber from "@/models/OptNumber";
import Order from "@/models/Order";
import Quotation from "@/models/Quotation";
import Tag from "@/models/Tag";
import Ticket from "@/models/Ticket";
import User from "@/models/User";
import { phoneForms, type ChatScope } from "@/lib/chat-scope";
import { optForms } from "@/lib/stop-words";

/** The saved contact: the one of the number's owner first, then of somebody else in the team. */
export async function contactOf(scope: ChatScope, phone: string, ownerId: string): Promise<any> {
  const all: any[] = await Contact.find({ userId: { $in: scope.userIds }, phone: { $in: phoneForms(phone) } }).lean();
  return all.find((c) => String(c.userId) === ownerId) || all[0] || null;
}

export async function customerInfo(scope: ChatScope, phone: string, number: { phoneNumberId: string; ownerId: string }) {
  const forms = phoneForms(phone), users = { $in: scope.userIds }, last10 = phone.slice(-10);
  const [contact, fields, tags, points, orders, tickets, quotes, payments, pipes, allPipes, out, first, given]: any[] = await Promise.all([
    contactOf(scope, phone, number.ownerId),
    CustomField.find({ userId: users }).select("key label type options").lean(),
    Tag.find({ userId: users }).select("name").sort({ name: 1 }).limit(500).lean(),
    LoyaltyMember.findOne({ key: scope.tenantId, phone }).select("points").lean(),
    Order.find({ userId: users, phone: { $in: forms } }).sort({ createdAt: -1 }).limit(5).select("orderNumber total status createdAt").lean(),
    Ticket.find({ key: scope.tenantId, phone }).sort({ createdAt: -1 }).limit(5).select("no title status").lean(),
    Quotation.find({ key: scope.tenantId, phone }).sort({ createdAt: -1 }).limit(5).select("no total status token").lean(),
    ChatPayment.aggregate([{ $match: { phone, status: "PAID", phoneNumberId: { $in: scope.numbers.map((n) => n.phoneNumberId) } } }, { $group: { _id: null, n: { $sum: 1 }, total: { $sum: "$amount" } } }]),
    LeadType.find({ userId: users, "contacts.phone": new RegExp(`${last10}$`) }).select("name").lean(),
    LeadType.find({ userId: users }).select("name").limit(100).lean(),
    OptNumber.exists({ userId: { $in: scope.userIds.map(String) }, phoneNumber: { $in: optForms(phone) } }),
    Message.findOne({ phone: { $in: forms }, whatsappPhoneNumberId: number.phoneNumberId }).sort({ createdAt: 1 }).select("createdAt").lean(),
    ChatTransfer.findOne({ tenantId: scope.tenantId, phone }).select("transferredTo").lean(),
  ]);
  const seen = new Set<string>(), one = (list: any[], id: string) => list.filter((x) => !seen.has(`${id}:${x[id]}`) && !!seen.add(`${id}:${x[id]}`));
  const person: any = given && (await User.findById(given.transferredTo).select("name").lean());
  return {
    name: contact?.name && contact.name !== "Unknown" ? contact.name : "", email: contact?.email || "", tags: contact?.tags || [], customFields: contact?.customFields || {}, saved: !!contact,
    fields: one(fields, "key").map((f) => ({ key: f.key, label: f.label, type: f.type || "text", options: f.options || [] })), allTags: one(tags, "name").map((t) => t.name),
    points: points?.points ?? null, orders, tickets, quotes, paid: payments[0] ? { n: payments[0].n, total: payments[0].total } : null,
    pipelines: pipes.map((p: any) => ({ _id: String(p._id), name: p.name })), allPipelines: allPipes.map((p: any) => ({ _id: String(p._id), name: p.name })),
    optedOut: !!out, since: first?.createdAt || null, assigned: person ? { id: String(given.transferredTo), name: person.name } : null,
  };
}

/** Changes only what is sent. Makes the contact when it is not saved yet. */
export async function saveCustomer(scope: ChatScope, phone: string, ownerId: string, b: any) {
  const set: Record<string, unknown> = { updatedAt: new Date() }, line = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  if (b.name !== undefined) set.name = line(b.name, 120) || "Unknown";
  if (b.email !== undefined) {
    const mail = line(b.email, 200);
    if (mail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) throw new Error("Please check the email address.");
    set.email = mail;
  }
  if (b.fields && typeof b.fields === "object") {
    const known = new Set((await CustomField.find({ userId: { $in: scope.userIds } }).select("key").lean()).map((f: any) => f.key));
    for (const [k, v] of Object.entries(b.fields)) if (known.has(k) && /^[a-z0-9_]+$/i.test(k)) set[`customFields.${k}`] = String(v ?? "").slice(0, 2000);
  }
  const c = await contactOf(scope, phone, ownerId);
  if (c) await Contact.updateOne({ _id: c._id }, { $set: set });
  else await Contact.updateOne({ userId: ownerId, phone }, { $set: set, $setOnInsert: { createdAt: new Date(), source: "live-chat" } }, { upsert: true });
  if (b.optedOut !== undefined) {
    if (b.optedOut) { if (!(await OptNumber.exists({ userId: ownerId, phoneNumber: { $in: optForms(phone) } }))) await OptNumber.create({ userId: ownerId, tenantId: scope.tenantId, createdBy: scope.userId, phoneNumber: phone }); }
    else await OptNumber.deleteMany({ userId: { $in: scope.userIds.map(String) }, phoneNumber: { $in: optForms(phone) } });
  }
  if (b.pipeline) {
    const p: any = /^[a-f\d]{24}$/i.test(String(b.pipeline)) ? await LeadType.findOne({ _id: b.pipeline, userId: { $in: scope.userIds } }).select("contacts.phone").lean() : null;
    if (!p) throw new Error("This pipeline is not there any more.");
    if (!(p.contacts || []).some((x: any) => String(x.phone).replace(/\D/g, "").slice(-10) === phone.slice(-10))) await LeadType.updateOne({ _id: p._id }, { $push: { contacts: { name: line(b.name, 120) || (c?.name && c.name !== "Unknown" ? c.name : phone), phone, notes: "Added from Live Chat", source: "WhatsApp" } } });
  }
}

/** Puts a tag on customers or takes it off, and makes the tag when it is new. */
export async function tagCustomers(scope: ChatScope, phones: string[], tag: string, on: boolean) {
  const name = tag.replace(/\s+/g, " ").trim().slice(0, 60);
  if (!name) throw new Error("Write a tag.");
  if (!on) { await Contact.updateMany({ userId: { $in: scope.userIds }, phone: { $in: phones.flatMap(phoneForms) } }, { $pull: { tags: name } }); return; }
  if (!(await Tag.exists({ userId: { $in: scope.userIds }, name }))) {
    const { checkLimit, incrementUsage } = await import("@/lib/limits");
    const limit = await checkLimit(scope.userId, "tags");
    if (!limit.allowed) throw new Error(limit.message);
    await Tag.create({ userId: scope.userId, tenantId: scope.tenantId, createdBy: scope.userId, name });
    await incrementUsage(scope.userId, "tags");
  }
  for (const phone of phones) {
    const c = await contactOf(scope, phone, scope.userId);
    if (c) await Contact.updateOne({ _id: c._id }, { $addToSet: { tags: name } });
    else await Contact.updateOne({ userId: scope.userId, phone }, { $addToSet: { tags: name }, $setOnInsert: { createdAt: new Date(), source: "live-chat" } }, { upsert: true });
  }
}
