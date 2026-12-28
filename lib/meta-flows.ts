/* eslint-disable @typescript-eslint/no-explicit-any */
/** Real WhatsApp Flows: screens with questions that open inside WhatsApp. Rules, ready-made flows, Meta's format and answers. Safe for the browser. */

export const ITEM_KINDS = [
  { id: "heading", label: "Large heading", group: "Text", most: 80 },
  { id: "subheading", label: "Small heading", group: "Text", most: 80 },
  { id: "body", label: "Text", group: "Text", most: 4096 },
  { id: "text", label: "Short answer", group: "Answer", most: 200 },
  { id: "textarea", label: "Long answer", group: "Answer", most: 200 },
  { id: "email", label: "Email", group: "Answer", most: 200 },
  { id: "phone", label: "Phone number", group: "Answer", most: 200 },
  { id: "number", label: "Number", group: "Answer", most: 200 },
  { id: "date", label: "Date", group: "Answer", most: 200 },
  { id: "radio", label: "Choose one", group: "Choice", most: 200 },
  { id: "checkbox", label: "Choose several", group: "Choice", most: 200 },
  { id: "dropdown", label: "Drop-down list", group: "Choice", most: 200 },
  { id: "optin", label: "Agreement to tick", group: "Choice", most: 120 },
] as const;
export type ItemKind = (typeof ITEM_KINDS)[number]["id"];
export type FlowItem = { kind: ItemKind; text: string; required?: boolean; options?: string[] };
export type FlowScreen = { title: string; items: FlowItem[]; button: string };

export const isWords = (k: ItemKind) => k === "heading" || k === "subheading" || k === "body";
export const hasOptions = (k: ItemKind) => k === "radio" || k === "checkbox" || k === "dropdown";

/** Meta's own list */
export const FLOW_CATEGORIES = [["SIGN_UP", "Sign up"], ["SIGN_IN", "Sign in"], ["APPOINTMENT_BOOKING", "Appointment booking"], ["LEAD_GENERATION", "Lead generation"], ["CONTACT_US", "Contact us"], ["CUSTOMER_SUPPORT", "Customer support"], ["SURVEY", "Survey"], ["OTHER", "Other"]] as const;
export const MOST_SCREENS = 8, MOST_ITEMS = 20, MOST_OPTIONS = 20, NAME_LETTERS = 200;

/** The same starting points as in Meta's WhatsApp Manager */
export const FLOW_STARTS: { id: string; label: string; category: string; screens: FlowScreen[] }[] = [
  { id: "default", label: "Default", category: "OTHER", screens: [{ title: "Welcome", button: "Send", items: [{ kind: "heading", text: "Hello!" }, { kind: "body", text: "Please answer this question." }, { kind: "text", text: "Your name", required: true }] }] },
  { id: "purchase", label: "Collect purchase interest", category: "LEAD_GENERATION", screens: [
    { title: "Join now", button: "Continue", items: [{ kind: "heading", text: "Get early access" }, { kind: "text", text: "Name", required: true }, { kind: "email", text: "Email", required: true }, { kind: "optin", text: "I agree to get offers on WhatsApp." }] },
    { title: "Your interest", button: "Send", items: [{ kind: "checkbox", text: "What do you like?", required: true, options: ["New products", "Offers", "Events"] }, { kind: "dropdown", text: "When to buy?", options: ["This week", "This month", "Later"] }] },
  ] },
  { id: "feedback", label: "Get feedback", category: "SURVEY", screens: [{ title: "Your feedback", button: "Send", items: [{ kind: "heading", text: "How was it?" }, { kind: "radio", text: "Would you recommend us?", required: true, options: ["Yes", "Maybe", "No"] }, { kind: "textarea", text: "What can we do better?" }] }] },
  { id: "survey", label: "Send a survey", category: "SURVEY", screens: [
    { title: "Question 1 of 3", button: "Continue", items: [{ kind: "radio", text: "How did you find us?", required: true, options: ["Friends", "Instagram", "Google", "Other"] }] },
    { title: "Question 2 of 3", button: "Continue", items: [{ kind: "radio", text: "How often do you buy?", required: true, options: ["Every week", "Every month", "Less often"] }] },
    { title: "Question 3 of 3", button: "Send", items: [{ kind: "checkbox", text: "What matters to you?", required: true, options: ["Price", "Quality", "Fast delivery", "Service"] }] },
  ] },
  { id: "support", label: "Customer support", category: "CUSTOMER_SUPPORT", screens: [{ title: "Get help", button: "Send", items: [{ kind: "text", text: "Name", required: true }, { kind: "text", text: "Order number" }, { kind: "dropdown", text: "Topic", required: true, options: ["Order status", "Return or refund", "Payment", "Something else"] }, { kind: "textarea", text: "What happened?", required: true }] }] },
];

const t = (v: unknown, n: number) => String(v ?? "").replace(/\r/g, "").trim().slice(0, n);
const cut = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);

/** The clean screens, or what is wrong with them. */
export function cleanScreens(raw: unknown): FlowScreen[] | string {
  if (!Array.isArray(raw) || !raw.length) return "Make at least one screen.";
  if (raw.length > MOST_SCREENS) return `A flow can have up to ${MOST_SCREENS} screens.`;
  const out: FlowScreen[] = [];
  for (const [i, s] of raw.entries()) {
    const at = `Screen ${i + 1}`, title = t(s?.title, 30), button = t(s?.button, 35);
    if (!title) return `${at}: write a title.`;
    if (!button) return `${at}: write the text of the button.`;
    if (!Array.isArray(s.items) || !s.items.length) return `${at}: add a text or a question.`;
    if (s.items.length > MOST_ITEMS) return `${at}: use up to ${MOST_ITEMS} texts and questions.`;
    const items: FlowItem[] = [];
    for (const x of s.items) {
      const kind = ITEM_KINDS.find((k) => k.id === x?.kind);
      if (!kind) return `${at}: something is wrong with a question.`;
      const text = t(x.text, kind.most);
      if (!text) return `${at}: write the words for "${kind.label}".`;
      const item: FlowItem = { kind: kind.id, text };
      if (!isWords(kind.id)) item.required = !!x.required;
      if (hasOptions(kind.id)) {
        const options = [...new Set((Array.isArray(x.options) ? x.options : []).map((o: unknown) => t(o, 30)).filter(Boolean))] as string[];
        if (options.length < 2) return `${at}: "${cut(text, 40)}" needs at least two different choices.`;
        if (options.length > MOST_OPTIONS) return `${at}: "${cut(text, 40)}" can have up to ${MOST_OPTIONS} choices.`;
        item.options = options;
      }
      items.push(item);
    }
    if (items.filter((x) => x.kind === "optin").length > 5) return `${at}: use up to 5 agreements to tick.`;
    out.push({ title, button, items });
  }
  if (!out.some((s) => s.items.some((x) => !isWords(x.kind)))) return "Add at least one question, so the customer can answer.";
  return out;
}

/** Meta wants letters only in the name of a screen */
export const screenId = (i: number) => `SCREEN_${String.fromCharCode(65 + i)}`;
/** Each question's place, its name at Meta and its words */
const questions = (screens: FlowScreen[]) => screens.flatMap((s, i) => s.items.flatMap((item, k) => (isWords(item.kind) ? [] : [{ screen: i, name: `s${i}_q${k}`, item }])));

const FIELD = { text: ["TextInput", 20], textarea: ["TextArea", 20], email: ["TextInput", 20], phone: ["TextInput", 20], number: ["TextInput", 20], date: ["DatePicker", 40], radio: ["RadioButtonsGroup", 30], checkbox: ["CheckboxGroup", 30], dropdown: ["Dropdown", 20], optin: ["OptIn", 120] } as const;
const WORDS = { heading: "TextHeading", subheading: "TextSubheading", body: "TextBody" } as const;

function part(item: FlowItem, name: string): any[] {
  if (isWords(item.kind)) return [{ type: WORDS[item.kind as keyof typeof WORDS], text: item.text }];
  const [type, most] = FIELD[item.kind as keyof typeof FIELD], long = item.text.length > most;
  return [
    // A long question stands above its box in full
    ...(long ? [{ type: "TextBody", text: item.text }] : []),
    {
      type, name, label: long ? "Your answer" : item.text, required: !!item.required,
      ...(type === "TextInput" ? { "input-type": item.kind } : {}),
      ...(item.options ? { "data-source": item.options.map((title, i) => ({ id: String(i), title })) } : {}),
    },
  ];
}

/** The flow in Meta's own language (Flow JSON). The answers travel from screen to screen, and the last one sends them. */
export function metaFlowJson(screens: FlowScreen[]) {
  const all = questions(screens);
  return {
    version: "7.3",
    screens: screens.map((s, i) => {
      const before = all.filter((q) => q.screen < i), last = i === screens.length - 1;
      const example = (q: (typeof all)[number]) => (q.item.kind === "checkbox" ? { type: "array", items: { type: "string" }, __example__: [] } : q.item.kind === "optin" ? { type: "boolean", __example__: false } : { type: "string", __example__: "Example" });
      const payload = Object.fromEntries([...before.map((q) => [q.name, `\${data.${q.name}}`]), ...all.filter((q) => q.screen === i).map((q) => [q.name, `\${form.${q.name}}`])]);
      return {
        id: screenId(i), title: s.title, data: Object.fromEntries(before.map((q) => [q.name, example(q)])),
        ...(last ? { terminal: true, success: true } : {}),
        layout: { type: "SingleColumnLayout", children: [
          ...s.items.flatMap((item, k) => part(item, `s${i}_q${k}`)),
          { type: "Footer", label: s.button, "on-click-action": last ? { name: "complete", payload } : { name: "navigate", next: { type: "screen", name: screenId(i + 1) }, payload } },
        ] },
      };
    }),
  };
}

export type FlowAnswer = { q: string; a: string };
/** What the customer sent, with the words of the questions. Flows made in WhatsApp Manager have no saved questions, so their own names are used. */
export function flowAnswers(screens: FlowScreen[] | null, raw: Record<string, unknown>): FlowAnswer[] {
  const plain = (v: unknown): string => (v === undefined || v === null ? "" : typeof v === "boolean" ? (v ? "Yes" : "No") : Array.isArray(v) ? v.map(plain).join(", ") : typeof v === "object" ? JSON.stringify(v) : String(v));
  if (screens) {
    return questions(screens).map(({ name, item }) => {
      const word = (x: unknown) => item.options?.[Number(x)] ?? String(x), v = raw[name];
      return { q: item.text, a: (item.options && v !== undefined && v !== null && v !== "" ? (Array.isArray(v) ? v.map(word).join(", ") : word(v)) : plain(v)).slice(0, 2000) };
    });
  }
  // WhatsApp Manager calls them "screen_0_Your_name_1" and choices "0_Yes"
  const choice = (v: unknown) => (typeof v === "string" ? v.replace(/^\d+_/, "") : v);
  return Object.entries(raw).filter(([k]) => k !== "flow_token").slice(0, 100).map(([k, v]) => ({
    q: (k.replace(/^screen_\d+_/, "").replace(/_\d+$/, "").replace(/_/g, " ").trim() || k).slice(0, 200),
    a: plain(Array.isArray(v) ? v.map(choice) : choice(v)).slice(0, 2000),
  }));
}
/** The flow in a reply: "flow:<Meta's id>:…" (lib/commerce.ts) */
export const flowOfToken = (token: unknown) => /^flow:(\d{5,30}):/.exec(String(token || ""))?.[1] || "";
