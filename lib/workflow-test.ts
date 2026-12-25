/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Runs a workflow in the browser for the test panel. Nothing here can send, save or charge: there is no fetch and no
 * database, steps that would do something only say so. Follows app/api/webhook/whatsapp/route.ts.
 */
import { businessHours, CANCEL_HINT, exitTargets, fillVars, findButton, startsWorkflow, textTest, ticketCancelled, ticketQuestions, ticketReply, ticketTitle, type TicketQuestion } from "@/lib/workflow-logic";

export type TestFlow = { _id?: string; name?: string; triggers: any[]; steps: Record<string, any>; rootStepId: string; triggerType?: string; comment?: any };
export type TestEnv = {
  flow: TestFlow;
  /** For "Go To" another workflow */
  others: TestFlow[];
  tags: Record<string, string>; forms: Record<string, any>; pipelines: Record<string, string>; drips: Record<string, string>;
  hours: "clock" | "open" | "closed"; web: "success" | "failed";
};
export type TestState = {
  name: string; tags: string[]; pipelines: string[]; optedOut: boolean; lastText: string;
  /** The workflow this person is in: buttons of another one work too */
  flow: TestFlow | null;
  form: { form: any; at: number } | null;
  booking: { flow: TestFlow; step: any } | null;
  ticket: { flow: TestFlow; step: any; questions: TicketQuestion[]; answers: string[] } | null;
  tickets: number;
  quiet: any | null;
};
export type TestEvent =
  | { type: "in" | "out"; text: string; buttons?: { id: string; label: string }[]; list?: string; link?: { label: string; to: string }; media?: { type: string; url: string } }
  | { type: "note"; text: string; tone?: "warn" }
  | { type: "wait"; text: string; ms: number };
type Emit = (e: TestEvent) => Promise<void> | void;
type Run = { env: TestEnv; state: TestState; emit: Emit; onStep: (id: string) => void; hops: number; stopped: boolean };

export const PHONE = "919876543210";
export const newPerson = (): TestState => ({ name: "Priya", tags: [], pipelines: [], optedOut: false, lastText: "", flow: null, form: null, booking: null, ticket: null, tickets: 0, quiet: null });
const MOST_STEPS = 60;

/** A message or a tapped button from the customer. */
export async function testMessage(env: TestEnv, state: TestState, input: { text: string; buttonId?: string }, emit: Emit, onStep: (id: string) => void) {
  const run: Run = { env, state, emit, onStep, hops: 0, stopped: false };
  const text = input.text;
  await emit({ type: "in", text });
  state.lastText = text;
  state.quiet = null;
  // The canvas may have changed since the last message: go on with the newest version
  const newest = (f: TestFlow) => (f._id === env.flow._id ? env.flow : f);
  if (state.flow) state.flow = newest(state.flow);
  if (state.booking) { const flow = newest(state.booking.flow); state.booking = { flow, step: flow.steps[state.booking.step.id] || state.booking.step }; }

  if (state.form) return answerForm(run, text);
  if (state.ticket && (!input.buttonId || input.buttonId.startsWith("TICKET:"))) return answerTicket(run, text, input.buttonId);
  state.ticket = null;
  if (state.booking && input.buttonId?.startsWith("test-book:")) return finishBooking(run, input.buttonId.slice(10));

  if (input.buttonId) {
    const tapped = findButton([...(state.flow ? [state.flow] : []), env.flow], input.buttonId, text);
    if (tapped) {
      tag(run, tapped.btn.applyTagId);
      if (tapped.btn.optInNodeId) await optOut(run);
      if (tapped.btn.applyTagId) await emit({ type: "note", text: `Tag added: ${env.tags[tapped.btn.applyTagId] || "(this tag is gone)"}`, ...(env.tags[tapped.btn.applyTagId] ? {} : { tone: "warn" as const }) });
      if (tapped.btn.nextStepId) await step(run, tapped.wf, tapped.btn.nextStepId);
      return;
    }
    await emit({ type: "note", text: "This button is not connected to a next step.", tone: "warn" });
  }

  if (!startsWorkflow(env.flow.triggers, text)) return emit({ type: "note", text: "This does not start the workflow. In real chats another workflow or your AI Agent may answer." });
  if (env.flow.triggerType === "comment") {
    const reply = env.flow.comment?.replies?.find((r: string) => r?.trim());
    if (reply) await emit({ type: "note", text: `Answer under the comment: ${reply}` });
  }
  const root = env.flow.steps[env.flow.rootStepId];
  for (const a of root?.triggerActions || []) {
    if (a.type === "opt_in_node") await optOut(run);
    if (a.type === "tag_node") await addTag(run, env.flow.steps[a.stepId]?.selectedTag);
  }
  await step(run, env.flow, env.flow.rootStepId);
}

/** "Pretend the customer does not answer" */
export async function testQuiet(env: TestEnv, state: TestState, emit: Emit) {
  const q = state.quiet;
  if (!q) return;
  state.quiet = null;
  const times = Math.max(1, Number(q.repeatCount) || 1);
  await emit({ type: "note", text: `No answer for ${time(Number(q.delaySeconds) || 30)}${times > 1 ? `. This is sent up to ${times} times` : ""}:` });
  await emit({ type: "out", text: q.message || "Are you still there?" });
}

function tag(run: Run, id?: string | null) {
  const name = id ? run.env.tags[id] : "";
  if (name && !run.state.tags.includes(name)) run.state.tags = [...run.state.tags, name];
}
async function addTag(run: Run, id?: string | null) {
  tag(run, id);
  await run.emit(id && run.env.tags[id] ? { type: "note", text: `Tag added: ${run.env.tags[id]}` } : { type: "note", text: "No tag is chosen in the Tag step.", tone: "warn" });
}
async function optOut(run: Run) {
  run.state.optedOut = true;
  await run.emit({ type: "note", text: "The number is opted out: no more campaigns." });
}
export const time = (sec: number) => (sec >= 86400 ? `${+(sec / 86400).toFixed(1)} days` : sec >= 3600 ? `${+(sec / 3600).toFixed(1)} hours` : sec >= 60 ? `${+(sec / 60).toFixed(1)} minutes` : `${sec} seconds`);

const vars = (s: TestState) => ({ name: s.name, phone: PHONE, message: s.lastText, fields: {} as Record<string, any> });

async function step(run: Run, flow: TestFlow, id?: string | null): Promise<void> {
  const { env, state, emit } = run;
  const s = id ? flow.steps?.[id] : null;
  if (!s || run.stopped) return;
  if (++run.hops > MOST_STEPS) {
    run.stopped = true;
    return emit({ type: "note", text: "The workflow goes round and round without waiting for an answer. Real chats are stopped too. Please check the Go To steps.", tone: "warn" });
  }
  if (flow === env.flow) run.onStep(s.id);
  const cfg = s.config || {};
  const leave = async (handle: string) => { for (const t of exitTargets(s, flow.steps, handle)) await step(run, flow, t); };

  switch (s.stepType) {
    case "condition_node": {
      const yes = condition(cfg, state, env);
      await emit({ type: "note", text: `Condition: ${yes ? "yes" : "no"}` });
      return leave(yes ? "yes" : "no");
    }
    case "business_hours_node": {
      const now = env.hours === "clock" ? businessHours(cfg) : env.hours;
      await emit({ type: "note", text: `Business hours: ${now}${env.hours === "clock" ? " right now" : " (your choice)"}` });
      return leave(now);
    }
    case "split_node": {
      const a = Math.random() * 100 < Math.min(100, Math.max(0, Number(cfg.percentA ?? 50)));
      await emit({ type: "note", text: `Random split: path ${a ? "A" : "B"}` });
      return leave(a ? "a" : "b");
    }
    case "goto_node": {
      if (cfg.mode === "workflow") {
        const to = cfg.workflowId && cfg.workflowId === env.flow._id ? env.flow : env.others.find((w) => w._id === cfg.workflowId);
        if (!to?.steps?.[to.rootStepId]) return emit({ type: "note", text: "Go To: no workflow is chosen, or it is gone.", tone: "warn" });
        await emit({ type: "note", text: `Goes to the workflow “${to.name || "Untitled"}”` });
        return step(run, to, to.rootStepId);
      }
      if (!cfg.stepId || !flow.steps[cfg.stepId] || cfg.stepId === s.id) return emit({ type: "note", text: "Go To: no step is chosen.", tone: "warn" });
      return step(run, flow, cfg.stepId);
    }
    case "send_template_node": {
      if (!cfg.templateName) { await emit({ type: "note", text: "No template is chosen in the Send Template step.", tone: "warn" }); return leave("failed"); }
      let body = String(cfg.bodyText || `[${cfg.templateName}]`);
      (cfg.variables || []).forEach((v: string, i: number) => { body = body.replace(`{{${i + 1}}}`, fillVars(v, vars(state)) || " "); });
      await emit({ type: "out", text: body, ...(cfg.mediaUrl ? { media: { type: String(cfg.headerFormat || "").toLowerCase(), url: cfg.mediaUrl } } : {}) });
      await emit({ type: "note", text: `Template “${cfg.templateName}”. In real chats its normal price is taken.` });
      return leave("next");
    }
    case "drip_node":
      await emit(cfg.campaignId ? { type: "note", text: `Drip campaign ${cfg.action === "stop" ? "stopped" : "started"}: ${env.drips[cfg.campaignId] || "your campaign"}` } : { type: "note", text: "No drip campaign is chosen.", tone: "warn" });
      return leave("next");
    case "remove_tag_node": {
      const name = env.tags[cfg.tagId];
      state.tags = state.tags.filter((t) => t !== name);
      await emit(name ? { type: "note", text: `Tag taken off: ${name}` } : { type: "note", text: "No tag is chosen in the Remove Tag step.", tone: "warn" });
      return leave("next");
    }
    case "pipeline_node":
      if (cfg.leadTypeId && !state.pipelines.includes(cfg.leadTypeId)) state.pipelines = [...state.pipelines, cfg.leadTypeId];
      await emit(cfg.leadTypeId ? { type: "note", text: `Added to the pipeline: ${env.pipelines[cfg.leadTypeId] || "your pipeline"}` } : { type: "note", text: "No pipeline is chosen.", tone: "warn" });
      return leave("next");
    case "sheet_node":
      await emit({ type: "note", text: `A row is added to Google Sheets: ${(cfg.columns || []).map((c: any) => fillVars(c.value || "", vars(state))).filter(Boolean).join(" · ")}` });
      return leave("next");
    case "webhook_node":
      await emit(cfg.url ? { type: "note", text: `Calls ${cfg.url}. Not called in a test; the answer is “${env.web}”.` } : { type: "note", text: "No address is written in the Webhook step.", tone: "warn" });
      return leave(cfg.url ? env.web : "failed");
    case "ticket_node": {
      const form = env.forms[cfg.formId];
      if (cfg.mode === "form" && !form) { await emit({ type: "note", text: "No form is chosen in the Raise a Ticket step, so the ticket is made at once.", tone: "warn" }); }
      const questions = ticketQuestions(cfg, form);
      if (cfg.mode === "form" && form?.native) await emit({ type: "note", text: "In real chats this opens as one form inside WhatsApp. Here the questions come one by one." });
      if (questions.some((q) => q.choices.some((c) => c.length > 24))) await emit({ type: "note", text: "A choice is longer than 24 letters. WhatsApp shows it shortened.", tone: "warn" });
      state.ticket = { flow, step: s, questions, answers: [] };
      return questions.length ? askTicket(run) : raiseTicket(run);
    }
    case "delay_node": {
      const sec = Number(s.delaySeconds) || 0;
      if (sec > 0) await emit({ type: "wait", text: `Waits ${time(sec)}`, ms: Math.min(sec * 1000, 1200) });
      return step(run, flow, s.nextStepId);
    }
    case "opt_in_node": await optOut(run); return step(run, flow, s.nextStepId);
    case "tag_node": await addTag(run, s.selectedTag); return step(run, flow, s.nextStepId);
    case "inactivity_node": return;
    case "form_node": {
      const form = env.forms[s.selectedForm];
      if (!form?.fields?.length) return emit({ type: "note", text: s.selectedForm ? "This form is gone or has no questions." : "No form is chosen in the Form step.", tone: "warn" });
      state.form = { form, at: 0 };
      if (form.native) await emit({ type: "note", text: "In real chats this opens as one form inside WhatsApp. Here the questions come one by one." });
      return emit({ type: "out", text: `*${form.name}*\n\n${form.fields[0].label}` });
    }
    case "appointment_node": {
      const fill = (t: string) => t.replace(/\{name\}/g, state.name).replace(/\{service\}/g, s.serviceName || "appointment");
      state.booking = { flow, step: s };
      await emit({ type: "out", text: fill(s.message || "Let's book your {service}") });
      return emit({ type: "out", text: "In real chats the customer now chooses a day and time. How should the test go on?", buttons: [["booked", "Booked"], ["rescheduled", "Moved to a new time"], ["cancelled", "Cancelled"]].map(([k, label]) => ({ id: `test-book:${k}`, label })) });
    }
  }

  // Message, link and call steps
  const buttons = (s.buttons || []).filter((b: any) => b.label?.trim());
  if (s.stepType === "call_action" && s.phoneNumber) await emit({ type: "out", text: s.message || "", link: { label: s.urlLabel || "Call", to: `tel:${s.phoneNumber}` } });
  else if (s.stepType === "url_action" && s.url) await emit({ type: "out", text: s.message || "", link: { label: s.urlLabel || "Open", to: /^http/.test(s.url.trim()) ? s.url.trim() : `https://${s.url.trim()}` } });
  else {
    const list = buttons.length > 3;
    await emit({
      type: "out", text: s.message || "", ...(s.mediaUrl && s.mediaType ? { media: { type: s.mediaType, url: s.mediaUrl } } : {}),
      ...(buttons.length ? { buttons: buttons.slice(0, list ? 10 : 3).map((b: any) => ({ id: b.id, label: b.label.substring(0, list ? 24 : 20) })), ...(list ? { list: "Options" } : {}) } : {}),
    });
    if (buttons.length > 10) await emit({ type: "note", text: `WhatsApp shows only 10 choices, so ${buttons.length - 10} are missing.`, tone: "warn" });
    if (buttons.some((b: any) => b.label.length > (list ? 24 : 20))) await emit({ type: "note", text: `A button text is too long. WhatsApp cuts it after ${list ? 24 : 20} letters.`, tone: "warn" });
  }
  if (s.stepType === "url_action" && !s.url) await emit({ type: "note", text: "The link is empty.", tone: "warn" });
  if (s.stepType === "call_action" && !s.phoneNumber) await emit({ type: "note", text: "The phone number is empty.", tone: "warn" });
  if (!String(s.message || "").trim() && !s.mediaUrl) await emit({ type: "note", text: "This message has no text, so WhatsApp would refuse it.", tone: "warn" });
  state.flow = flow;
  state.quiet = Object.values<any>(flow.steps).find((x) => x.stepType === "inactivity_node") || null;
  return step(run, flow, s.nextStepId);
}

function condition(cfg: any, state: TestState, env: TestEnv): boolean {
  const rules: any[] = Array.isArray(cfg.rules) ? cfg.rules : [];
  if (!rules.length) return false;
  const v = vars(state);
  const results = rules.map((r) => {
    if (r.field === "message") return textTest(v.message, r.op, r.value || "");
    if (r.field === "name") return textTest(v.name, r.op, r.value || "");
    if (r.field === "field") return textTest("", r.op, r.value || "");
    if (r.field === "tag") { const has = state.tags.some((t) => t.toLowerCase() === String(r.value || "").toLowerCase()); return r.op === "not_has" ? !has : has; }
    if (r.field === "pipeline") { const inside = state.pipelines.includes(String(r.value || "")); return r.op === "not_in" ? !inside : inside; }
    return false;
  });
  void env;
  return cfg.match === "any" ? results.some(Boolean) : results.every(Boolean);
}

async function answerForm(run: Run, text: string) {
  const f = run.state.form!;
  if (f.form.fields[f.at].required && !text.trim()) return run.emit({ type: "out", text: "⚠️ Required." });
  if (f.at + 1 < f.form.fields.length) {
    run.state.form = { form: f.form, at: f.at + 1 };
    return run.emit({ type: "out", text: f.form.fields[f.at + 1].label });
  }
  run.state.form = null;
  await run.emit({ type: "out", text: f.form.completionMessage || "✅ Thank you!" });
  await run.emit({ type: "note", text: `The answers are saved in Form Responses (“${f.form.name}”). Not in a test.` });
}

function askTicket(run: Run) {
  const { questions, answers } = run.state.ticket!, at = answers.length, q = questions[at];
  return run.emit({ type: "out", text: `${questions.length > 1 ? `*${at + 1}/${questions.length}* ` : ""}${q.text}${at === 0 ? `\n\n${CANCEL_HINT}` : ""}`, ...(q.choices.length ? { buttons: q.choices.map((label, i) => ({ id: `TICKET:${at}:${i}`, label })), ...(q.choices.length > 3 || q.choices.some((c) => c.length > 20) ? { list: "Choose" } : {}) } : {}) });
}
async function answerTicket(run: Run, text: string, buttonId?: string) {
  const t = run.state.ticket!, tap = /^TICKET:(\d+):(\d+)$/.exec(buttonId || "");
  if (ticketCancelled(text)) { run.state.ticket = null; return run.emit({ type: "out", text: "OK, no ticket was made." }); }
  t.answers.push(tap ? t.questions[t.answers.length].choices[Number(tap[2])] || text : text);
  return t.answers.length < t.questions.length ? askTicket(run) : raiseTicket(run);
}
async function raiseTicket(run: Run) {
  const { flow, step: s, questions, answers } = run.state.ticket!, v = vars(run.state), no = ++run.state.tickets;
  run.state.ticket = null;
  await run.emit({ type: "note", text: `Ticket made${s.config?.urgent ? " (urgent)" : ""}: ${ticketTitle(s.config, answers, v)}${questions.length ? `\n${questions.map((q, i) => `${q.text} ${answers[i]}`).join("\n")}` : ""}\nNot saved in a test.` });
  const reply = ticketReply(s.config, no, v);
  if (reply) await run.emit({ type: "out", text: reply });
  for (const id of exitTargets(s, flow.steps, "next")) await step(run, flow, id);
}

async function finishBooking(run: Run, how: string) {
  const { flow, step: s } = run.state.booking!;
  run.state.booking = null;
  const [next, tagStep] = how === "booked" ? [s.nextStepId, s.bookedTagStepId] : how === "cancelled" ? [s.cancelledStepId, s.cancelledTagStepId] : [s.rescheduledStepId, s.rescheduledTagStepId];
  if (tagStep) await addTag(run, flow.steps[tagStep]?.selectedTag);
  if (next) return step(run, flow, next);
  await run.emit({ type: "note", text: "Nothing is connected here, so the workflow ends." });
}
