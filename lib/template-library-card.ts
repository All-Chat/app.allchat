/* eslint-disable @typescript-eslint/no-explicit-any */
/** One ready-made template of Meta's library, as the page shows it. Safe for the browser. */
export type LibraryButton = { type: string; text: string; url: string; phone: string };
export type LibraryCard = {
  name: string; language: string; category: string; topic: string; usecase: string; industry: string[];
  header: string; body: string; example: string; footer: string; buttons: LibraryButton[];
  /** False when it has a kind of button that only Meta's own page can set up */
  usable: boolean;
};

const s = (v: unknown) => (typeof v === "string" ? v : "");

/** null = nothing that can be shown */
export function libraryCard(x: any): LibraryCard | null {
  const body = s(x?.body);
  if (!s(x?.name) || !body) return null;
  const examples: string[] = Array.isArray(x.body_params) ? x.body_params.map(String) : [];
  // Boxes are numbers or names; the examples come in the order of the text
  const order = [...new Set(body.match(/\{\{[^}]+\}\}/g) || [])];
  const buttons: LibraryButton[] = (Array.isArray(x.buttons) ? x.buttons : []).map((b: any) => ({ type: s(b?.type).toUpperCase(), text: s(b?.text), url: s(b?.url), phone: s(b?.phone_number) }));
  return {
    name: x.name, language: s(x.language), category: s(x.category).toUpperCase() || "UTILITY", topic: s(x.topic), usecase: s(x.usecase),
    industry: Array.isArray(x.industry) ? x.industry.map(String) : s(x.industry) ? [x.industry] : [],
    header: s(x.header), body, footer: s(x.footer), buttons,
    example: order.reduce((text, box, i) => (examples[i] ? text.split(box).join(examples[i]) : text), body),
    usable: buttons.every((b) => ["URL", "PHONE_NUMBER", "QUICK_REPLY", "OTP"].includes(b.type)),
  };
}

/** "ORDER_MANAGEMENT" becomes "Order management" */
export const plainWord = (code: string) => code.charAt(0).toUpperCase() + code.slice(1).toLowerCase().replace(/_/g, " ");
