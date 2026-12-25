import ChatStar from "@/models/ChatStar";
import Message from "@/models/Message";
import mongoose from "mongoose";
import { chatTarget, fail, getChatScope, phoneForms } from "@/lib/chat-scope";

const MOST = 1000;

/** { phone, number, id, on }: a star for the own team only. The customer never sees it. */
export async function POST(req: Request) {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const body = await req.json().catch(() => ({}));
  const t = chatTarget(scope, body.phone, body.number);
  if ("error" in t) return fail(t.error!, t.status);
  if (!mongoose.isValidObjectId(body.id)) return fail("This message was not found", 404);
  const m = await Message.findOne({ _id: String(body.id), phone: { $in: phoneForms(t.phone) }, $or: [{ whatsappPhoneNumberId: t.number.phoneNumberId }, { userId: { $in: scope.userIds } }] }).select("whatsappMessageId").lean();
  if (!m) return fail("This message was not found", 404);
  const key = { tenantId: scope.tenantId, key: String(m.whatsappMessageId || m._id) };
  if (body.on === false) await ChatStar.deleteOne(key);
  else {
    if ((await ChatStar.countDocuments({ tenantId: scope.tenantId })) >= MOST) return fail(`You can star up to ${MOST} messages. Please take away some old stars first.`);
    await ChatStar.updateOne(key, { $setOnInsert: { number: t.number.phoneNumberId, phone: t.phone, byName: scope.userName, at: new Date() } }, { upsert: true });
  }
  return Response.json({ success: true });
}
