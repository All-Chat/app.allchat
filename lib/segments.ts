/* eslint-disable @typescript-eslint/no-explicit-any */
/* Segment evaluator — turns a SegmentDefinition into a list of contacts.
 *
 * Everyone is matched on the last 10 digits of their phone number, the same
 * way /api/contacts does, so "919876543210" and "9876543210" are one person.
 * Data from other collections (messages, campaign reports, orders, …) is only
 * loaded when a condition actually needs it, and cached for the whole run. */

import mongoose from "mongoose";
import Contact from "@/models/Contact";
import User from "@/models/User";
import Message from "@/models/Message";
import CampaignReport from "@/models/CampaignReport";
import DripEnrollment from "@/models/DripEnrollment";
import LeadType from "@/models/LeadType";
import FormResponse from "@/models/FormResponse";
import Order from "@/models/Order";
import Appointment from "@/models/Appointment";
import OptNumber from "@/models/OptNumber";
import AppointmentSettings from "@/models/AppointmentSettings";
import { addDays, partsInTz } from "@/lib/appointments";
import Segment from "@/models/Segment";
import {
  SEGMENT_FIELD_MAP, conditionReady,
  type SegmentCondition, type SegmentDefinition,
} from "@/lib/segment-fields";

export interface SegmentMember { phone: string; name: string; tags: string[] }

interface Member {
  key: string;
  phone: string;
  name: string;
  tags: string[];
  createdAt: Date | null;
  saved: boolean;
}

type Pred = (m: Member) => boolean;
const DAY = 86_400_000;

export function phoneKey(p: any): string {
  const d = String(p ?? "").replace(/\D/g, "");
  return d.length > 10 ? d.slice(-10) : d;
}

/** The signed-in user plus everyone in the same tenant group (same rule as /api/contacts). */
export async function getScopeUserIds(userId: string): Promise<mongoose.Types.ObjectId[]> {
  const ids: mongoose.Types.ObjectId[] = [new mongoose.Types.ObjectId(userId)];
  const me: any = await User.findById(userId).select("isTenant tenantId parentTenantId").lean();
  if (!me) return ids;
  const tenant = me.isTenant ? me.tenantId || String(me._id) : me.parentTenantId || null;
  if (!tenant) return ids;
  const [owner, subs] = await Promise.all([
    User.findOne({ tenantId: tenant, isTenant: true }).select("_id").lean<any>(),
    User.find({ parentTenantId: tenant }).select("_id").lean<any[]>(),
  ]);
  for (const u of [owner, ...subs]) {
    if (u && !ids.some((i) => i.equals(u._id))) ids.push(u._id);
  }
  return ids;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isUnknown = (n: any) => !n || !String(n).trim() || String(n).trim().toLowerCase() === "unknown";

/* ---------- small matchers ---------- */
function textMatch(raw: string, op: string, value: any, digits = false): boolean {
  const norm = (s: any) => (digits ? String(s ?? "").replace(/\D/g, "") : String(s ?? "").trim().toLowerCase());
  const s = norm(raw);
  const v = norm(value);
  switch (op) {
    case "contains": return s.includes(v);
    case "not_contains": return !s.includes(v);
    case "equals": return s === v;
    case "not_equals": return s !== v;
    case "starts_with": return s.startsWith(v);
    case "ends_with": return s.endsWith(v);
    case "is_empty": return !s;
    case "is_not_empty": return !!s;
  }
  return false;
}

function numberMatch(n: number, op: string, a: any, b: any): boolean {
  const x = Number(a), y = Number(b);
  switch (op) {
    case "eq": return n === x;
    case "neq": return n !== x;
    case "gt": return n > x;
    case "gte": return n >= x;
    case "lt": return n < x;
    case "lte": return n <= x;
    case "between": return n >= Math.min(x, y) && n <= Math.max(x, y);
  }
  return false;
}

function dayStart(v: any) { const d = new Date(v); d.setHours(0, 0, 0, 0); return d.getTime(); }
function dayEnd(v: any) { const d = new Date(v); d.setHours(23, 59, 59, 999); return d.getTime(); }

function dateMatch(d: Date | null | undefined, op: string, a: any, b: any): boolean {
  const t = d ? new Date(d).getTime() : null;
  const cutoff = Date.now() - Number(a) * DAY;
  switch (op) {
    case "ever": return t != null;
    case "never": return t == null;
    case "on": return t != null && t >= dayStart(a) && t <= dayEnd(a);
    case "in_last_days": return t != null && t >= cutoff;
    case "not_in_last_days": return t == null || t < cutoff;
    case "more_than_days_ago": return t != null && t < cutoff;
    case "after": return t != null && t >= dayStart(a);
    case "before": return t != null && t <= dayEnd(a);
    case "between": {
      if (t == null) return false;
      const lo = Math.min(dayStart(a), dayStart(b)), hi = Math.max(dayEnd(a), dayEnd(b));
      return t >= lo && t <= hi;
    }
  }
  return false;
}

/** in_any / in_all / in_none / in_anything / in_nothing over a key → set-of-ids map. */
function listMatch(set: Set<string> | undefined, op: string, vals: string[]): boolean {
  const has = (id: string) => !!set?.has(id);
  switch (op) {
    case "in_any": case "has_any": return vals.some(has);
    case "in_all": return vals.every(has);
    case "in_none": case "has_none": return !vals.some(has);
    case "in_anything": return !!set && set.size > 0;
    case "in_nothing": return !set || set.size === 0;
  }
  return false;
}

const LIST_NEEDS_ALL = new Set(["in_anything", "in_nothing"]);
const toObjectIds = (vals: string[]) => vals.filter((v) => mongoose.isValidObjectId(v)).map((v) => new mongoose.Types.ObjectId(v));

/* ---------- evaluation context (caches loaded data) ---------- */
class Ctx {
  userIds: mongoose.Types.ObjectId[];
  strIds: string[];
  private cache = new Map<string, Promise<any>>();
  private segmentCache = new Map<string, Promise<Map<string, Member>>>();

  constructor(userIds: mongoose.Types.ObjectId[]) {
    this.userIds = userIds;
    this.strIds = userIds.map(String);
  }

  once<T>(key: string, fn: () => Promise<T>): Promise<T> {
    if (!this.cache.has(key)) this.cache.set(key, fn());
    return this.cache.get(key)!;
  }

  contacts() {
    return this.once("contacts", async () => {
      const rows = await Contact.find({ userId: { $in: this.userIds } }).select("phone name tags createdAt").lean<any[]>();
      const map = new Map<string, Member>();
      for (const r of rows) {
        const key = phoneKey(r.phone);
        if (!key) continue;
        const prev = map.get(key);
        const tags = [...new Set([...(prev?.tags || []), ...((r.tags || []) as string[])])];
        map.set(key, {
          key, phone: prev?.phone || String(r.phone).replace(/\D/g, ""),
          name: !isUnknown(prev?.name) ? prev!.name : isUnknown(r.name) ? "" : r.name,
          tags, createdAt: prev?.createdAt || r.createdAt || null, saved: true,
        });
      }
      return map;
    });
  }

  messageStats() {
    return this.once("msg", async () => {
      const rows = await Message.aggregate([
        { $match: { userId: { $in: this.userIds }, source: { $ne: "test" } } },
        { $group: {
          _id: "$phone",
          name: { $max: "$contactName" },
          lastIn: { $max: { $cond: [{ $eq: ["$direction", "in"] }, "$createdAt", null] } },
          lastOut: { $max: { $cond: [{ $eq: ["$direction", "out"] }, "$createdAt", null] } },
          inCount: { $sum: { $cond: [{ $eq: ["$direction", "in"] }, 1, 0] } },
          outCount: { $sum: { $cond: [{ $eq: ["$direction", "out"] }, 1, 0] } },
          failed: { $sum: { $cond: [{ $and: [{ $eq: ["$direction", "out"] }, { $in: ["$status", ["failed", "invalid", "undelivered"]] }] }, 1, 0] } },
          statuses: { $addToSet: { $cond: [{ $eq: ["$direction", "out"] }, "$status", null] } },
        } },
      ]).allowDiskUse(true);
      const map = new Map<string, any>();
      for (const r of rows) {
        const key = phoneKey(r._id);
        if (!key) continue;
        const p = map.get(key);
        const max = (a: any, b: any) => (!a ? b : !b ? a : a > b ? a : b);
        const statuses = new Set<string>((r.statuses || []).filter(Boolean).map((s: string) => (["invalid", "undelivered"].includes(s) ? "failed" : s)));
        // a read message was also delivered and sent
        if (statuses.has("read")) statuses.add("delivered");
        if (statuses.has("delivered")) statuses.add("sent");
        map.set(key, p ? {
          phone: p.phone, name: p.name || r.name,
          lastIn: max(p.lastIn, r.lastIn), lastOut: max(p.lastOut, r.lastOut),
          inCount: p.inCount + r.inCount, outCount: p.outCount + r.outCount, failed: p.failed + r.failed,
          statuses: new Set([...p.statuses, ...statuses]),
        } : { phone: String(r._id).replace(/\D/g, ""), name: r.name, lastIn: r.lastIn, lastOut: r.lastOut, inCount: r.inCount, outCount: r.outCount, failed: r.failed, statuses });
      }
      return map;
    });
  }

  campaignStats() {
    return this.once("cstats", async () => {
      const rows = await CampaignReport.aggregate([
        { $match: { userId: { $in: this.userIds } } },
        { $group: { _id: "$phone", name: { $max: "$name" }, count: { $sum: 1 }, lastReply: { $max: "$repliedAt" } } },
      ]).allowDiskUse(true);
      const map = new Map<string, { phone: string; name: string; count: number; lastReply: Date | null }>();
      for (const r of rows) {
        const key = phoneKey(r._id);
        if (!key) continue;
        const p = map.get(key);
        map.set(key, p
          ? { ...p, name: p.name || r.name, count: p.count + r.count, lastReply: !p.lastReply ? r.lastReply : !r.lastReply ? p.lastReply : p.lastReply > r.lastReply ? p.lastReply : r.lastReply }
          : { phone: String(r._id).replace(/\D/g, ""), name: r.name || "", count: r.count, lastReply: r.lastReply || null });
      }
      return map;
    });
  }

  /** key → set of campaign ids where the given thing happened. */
  campaignSets(kind: string, ids: string[] | null) {
    return this.once(`camp:${kind}:${ids ? ids.slice().sort().join(",") : "*"}`, async () => {
      const match: any = { userId: { $in: this.userIds } };
      if (ids) match.campaignId = { $in: toObjectIds(ids) };
      if (kind === "delivered") match.$or = [{ deliveredAt: { $ne: null } }, { status: { $in: ["delivered", "read", "replied"] } }];
      if (kind === "read") match.$or = [{ readAt: { $ne: null } }, { status: { $in: ["read", "replied"] } }];
      if (kind === "replied") match.$or = [{ repliedAt: { $ne: null } }, { "replies.0": { $exists: true } }, { status: "replied" }];
      if (kind === "clicked") match.clicks = { $gt: 0 };
      if (kind === "failed") match.status = { $in: ["failed", "invalid", "undelivered"] };
      const rows = await CampaignReport.aggregate([
        { $match: match },
        { $group: { _id: "$phone", ids: { $addToSet: "$campaignId" } } },
      ]).allowDiskUse(true);
      return groupedToSets(rows);
    });
  }

  dripSets(status: string | null, ids: string[] | null) {
    return this.once(`drip:${status}:${ids ? ids.slice().sort().join(",") : "*"}`, async () => {
      const match: any = { userId: { $in: this.userIds } };
      if (ids) match.campaignId = { $in: toObjectIds(ids) };
      if (status) match.status = status;
      const rows = await DripEnrollment.aggregate([
        { $match: match },
        { $group: { _id: "$phone", ids: { $addToSet: "$campaignId" } } },
      ]).allowDiskUse(true);
      return groupedToSets(rows);
    });
  }

  leadTypeSets() {
    return this.once("leads", async () => {
      const rows = await LeadType.find({ userId: { $in: this.userIds } }).select("_id contacts.phone").lean<any[]>();
      const map = new Map<string, Set<string>>();
      for (const lt of rows) for (const c of lt.contacts || []) add(map, phoneKey(c.phone), String(lt._id));
      return map;
    });
  }

  formSets() {
    return this.once("forms", async () => {
      const rows = await FormResponse.find({ userId: { $in: this.strIds }, phone: { $nin: [null, ""] } }).select("formId phone").lean<any[]>();
      const map = new Map<string, Set<string>>();
      for (const r of rows) add(map, phoneKey(r.phone), String(r.formId));
      return map;
    });
  }

  orderStats() {
    return this.once("orders", async () => {
      const rows = await Order.aggregate([
        { $match: { userId: { $in: this.userIds } } },
        { $group: { _id: "$phone", count: { $sum: 1 }, total: { $sum: { $ifNull: ["$total", 0] } }, last: { $max: "$createdAt" }, statuses: { $addToSet: "$status" } } },
      ]);
      return mergeStats(rows);
    });
  }

  /** Every appointment per contact, plus "today" in the business timezone. */
  appointments() {
    return this.once("appts", async () => {
      const [rows, settings] = await Promise.all([
        Appointment.find({ userId: { $in: this.userIds } }).select("phone date startAt status serviceName createdAt").lean<any[]>(),
        AppointmentSettings.findOne({ userId: { $in: this.userIds } }).select("timezone").lean<any>(),
      ]);
      const map = new Map<string, Appt[]>();
      for (const r of rows) {
        const key = phoneKey(r.phone);
        if (!key) continue;
        if (!map.has(key)) map.set(key, []);
        map.get(key)!.push({ date: String(r.date || ""), startAt: r.startAt ? new Date(r.startAt).getTime() : 0, status: r.status, service: r.serviceName || "", createdAt: r.createdAt || null });
      }
      const tz = settings?.timezone || "Asia/Kolkata";
      let today: string;
      try { today = partsInTz(new Date(), tz).date; } catch { today = new Date().toISOString().slice(0, 10); }
      return { map, today };
    });
  }

  optedOut() {
    return this.once("optout", async () => {
      const rows = await OptNumber.find({ userId: { $in: this.strIds } }).select("phoneNumber").lean<any[]>();
      return new Set(rows.map((r) => phoneKey(r.phoneNumber)).filter(Boolean));
    });
  }

  inboundTextKeys(text: string) {
    return this.once(`txt:${text.toLowerCase()}`, async () => {
      const phones = await Message.distinct("phone", {
        userId: { $in: this.userIds }, direction: "in", text: { $regex: escapeRe(text), $options: "i" },
      });
      return new Set(phones.map(phoneKey).filter(Boolean));
    });
  }

  /** Members of a saved segment (recursive, with loop protection). */
  segmentMembers(id: string, stack: string[]): Promise<Map<string, Member>> {
    if (stack.includes(id)) throw new Error("A segment can't include itself (directly or through another segment).");
    if (!this.segmentCache.has(id)) {
      this.segmentCache.set(id, (async () => {
        if (!mongoose.isValidObjectId(id)) return new Map();
        const seg: any = await Segment.findOne({ _id: id, userId: { $in: this.userIds } }).lean();
        if (!seg) return new Map();
        return run(this, seg, [...stack, id]);
      })());
    }
    return this.segmentCache.get(id)!;
  }
}

interface Appt { date: string; startAt: number; status: string; service: string; createdAt: Date | null }

/** Does one appointment fit a date operator? Dates compare on the business-day string. */
function apptDateMatch(a: Appt, op: string, v: any, v2: any, today: string, now: number): boolean {
  switch (op) {
    case "ever": return true;
    case "today": return a.date === today;
    case "tomorrow": return a.date === addDays(today, 1);
    case "in_next_days": return a.startAt >= now && a.date <= addDays(today, Number(v));
    case "in_last_days": return a.startAt <= now && a.date >= addDays(today, -Number(v));
    case "on": return a.date === String(v);
    case "after": return a.date >= String(v);
    case "before": return a.date <= String(v);
    case "between": {
      const [lo, hi] = [String(v), String(v2)].sort();
      return a.date >= lo && a.date <= hi;
    }
  }
  return false;
}

const APPT_FILTERS: Record<string, (a: Appt, now: number) => boolean> = {
  appt_any: () => true,
  appt_upcoming: (a, now) => a.status === "booked" && a.startAt >= now,
  appt_booked: (a) => a.status === "booked",
  appt_completed: (a) => a.status === "completed",
  appt_cancelled: (a) => a.status === "cancelled",
  appt_no_show: (a) => a.status === "no_show",
};

function add(map: Map<string, Set<string>>, key: string, id: string) {
  if (!key) return;
  let s = map.get(key);
  if (!s) map.set(key, (s = new Set()));
  s.add(id);
}

function groupedToSets(rows: any[]) {
  const map = new Map<string, Set<string>>();
  for (const r of rows) for (const id of r.ids || []) add(map, phoneKey(r._id), String(id));
  return map;
}

function mergeStats(rows: any[]) {
  const map = new Map<string, { count: number; total: number; last: Date | null; statuses: Set<string> }>();
  for (const r of rows) {
    const key = phoneKey(r._id);
    if (!key) continue;
    const p = map.get(key);
    const statuses = new Set<string>((r.statuses || []).filter(Boolean));
    map.set(key, p
      ? { count: p.count + r.count, total: p.total + r.total, last: !p.last ? r.last : !r.last ? p.last : p.last > r.last ? p.last : r.last, statuses: new Set([...p.statuses, ...statuses]) }
      : { count: r.count, total: r.total, last: r.last || null, statuses });
  }
  return map;
}

/* ---------- condition → predicate ---------- */
async function predicate(ctx: Ctx, c: SegmentCondition, stack: string[]): Promise<Pred> {
  const op = c.operator;
  const vals: string[] = Array.isArray(c.value) ? c.value.map(String) : [];
  const listIds = LIST_NEEDS_ALL.has(op) ? null : vals;

  switch (c.field) {
    case "name": return (m) => textMatch(m.name, op, c.value);
    case "phone": return (m) => textMatch(m.phone, op, c.value, true);
    case "tags": {
      const want = vals.map((v) => v.toLowerCase());
      return (m) => {
        const have = new Set(m.tags.map((t) => t.toLowerCase()));
        if (op === "has_any") return want.some((t) => have.has(t));
        if (op === "has_all") return want.every((t) => have.has(t));
        if (op === "has_none") return !want.some((t) => have.has(t));
        if (op === "is_empty") return have.size === 0;
        if (op === "is_not_empty") return have.size > 0;
        return false;
      };
    }
    case "tag_count": return (m) => numberMatch(m.tags.length, op, c.value, c.value2);
    case "created_at": return (m) => dateMatch(m.createdAt, op, c.value, c.value2);
    case "saved_contact": return (m) => (op === "is_true" ? m.saved : !m.saved);
    case "opted_out": {
      const set = await ctx.optedOut();
      return (m) => (op === "is_true" ? set.has(m.key) : !set.has(m.key));
    }

    case "last_incoming": case "last_outgoing": case "last_activity":
    case "incoming_count": case "outgoing_count": case "failed_count": case "message_status": {
      const stats = await ctx.messageStats();
      return (m) => {
        const s = stats.get(m.key);
        switch (c.field) {
          case "last_incoming": return dateMatch(s?.lastIn, op, c.value, c.value2);
          case "last_outgoing": return dateMatch(s?.lastOut, op, c.value, c.value2);
          case "last_activity": {
            const a = s?.lastIn, b = s?.lastOut;
            return dateMatch(!a ? b : !b ? a : a > b ? a : b, op, c.value, c.value2);
          }
          case "incoming_count": return numberMatch(s?.inCount || 0, op, c.value, c.value2);
          case "outgoing_count": return numberMatch(s?.outCount || 0, op, c.value, c.value2);
          case "failed_count": return numberMatch(s?.failed || 0, op, c.value, c.value2);
          default: return listMatch(s?.statuses, op, vals);
        }
      };
    }
    case "message_text": {
      const set = await ctx.inboundTextKeys(String(c.value || "").trim());
      return (m) => (op === "contains" ? set.has(m.key) : !set.has(m.key));
    }

    case "campaign": case "campaign_delivered": case "campaign_read": case "campaign_replied": case "campaign_clicked": case "campaign_failed": {
      const kind = c.field === "campaign" ? "recipient" : c.field.replace("campaign_", "");
      const map = await ctx.campaignSets(kind, listIds);
      return (m) => listMatch(map.get(m.key), op, vals);
    }
    case "campaign_count": {
      const stats = await ctx.campaignStats();
      return (m) => numberMatch(stats.get(m.key)?.count || 0, op, c.value, c.value2);
    }
    case "campaign_last_reply": {
      const stats = await ctx.campaignStats();
      return (m) => dateMatch(stats.get(m.key)?.lastReply, op, c.value, c.value2);
    }

    case "drip": case "drip_active": case "drip_completed": case "drip_stopped": {
      const status = c.field === "drip" ? null : c.field.replace("drip_", "");
      const map = await ctx.dripSets(status, listIds);
      return (m) => listMatch(map.get(m.key), op, vals);
    }

    case "lead_type": { const map = await ctx.leadTypeSets(); return (m) => listMatch(map.get(m.key), op, vals); }
    case "form": { const map = await ctx.formSets(); return (m) => listMatch(map.get(m.key), op, vals); }

    case "order_count": case "order_total": case "last_order": case "order_status": {
      const stats = await ctx.orderStats();
      return (m) => {
        const s = stats.get(m.key);
        if (c.field === "order_count") return numberMatch(s?.count || 0, op, c.value, c.value2);
        if (c.field === "order_total") return numberMatch(s?.total || 0, op, c.value, c.value2);
        if (c.field === "last_order") return dateMatch(s?.last, op, c.value, c.value2);
        return listMatch(s?.statuses, op, vals);
      };
    }
    case "appt_any": case "appt_upcoming": case "appt_booked": case "appt_completed": case "appt_cancelled": case "appt_no_show":
    case "appointment_count": case "last_appointment": case "appointment_status": case "appointment_service": {
      const { map, today } = await ctx.appointments();
      const now = Date.now();
      return (m) => {
        const all = map.get(m.key) || [];
        if (c.field === "appointment_count") return numberMatch(all.filter((a) => a.status !== "cancelled").length, op, c.value, c.value2);
        if (c.field === "last_appointment") {
          const last = all.reduce<Date | null>((x, a) => (a.createdAt && (!x || a.createdAt > x) ? a.createdAt : x), null);
          return dateMatch(last, op, c.value, c.value2);
        }
        if (c.field === "appointment_status") return listMatch(new Set(all.map((a) => a.status)), op, vals);
        if (c.field === "appointment_service") {
          const v = String(c.value || "").trim().toLowerCase();
          const hit = all.some((a) => (op === "equals" ? a.service.toLowerCase() === v : a.service.toLowerCase().includes(v)));
          return op === "not_contains" ? !hit : hit;
        }
        const list = all.filter((a) => APPT_FILTERS[c.field](a, now));
        if (op === "never") return list.length === 0;
        return list.some((a) => apptDateMatch(a, op, c.value, c.value2, today, now));
      };
    }

    case "segment": {
      const maps = await Promise.all(vals.map((id) => ctx.segmentMembers(id, stack)));
      const byId = new Map(vals.map((id, i) => [id, maps[i]]));
      return (m) => {
        const set = new Set(vals.filter((id) => byId.get(id)!.has(m.key)));
        return listMatch(set, op, vals);
      };
    }
  }
  return () => true;
}

/* ---------- run ---------- */
async function universe(ctx: Ctx, def: SegmentDefinition, stack: string[]): Promise<Map<string, Member>> {
  // Imported segments: start from the union of their members.
  if (def.baseSegments?.length) {
    const out = new Map<string, Member>();
    for (const id of def.baseSegments) {
      for (const [k, m] of await ctx.segmentMembers(String(id), stack)) if (!out.has(k)) out.set(k, m);
    }
    return out;
  }

  const contacts = await ctx.contacts();

  // Uploaded list: just those numbers (tags/names filled in from saved contacts when known).
  if (def.audience === "upload") {
    const out = new Map<string, Member>();
    for (const c of def.staticContacts || []) {
      const key = phoneKey(c.phone);
      if (!key || out.has(key)) continue;
      const saved = contacts.get(key);
      out.set(key, saved
        ? { ...saved, name: c.name || saved.name }
        : { key, phone: String(c.phone).replace(/\D/g, ""), name: c.name || "", tags: [], createdAt: null, saved: false });
    }
    return out;
  }

  const out = new Map(contacts);
  if (def.audience === "contacts") return out;

  // Everyone: also people you have chatted with or sent a campaign to.
  const [msgs, camps] = await Promise.all([ctx.messageStats(), ctx.campaignStats()]);
  for (const [key, s] of msgs) {
    if (!out.has(key)) out.set(key, { key, phone: s.phone, name: isUnknown(s.name) ? "" : s.name, tags: [], createdAt: null, saved: false });
  }
  for (const [key, s] of camps) {
    const prev = out.get(key);
    if (!prev) out.set(key, { key, phone: s.phone, name: isUnknown(s.name) ? "" : s.name, tags: [], createdAt: null, saved: false });
    else if (!prev.name && !isUnknown(s.name)) out.set(key, { ...prev, name: s.name });
  }

  // …and people who booked an appointment, ordered, or are in a lead pipeline.
  const [appts, orders, leads] = await Promise.all([ctx.appointments(), ctx.orderStats(), ctx.leadTypeSets()]);
  for (const key of [...appts.map.keys(), ...orders.keys(), ...leads.keys()]) {
    if (key && !out.has(key)) out.set(key, { key, phone: key, name: "", tags: [], createdAt: null, saved: false });
  }
  return out;
}

async function run(ctx: Ctx, def: SegmentDefinition, stack: string[]): Promise<Map<string, Member>> {
  const base = await universe(ctx, def, stack);

  const excluded = new Set<string>();
  for (const id of def.excludeSegments || []) {
    for (const k of (await ctx.segmentMembers(String(id), stack)).keys()) excluded.add(k);
  }

  const groups = (def.groups || [])
    .map((g) => ({ match: g.match, conditions: (g.conditions || []).filter(conditionReady) }))
    .filter((g) => g.conditions.length > 0);

  const preds = await Promise.all(groups.map(async (g) => ({
    match: g.match,
    preds: await Promise.all(g.conditions.map((c) => predicate(ctx, c, stack))),
  })));

  const groupOk = (g: { match: string; preds: Pred[] }, m: Member) =>
    g.match === "any" ? g.preds.some((p) => p(m)) : g.preds.every((p) => p(m));

  const out = new Map<string, Member>();
  for (const [k, m] of base) {
    if (excluded.has(k)) continue;
    if (preds.length) {
      const ok = def.match === "any" ? preds.some((g) => groupOk(g, m)) : preds.every((g) => groupOk(g, m));
      if (!ok) continue;
    }
    out.set(k, m);
  }
  return out;
}

export const MAX_UPLOAD = 100_000;

/** Clean up a definition coming from the browser. */
export function sanitizeDefinition(body: any): SegmentDefinition {
  const ids = (v: any) => (Array.isArray(v) ? v.map(String).filter((x) => mongoose.isValidObjectId(x)) : []);
  const groups = Array.isArray(body?.groups) ? body.groups : [];
  return {
    audience: body?.audience === "contacts" ? "contacts" : body?.audience === "upload" ? "upload" : "everyone",
    staticContacts: body?.audience === "upload" && Array.isArray(body?.staticContacts)
      ? body.staticContacts.slice(0, MAX_UPLOAD)
          .map((c: any) => ({ phone: String(c?.phone ?? "").replace(/\D/g, ""), name: String(c?.name ?? "").trim().slice(0, 100) }))
          .filter((c: any) => c.phone.length >= 8 && c.phone.length <= 15)
      : [],
    baseSegments: ids(body?.baseSegments),
    excludeSegments: ids(body?.excludeSegments),
    match: body?.match === "any" ? "any" : "all",
    groups: groups.slice(0, 20).map((g: any) => ({
      match: g?.match === "any" ? "any" : "all",
      conditions: (Array.isArray(g?.conditions) ? g.conditions : []).slice(0, 50)
        .filter((c: any) => c && SEGMENT_FIELD_MAP[c.field]?.operators.some((o) => o.id === c.operator))
        .map((c: any) => ({ field: c.field, operator: c.operator, value: c.value ?? null, value2: c.value2 ?? null })),
    })),
  };
}

/** Evaluate a definition. `selfId` blocks a segment from referencing itself. */
export async function evaluateSegment(
  userIds: mongoose.Types.ObjectId[], def: SegmentDefinition, selfId?: string,
): Promise<SegmentMember[]> {
  const ctx = new Ctx(userIds);
  const map = await run(ctx, def, selfId ? [selfId] : []);
  return [...map.values()]
    .map((m) => ({ phone: m.phone, name: m.name, tags: m.tags }))
    .sort((a, b) => (a.name || "~").localeCompare(b.name || "~") || a.phone.localeCompare(b.phone));
}
