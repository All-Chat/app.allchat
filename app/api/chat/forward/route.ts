/* eslint-disable @typescript-eslint/no-explicit-any */
import Message from "@/models/Message";
import { chatTarget, fail, getChatScope, phoneForms } from "@/lib/chat-scope";
import { sendChat } from "@/lib/chat-send";
import { chatWindowEnd } from "@/lib/chat-window";
import { fetchFile, keepFile, keptFile } from "@/lib/chat-file-store";
import { checkLimit, incrementUsage } from "@/lib/limits";

const GRAPH = "https://graph.facebook.com/v21.0";

/** A file has to be uploaded again: WhatsApp does not let us send a received one. */
async function copyFile(id: string, name: string, number: { phoneNumberId: string; token: string }): Promise<string> {
  const auth = { Authorization: `Bearer ${number.token}` }, file = (await keptFile(id)) || (await fetchFile(id, [number.token]));
  if (typeof file === "string") throw new Error(file === "gone" ? "WhatsApp does not have this file any more." : "WhatsApp did not answer. Please try again.");
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("file", new File([new Uint8Array(file.bytes)], name || "file", { type: file.mime.split(";")[0] }));
  const d: any = await (await fetch(`${GRAPH}/${number.phoneNumberId}/media`, { method: "POST", headers: auth, body: form, signal: AbortSignal.timeout(60_000) })).json();
  if (!d.id) throw new Error(d?.error?.message || "WhatsApp did not take the file.");
  await keepFile(d.id, file.bytes, file.mime);
  return d.id;
}

/** { phone, number, id, to: [phones] } sends one message on to other chats of the same number */
export async function POST(req: Request) {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const b = await req.json().catch(() => ({})), t = chatTarget(scope, b.phone, b.number);
  if ("error" in t) return fail(t.error!, t.status);
  const to = [...new Set((Array.isArray(b.to) ? b.to : []).map((p: unknown) => String(p).replace(/\D/g, "")))].slice(0, 10) as string[];
  if (!to.length) return fail("Choose at least one chat.");
  for (const p of to) { const x = chatTarget(scope, p, b.number); if ("error" in x) return fail(x.error!, x.status); }
  const m: any = /^[a-f\d]{24}$/i.test(String(b.id)) ? await Message.findOne({ _id: b.id, phone: { $in: phoneForms(t.phone) }, whatsappPhoneNumberId: t.number.phoneNumberId, userId: { $in: scope.userIds } }).lean() : null;
  if (!m) return fail("Message not found", 404);
  const kind = ["image", "video", "document", "audio", "sticker"].includes(m.messageType) && /^\d+$/.test(m.mediaUrl || "") ? m.messageType : "text", text = String(m.text || m.templateBodyText || "");
  if (kind === "text" && !text) return fail("This message can't be forwarded.");
  const limit = await checkLimit(scope.userId, "chatForwards");
  if (!limit.allowed || limit.remaining < to.length) return fail(limit.message || "Your limit for forwarded messages is too low for so many chats.", 429);
  const from = { userId: t.number.ownerId, phoneNumberId: t.number.phoneNumberId, token: t.number.token }, [name, ...more] = text.split("\n"), caption = kind === "document" ? more.join("\n") : text;
  let media = "", sent = 0;
  const failed: { phone: string; why: string }[] = [];
  try { if (kind !== "text") media = await copyFile(m.mediaUrl, kind === "document" ? name : kind, t.number); } catch (e) { return fail((e as Error).message, 502); }
  for (const p of to) {
    try {
      if (!(await chatWindowEnd(from.phoneNumberId, p))) throw new Error("has not written in the last 24 hours");
      const payload = kind === "text" ? { type: "text", text: { body: text.slice(0, 4096), preview_url: false } } : { type: kind, [kind]: { id: media, ...(kind === "document" ? { filename: name.slice(0, 240) || "file" } : {}), ...(caption && ["image", "video", "document"].includes(kind) ? { caption: caption.slice(0, 1024) } : {}) } };
      const wamid = await sendChat(from, p, { payload, text, charge: "Live Chat Message Charge", source: "chat", sentBy: scope.personId });
      if (kind !== "text") await Message.updateOne({ whatsappMessageId: wamid }, { $set: { messageType: kind, mediaUrl: media } });
      sent++;
    } catch (e) { failed.push({ phone: p, why: (e as Error).message }); }
  }
  if (sent) await incrementUsage(scope.userId, "chatForwards", sent);
  return sent ? Response.json({ success: true, sent, failed }) : fail(`Not sent: +${failed[0].phone} ${failed[0].why}.`);
}
