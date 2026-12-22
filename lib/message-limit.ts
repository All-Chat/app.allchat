/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * How many people a WhatsApp number can still start a chat with today.
 *
 * Meta's limit counts DIFFERENT PEOPLE who got a template message outside an open 24h
 * chat window, over the last 24 hours (not from midnight). All numbers of one business
 * share it. Meta gives the limit but not the used part, so we count it from our messages.
 */
import CampaignReport from "@/models/CampaignReport";
import Message from "@/models/Message";
import User from "@/models/User";
import { Job } from "@/lib/queue";
import { numbersOf, type ScopeNumber } from "@/lib/chat-scope";

const DAY = 24 * 60 * 60 * 1000;
/** "Low" = this share of the limit or less remains. */
export const LOW_SHARE = 0.1;
const NOT_SENT = ["failed", "invalid", "duplicate", "undelivered"];

export interface MessageLimit {
  phoneNumberId: string;
  name: string;
  tier: string | null;
  /** null = Meta didn't tell us the limit. */
  limit: number | null;
  unlimited: boolean;
  used: number;
  left: number | null;
  /** WhatsApp has no fixed reset time: each person frees up 24 hours after the message. */
  firstBackAt: string | null;
  allBackAt: string | null;
}

/** "TIER_2K" -> 2000, "TIER_250" -> 250, "TIER_UNLIMITED" -> Infinity, anything else -> null */
export function tierToNumber(tier: unknown): number | null {
  const t = String(tier || "").toUpperCase();
  if (t.includes("UNLIMITED")) return Infinity;
  const m = t.match(/^TIER_(\d+)(K|M)?$/);
  if (!m) return null;
  return Number(m[1]) * (m[2] === "K" ? 1000 : m[2] === "M" ? 1_000_000 : 1);
}

const tierCache = new Map<string, { tier: string | null; until: number }>();

async function readTier(n: ScopeNumber): Promise<string | null> {
  const hit = tierCache.get(n.phoneNumberId);
  if (hit && hit.until > Date.now()) return hit.tier;
  let tier: string | null = null;
  if (n.token) {
    try {
      const res = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(n.phoneNumberId)}?fields=whatsapp_business_manager_messaging_limit`,
        { headers: { Authorization: `Bearer ${n.token}` }, cache: "no-store", signal: AbortSignal.timeout(5000) },
      );
      const json = await res.json();
      if (res.ok) tier = json.whatsapp_business_manager_messaging_limit || null;
    } catch {
      /* Meta is slow or down: show the used count only */
    }
  }
  tierCache.set(n.phoneNumberId, { tier, until: Date.now() + (tier ? 5 * 60_000 : 60_000) });
  return tier;
}

/** People who use up the limit now, and when each one stops counting (ms). */
export function countStarted(sends: Map<string, number[]>, incoming: Map<string, number[]>): Map<string, number> {
  const out = new Map<string, number>();
  for (const [phone, times] of sends) {
    const ins = incoming.get(phone) || [];
    const counted = times.filter((t) => !ins.some((i) => i <= t && t - i < DAY));
    if (counted.length) out.set(phone, Math.max(...counted) + DAY);
  }
  return out;
}

const digits = (p: unknown) => String(p ?? "").replace(/\D/g, "");

/** `backAt`: person -> when they stop counting. `open`: people in an open 24h chat (free to message). */
interface Usage {
  backAt: Map<string, number>;
  open: Set<string>;
}
const usedCache = new Map<string, { usage: Usage; until: number }>();

async function readUsage(ids: string[], fresh = false): Promise<Usage> {
  const key = ids.slice().sort().join(",");
  const hit = usedCache.get(key);
  if (!fresh && hit && hit.until > Date.now()) return hit.usage;

  const now = Date.now();
  const byPhone = (rows: any[]) => {
    const map = new Map<string, number[]>();
    for (const r of rows) {
      const p = digits(r._id);
      if (p) map.set(p, [...(map.get(p) || []), ...r.times.map((t: any) => new Date(t).getTime())]);
    }
    return map;
  };
  const group = { $group: { _id: "$phone", times: { $push: "$createdAt" } } };
  const sent = { whatsappPhoneNumberId: { $in: ids }, createdAt: { $gte: new Date(now - DAY) }, status: { $nin: NOT_SENT } };
  const [out, inc] = await Promise.all([
    // Test sends only store the type, campaign and sheet sends store the template name too.
    Message.aggregate([{ $match: { ...sent, direction: "out", $or: [{ messageType: "template" }, { templateName: { $nin: [null, ""] } }] } }, group]).allowDiskUse(true),
    Message.aggregate([
      { $match: { whatsappPhoneNumberId: { $in: ids }, createdAt: { $gte: new Date(now - 2 * DAY) }, direction: "in" } },
      group,
    ]).allowDiskUse(true),
  ]);
  const incoming = byPhone(inc);
  const open = new Set<string>();
  for (const [p, times] of incoming) if (times.some((t) => now - t < DAY)) open.add(p);
  const usage = { backAt: countStarted(byPhone(out), incoming), open };
  usedCache.set(key, { usage, until: now + 15_000 });
  return usage;
}

/** Each number together with the other numbers that share its limit (same WhatsApp business account). */
async function sharedIds(numbers: ScopeNumber[]): Promise<Map<string, string[]>> {
  const wabas = [...new Set(numbers.map((n) => n.wabaId).filter(Boolean))];
  const siblings = new Map<string, Set<string>>();
  if (wabas.length) {
    const users: any[] = await User.find({ $or: [{ wabaId: { $in: wabas } }, { "whatsappNumbers.wabaId": { $in: wabas } }] })
      .select("wabaId whatsappPhoneNumberId whatsappNumbers.wabaId whatsappNumbers.whatsappPhoneNumberId")
      .lean();
    const add = (waba: any, id: any) => {
      if (!waba || !id) return;
      if (!siblings.has(waba)) siblings.set(waba, new Set());
      siblings.get(waba)!.add(String(id));
    };
    for (const u of users) {
      add(u.wabaId, u.whatsappPhoneNumberId);
      for (const n of u.whatsappNumbers || []) add(n.wabaId, n.whatsappPhoneNumberId);
    }
  }
  return new Map(numbers.map((n) => [n.phoneNumberId, [...new Set([n.phoneNumberId, ...(siblings.get(n.wabaId) || [])])]]));
}

const iso = (t: number) => (Number.isFinite(t) ? new Date(t).toISOString() : null);

function describe(n: ScopeNumber, tier: string | null, usage: Usage): MessageLimit {
  const max = tierToNumber(tier);
  const unlimited = max === Infinity;
  const limit = max === null || unlimited ? null : max;
  const used = usage.backAt.size;
  let first = Infinity;
  let last = -Infinity;
  for (const t of usage.backAt.values()) {
    if (t < first) first = t;
    if (t > last) last = t;
  }
  return {
    phoneNumberId: n.phoneNumberId,
    name: n.name,
    tier,
    limit,
    unlimited,
    used,
    left: limit === null ? null : Math.max(0, limit - used),
    firstBackAt: iso(first),
    allBackAt: iso(last),
  };
}

export async function getMessageLimits(numbers: ScopeNumber[]): Promise<MessageLimit[]> {
  const shared = await sharedIds(numbers);
  return Promise.all(
    numbers.map(async (n) => {
      const [tier, usage] = await Promise.all([readTier(n), readUsage(shared.get(n.phoneNumberId)!)]);
      return describe(n, tier, usage);
    }),
  );
}

/* ------------------------------------------------- before sending */

export interface LimitCheck {
  /** over = not enough left, low = enough but almost nothing remains after it, unknown = Meta gave no limit */
  status: "ok" | "low" | "over" | "unknown";
  /** New people this send would count. People in an open chat, or already counted today, are free. */
  need: number;
  left: number;
  leftAfter: number;
  limit: number | null;
  /** Messages other running campaigns still have to send. */
  reserved: number;
  /** When enough of the limit is back for this send (null = more people than the whole limit). */
  enoughAt: string | null;
  message: string;
}

const nf = (v: number) => v.toLocaleString("en-IN");

export async function checkLimit(n: ScopeNumber, phones: unknown[], skipCampaign = ""): Promise<LimitCheck> {
  const ids = (await sharedIds([n])).get(n.phoneNumberId)!;
  const [tier, usage] = await Promise.all([readTier(n), readUsage(ids, true)]);
  const { limit, unlimited, used } = describe(n, tier, usage);
  const isNew = (p: string) => p && !usage.backAt.has(p) && !usage.open.has(p);
  const mine = new Set(phones.map(digits).filter(isNew));
  const need = mine.size;
  if (limit === null) return { status: unlimited ? "ok" : "unknown", need, left: 0, leftAfter: 0, limit, reserved: 0, enoughAt: null, message: "" };

  // Two campaigns started together must not both use the same remaining messages.
  const jobs: any[] = await Job.find({ queue: "campaign-processing", status: { $in: ["pending", "processing"] }, "data.PHONE_NUMBER_ID": { $in: ids } }).select("data.campaignId").lean();
  const others = [...new Set(jobs.map((j) => String(j.data?.campaignId)))].filter((id) => id !== skipCampaign);
  const waiting: string[] = others.length ? await CampaignReport.distinct("phone", { campaignId: { $in: others }, status: { $in: ["pending", "queued"] } }) : [];
  const reserved = new Set(waiting.map(digits).filter((p) => isNew(p) && !mine.has(p))).size;

  const left = Math.max(0, limit - used - reserved);
  const leftAfter = left - need;
  const base = { need, left, leftAfter: Math.max(0, leftAfter), limit, reserved, enoughAt: null as string | null };
  if (need && leftAfter < 0) {
    const missing = -leftAfter;
    if (need <= limit) {
      const times = [...usage.backAt.values()].sort((a, b) => a - b);
      base.enoughAt = iso(times[Math.min(missing, times.length) - 1] ?? NaN);
    }
    return { ...base, status: "over", message: `This needs ${nf(need)} messages but only ${nf(left)} are left in your daily WhatsApp limit. Remove at least ${nf(missing)} ${missing === 1 ? "person" : "people"}, or wait for the limit to come back.` };
  }
  if (need && leftAfter <= limit * LOW_SHARE)
    return { ...base, status: "low", message: `You are low on your daily limit. After this only ${nf(leftAfter)} of ${nf(limit)} messages will be left.` };
  return { ...base, status: "ok", message: "" };
}

/** The number a campaign is sent from: its chosen sender, or the account's default. */
export function campaignNumber(campaign: any, user: any, payer?: any): ScopeNumber | null {
  const own = numbersOf(user);
  const all = [...own, ...(payer ? numbersOf(payer) : [])];
  const sender = String(campaign?.senderPhoneId || "");
  const picked = user?.whatsappNumbers?.find((x: any) => String(x._id) === sender)?.whatsappPhoneNumberId || sender;
  const id = picked || user?.whatsappPhoneNumberId || payer?.whatsappPhoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID;
  const n = all.find((x) => x.phoneNumberId === id);
  if (!n) return null;
  return { ...n, token: n.token || user?.whatsappAccessToken || payer?.whatsappAccessToken || process.env.META_ACCESS_TOKEN || "", wabaId: n.wabaId || user?.wabaId || payer?.wabaId || "" };
}

/** Checks only the people a campaign has not sent to yet, so resuming a half-finished one works. */
export async function checkCampaign(campaign: any, n: ScopeNumber): Promise<LimitCheck> {
  const done = new Set(await CampaignReport.distinct("phone", { campaignId: campaign._id, status: { $nin: ["pending", "queued"] } }));
  return checkLimit(n, (campaign.phoneNumbers || []).filter((p: string) => !done.has(p)), String(campaign._id));
}

/** For one message (chat, test send): the reason it can't go now, or null. Never blocks because of an error here. */
export async function singleSendBlocked(n: ScopeNumber, phone: string): Promise<string | null> {
  try {
    const c = await checkLimit(n, [phone]);
    return c.status === "over" ? "Your daily WhatsApp limit is used up, so a new chat can't be started now. See Settings for when it comes back." : null;
  } catch (e: any) {
    console.error("[message limit]", e?.message);
    return null;
  }
}
