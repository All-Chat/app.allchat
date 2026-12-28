/* eslint-disable @typescript-eslint/no-explicit-any */
/** Meta's side of the flows (app/api/flows) and the answers that come back. */
import { graphFetch } from "@/lib/commerce";
import { sendChatText } from "@/lib/chat-send";
import { flowAnswers } from "@/lib/meta-flows";
import Message from "@/models/Message";
import MetaFlow from "@/models/MetaFlow";
import MetaFlowAnswer from "@/models/MetaFlowAnswer";
import type { NumberOwner } from "@/lib/number-owners";

/** A flow of this WhatsApp account, else an error. One token can see several accounts, so the account is checked. */
export async function flowAtMeta(ctx: { wabaId: string; token: string }, id: unknown, more = ""): Promise<any> {
  if (!/^\d{5,30}$/.test(String(id))) throw new Error("Flow not found.");
  const f = await graphFetch(String(id), ctx.token, { query: { fields: `id,name,status,categories,validation_errors,whatsapp_business_account${more}` } });
  if (String(f?.whatsapp_business_account?.id || "") !== ctx.wabaId) throw new Error("Flow not found.");
  return f;
}

/** Saves the answers, shows them in the chat and says thank you. */
export async function saveFlowAnswer(flowId: string, raw: Record<string, unknown>, msg: any, owners: NumberOwner[]) {
  const flow: any = await MetaFlow.findOne({ flowId, userId: { $in: owners.map((o) => String(o.userId)) } }).lean();
  const o = owners.find((x) => String(x.userId) === String(flow?.userId)) || owners[0];
  if (!o) return;
  const phone = String(msg.from || "").replace(/\D/g, ""), answers = flowAnswers(flow?.screens?.length ? flow.screens : null, raw);
  const made = await MetaFlowAnswer.updateOne({ messageId: String(msg.id) }, { $setOnInsert: { userId: String(o.userId), flowId, phone, answers } }, { upsert: true });
  await Message.updateMany({ whatsappMessageId: msg.id, direction: "in" }, { $set: { text: `📋 ${flow?.name || "Flow"}\n${answers.map((x) => `*${x.q}*\n${x.a || "-"}`).join("\n")}`.slice(0, 4000) } });
  if (made.upsertedCount && flow?.thanks?.trim()) await sendChatText({ userId: String(o.userId), phoneNumberId: o.phoneNumberId, token: o.accessToken }, phone, flow.thanks, "WhatsApp Form Charge", "workflow").catch((e: any) => console.error("[flow] thanks:", e?.message));
}
