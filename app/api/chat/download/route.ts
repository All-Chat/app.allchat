/* eslint-disable @typescript-eslint/no-explicit-any */
import { rightGuard } from "@/lib/rights";
import ExcelJS from "exceljs";
import { chatTarget, fail, getChatScope, phoneForms } from "@/lib/chat-scope";
import { incrementUsage, limitGuard } from "@/lib/limits";
import Contact from "@/models/Contact";
import Message from "@/models/Message";
import User from "@/models/User";

export const maxDuration = 60;
const MOST = 20_000;

const time = (d: Date | string) => new Date(d).toLocaleString("en-GB", { timeZone: "Asia/Kolkata", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const KIND: Record<string, string> = { image: "Photo", video: "Video", audio: "Voice note or audio", document: "Document", sticker: "Sticker" };
const textOf = (m: any) => {
  const words = String(m.templateBodyText || m.text || "").trim();
  const kind = KIND[m.messageType];
  return kind ? `[${kind}]${words && !/^\[.*\]$/.test(words) ? ` ${words}` : ""}` : words || (m.templateName ? `[Template ${m.templateName}]` : "[Message]");
};

/** One chat as a file: ?phone=&number=&type=text|excel. Photos and files are named, not included. */
export async function GET(req: Request) {
  const forbidden = await rightGuard("export");
  if (forbidden) return forbidden;
  try {
    const scope = await getChatScope();
    if (!scope) return fail("Unauthorized", 401);
    const q = new URL(req.url).searchParams;
    const t = chatTarget(scope, q.get("phone"), q.get("number"));
    if ("error" in t) return fail(t.error!, t.status);
    const blocked = await limitGuard(scope.userId, "chatDownloads");
    if (blocked) return blocked;

    const found: any[] = await Message.find({ phone: { $in: phoneForms(t.phone) }, whatsappPhoneNumberId: t.number.phoneNumberId })
      .sort({ createdAt: -1 })
      .limit(MOST)
      .select("text direction messageType templateName templateBodyText createdAt sentBy whatsappMessageId")
      .lean();
    found.reverse();
    // Dashboards that share the number each keep a copy of an incoming message
    const seen = new Set<string>();
    const rows = found.filter((m) => m.direction !== "in" || !m.whatsappMessageId || (!seen.has(m.whatsappMessageId) && seen.add(m.whatsappMessageId)));
    if (!rows.length) return fail("There are no messages in this chat yet", 404);

    const [contact, people] = await Promise.all([
      Contact.findOne({ userId: { $in: scope.userIds }, phone: { $in: phoneForms(t.phone) }, name: { $nin: ["", null] } }).select("name").lean<any>(),
      User.find({ _id: { $in: scope.userIds } }).select("name").lean<any[]>(),
    ]);
    const customer = contact?.name || `+${t.phone}`;
    const names = new Map(people.map((p) => [String(p._id), p.name]));
    const from = (m: any) => (m.direction === "in" ? customer : names.get(String(m.sentBy)) || t.number.name);
    await incrementUsage(scope.userId, "chatDownloads");
    const file = `Chat-${t.phone}`;
    const head = (type: string, name: string) => ({ "Content-Type": type, "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "private, no-store" });

    if (q.get("type") === "excel") {
      const book = new ExcelJS.Workbook();
      const sheet = book.addWorksheet("Chat");
      sheet.columns = [{ header: "Date and time", key: "at", width: 19 }, { header: "From", key: "from", width: 24 }, { header: "In or out", key: "way", width: 11 }, { header: "Message", key: "text", width: 90 }];
      sheet.getRow(1).font = { bold: true };
      sheet.views = [{ state: "frozen", ySplit: 1 }];
      sheet.getColumn("text").alignment = { wrapText: true, vertical: "top" };
      for (const m of rows) sheet.addRow({ at: time(m.createdAt), from: from(m), way: m.direction === "in" ? "Received" : "Sent", text: textOf(m).slice(0, 32_000) });
      return new Response(new Uint8Array(await book.xlsx.writeBuffer()), { headers: head("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", `${file}.xlsx`) });
    }
    const text = [`Chat with ${customer} (+${t.phone}) on ${t.number.name}`, `Downloaded on ${time(new Date())}`, "", ...rows.map((m) => `[${time(m.createdAt)}] ${from(m)}: ${textOf(m)}`)].join("\r\n");
    // The mark in front makes old Windows programs show Hindi and emojis correctly
    return new Response("\ufeff" + text, { headers: head("text/plain; charset=utf-8", `${file}.txt`) });
  } catch (e) {
    console.error("[chat/download]", e);
    return fail("The chat could not be downloaded. Please try again.", 500);
  }
}
