/* eslint-disable @typescript-eslint/no-explicit-any */
/** The rules of workflows that need no database, shared by the real webhooks and the test panel (lib/workflow-test.ts). Safe for the browser. */

/** Targets of one exit; Tag / Opt-out steps first so they run before the next message. */
export function exitTargets(step: any, steps: Record<string, any>, handle: string): string[] {
  const raw = step?.outputs?.[handle];
  const list: string[] = (Array.isArray(raw) ? raw : raw ? [raw] : []).filter((id: string) => steps[id]);
  const side = (id: string) => ["tag_node", "opt_in_node", "remove_tag_node"].includes(steps[id]?.stepType);
  return [...list.filter(side), ...list.filter((id) => !side(id))];
}

/** Fill {{name}}, {{phone}}, {{message}}, {{date}}, {{time}} and {{field:key}}. */
export function fillVars(text: string, v: { name: string; phone: string; message: string; fields: Record<string, any> }) {
  const now = new Date();
  return String(text || "")
    .replace(/\{\{\s*field:([^}]+?)\s*\}\}/gi, (_m, k) => {
      const val = v.fields?.[String(k).trim()];
      return val == null ? "" : String(val);
    })
    .replace(/\{\{\s*name\s*\}\}/gi, v.name || "Customer")
    .replace(/\{\{\s*phone\s*\}\}/gi, v.phone)
    .replace(/\{\{\s*message\s*\}\}/gi, v.message)
    .replace(/\{\{\s*date\s*\}\}/gi, now.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }))
    .replace(/\{\{\s*time\s*\}\}/gi, now.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }));
}

/** One text rule of a Condition step. */
export function textTest(actual: string, op: string, expected: string) {
  const a = String(actual ?? "").trim().toLowerCase();
  const e = String(expected ?? "").trim().toLowerCase();
  switch (op) {
    case "equals": return a === e;
    case "not_equals": return a !== e;
    case "contains": return e !== "" && a.includes(e);
    case "not_contains": return e === "" || !a.includes(e);
    case "starts_with": return a.startsWith(e);
    case "is_empty": return a === "";
    case "not_empty": return a !== "";
    case "greater": return Number(a) > Number(e);
    case "less": return Number(a) < Number(e);
    default: return false;
  }
}

/** Is it open now? */
export function businessHours(cfg: any): "open" | "closed" {
  cfg = cfg || {};
  const tz = cfg.timezone || "Asia/Kolkata";
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date());
  const day = (parts.find((p) => p.type === "weekday")?.value || "").slice(0, 3).toLowerCase();
  const hh = Number(parts.find((p) => p.type === "hour")?.value || 0);
  const mm = Number(parts.find((p) => p.type === "minute")?.value || 0);
  const now = hh * 60 + mm;
  const today = (cfg.days || {})[day];
  if (!today?.enabled) return "closed";
  const toMin = (s: string) => {
    const [h, m] = String(s || "0:0").split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const open = toMin(today.open || "09:00");
  const close = toMin(today.close || "18:00");
  // Overnight hours (e.g. 20:00 → 02:00) wrap past midnight.
  const inside = open <= close ? now >= open && now < close : now >= open || now < close;
  return inside ? "open" : "closed";
}

/** Which button was tapped: by its own id, else by its words. */
export function findButton(workflows: any[], id: string, text: string): { wf: any; btn: any } | null {
  const said = text.trim().toLowerCase();
  const tests = [(b: any) => b.id === id, (b: any) => !!said && b.label?.trim().toLowerCase() === said];
  for (const test of tests)
    for (const wf of workflows)
      for (const step of Object.values<any>(wf.steps || {})) {
        const btn = step?.buttons?.find((b: any) => test(b) && (b.nextStepId || b.applyTagId || b.optInNodeId));
        if (btn) return { wf, btn };
      }
  return null;
}

/** Does this message start the workflow? The same rules as the webhook: "exact" also looks at big and small letters. */
export function startsWorkflow(triggers: any[], text: string): boolean {
  return (triggers || []).some((t) => {
    const k = String(t.keyword || "").trim(), mode = String(t.matchMode || "contains").toLowerCase();
    if (mode === "exists" || k === "*" || k === "") return true;
    return mode === "exact" ? text.trim() === k : text.toLowerCase().trim().includes(k.toLowerCase());
  });
}

// ------------------------------ Raise a ticket ------------------------------

export type TicketQuestion = { text: string; choices: string[]; required: boolean };
export const MOST_QUESTIONS = 10;
/** Used in the editor, the test panel and the webhook, so all three always agree */
export const TICKET_DEFAULTS = {
  mode: "ask", formId: "", title: "", urgent: false, assignedTo: "",
  questions: [{ text: "What is the problem?", choices: "" }],
  reply: "Thank you! Your ticket number is *{{ticket}}*. We will take care of it soon.",
};

/** What the customer is asked: the step's own questions, or those of a form. None = the ticket is made at once. */
export function ticketQuestions(cfg: any, form?: any): TicketQuestion[] {
  const list = (v: unknown) => [...new Set((Array.isArray(v) ? v : String(v || "").split("\n")).map((x) => String(x).trim()).filter(Boolean))].slice(0, 10);
  if (cfg?.mode === "now") return [];
  if (cfg?.mode === "form") return (form?.fields || []).slice(0, 20).map((f: any) => ({ text: String(f.label || "").trim(), choices: f.type === "select" ? list(f.options) : [], required: !!f.required })).filter((q: TicketQuestion) => q.text);
  return (cfg?.questions || []).slice(0, MOST_QUESTIONS).map((q: any) => ({ text: String(q?.text || "").trim(), choices: list(q?.choices), required: true })).filter((q: TicketQuestion) => q.text);
}

/** "{{answer1}}" is the first answer. An empty title takes the first answer, else the customer's message. */
export function ticketTitle(cfg: any, answers: string[], v: Parameters<typeof fillVars>[1]): string {
  const own = String(cfg?.title || "").replace(/\{\{\s*answer(\d+)\s*\}\}/gi, (_m, n) => answers[Number(n) - 1] || "");
  return (fillVars(own, v) || answers.find((a) => a.trim()) || v.message || "Request from WhatsApp").replace(/\s+/g, " ").trim().slice(0, 200);
}
export const ticketReply = (cfg: any, no: number, v: Parameters<typeof fillVars>[1]) => fillVars(String(cfg?.reply ?? TICKET_DEFAULTS.reply).replace(/\{\{\s*ticket\s*\}\}/gi, String(no)), v).trim();
export const ticketCancelled = (text: string) => /^(cancel|exit|quit)[.!]?$/i.test(text.trim());
export const CANCEL_HINT = "_Write CANCEL to stop._";
