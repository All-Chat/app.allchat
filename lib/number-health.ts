/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Watches every connected WhatsApp number and its templates, and tells the owner when Meta lowers the quality,
 * limits or blocks the number, or stops a template. Looked at every 3 hours, and at once when Meta reports a change.
 */
import NumberHealth from "@/models/NumberHealth";
import User from "@/models/User";
import { addAlert } from "@/lib/alerts";

const GRAPH = "https://graph.facebook.com/v24.0";
const RANK: Record<string, number> = { GREEN: 0, YELLOW: 1, RED: 2 };
const BAD_STATUS: Record<string, string> = {
  FLAGGED: "WhatsApp has put a warning on this number because of its low quality. If it doesn't get better, you can message fewer people a day.",
  RESTRICTED: "WhatsApp has limited this number. You can't start new chats until the limit is lifted, but you can still answer customers.",
  BANNED: "WhatsApp has blocked this number. Messages can't be sent from it.",
};
const BAD_TEMPLATE: Record<string, { word: string; why: string }> = {
  REJECTED: { word: "rejected", why: "It can't be sent. Change the text and send it to WhatsApp again." },
  PAUSED: { word: "paused", why: "Many people blocked or reported it, so WhatsApp stopped it for some time. Campaigns with it will fail until then." },
  DISABLED: { word: "switched off", why: "WhatsApp stopped it for good. Please make a new template." },
};
/** The fields Meta sends when one of these changes (WhatsApp webhook) */
export const HEALTH_FIELDS = ["phone_number_quality_update", "message_template_status_update", "message_template_quality_update", "account_update"];

type Num = { id: string; token: string; wabaId: string; name: string; users: Set<string> };

const FIELDS = "name parentTenantId whatsappPhoneNumberId whatsappAccessToken wabaId whatsappNumbers";

/** Every number that has a token, with all accounts it is in and their main accounts. */
async function allNumbers(wabaId?: string): Promise<Num[]> {
  const query: any = { accountStatus: { $ne: "suspended" }, $or: [{ whatsappPhoneNumberId: { $nin: [null, ""] } }, { "whatsappNumbers.0": { $exists: true } }] };
  if (wabaId) query.$or = [{ wabaId }, { "whatsappNumbers.wabaId": wabaId }];
  const users: any[] = await User.find(query).select(FIELDS).lean();
  const parents = [...new Set(users.map((u) => u.parentTenantId).filter(Boolean))];
  const mains: any[] = parents.length ? await User.find({ tenantId: { $in: parents }, isTenant: true }).select("tenantId").lean() : [];
  const mainOf = new Map(mains.map((m) => [String(m.tenantId), String(m._id)]));

  const out = new Map<string, Num>();
  for (const u of users) {
    const list = [...(u.whatsappNumbers || []), { whatsappPhoneNumberId: u.whatsappPhoneNumberId, whatsappAccessToken: u.whatsappAccessToken, wabaId: u.wabaId }];
    for (const n of list) {
      const id = String(n.whatsappPhoneNumberId || "");
      if (!id || !n.whatsappAccessToken || (wabaId && String(n.wabaId) !== wabaId)) continue;
      const have = out.get(id) || { id, token: n.whatsappAccessToken, wabaId: String(n.wabaId || ""), name: n.displayPhoneNumber || n.name || "", users: new Set<string>() };
      have.users.add(String(u._id));
      const main = u.parentTenantId && mainOf.get(String(u.parentTenantId));
      if (main) have.users.add(main);
      out.set(id, have);
    }
  }
  return [...out.values()];
}

/** Null when Meta gave no clear answer: then nothing is changed. */
async function ask(path: string, token: string): Promise<any | null> {
  try {
    const r = await fetch(`${GRAPH}/${path}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(10_000) });
    const d: any = await r.json();
    return r.ok && !d?.error ? d : null;
  } catch {
    return null;
  }
}

async function checkNumber(n: Num) {
  const d = await ask(`${n.id}?fields=display_phone_number,verified_name,quality_rating,status`, n.token);
  if (!d) return;
  const quality = String(d.quality_rating || "").toUpperCase();
  const status = String(d.status || "").toUpperCase();
  const before: any = await NumberHealth.findByIdAndUpdate(n.id, { $set: { quality, status, at: new Date() } }, { upsert: true }).lean();
  const name = d.display_phone_number || n.name;
  const day = new Date().toISOString().slice(0, 10);

  if (BAD_STATUS[status] && before?.status !== status)
    await addAlert([...n.users], {
      key: `number:${n.id}:${status}:${day}`, kind: "number", level: "danger", link: "/settings",
      title: `Problem with your WhatsApp number ${name}`, text: BAD_STATUS[status],
    });

  // The first look only tells about a red number: an old yellow one is no news
  const worse = before ? (RANK[quality] ?? 0) > (RANK[before.quality] ?? 0) : quality === "RED";
  if (worse)
    await addAlert([...n.users], {
      key: `number:${n.id}:${quality}:${day}`, kind: "number", level: quality === "RED" ? "danger" : "warning", link: "/settings",
      title: `The quality of ${name} is now ${quality === "RED" ? "low" : "medium"}`,
      text: "Some people blocked or reported your messages. For a few days, send only to people who know you, and send fewer marketing messages.",
    });
}

async function checkTemplates(wabaId: string, token: string, users: string[]) {
  const bad: string[] = [];
  let path: string | null = `${wabaId}/message_templates?fields=name,language,status&limit=250`;
  for (let page = 0; path && page < 8; page++) {
    const d: any = await ask(path, token);
    if (!d) return;
    for (const t of d.data || []) if (BAD_TEMPLATE[t.status]) bad.push(`${t.name}|${t.language}|${t.status}`);
    const next = d.paging?.next ? d.paging.cursors?.after : null;
    path = next ? `${wabaId}/message_templates?fields=name,language,status&limit=250&after=${encodeURIComponent(next)}` : null;
  }
  const before: any = await NumberHealth.findByIdAndUpdate(`waba:${wabaId}`, { $set: { badTemplates: bad, at: new Date() } }, { upsert: true }).lean();
  if (!before) return; // first look: these are old
  const fresh = bad.filter((b) => !before.badTemplates.includes(b));
  for (const status of Object.keys(BAD_TEMPLATE)) {
    const names = [...new Set(fresh.filter((f) => f.endsWith(`|${status}`)).map((f) => f.split("|")[0]))];
    if (!names.length) continue;
    const { word, why } = BAD_TEMPLATE[status];
    const shown = names.slice(0, 3).map((x) => `"${x}"`).join(", ") + (names.length > 3 ? ` and ${names.length - 3} more` : "");
    await addAlert(users, {
      key: `template:${wabaId}:${status}:${names.join(",").slice(0, 150)}:${new Date().toISOString().slice(0, 10)}`,
      kind: "template", level: status === "PAUSED" ? "warning" : "danger", link: "/dashboard/view-templates",
      title: names.length === 1 ? `Template ${shown} was ${word}` : `${names.length} templates were ${word}`,
      text: names.length === 1 ? why : `${shown}. ${why}`,
    });
  }
}

/** Looks at all numbers, or only at one WhatsApp account when Meta reported a change there. */
export async function checkNumberHealth(wabaId?: string): Promise<number> {
  if (wabaId) {
    const seen: any = await NumberHealth.findById(`waba:${wabaId}`).select("at").lean();
    if (seen && Date.now() - new Date(seen.at).getTime() < 20_000) return 0;
  }
  const users = await alertsOff();
  const numbers = await allNumbers(wabaId);
  const accounts = new Map<string, { token: string; users: Set<string> }>();
  for (const n of numbers) {
    for (const id of users) n.users.delete(id);
    if (!n.wabaId) continue;
    const a = accounts.get(n.wabaId) || { token: n.token, users: new Set<string>() };
    n.users.forEach((u) => a.users.add(u));
    accounts.set(n.wabaId, a);
  }
  const jobs = [...numbers.map((n) => () => checkNumber(n)), ...[...accounts].map(([id, a]) => () => checkTemplates(id, a.token, [...a.users]))];
  // A few at a time, so Meta doesn't slow us down
  const line = jobs.values();
  await Promise.all(
    Array.from({ length: 5 }, async () => {
      for (const job of line) await job().catch((e) => console.error("[health]", e?.message));
    }),
  );
  return jobs.length;
}

const alertsOff = async () => (await User.find({ "alerts.health": false }).select("_id").lean()).map((u: any) => String(u._id));
