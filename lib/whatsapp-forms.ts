/* eslint-disable @typescript-eslint/no-explicit-any */
/** Forms that open inside WhatsApp (WhatsApp Flows). The answers come back as one message. */
import { createHash, randomBytes } from "crypto";
import Form from "@/models/Form";
import FormResponse from "@/models/FormResponse";
import Message from "@/models/Message";
import { sendChat, sendChatText, type From } from "@/lib/chat-send";
import { graphFetch } from "@/lib/commerce";
import { checkLimit, incrementUsage } from "@/lib/limits";
import { flowOfToken } from "@/lib/meta-flows";
import { saveFlowAnswer } from "@/lib/meta-flow-server";
import { ticketFromForm, type GoOn } from "@/lib/ticket-step";
import type { NumberOwner } from "@/lib/number-owners";

const VERSION = "7.3";
const cut = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);
const choices = (f: any): string[] => [...new Set<string>((f.options || []).map((o: string) => String(o).trim()).filter(Boolean))].slice(0, 20);

/** The form in WhatsApp's own language. Field i is called f<i>. Limits: label 20 letters for text boxes, 30 for choices. */
export function flowJson(form: { name: string; fields: any[] }) {
  const children: any[] = [];
  form.fields.slice(0, 20).forEach((f, i) => {
    const label = String(f.label || `Question ${i + 1}`).replace(/\s+/g, " ").trim(), name = `f${i}`, required = !!f.required, list = choices(f);
    const choice = (f.type === "select" || f.type === "checkbox") && list.length > 0, most = choice ? 30 : 20;
    // A long question stands above its box in full
    if (label.length > most) children.push({ type: "TextBody", text: cut(label, 4000) });
    const base = { name, label: label.length > most ? "Your answer" : label, required };
    const source = list.map((title, k) => ({ id: String(k), title: cut(title, 30), ...(title.length > 30 ? { description: cut(title, 300) } : {}) }));
    if (choice) children.push({ type: f.type === "select" ? "RadioButtonsGroup" : "CheckboxGroup", ...base, "data-source": source });
    else if (f.type === "textarea") children.push({ type: "TextArea", ...base });
    else children.push({ type: "TextInput", ...base, "input-type": f.type === "email" ? "email" : f.type === "number" ? "number" : "text" });
  });
  const payload = Object.fromEntries(form.fields.slice(0, 20).map((_, i) => [`f${i}`, `\${form.f${i}}`]));
  children.push({ type: "Footer", label: "Send", "on-click-action": { name: "complete", payload } });
  return { version: VERSION, screens: [{ id: "FORM", title: cut(form.name, 30), terminal: true, success: true, data: {}, layout: { type: "SingleColumnLayout", children } }] };
}

/** WhatsApp's id of this form. A changed form is a new one at WhatsApp, because a published form can't be changed. */
export async function flowIdFor(form: any, wabaId: string, token: string): Promise<string> {
  const json = JSON.stringify(flowJson(form)), hash = createHash("sha256").update(json).digest("hex").slice(0, 16);
  const saved = (form.flows || []).find((f: any) => f.wabaId === wabaId && f.hash === hash);
  if (saved) return saved.flowId;
  const d = await graphFetch(`${wabaId}/flows`, token, { method: "POST", body: { name: `${cut(form.name, 60)} ${hash.slice(0, 6)}-${randomBytes(3).toString("hex")}`, categories: ["OTHER"], flow_json: json, publish: true } });
  const wrong = d?.validation_errors?.[0]?.message;
  if (!d?.id || wrong) throw new Error(wrong ? `WhatsApp did not accept the form: ${wrong}` : "WhatsApp did not accept the form.");
  await Form.updateOne({ _id: form._id }, { $push: { flows: { $each: [{ wabaId, hash, flowId: String(d.id) }], $slice: -20 } } });
  return String(d.id);
}

/** Sends the form with one button. Throws when WhatsApp doesn't take it. */
export async function sendWhatsAppForm(form: any, from: From & { wabaId: string }, phone: string, by: { limitUser: string; sentBy?: string; /** Makes a ticket when it comes back (lib/ticket-step.ts) */ ticket?: { workflowId: string; stepId: string } }) {
  if (!form.fields?.length) throw new Error("This form has no questions.");
  if (!from.wabaId) throw new Error("The WhatsApp account ID of this number is missing in Settings.");
  const limit = await checkLimit(by.limitUser, "whatsappForms");
  if (!limit.allowed) throw new Error(limit.message);
  const flowId = await flowIdFor(form, from.wabaId, from.token);
  const text = form.introText?.trim() || `Please fill in “${form.name}”. It takes only a moment.`, button = cut(form.buttonText?.trim() || "Open the form", 30);
  await sendChat(from, phone, {
    payload: { type: "interactive", interactive: { type: "flow", body: { text: text.slice(0, 1024) }, action: { name: "flow", parameters: { flow_message_version: "3", flow_token: `form:${form._id}:${by.ticket ? `t.${by.ticket.workflowId}.${by.ticket.stepId}` : randomBytes(6).toString("hex")}`, flow_id: flowId, flow_cta: button, flow_action: "navigate", flow_action_payload: { screen: "FORM" } } } } },
    text: `${text}\n[${button}]`, charge: "WhatsApp Form Charge", source: by.sentBy ? "chat" : "workflow", interactive: true, ...(by.sentBy ? { sentBy: by.sentBy } : {}),
  });
  await incrementUsage(by.limitUser, "whatsappForms");
}

/** f0, f1… back to the questions, choices back to their words. */
export function readAnswers(form: any, raw: Record<string, any>): Record<string, string> {
  const out: Record<string, string> = {};
  form.fields.slice(0, 20).forEach((f: any, i: number) => {
    const v = raw[`f${i}`], list = choices(f), word = (x: unknown) => list[Number(x)] ?? String(x);
    const choice = (f.type === "select" || f.type === "checkbox") && list.length > 0;
    out[f.label] = v === undefined || v === null ? "" : (Array.isArray(v) ? v.map((x) => (choice ? word(x) : String(x))).join(", ") : choice && v !== "" ? word(v) : String(v)).slice(0, 2000);
  });
  return out;
}

/** False = not a filled-in form. An object = it made a ticket, and the workflow goes on there. */
export async function handleFormReply(msg: any, owners: NumberOwner[]): Promise<boolean | (GoOn & { owner: NumberOwner })> {
  const json = msg.interactive?.nfm_reply?.response_json;
  if (!json) return false;
  let raw: any = {};
  try { raw = typeof json === "string" ? JSON.parse(json) : json; } catch { return true; }
  const flow = flowOfToken(raw?.flow_token);
  if (flow) { await saveFlowAnswer(flow, raw, msg, owners); return true; }
  const id = /^form:([a-f\d]{24}):/.exec(String(raw?.flow_token || ""))?.[1];
  const form: any = id && (await Form.findOne({ _id: id, userId: { $in: owners.map((o) => String(o.userId)) } }).lean());
  if (!form) return true;
  const phone = String(msg.from || "").replace(/\D/g, ""), data = readAnswers(form, raw), o = owners.find((x) => String(x.userId) === String(form.userId))!;
  await FormResponse.create({ formId: form._id, userId: String(form.userId), phone, data, status: "complete" });
  await Message.updateMany({ whatsappMessageId: msg.id, direction: "in" }, { $set: { text: `📋 ${form.name}\n${Object.entries(data).map(([q, a]) => `*${q}*\n${a || "-"}`).join("\n")}`.slice(0, 4000) } });
  const ref = /^form:[a-f\d]{24}:t\.([a-f\d]{24})\.([\w-]+)$/.exec(String(raw.flow_token));
  // The step has its own words for the customer, with the ticket number
  const ticket = ref && (await ticketFromForm({ workflowId: ref[1], stepId: ref[2] }, data, phone, o));
  if (ticket) return { ...ticket, owner: o };
  if (form.completionMessage?.trim()) await sendChatText({ userId: String(o.userId), phoneNumberId: o.phoneNumberId, token: o.accessToken }, phone, form.completionMessage, "WhatsApp Form Charge", "workflow").catch((e) => console.error("[whatsapp form] thanks:", e?.message));
  return true;
}
