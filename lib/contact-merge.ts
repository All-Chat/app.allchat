/* eslint-disable @typescript-eslint/no-explicit-any */
/** Finds the same person saved twice (+91 98…, 98…, 9198…) and works out the one contact that stays. No database here. */
import { fullNumber, numberOk } from "@/lib/phone";

const known = (n: unknown) => { const s = String(n ?? "").trim(); return s && s.toLowerCase() !== "unknown" && !/^\+?[\d\s-]+$/.test(s) ? s : ""; };
const time = (d: unknown) => (d ? new Date(d as string).getTime() || 0 : 0);

/** Groups of two or more contacts with the same full number, for one login (each login has its own contacts). */
export function duplicateGroups(contacts: any[]): { phone: string; userId: string; contacts: any[] }[] {
  const map = new Map<string, any[]>();
  for (const c of contacts) {
    const phone = fullNumber(c.phone, "91");
    if (!numberOk(phone)) continue;
    const k = `${c.userId}|${phone}`;
    map.set(k, [...(map.get(k) || []), c]);
  }
  return [...map].filter(([, list]) => list.length > 1).map(([k, list]) => ({ userId: k.split("|")[0], phone: k.split("|")[1], contacts: list }));
}

/** The contact to keep, what it gets, and the ones to remove. The newest details win; nothing that was written is lost. */
export function mergePlan(group: { phone: string; contacts: any[] }) {
  const newest = [...group.contacts].sort((a, b) => time(b.updatedAt) - time(a.updatedAt) || time(b.createdAt) - time(a.createdAt));
  // Phones are unique, so the one that already has the right form must be the one that stays
  const keep = newest.find((c) => c.phone === group.phone) || newest[0];
  const first = (pick: (c: any) => string) => newest.map(pick).find(Boolean) || "";
  const custom: Record<string, unknown> = {};
  for (const c of [...newest].reverse()) for (const [k, v] of Object.entries(c.customFields || {})) if (v !== null && String(v).trim() !== "") custom[k] = v;
  const picture = first((c) => c.profilePicUrl || "");
  return {
    keepId: String(keep._id),
    removeIds: group.contacts.filter((c) => c !== keep).map((c) => String(c._id)),
    set: {
      phone: group.phone, name: first((c) => known(c.name)) || "Unknown", email: first((c) => String(c.email || "").trim()),
      notes: [...new Set(newest.map((c) => String(c.notes || "").trim()).filter(Boolean))].join("\n").slice(0, 5000),
      tags: [...new Set(newest.flatMap((c) => c.tags || []))], customFields: custom, createdAt: new Date(Math.min(...newest.map((c) => time(c.createdAt) || Date.now()))),
      updatedAt: new Date(), ...(picture ? { profilePicUrl: picture } : {}),
    },
  };
}
