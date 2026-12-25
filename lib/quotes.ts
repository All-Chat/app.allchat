/* eslint-disable @typescript-eslint/no-explicit-any */
/** Quotations: sent in the chat with an Accept and a No button, and paid with a Razorpay link. */
import { randomBytes } from "crypto";
import mongoose from "mongoose";
import Quotation from "@/models/Quotation";
import { nextNumber } from "@/models/Counter";
import { addAlert } from "@/lib/alerts";
import { sendPaymentLink } from "@/lib/chat-payments";
import { sendChat, sendChatText } from "@/lib/chat-send";
import { chatWindowEnd } from "@/lib/chat-window";
import { checkLimit, incrementUsage } from "@/lib/limits";
import { quoteTotal, rupees, type QuoteItem } from "@/lib/quote-math";
import type { NumberOwner } from "@/lib/number-owners";

const TAP = /^QUOTE:([a-f\d]{24}):(yes|no)$/;
const line = (v: unknown, most: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, most);
const day = (d: Date) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

/** Checks what was typed. Returns the clean quote, or what is wrong. */
export function cleanQuote(b: any): string | { items: QuoteItem[]; discount: number; tax: number; total: number; note: string; validUntil: Date | null; payLink: boolean } {
  const items = (Array.isArray(b.items) ? b.items : []).slice(0, 50).map((i: any) => ({ name: line(i?.name, 120), qty: Math.round(Number(i?.qty) * 1000) / 1000, price: Math.round(Number(i?.price) * 100) / 100 })).filter((i: QuoteItem) => i.name || i.price);
  if (!items.length) return "Add at least one thing to the quotation.";
  for (const i of items) {
    if (!i.name) return "Write a name for every line.";
    if (!(i.qty > 0) || i.qty > 1_000_000) return `Check how many for “${i.name}”.`;
    if (!(i.price >= 0) || i.price > 1_00_00_000) return `Check the price of “${i.name}”.`;
  }
  const discount = Number(b.discount || 0), tax = Number(b.tax || 0);
  if (!(discount >= 0)) return "Check the discount.";
  if (!(tax >= 0) || tax > 100) return "The tax must be from 0 to 100 percent.";
  const t = quoteTotal(items, discount, tax);
  if (!(t.total >= 1)) return "The total must be ₹1 or more.";
  let validUntil: Date | null = null;
  if (b.validUntil) {
    // The whole last day still counts, in India
    validUntil = /^\d{4}-\d{2}-\d{2}$/.test(String(b.validUntil)) ? new Date(`${b.validUntil}T23:59:59+05:30`) : null;
    if (!validUntil || isNaN(+validUntil) || +validUntil < Date.now()) return "Choose a last day that is today or later.";
  }
  return { items, discount: t.off, tax, total: t.total, note: String(b.note ?? "").trim().slice(0, 500), validUntil, payLink: b.payLink !== false };
}

/** The message in the chat. WhatsApp takes 1024 letters, so a long quote shows its first lines and the link has all. */
export function quoteMessage(q: any, link: string) {
  const t = quoteTotal(q.items, q.discount, q.tax);
  const end = [
    t.off ? `Discount: -${rupees(t.off)}` : "", t.taxed ? `Tax (${q.tax}%): ${rupees(t.taxed)}` : "", `*Total: ${rupees(q.total)}*`,
    q.validUntil ? `Valid until ${day(q.validUntil)}` : "", q.note ? `\n${q.note.slice(0, 200)}` : "", `\nFull quotation: ${link}`,
  ].filter(Boolean).join("\n");
  const head = `*Quotation ${q.no}*\n\n`;
  const rows: string[] = [];
  for (const i of q.items as QuoteItem[]) {
    const row = `• ${i.name}: ${i.qty === 1 ? "" : `${i.qty} × ${rupees(i.price)} = `}${rupees(Math.round(i.qty * i.price * 100) / 100)}`;
    if ([head, ...rows, row, "• and more, see the link", "", end].join("\n").length > 1000) { rows.push("• and more, see the link"); break; }
    rows.push(row);
  }
  return `${head}${rows.join("\n")}\n\n${end}`;
}

type Who = { key: string; ownerId: string; teamOwnerId: string; phoneNumberId: string; token: string; phone: string; name: string; business: string; by: { id: string; personId: string; name: string } };
const WINDOW = "The customer has not written in the last 24 hours, so WhatsApp won't allow a quotation now.";

export async function sendQuote(w: Who, clean: Exclude<ReturnType<typeof cleanQuote>, string>, site: string) {
  if (!(await chatWindowEnd(w.phoneNumberId, w.phone))) throw new Error(WINDOW);
  const limit = await checkLimit(w.by.id, "quotations");
  if (!limit.allowed) throw new Error(limit.message);
  const doc: any = await Quotation.create({
    ...clean, key: w.key, no: await nextNumber(`quote:${w.key}`), ownerId: w.ownerId, teamOwnerId: w.teamOwnerId, phoneNumberId: w.phoneNumberId, phone: w.phone,
    name: w.name, business: w.business, token: randomBytes(16).toString("base64url"), createdBy: w.by.personId, createdByName: w.by.name,
  });
  try {
    await deliver(doc, w.token, site, w.by.personId);
  } catch (e) {
    await Quotation.deleteOne({ _id: doc._id });
    throw e;
  }
  await incrementUsage(w.by.id, "quotations");
  return doc;
}

async function deliver(q: any, token: string, site: string, sentBy: string) {
  const text = quoteMessage(q, `${site}/quote/${q.token}`);
  await sendChat({ userId: q.ownerId, phoneNumberId: q.phoneNumberId, token }, q.phone, {
    payload: { type: "interactive", interactive: { type: "button", body: { text }, action: { buttons: [["yes", "Accept"], ["no", "No, thank you"]].map(([id, title]) => ({ type: "reply", reply: { id: `QUOTE:${q._id}:${id}`, title } })) } } },
    text: `${text}\n[Accept] [No, thank you]`, charge: "Quotation Message Charge", source: "chat-quote", interactive: true, sentBy,
  });
}

/** Sends the same quote once more. */
export async function resendQuote(q: any, token: string, site: string, sentBy: string) {
  if (q.status !== "sent") throw new Error("Only a quotation without an answer can be sent again.");
  if (q.validUntil && +new Date(q.validUntil) < Date.now()) throw new Error("The last day of this quotation is over. Please make a new one.");
  if (!(await chatWindowEnd(q.phoneNumberId, q.phone))) throw new Error(WINDOW);
  await deliver(q, token, site, sentBy);
}

/** True when the message is a tap on one of our buttons. */
export async function handleQuoteReply(msg: any, owners: NumberOwner[]): Promise<boolean> {
  const hit = TAP.exec(String(msg.interactive?.button_reply?.id || ""));
  if (!hit) return false;
  const phone = String(msg.from || "").replace(/\D/g, ""), o = owners[0];
  const match = { _id: new mongoose.Types.ObjectId(hit[1]), phoneNumberId: o.phoneNumberId, phone };
  const q: any = await Quotation.findOne(match).lean();
  if (!q) return true;
  const owner = owners.find((x) => String(x.userId) === q.ownerId) || o;
  const say = (text: string) => sendChatText({ userId: String(owner.userId), phoneNumberId: owner.phoneNumberId, token: owner.accessToken }, phone, text, "Quotation Message Charge", "chat-quote").catch((e) => console.error("[quote] answer:", e?.message));
  if (q.status === "paid") { await say(`Quotation ${q.no} is already paid. Thank you!`); return true; }
  if (q.status === "cancelled") { await say(`Quotation ${q.no} is not valid any more. Please ask us for a new one.`); return true; }
  const yes = hit[2] === "yes";
  if (yes && q.validUntil && +new Date(q.validUntil) < Date.now()) { await say(`Quotation ${q.no} was valid until ${day(q.validUntil)}. Please ask us for a new one.`); return true; }
  // Only the first tap counts; "accepted" can't be taken back with a late tap on the old message
  const now = await Quotation.updateOne({ ...match, status: yes ? { $in: ["sent", "declined"] } : "sent" }, { $set: { status: yes ? "accepted" : "declined", answeredAt: new Date() } });
  if (!now.modifiedCount) return true;
  await addAlert(owners.filter((x) => String(x.userId) === q.ownerId || String(x.userId) === q.teamOwnerId).map((x) => x.userId), {
    key: `quote:${q._id}:${hit[2]}`, kind: "message", level: yes ? "good" : "warning", title: yes ? `Quotation ${q.no} was accepted` : `Quotation ${q.no} was not accepted`,
    text: `${q.name || `+${phone}`}, ${rupees(q.total)}.`, link: `/chat?phone=${phone}&number=${q.phoneNumberId}`,
  }, { whatsapp: false }).catch((e: any) => console.error("[quote] alert:", e?.message));
  if (!yes) { await say("Thank you for your answer. Tell us if we can change something for you."); return true; }
  if (!q.payLink) { await say(`Thank you! You accepted quotation ${q.no}. We will contact you soon.`); return true; }
  try {
    await sendPaymentLink({ ownerId: q.ownerId, teamOwnerId: q.teamOwnerId || q.ownerId, phoneNumberId: q.phoneNumberId, phone, amount: q.total, note: `Quotation ${q.no}`, name: q.name, by: { id: q.createdBy, name: q.createdByName }, quotationId: String(q._id) });
  } catch (e: any) {
    await Quotation.updateOne({ _id: q._id }, { $set: { payNote: String(e?.message || "").slice(0, 300) } });
    await say(`Thank you! You accepted quotation ${q.no}. We will send you the payment details soon.`);
  }
  return true;
}

export const quotePaid = (id: unknown) => Quotation.updateOne({ _id: id, status: { $ne: "paid" } }, { $set: { status: "paid", paidAt: new Date(), payNote: "" } });

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const STATE: Record<string, string> = { accepted: "Accepted", declined: "Not accepted", paid: "Paid", cancelled: "Not valid any more" };
/** The page the customer opens. Can be printed or saved as PDF. */
export function quoteHtml(q: any) {
  const t = quoteTotal(q.items, q.discount, q.tax), row = (a: string, b: string, big = false) => `<tr class="${big ? "big" : ""}"><td colspan="3">${esc(a)}</td><td class="r">${esc(b)}</td></tr>`;
  const over = q.status === "sent" && q.validUntil && +new Date(q.validUntil) < Date.now();
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Quotation ${q.no}</title><style>
body{font:16px/1.5 system-ui,sans-serif;color:#0f172a;background:#f1f5f9;margin:0;padding:16px}main{max-width:720px;margin:auto;background:#fff;border-radius:16px;padding:28px;box-shadow:0 1px 4px #0002}
h1{font-size:24px;margin:0}p{margin:4px 0;color:#475569}table{width:100%;border-collapse:collapse;margin:24px 0}th,td{padding:10px 6px;border-bottom:1px solid #e2e8f0;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{font-size:13px;color:#475569}.r{text-align:right;white-space:nowrap}
.big td{font-size:20px;font-weight:700;border:0}.state{display:inline-block;margin-top:8px;padding:4px 12px;border-radius:99px;background:#ecfdf5;color:#065f46;font-weight:600;font-size:14px}.note{white-space:pre-wrap;color:#0f172a}
button{font:inherit;font-weight:600;border:0;border-radius:12px;background:#059669;color:#fff;padding:10px 18px;cursor:pointer}@media print{body{background:#fff;padding:0}main{box-shadow:none;padding:0}button{display:none}}</style></head><body><main>
<h1>Quotation ${q.no}</h1>${q.business ? `<p><b>${esc(q.business)}</b></p>` : ""}<p>For ${esc(q.name || `+${q.phone}`)}</p><p>${esc(day(q.createdAt))}${q.validUntil ? `, valid until ${esc(day(q.validUntil))}` : ""}</p>${STATE[q.status] || over ? `<span class="state">${over ? "The last day is over" : STATE[q.status]}</span>` : ""}
<table><thead><tr><th>What</th><th class="r">How many</th><th class="r">Price</th><th class="r">Amount</th></tr></thead><tbody>${q.items.map((i: QuoteItem) => `<tr><td>${esc(i.name)}</td><td class="r">${esc(i.qty)}</td><td class="r">${esc(rupees(i.price))}</td><td class="r">${esc(rupees(Math.round(i.qty * i.price * 100) / 100))}</td></tr>`).join("")}
${t.off || t.taxed ? row("Together", rupees(t.sum)) : ""}${t.off ? row("Discount", `-${rupees(t.off)}`) : ""}${t.taxed ? row(`Tax (${q.tax}%)`, rupees(t.taxed)) : ""}${row("Total", rupees(q.total), true)}</tbody></table>
${q.note ? `<p class="note">${esc(q.note)}</p>` : ""}<p style="margin:20px 0">To accept, tap “Accept” in the WhatsApp chat.</p><button onclick="print()">Print or save as PDF</button></main></body></html>`;
}
