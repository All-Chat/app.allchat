/* eslint-disable @typescript-eslint/no-explicit-any */
import ChatSetting from "@/models/ChatSetting";
import { assignChats } from "@/lib/assign";
import { chatTarget, fail, getChatScope } from "@/lib/chat-scope";
import { tagCustomers } from "@/lib/chat-customer";
import { rightGuard } from "@/lib/rights";

const MOST = 200;

/** { number, phones, action: "done" | "open" | "read" | "unread" | "assign" | "tag" | "untag", value } for many chats at once */
export async function POST(req: Request) {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const b = await req.json().catch(() => ({}));
  const phones = [...new Set((Array.isArray(b.phones) ? b.phones : []).map((p: unknown) => String(p).replace(/\D/g, "")))].slice(0, MOST) as string[];
  if (!phones.length) return fail("Choose at least one chat.");
  for (const p of phones) { const t = chatTarget(scope, p, b.number); if ("error" in t) return fail(t.error!, t.status); }
  const now = new Date(), value = String(b.value || "").trim();
  const need = b.action === "assign" ? "assign" : b.action === "tag" || b.action === "untag" ? "contacts" : null;
  const no = need && (await rightGuard(need));
  if (no) return no;
  try {
    if (b.action === "assign") await assignChats(scope.tenantId, phones, value, scope.userId);
    else if (need === "contacts") {
      if (!value) return fail("Choose a tag.");
      await tagCustomers(scope, phones, value, b.action === "tag");
    } else {
      const set = ({ done: { doneAt: now, doneByName: scope.userName }, open: { doneAt: null, doneByName: "" }, read: { unread: 0 }, unread: { unread: 1 } } as Record<string, any>)[b.action];
      if (!set) return fail("Unknown action");
      await ChatSetting.bulkWrite(phones.map((phone) => ({ updateOne: { filter: { phoneNumberId: b.number, phone }, update: { $set: set }, upsert: true } })) as any, { ordered: false });
    }
    return Response.json({ success: true, count: phones.length });
  } catch (e) { return fail(e instanceof Error ? e.message : "This did not work. Please try again."); }
}
