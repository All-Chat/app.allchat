/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * "Tell me about new leads" on a pipeline (Lead Management, the bell). A worker looks at the pipeline itself every few
 * seconds, so every way a lead can come in is covered: WhatsApp keywords, lead ads, workflows, other apps, by hand.
 * Leads that come together are told in one alert.
 */
import LeadType from "@/models/LeadType";
import User from "@/models/User";
import { Cache } from "@/lib/queue";
import { addAlert } from "@/lib/alerts";
import { checkLimit, incrementUsage } from "@/lib/limits";

/** Looked at twice, so a lead saved at the same moment as a look is never missed */
const OVERLAP_MS = 2 * 60_000;
const DAY = 24 * 3600_000;

/** The admin can switch this off for an account; its sub-users then don't have it either. */
export async function leadAlertsAllowed(user: any): Promise<boolean> {
  if (!user || user.leadAlerts === false) return false;
  if (!user.parentTenantId) return true;
  return !(await User.exists({ tenantId: user.parentTenantId, isTenant: true, leadAlerts: false }));
}

type Lead = { name: string; phone: string; from: string };

const sameName = (a: unknown, b: unknown) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
const phoneText = (p: string) => `+${p.replace(/\D/g, "")}`;

export function leadAlertText(pipeline: string, leads: Lead[]) {
  const one = (l: Lead) => (l.name && l.name.replace(/\D/g, "") !== l.phone.replace(/\D/g, "") ? `${l.name} (${phoneText(l.phone)})` : phoneText(l.phone));
  if (leads.length === 1) return { title: `New lead in ${pipeline}`, text: `${one(leads[0])} came from ${leads[0].from}.` };
  const more = leads.length > 3 ? ` and ${leads.length - 3} more` : "";
  return { title: `${leads.length} new leads in ${pipeline}`, text: `${leads.slice(0, 3).map(one).join(", ")}${more}.` };
}

async function checkPipeline(p: any) {
  const now = Date.now();
  const since = new Date(p.alert?.since || now);
  const owner: any = await User.findById(p.userId).select("isTenant tenantId parentTenantId leadAlerts accountStatus").lean();
  if (!owner) return;

  // A lead given to a team member is saved in that member's own pipeline with the same name
  const match = owner.isTenant && p.tenantId ? { $or: [{ _id: p._id }, { tenantId: p.tenantId }] } : { _id: p._id };
  const rows: any[] = await LeadType.aggregate([
    { $match: { ...match, "contacts.createdAt": { $gt: since } } },
    { $project: { userId: 1, name: 1, contacts: { $filter: { input: "$contacts", as: "c", cond: { $gt: ["$$c.createdAt", since] } } } } },
  ]);

  // The owner of the pipeline is told, and the team member who got the lead
  const told = new Map<string, Lead[]>();
  for (const row of rows) {
    if (String(row._id) !== String(p._id) && !sameName(row.name, p.name)) continue;
    for (const c of row.contacts || []) {
      const lead: Lead = { name: String(c.name || "").trim(), phone: String(c.phone || ""), from: c.source === "Other" ? c.customSource || "another app" : c.source || "WhatsApp" };
      for (const id of new Set([String(p.userId), String(row.userId), ...(c.assignedTo ? [String(c.assignedTo)] : [])])) told.set(id, [...(told.get(id) || []), lead]);
    }
  }

  for (const [userId, leads] of told) {
    const user: any = await User.findById(userId).select("parentTenantId leadAlerts accountStatus").lean();
    if (!user || user.accountStatus === "suspended" || !(await leadAlertsAllowed(user))) continue;
    if (!(await checkLimit(userId, "leadAlerts")).allowed) continue;
    const fresh: Lead[] = [];
    const keys: string[] = [];
    for (const lead of leads) {
      const key = `lead-alert:${userId}:${String(p.name).trim().toLowerCase()}:${lead.phone.replace(/\D/g, "")}`;
      try {
        await Cache.create({ key, value: "1", expireAt: new Date(now + DAY) });
        fresh.push(lead);
        keys.push(key);
      } catch (e: any) {
        if (e?.code !== 11000) throw e; // told already
      }
    }
    if (!fresh.length) continue;
    try {
      await addAlert([userId], { key: `lead:${p._id}:${now}`, kind: "lead", level: "good", link: "/lead-management", ...leadAlertText(p.name, fresh) });
      await incrementUsage(userId, "leadAlerts");
    } catch (e) {
      await Cache.deleteMany({ key: { $in: keys } }).catch(() => {}); // told at the next look
      throw e;
    }
  }
  // Never earlier than the moment the bell was switched on
  await LeadType.updateOne({ _id: p._id, "alert.on": true, "alert.since": p.alert?.since }, { $set: { "alert.since": new Date(Math.max(since.getTime(), now - OVERLAP_MS)) } }, { timestamps: false });
}

export async function checkNewLeads(): Promise<number> {
  const list: any[] = await LeadType.find({ "alert.on": true }).select("userId tenantId name alert").lean();
  for (const p of list) await checkPipeline(p).catch((e) => console.error("[lead alerts]", e?.message));
  return 0;
}
