/** The WhatsApp onboarding form: its questions, and the check of the answers. Safe for the browser. */
import { emailOk } from "@/lib/gst";
import { ALL_COUNTRIES, fullNumber, numberOk } from "@/lib/phone";

export type Field = {
  key: string;
  label: string;
  /** phone = country and number, file = PDF or picture, image = only a picture */
  type?: "text" | "email" | "url" | "phone" | "area" | "select" | "file" | "image";
  options?: string[];
  optional?: boolean;
  hint?: string;
  max?: number;
};
export type Answers = Record<string, string>;

export const SECTIONS: { title: string; about: string; fields: Field[] }[] = [
  {
    title: "Contact person", about: "Who we talk to while we set up the number.",
    fields: [
      { key: "name", label: "Full name" },
      { key: "phone", label: "Phone number", type: "phone" },
      { key: "email", label: "Email", type: "email" },
    ],
  },
  {
    title: "Business", about: "Write everything exactly as in your official papers. Meta compares it.",
    fields: [
      { key: "legalName", label: "Legal business name" },
      { key: "industry", label: "Industry", type: "select", hint: "Also shown on your WhatsApp profile", options: ["Automotive", "Beauty, spa and salon", "Clothing", "Education", "Entertainment", "Event planning", "Finance and banking", "Food and grocery", "Hotel and lodging", "Medical and health", "Non-profit", "Professional services", "Public service", "Real estate", "Restaurant", "Shopping and retail", "Travel and transport", "Other"] },
      { key: "address", label: "Registered address", type: "area", max: 300 },
      { key: "city", label: "City" },
      { key: "state", label: "State" },
      { key: "pincode", label: "PIN code", max: 12 },
      { key: "country", label: "Country", type: "select", options: ALL_COUNTRIES.map((c) => c.name) },
      { key: "website", label: "Website", type: "url", max: 300, hint: "It must be open to everyone and show your business name" },
      { key: "privacyUrl", label: "Privacy policy page", type: "url", max: 300, hint: "For example www.myshop.in/privacy-policy" },
      { key: "termsUrl", label: "Terms and conditions page", type: "url", max: 300, hint: "For example www.myshop.in/terms" },
      { key: "portfolio", label: "Do you have a Meta business account?", type: "select", options: ["Yes", "No", "Not sure"], hint: "Also called Business Manager or business portfolio" },
    ],
  },
  {
    title: "WhatsApp number", about: "The number and name your customers will see.",
    fields: [
      { key: "waNumber", label: "Number to connect", type: "phone" },
      { key: "usedNow", label: "Where is this number used now?", type: "select", options: ["Not on WhatsApp", "In the normal WhatsApp app", "In the WhatsApp Business app", "On the WhatsApp API with another provider", "Not sure"] },
      { key: "displayName", label: "Display name", max: 75, hint: "It must match your business name, or Meta rejects it" },
      { key: "logoFile", label: "Logo", type: "image", optional: true, hint: "JPG or PNG, square, at least 640 × 640 pixels" },
    ],
  },
  {
    title: "Papers", about: "We use them to set up your Meta business account and your WhatsApp Business Account (WABA). PDF, JPG or PNG, at most 5 MB each.",
    fields: [
      { key: "gstFile", label: "GST certificate", type: "file", optional: true },
      { key: "registrationFile", label: "Business registration", type: "file", optional: true, hint: "If you have no GST: incorporation or Udyam certificate, or shop licence" },
      { key: "addressFile", label: "Proof of address or phone", type: "file", optional: true, hint: "Electricity bill, phone bill or bank statement in the name of the business" },
    ],
  },
];
export const FIELDS = SECTIONS.flatMap((s) => s.fields);
export const FILE_FIELDS = FIELDS.filter((f) => f.type === "file" || f.type === "image");
export const acceptOf = (f: Field) => (f.type === "image" ? "" : "application/pdf,") + "image/jpeg,image/png";
const MAX_MB = 5;
export const MAX_ALL_MB = 25;
/** Why this file can't be taken, "" when it can */
export function fileProblem(f: Field, file: { name: string; size: number }): string {
  if (!(f.type === "image" ? /\.(jpe?g|png)$/i : /\.(pdf|jpe?g|png)$/i).test(file.name)) return `${f.label}: please choose a ${f.type === "image" ? "" : "PDF, "}JPG or PNG file`;
  if (!file.size) return `${f.label}: this file is empty`;
  return file.size > MAX_MB * 1024 * 1024 ? `${f.label}: this file is bigger than ${MAX_MB} MB` : "";
}
/** A web address with https:// in front, "" when it is not one. Only http and https: the admin panel shows it as a link. */
export function webAddress(v: string): string {
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(v) ? v : `https://${v}`);
    return /^https?:$/.test(u.protocol) && !u.username && /^[^.]+(\.[^.]+)+$/.test(u.hostname) && !/^[\d.]+$/.test(u.hostname) ? u.href : "";
  } catch {
    return "";
  }
}
export const maxOf = (f: Field) => f.max || 200;

/** Only known questions stay. `key` says which answer is wrong. */
export function readAnswers(raw: unknown): { answers: Answers } | { key: string; message: string } {
  const from = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const answers: Answers = {};
  for (const f of FIELDS) {
    if (FILE_FIELDS.includes(f)) continue;
    const bad = (message: string) => ({ key: f.key, message: `${f.label.replace("?", "")}: ${message}` });
    const given = from[f.key];
    let v = typeof given === "string" ? given.trim() : "";
    if (!v) {
      if (f.optional) continue;
      return bad(f.type === "select" ? "please choose" : "please fill this in");
    }
    if (v.length > maxOf(f)) return bad(`at most ${maxOf(f)} characters`);
    if (f.type === "select" && !f.options?.includes(v)) return bad("please choose from the list");
    if (f.type === "email" && !emailOk(v)) return bad("this email address is not correct");
    if (f.type === "url" && !(v = webAddress(v))) return bad("this web address is not correct");
    if (f.type === "phone") {
      v = fullNumber(v);
      if (!numberOk(v)) return bad("this number is not correct");
    }
    answers[f.key] = v;
  }
  return { answers };
}
