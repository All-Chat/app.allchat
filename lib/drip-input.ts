/* eslint-disable @typescript-eslint/no-explicit-any */
// Shared request parsing for creating and editing drip campaigns.
import Contact from "@/models/Contact";
import { getOptOutSet, isOptedOut } from "@/lib/drip";

export const MAX_STEPS = 20;
export const MAX_CONTACTS = 50000;

/** Clean + validate the steps sent by the Create/Edit page. */
export function parseDripSteps(raw: any): { steps: any[]; error?: undefined } | { steps?: undefined; error: string } {
  const steps = (Array.isArray(raw) ? raw : []).map((s: any, i: number) => ({
    id: String(s.id || `step_${i + 1}`),
    type: s.type === "text" ? "text" : "template",
    delayValue: Math.max(0, Number(s.delayValue) || 0),
    delayUnit: ["minutes", "hours", "days"].includes(s.delayUnit) ? s.delayUnit : "days",
    sendTime: s.delayUnit === "days" && /^\d{1,2}:\d{2}$/.test(s.sendTime || "") ? s.sendTime : "",
    templateName: String(s.templateName || ""),
    templateCategory: String(s.templateCategory || "MARKETING").toUpperCase(),
    languageCode: String(s.languageCode || "en"),
    headerFormat: String(s.headerFormat || "").toUpperCase(),
    mediaUrl: String(s.mediaUrl || ""),
    variables: Array.isArray(s.variables) ? s.variables.map((v: any) => String(v ?? "")) : [],
    bodyText: String(s.bodyText || ""),
    buttons: Array.isArray(s.buttons) ? s.buttons.map((b: any) => String(b || "").trim()).filter(Boolean).slice(0, 10) : [],
    text: String(s.text || ""),
  }));
  if (steps.length === 0) return { error: "Add at least one step" };
  if (steps.length > MAX_STEPS) return { error: `A drip campaign can have at most ${MAX_STEPS} steps` };
  if (new Set(steps.map((s) => s.id)).size !== steps.length) return { error: "Two steps have the same ID — please reload the page" };
  for (const [i, s] of steps.entries()) {
    if (s.type === "template" && !s.templateName) return { error: `Step ${i + 1}: choose a template` };
    if (s.type === "template" && s.variables.some((v: string) => !v.trim())) return { error: `Step ${i + 1}: fill every template variable` };
    if (s.type === "template" && ["IMAGE", "VIDEO", "DOCUMENT"].includes(s.headerFormat) && !s.mediaUrl)
      return { error: `Step ${i + 1}: this template needs a ${s.headerFormat.toLowerCase()} URL` };
    if (s.type === "text" && !s.text.trim()) return { error: `Step ${i + 1}: write the message` };
  }
  return { steps };
}

/** Dedupe contacts and drop opted-out / excluded-tag / already-enrolled numbers. */
export async function prepareContacts(
  userId: string,
  rawContacts: any[],
  fieldNames: string[],
  excludeTags: string[],
  alreadyIn: Set<string> = new Set()
) {
  const optOut = await getOptOutSet(userId);
  const excluded = new Set<string>();
  if (excludeTags.length) {
    const rows = await Contact.find({ userId, tags: { $in: excludeTags } }).select("phone").lean<any[]>();
    rows.forEach((r) => excluded.add(String(r.phone).replace(/\D/g, "")));
  }

  const seen = new Set<string>(alreadyIn);
  const contacts: { phone: string; name: string; fields: Record<string, string> }[] = [];
  let optedOut = 0;
  for (const c of Array.isArray(rawContacts) ? rawContacts : []) {
    const phone = String(c?.phone || "").replace(/\D/g, "");
    if (phone.length < 7 || seen.has(phone)) continue;
    seen.add(phone);
    if (excluded.has(phone)) continue;
    if (isOptedOut(optOut, phone)) { optedOut++; continue; }
    const fields: Record<string, string> = {};
    for (const f of fieldNames) if (c?.fields?.[f] != null) fields[f] = String(c.fields[f]).slice(0, 500);
    contacts.push({ phone, name: String(c?.name || "").trim(), fields });
    if (contacts.length >= MAX_CONTACTS) break;
  }
  return { contacts, optedOut };
}

/** Google Sheet settings from the Create/Edit page (null when not using a sheet). */
export function parseSheetSource(raw: any, rowCount: number) {
  if (!raw?.url) return null;
  const s = {
    url: String(raw.url).trim(),
    phoneCol: String(raw.phoneCol || ""),
    nameCol: String(raw.nameCol || ""),
    countryCode: String(raw.countryCode || "91").replace(/\D/g, "") || "91",
    autoSync: !!raw.autoSync,
    intervalValue: Math.max(1, Number(raw.intervalValue) || 5),
    intervalUnit: raw.intervalUnit === "hours" ? "hours" : "minutes",
    lastSyncedAt: new Date(),
    lastSyncStatus: `OK · ${rowCount} rows loaded`,
    lastAdded: 0,
  };
  if (!/docs\.google\.com\/spreadsheets\/d\//.test(s.url) || !s.phoneCol) return { error: "Google Sheet: check the link and choose the phone column" } as const;
  return s;
}
