/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Who clicked a link in a WhatsApp message.
 *
 * WhatsApp doesn't report link clicks, so the button (or link) opens our own short address
 * first, which notes the click and forwards to the real page:
 *  - Template button: the approved URL is <site>/r/<code>/{{1}} and every message must fill {{1}}.
 *    All places that send templates go through withTrackedButtons() for that.
 *  - Link inside a campaign's message boxes: replaced with <site>/r/v/<token>.
 * Uses relative imports because the background workers load it too.
 */
import crypto from "crypto";
import TrackedButton from "../models/TrackedButton";
import TrackedLink from "../models/TrackedLink";
import User from "../models/User";

const ABC = "abcdefghijkmnpqrstuvwxyz23456789";
const randomId = (n: number) => Array.from(crypto.randomBytes(n), (b) => ABC[b % ABC.length]).join("");

/** The dashboard's public address (same order as the Facebook login uses). */
export function linkBaseUrl() {
  return (process.env.META_PUBLIC_URL || process.env.NEXTAUTH_URL || process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/+$/, "");
}

/** Only normal web addresses can be a destination. */
export function cleanTarget(url: unknown): string | null {
  try {
    const u = new URL(String(url || "").trim());
    return (u.protocol === "https:" || u.protocol === "http:") && u.hostname ? u.toString() : null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------ template buttons */

const BUTTON_URL = /\/r\/([a-z0-9]{8})\/\{\{\s*1\s*\}\}$/;

const buttonsOf = (components: any): any[] =>
  (Array.isArray(components) ? components : []).find((c: any) => String(c?.type).toUpperCase() === "BUTTONS")?.buttons || [];

/**
 * For buttons the user marked "Track clicks": save their links (not active yet) and change
 * `metaComponents` to the address Meta should approve. Offer codes are saved the same way, because
 * WhatsApp wants them again with every message. Returns the new codes.
 */
export async function prepareTrackedButtons(o: { components: any[]; metaComponents: any[]; userId: string; wabaId: string; name: string; language: string; card?: number }): Promise<string[]> {
  const wanted = buttonsOf(o.components);
  const meta = buttonsOf(o.metaComponents);
  const codes: string[] = [];
  for (let index = 0; index < wanted.length; index++) {
    const b = wanted[index];
    const own = { userId: o.userId, wabaId: String(o.wabaId), templateName: o.name.toLowerCase(), language: o.language, index, card: o.card ?? null };
    if (String(b.type).toUpperCase() === "COPY_CODE") {
      const code = randomId(8);
      await TrackedButton.create({ ...own, code, kind: "code", target: String([b.example].flat()[0]) });
      codes.push(code);
      continue;
    }
    if (String(b.type).toUpperCase() !== "URL" || b.trackClicks !== true || !meta[index]) continue;
    const base = linkBaseUrl();
    if (!/^https:\/\//.test(base)) throw new Error("Click tracking needs your live https address (NEXTAUTH_URL) to be set.");
    const target = /\{\{/.test(b.url || "") ? null : cleanTarget(b.url);
    if (!target) throw new Error(`Enter a full link like https://example.com for the button "${b.text}" to track clicks.`);
    const code = randomId(8);
    await TrackedButton.create({ ...own, code, label: b.text || "", target });
    codes.push(code);
    meta[index].url = `${base}/r/${code}/{{1}}`;
    meta[index].example = [`${base}/r/${code}/example`];
  }
  return codes;
}

/** After Meta accepted the template: these are now its tracked buttons (none = tracking is off). */
export async function activateTrackedButtons(o: { codes: string[]; wabaId: string; name: string; language: string }) {
  await TrackedButton.updateMany({ wabaId: String(o.wabaId), templateName: o.name.toLowerCase(), language: o.language, code: { $nin: o.codes } }, { $set: { active: false } });
  if (o.codes.length) await TrackedButton.updateMany({ code: { $in: o.codes } }, { $set: { active: true } });
  buttonCache.clear();
}

export const discardTrackedButtons = async (codes: string[]) => {
  if (codes.length) await TrackedButton.deleteMany({ code: { $in: codes }, active: false });
};

/** Templates read from Meta show our tracking address: put the user's own link back for the screen. */
export async function showOriginalLinks<T extends { components?: any[] }>(templates: T[]): Promise<T[]> {
  const codes = new Set<string>();
  for (const t of templates) for (const b of buttonsOf(t.components)) codes.add(BUTTON_URL.exec(b.url || "")?.[1] || "");
  codes.delete("");
  if (!codes.size) return templates;
  const rows: any[] = await TrackedButton.find({ code: { $in: [...codes] } }).select("code target").lean();
  const targets = new Map(rows.map((r) => [r.code, r.target]));
  return templates.map((t) => ({
    ...t,
    components: t.components?.map((c: any) => {
      if (String(c?.type).toUpperCase() !== "BUTTONS") return c;
      return {
        ...c,
        buttons: (c.buttons || []).map((b: any) => {
          const target = targets.get(BUTTON_URL.exec(b.url || "")?.[1] || "");
          if (!target) return b;
          const { example: _example, ...rest } = b;
          return { ...rest, url: target, trackClicks: true };
        }),
      };
    }),
  }));
}

/** True for a button URL that is ours, so its {{1}} is filled automatically when sending. */
export const isTrackedButtonUrl = (url: unknown) => BUTTON_URL.test(String(url || ""));

/* --------------------------------------------------------------- sending */

const wabaCache = new Map<string, { value: string; until: number }>();
const buttonCache = new Map<string, { value: any[]; until: number }>();

async function wabaOf(phoneNumberId: string): Promise<string> {
  const hit = wabaCache.get(phoneNumberId);
  if (hit && hit.until > Date.now()) return hit.value;
  const user: any = await User.findOne({ $or: [{ "whatsappNumbers.whatsappPhoneNumberId": phoneNumberId }, { whatsappPhoneNumberId: phoneNumberId }] })
    .select("wabaId whatsappNumbers.whatsappPhoneNumberId whatsappNumbers.wabaId")
    .lean();
  const own = user?.whatsappNumbers?.find((n: any) => n.whatsappPhoneNumberId === phoneNumberId)?.wabaId;
  const value = String(own || user?.wabaId || process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || "");
  wabaCache.set(phoneNumberId, { value, until: Date.now() + 5 * 60_000 });
  return value;
}

type Source = { campaignId?: any; reportId?: any };

/** The {{1}} values for this template's tracked buttons: one private link per person. [] when there are none. */
export async function trackedButtonParams(phoneNumberId: string, templateName: string, language: string, phone: string, source: Source = {}): Promise<any[]> {
  const wabaId = await wabaOf(String(phoneNumberId));
  if (!wabaId || !templateName) return [];
  const name = String(templateName).toLowerCase();
  const key = `${wabaId}|${name}|${language}`;
  let hit = buttonCache.get(key);
  if (!hit || hit.until < Date.now()) {
    const value = await TrackedButton.find({ wabaId, templateName: name, language, active: true }).sort({ index: 1 }).lean();
    hit = { value, until: Date.now() + 20_000 };
    buttonCache.set(key, hit);
  }
  if (!hit.value.length) return [];
  const place = (b: any) => ({ type: "button", index: String(b.index), ...(b.card == null ? {} : { card: b.card }) });
  const offers = hit.value.filter((b) => b.kind === "code").map((b) => ({ ...place(b), sub_type: "copy_code", parameters: [{ type: "coupon_code", coupon_code: b.target }] }));
  const docs = hit.value.filter((b) => b.kind !== "code").map((b) => ({
    token: randomId(12),
    target: b.target,
    label: b.label,
    index: b.index,
    card: b.card ?? null,
    phone: String(phone).replace(/\D/g, ""),
    phoneNumberId: String(phoneNumberId),
    templateName: name,
    campaignId: source.campaignId || null,
    reportId: source.reportId || null,
  }));
  if (docs.length) await TrackedLink.insertMany(docs);
  return [...offers, ...docs.map((d) => ({ ...place(d), sub_type: "url", parameters: [{ type: "text", text: d.token }] }))];
}

/**
 * Put the button values into a message's components, unless the sender already filled that button.
 * On a carousel card our own link always wins: Meta approved our address, so another value would open nothing.
 */
export function mergeButtonParams(components: any[] | undefined, params: any[]): any[] {
  const list = components || [];
  const taken = new Set(list.filter((c) => c?.type === "button").map((c) => String(c.index)));
  const cards = params.filter((p) => p.card != null);
  const filled = !cards.length ? list : list.map((c) => (c?.type !== "carousel" ? c : {
    ...c,
    cards: (c.cards || []).map((k: any) => {
      const mine = cards.filter((p) => p.card === k.card_index);
      return { ...k, components: [...(k.components || []).filter((x: any) => x.type !== "button" || !mine.some((p) => p.index === String(x.index))), ...mine.map(({ card: _card, ...p }) => p)] };
    }),
  }));
  return [...filled, ...params.filter((p) => p.card == null && !taken.has(p.index))];
}

/** Call on every WhatsApp payload before it is sent. Payloads without tracked buttons are unchanged. */
export async function withTrackedButtons<T extends Record<string, any>>(phoneNumberId: string, payload: T, source: Source = {}): Promise<T> {
  const t = payload?.template;
  if (payload?.type !== "template" || !t?.name) return payload;
  try {
    const params = await trackedButtonParams(phoneNumberId, t.name, t.language?.code || "en", payload.to, source);
    return params.length ? { ...payload, template: { ...t, components: mergeButtonParams(t.components, params) } } : payload;
  } catch (e: any) {
    console.error("[link tracking] could not prepare buttons:", e?.message);
    return payload;
  }
}

const URL_IN_TEXT = /https?:\/\/[^\s<>"']+/gi;

/** Replace web links inside a campaign's message boxes with this person's own link. */
export async function trackVariableLinks(variables: string[], phone: string, source: Source & { phoneNumberId: string; templateName: string }): Promise<string[]> {
  const base = linkBaseUrl();
  if (!/^https?:\/\//.test(base)) return variables;
  const docs: any[] = [];
  const out = variables.map((v) =>
    String(v).replace(URL_IN_TEXT, (raw) => {
      const tail = /[.,!?;:)\]]+$/.exec(raw)?.[0] || "";
      const target = cleanTarget(tail ? raw.slice(0, -tail.length) : raw);
      if (!target || target.startsWith(`${base}/r/`)) return raw;
      const token = randomId(12);
      docs.push({
        token, target, phone: String(phone).replace(/\D/g, ""), label: "Link in message", phoneNumberId: source.phoneNumberId,
        templateName: source.templateName, campaignId: source.campaignId || null, reportId: source.reportId || null,
      });
      return `${base}/r/v/${token}${tail}`;
    }),
  );
  if (!docs.length) return variables;
  try {
    await TrackedLink.insertMany(docs);
    return out;
  } catch (e: any) {
    console.error("[link tracking] could not save links:", e?.message);
    return variables; // the normal links still work
  }
}
