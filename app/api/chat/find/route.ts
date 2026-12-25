/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from "mongoose";
import ChatStar from "@/models/ChatStar";
import Contact from "@/models/Contact";
import Message from "@/models/Message";
import { digits, fail, getChatScope, phoneForms } from "@/lib/chat-scope";

const MOST = 40;

/** ?number=&q= finds messages with these words in all chats of the number; ?number=&starred=1 lists the starred ones. */
export async function GET(req: Request) {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const p = new URL(req.url).searchParams;
  const number = scope.numbers.find((n) => n.phoneNumberId === p.get("number"));
  if (!number) return fail("This WhatsApp number is not in your account", 403);
  const FIELDS = "phone text templateBodyText direction messageType createdAt whatsappMessageId contactName";
  let rows: any[];
  if (p.get("starred") === "1") {
    const stars: any[] = await ChatStar.find({ tenantId: scope.tenantId, number: number.phoneNumberId }).sort({ at: -1 }).limit(200).lean();
    const ids = stars.map((s) => s.key).filter((k) => mongoose.isValidObjectId(k) && k.length === 24);
    const found: any[] = stars.length ? await Message.find({ $or: [{ whatsappMessageId: { $in: stars.map((s) => s.key) } }, { _id: { $in: ids } }] }).select(FIELDS).lean() : [];
    const by = new Map<string, any>();
    for (const m of found) for (const k of [m.whatsappMessageId, String(m._id)]) if (k) by.set(k, m);
    rows = stars.map((s) => by.get(s.key)).filter(Boolean);
  } else {
    const q = String(p.get("q") || "").replace(/\s+/g, " ").trim().slice(0, 80);
    if (q.length < 3) return Response.json({ success: true, hits: [] });
    const words = new RegExp(q.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&").replace(/ /g, "\\s+"), "i");
    try {
      // Campaign templates are left out: thousands of the same text would hide the real chats
      rows = await Message.find({ whatsappPhoneNumberId: number.phoneNumberId, $or: [{ direction: "in" }, { messageType: { $ne: "template" } }], text: words }).sort({ createdAt: -1 }).limit(MOST * 2).select(FIELDS).maxTimeMS(8000).lean();
    } catch (e: any) {
      if (e?.code === 50) return fail("That search took too long. Please type a longer or rarer word.", 503);
      throw e;
    }
  }
  if (scope.only) rows = rows.filter((m) => scope.only!.has(digits(m.phone)));
  const seen = new Set<string>();
  rows = rows.filter((m) => { const k = String(m.whatsappMessageId || m._id); return !seen.has(k) && !!seen.add(k); }).slice(0, p.get("starred") === "1" ? 200 : MOST);
  const phones = [...new Set(rows.map((m) => digits(m.phone)))];
  const names = new Map<string, string>();
  for (const c of (await Contact.find({ userId: { $in: scope.userIds }, phone: { $in: phones.flatMap(phoneForms) } }).select("phone name").lean()) as any[]) if (c.name && c.name !== "Unknown") names.set(digits(c.phone), c.name);
  return Response.json({
    success: true,
    hits: rows.map((m) => ({ id: String(m._id), key: m.whatsappMessageId || "", phone: digits(m.phone), name: names.get(digits(m.phone)) || "", text: String(m.text || m.templateBodyText || `[${m.messageType}]`).slice(0, 600), mine: m.direction === "out", at: m.createdAt })),
  });
}
