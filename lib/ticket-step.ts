/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Workflow step "Raise a ticket": asks the customer some questions in the chat, or sends a form that opens inside
 * WhatsApp, and makes a ticket from the answers. After that the workflow goes on at the exit "next".
 */
import mongoose from "mongoose";
import Contact from "@/models/Contact";
import Form from "@/models/Form";
import FormResponse from "@/models/FormResponse";
import Session from "@/models/Session";
import User from "@/models/User";
import Workflow from "@/models/Workflow";
import { keyOfUser } from "@/lib/account-key";
import { addAlert } from "@/lib/alerts";
import { phoneForms } from "@/lib/chat-scope";
import { sendChat, sendChatText, type From } from "@/lib/chat-send";
import { checkLimit } from "@/lib/limits";
import { makeTicket } from "@/lib/tickets";
import { CANCEL_HINT, exitTargets, ticketCancelled, ticketQuestions, ticketReply, ticketTitle, type TicketQuestion } from "@/lib/workflow-logic";
import type { NumberOwner } from "@/lib/number-owners";

export type TicketCtx = { userId: string; tenantId: string | null; accessToken: string; phoneNumberId: string; phone: string; workflow: any };
/** Where the workflow goes on after the ticket */
export type GoOn = { workflow: any; targets: string[] };
/** Someone who doesn't answer for this long starts from the beginning */
const TOO_OLD = 2 * 3600_000;
const CHARGE = "Ticket Question Charge";
const digits = (v: unknown) => String(v || "").replace(/\D/g, "");
const from = (c: TicketCtx): From => ({ userId: c.userId, phoneNumberId: c.phoneNumberId, token: c.accessToken });

/** One question. Choices become buttons (up to 3) or a list (up to 10). */
export function questionPayload(q: TicketQuestion, at: number, total: number) {
  const text = `${total > 1 ? `*${at + 1}/${total}* ` : ""}${q.text}${at === 0 ? `\n\n${CANCEL_HINT}` : ""}`.slice(0, 1024);
  if (!q.choices.length) return { payload: { type: "text", text: { body: text, preview_url: false } }, text, interactive: false };
  const id = (i: number) => `TICKET:${at}:${i}`, short = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);
  const small = q.choices.length <= 3 && q.choices.every((c) => c.length <= 20);
  const action = small
    ? { buttons: q.choices.map((c, i) => ({ type: "reply", reply: { id: id(i), title: c } })) }
    : { button: "Choose", sections: [{ title: "Answers", rows: q.choices.map((c, i) => ({ id: id(i), title: short(c, 24), ...(c.length > 24 ? { description: short(c, 72) } : {}) })) }] };
  return { payload: { type: "interactive", interactive: { type: small ? "button" : "list", body: { text }, action } }, text: `${text}\n${q.choices.map((c) => `[${c}]`).join(" ")}`, interactive: true };
}
const ask = (c: TicketCtx, q: TicketQuestion, at: number, total: number) => {
  const m = questionPayload(q, at, total);
  return sendChat(from(c), digits(c.phone), { ...m, charge: CHARGE, source: "workflow" });
};

const formOf = async (cfg: any, userId: string): Promise<any> => (cfg?.mode === "form" && mongoose.isValidObjectId(cfg.formId) ? Form.findOne({ _id: cfg.formId, userId }).lean() : null);

/** Starts the step. "waiting" = the customer has to answer first. */
export async function startTicketStep(step: any, c: TicketCtx): Promise<"next" | "failed" | "waiting"> {
  const cfg = step.config || {}, phone = digits(c.phone);
  if (!(await checkLimit(c.userId, "tickets")).allowed) return "failed";
  const form = await formOf(cfg, c.userId), questions = ticketQuestions(cfg, form);
  if (!questions.length) return (await raise(step, c, [], [])) ? "next" : "failed";
  if (form?.native) {
    const owner: any = await User.findById(c.userId).select("wabaId whatsappPhoneNumberId whatsappNumbers").lean();
    const wabaId = owner?.whatsappNumbers?.find((n: any) => n.whatsappPhoneNumberId === c.phoneNumberId)?.wabaId || owner?.wabaId || "";
    try {
      await (await import("@/lib/whatsapp-forms")).sendWhatsAppForm(form, { ...from(c), wabaId }, phone, { limitUser: c.userId, ticket: { workflowId: String(c.workflow._id), stepId: String(step.id) } });
      return "waiting";
    } catch (e: any) {
      console.error("[ticket step] form, asking one by one:", e?.message);
    }
  }
  // Saved before the question goes out, so a quick answer finds it
  const ticket = { workflowId: String(c.workflow._id), stepId: String(step.id), phoneNumberId: c.phoneNumberId, at: 0, answers: [], askedAt: new Date() };
  await Session.updateOne({ phone }, { $set: { userId: c.userId, workflowId: c.workflow._id, currentStepId: step.id, formId: null, formFieldIndex: 0, appointment: null, ticket, updatedAt: new Date() } }, { upsert: true });
  try {
    await ask(c, questions[0], 0, questions.length);
  } catch (e: any) {
    console.error("[ticket step] question:", e?.message);
    await Session.deleteOne({ phone, "ticket.askedAt": ticket.askedAt });
    return "failed";
  }
  return "waiting";
}

/** What the customer answered. Photos and voice notes count too: they are in the chat. */
function answerOf(msg: any): { text: string; choice: [number, number] | null; button: boolean } {
  const id = String(msg.interactive?.button_reply?.id || msg.interactive?.list_reply?.id || msg.button?.payload || ""), hit = /^TICKET:(\d+):(\d+)$/.exec(id);
  const media: Record<string, string> = { image: "Photo", video: "Video", document: "File", audio: "Voice note", location: "Location", contacts: "Contact" };
  const text = msg.text?.body || msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title || msg.button?.text || "";
  const caption = msg.image?.caption || msg.video?.caption || msg.document?.caption || "";
  return { text: String(text || (media[msg.type] ? [caption, `(${media[msg.type]}, see the chat)`].filter(Boolean).join(" ") : "")).trim().slice(0, 1500), choice: hit ? [Number(hit[1]), Number(hit[2])] : null, button: !!id };
}

/**
 * Call for every new message before workflows. false = this person is not answering a ticket question.
 * true = dealt with. An object = the ticket is made (or not possible) and the workflow goes on there.
 */
export async function handleTicketAnswer(msg: any, o: NumberOwner): Promise<false | true | GoOn> {
  const phone = digits(msg.from), userId = String(o.userId);
  const s: any = await Session.findOne({ phone, userId, "ticket.phoneNumberId": o.phoneNumberId }).lean();
  const t = s?.ticket;
  if (!t) return false;
  const end = () => Session.deleteOne({ _id: s._id, "ticket.at": t.at, "ticket.stepId": t.stepId });
  const wf: any = await Workflow.findOne({ _id: t.workflowId, userId }).lean(), step = wf?.steps?.[t.stepId];
  if (!step || Date.now() - +new Date(t.askedAt) > TOO_OLD) { await end(); return false; }
  const a = answerOf(msg);
  // A tap on another button of the shop: they want something else now
  if (a.button && !a.choice) { await end(); return false; }
  if (!a.text) return false;
  const c: TicketCtx = { userId, tenantId: o.tenantId, accessToken: o.accessToken, phoneNumberId: o.phoneNumberId, phone, workflow: wf };
  if (ticketCancelled(a.text)) {
    if ((await end()).deletedCount) await sendChatText(from(c), phone, "OK, no ticket was made.", CHARGE, "workflow").catch(() => {});
    return true;
  }
  const form = await formOf(step.config, userId), questions = ticketQuestions(step.config, form), q = questions[t.at];
  if (!q) { await end(); return false; }
  // A late tap on the choices of an earlier question changes nothing
  if (a.choice && a.choice[0] !== t.at) return true;
  const answer = a.choice ? q.choices[a.choice[1]] || a.text : a.text, answers = [...(t.answers || []), answer], next = t.at + 1;
  if (next < questions.length) {
    // Two messages at the same moment: only one of them is the answer
    const mine = await Session.updateOne({ _id: s._id, "ticket.at": t.at, "ticket.stepId": t.stepId }, { $set: { "ticket.at": next, "ticket.answers": answers, "ticket.askedAt": new Date(), updatedAt: new Date() } });
    if (mine.modifiedCount) await ask(c, questions[next], next, questions.length);
    return true;
  }
  if (!(await end()).deletedCount) return true;
  if (form) await FormResponse.create({ formId: form._id, userId, phone, data: Object.fromEntries(questions.map((x, i) => [x.text, answers[i] || ""])), status: "complete" }).catch((e: any) => console.error("[ticket step] form answers:", e?.message));
  return goOn(step, c, await raise(step, c, questions.map((x) => x.text), answers));
}

const goOn = (step: any, c: TicketCtx, ok: boolean): GoOn => ({ workflow: c.workflow, targets: exitTargets(step, c.workflow.steps, ok ? "next" : "failed") });

/** The form that opens inside WhatsApp came back. */
export async function ticketFromForm(ref: { workflowId: string; stepId: string }, data: Record<string, string>, from: unknown, o: NumberOwner): Promise<GoOn | null> {
  const wf: any = await Workflow.findOne({ _id: ref.workflowId, userId: o.userId }).lean(), step = wf?.steps?.[ref.stepId];
  if (step?.stepType !== "ticket_node") return null;
  const c: TicketCtx = { userId: String(o.userId), tenantId: o.tenantId, accessToken: o.accessToken, phoneNumberId: o.phoneNumberId, phone: digits(from), workflow: wf };
  return goOn(step, c, await raise(step, c, Object.keys(data), Object.values(data)));
}

/** Makes the ticket and tells the customer and the team. false = not possible, e.g. the limit is reached. */
async function raise(step: any, c: TicketCtx, questions: string[], answers: string[]): Promise<boolean> {
  const cfg = step.config || {}, key = c.tenantId || c.userId;
  try {
    const [person, last, who]: any[] = await Promise.all([
      Contact.findOne({ userId: c.userId, phone: { $in: phoneForms(c.phone) } }).select("name customFields").lean(),
      answers.length ? "" : lastText(c),
      mongoose.isValidObjectId(cfg.assignedTo) ? User.findById(cfg.assignedTo).select("name isTenant tenantId parentTenantId").lean() : null,
    ]);
    const name = person?.name && person.name !== "Unknown" ? person.name : "";
    const vars = { name, phone: c.phone, message: last, fields: person?.customFields || {} };
    const assigned = who && keyOfUser(who) === key ? { id: String(who._id), name: who.name || "Team member" } : null;
    const said = questions.map((q, i) => `${q}\n${answers[i] || "-"}`).join("\n\n").slice(0, 4000);
    const t: any = await makeTicket({ key, phoneNumberId: c.phoneNumberId, phone: c.phone, name, title: ticketTitle(cfg, answers, vars), urgent: cfg.urgent === true, by: { id: c.userId, name: "Workflow" }, assigned, note: said || (last ? `Message: ${last}` : "") });
    const reply = ticketReply(cfg, t.no, vars);
    if (reply) await sendChatText(from(c), c.phone, reply, "Ticket Message Charge", "workflow").catch((e: any) => console.error("[ticket step] reply:", e?.message));
    await addAlert([assigned?.id || c.userId], { key: `ticket:${t._id}`, kind: "message", level: t.urgent ? "danger" : "warning", title: `New ticket ${t.no}`, text: `${name || `+${c.phone}`}: ${t.title}`, link: "/tickets" }, { whatsapp: false }).catch((e: any) => console.error("[ticket step] alert:", e?.message));
    return true;
  } catch (e: any) {
    console.error("[ticket step] not made:", e?.message);
    return false;
  }
}

async function lastText(c: TicketCtx): Promise<string> {
  const Message = (await import("@/models/Message")).default;
  const m: any = await Message.findOne({ whatsappPhoneNumberId: c.phoneNumberId, phone: { $in: phoneForms(c.phone) }, direction: "in" }).sort({ createdAt: -1 }).select("text").lean();
  return String(m?.text || "").slice(0, 1000);
}
