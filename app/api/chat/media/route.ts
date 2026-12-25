/* eslint-disable @typescript-eslint/no-explicit-any */
import Message from "@/models/Message";
import { chatTarget, fail, getChatScope, phoneForms } from "@/lib/chat-scope";

const KIND: Record<string, any> = {
  media: { messageType: { $in: ["image", "video"] }, mediaUrl: { $nin: [null, ""] } },
  files: { messageType: { $in: ["document", "audio"] }, mediaUrl: { $nin: [null, ""] } },
  links: { text: /https?:\/\//i },
};

/** ?phone&number&kind=media|files|links: the newest 60 of this chat */
export async function GET(req: Request) {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const q = new URL(req.url).searchParams, t = chatTarget(scope, q.get("phone"), q.get("number")), kind = KIND[q.get("kind") || ""];
  if ("error" in t) return fail(t.error!, t.status);
  if (!kind) return fail("Unknown kind");
  const rows: any[] = await Message.find({ phone: { $in: phoneForms(t.phone) }, whatsappPhoneNumberId: t.number.phoneNumberId, userId: { $in: scope.userIds }, ...kind }).sort({ createdAt: -1 }).limit(120).select("text messageType mediaUrl direction createdAt whatsappMessageId").lean();
  const seen = new Set<string>();
  const items = rows.filter((m) => { const k = String(m.whatsappMessageId || m._id); return !seen.has(k) && !!seen.add(k); }).slice(0, 60);
  return Response.json({ success: true, items: items.map((m) => ({ _id: m._id, type: m.messageType, media: m.mediaUrl || "", text: q.get("kind") === "links" ? (String(m.text).match(/https?:\/\/[^\s<>"]+/i)?.[0] || "") : String(m.text || "").split("\n")[0].slice(0, 200), mine: m.direction === "out", at: m.createdAt })) });
}
