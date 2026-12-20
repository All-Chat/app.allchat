/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Reseller Reports (AllChat admin only).
 *
 * The timeline for a reseller combines:
 *   - ActivityLog: logins, embedded signup attempts, Google connections, deletions,
 *     panel changes (events that aren't stored anywhere else), and
 *   - history read from existing records: accounts, WhatsApp numbers (with setup errors),
 *     templates, campaigns, sheets, integrations, automations, wallet, number requests.
 * It covers the reseller, its own team, its customers and its customers' sub-users.
 */
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import ActivityLog from "@/models/ActivityLog";
import Template from "@/models/Template";
import Campaign from "@/models/Campaign";
import SheetCampaign from "@/models/SheetCampaign";
import SheetConfig from "@/models/SheetConfig";
import SheetSyncConfig from "@/models/SheetSyncConfig";
import IntegrationConnection from "@/models/IntegrationConnection";
import Workflow from "@/models/Workflow";
import Form from "@/models/Form";
import DripCampaign from "@/models/DripCampaign";
import Agent from "@/models/Agent";
import ApiKey from "@/models/ApiKey";
import SettingsRequest from "@/models/SettingsRequest";
import Transaction from "@/models/Transaction";

export type Role = "Reseller" | "Reseller team" | "Customer" | "Customer sub-user";
export type Category = "account" | "login" | "whatsapp" | "templates" | "campaigns" | "sheets" | "integrations" | "automation" | "billing";

export type ReportEvent = {
  id: string;
  at: string;
  userId: string;
  userName: string;
  role: Role;
  category: Category;
  status: "success" | "failed" | "info";
  title: string;
  detail?: string;
  actor?: string;
};

const PER_SOURCE = 1000; // newest records read from each source

const dateOf = (doc: any, field = "createdAt"): Date | null => {
  const v = doc?.[field];
  if (v) {
    const d = new Date(v);
    if (!isNaN(d.getTime())) return d;
  }
  if (field === "createdAt" && doc?._id && mongoose.isValidObjectId(doc._id)) {
    try {
      return new mongoose.Types.ObjectId(String(doc._id)).getTimestamp();
    } catch {}
  }
  return null;
};

// ---------------------------------------------------------------------------
// The accounts that belong to a reseller
// ---------------------------------------------------------------------------
type Member = { _id: string; name: string; role: Role; doc: any };

async function resellerMembers(reseller: any): Promise<Member[]> {
  const rid = String(reseller._id);
  const members: Member[] = [{ _id: rid, name: reseller.name, role: "Reseller", doc: reseller }];

  if (reseller.tenantId) {
    const team: any[] = await User.find({ parentTenantId: reseller.tenantId }).lean();
    for (const u of team) members.push({ _id: String(u._id), name: u.name, role: "Reseller team", doc: u });
  }
  const customers: any[] = await User.find({ resellerId: rid }).lean();
  for (const u of customers) members.push({ _id: String(u._id), name: u.name, role: "Customer", doc: u });
  const tenantIds = customers.filter((c) => c.isTenant && c.tenantId).map((c) => c.tenantId);
  if (tenantIds.length) {
    const subs: any[] = await User.find({ parentTenantId: { $in: tenantIds } }).lean();
    for (const u of subs) members.push({ _id: String(u._id), name: u.name, role: "Customer sub-user", doc: u });
  }
  // De-duplicate (an account can only appear once)
  const seen = new Set<string>();
  return members.filter((m) => (seen.has(m._id) ? false : (seen.add(m._id), true)));
}

// ---------------------------------------------------------------------------
// Reseller list
// ---------------------------------------------------------------------------
export async function listResellers() {
  await connectDB();
  const resellers: any[] = await User.find({ isReseller: true }).sort({ createdAt: -1 }).lean();
  const out = [];
  for (const r of resellers) {
    const members = await resellerMembers(r);
    const ids = members.map((m) => m._id);
    const [templates, campaigns, lastEvent] = await Promise.all([
      Template.countDocuments({ userId: { $in: ids } }),
      Campaign.countDocuments({ userId: { $in: ids } }),
      ActivityLog.findOne({ userId: { $in: ids } }).sort({ createdAt: -1 }).select("createdAt message userName").lean() as any,
    ]);
    const numbers = members.reduce((n, m) => n + ((m.doc.whatsappNumbers || []).length || (m.doc.whatsappPhoneNumberId ? 1 : 0)), 0);
    const failedNumbers = members.reduce((n, m) => n + (m.doc.whatsappNumbers || []).filter((w: any) => w.setupStatus === "FAILED").length, 0);
    out.push({
      _id: String(r._id),
      name: r.name,
      brand: r.whiteLabel?.enabled ? r.whiteLabel.appName || "" : "",
      domain: r.whiteLabel?.enabled ? r.whiteLabel.brandUrl || "" : "",
      accountStatus: r.accountStatus || "active",
      balance: r.balance || 0,
      maxCustomers: r.maxResellerCustomers || 0,
      customers: members.filter((m) => m.role === "Customer").length,
      subUsers: members.filter((m) => m.role === "Customer sub-user" || m.role === "Reseller team").length,
      numbers,
      failedNumbers,
      templates,
      campaigns,
      lastActivity: lastEvent ? { at: lastEvent.createdAt, text: `${lastEvent.userName}: ${lastEvent.message}` } : null,
      createdAt: r.createdAt || null,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Timeline + per-account summary for one reseller
// ---------------------------------------------------------------------------
export type TimelineFilters = {
  category?: string;
  status?: string;
  userId?: string;
  q?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
};

export async function resellerReport(resellerId: string, f: TimelineFilters = {}) {
  await connectDB();
  if (!mongoose.isValidObjectId(resellerId)) return null;
  const reseller: any = await User.findOne({ _id: resellerId, isReseller: true }).lean();
  if (!reseller) return null;
  return buildReport(reseller, f);
}

/** Builds the report for a reseller account document (exported for testing). */
export async function buildReport(reseller: any, f: TimelineFilters = {}) {
  await connectDB();
  const members = await resellerMembers(reseller);
  const byId = new Map(members.map((m) => [m._id, m]));
  const ids = members.map((m) => m._id);
  const events: ReportEvent[] = [];
  const who = (userId: any) => {
    const m = byId.get(String(userId));
    return { userId: String(userId), userName: m?.name || "Deleted account", role: (m?.role || "Customer") as Role };
  };
  const push = (e: Omit<ReportEvent, "userName" | "role" | "id"> & { id?: string }) => {
    if (!e.at) return;
    events.push({ ...who(e.userId), id: e.id || `${e.category}-${e.userId}-${e.at}-${events.length}`, ...e } as ReportEvent);
  };

  // ---- Activity log (also covers accounts that were deleted later) ----
  const logs: any[] = await ActivityLog.find({ $or: [{ userId: { $in: ids } }, { resellerId: String(reseller._id) }] })
    .sort({ createdAt: -1 })
    .limit(3000)
    .lean();
  const loggedCreations = new Set<string>();
  const lastLogin: Record<string, Date> = {};
  for (const l of logs) {
    if (l.type === "recharge") continue; // shown from wallet transactions instead
    if (l.type === "user_created") loggedCreations.add(String(l.userId));
    if (l.type === "login" && l.status === "success" && !lastLogin[l.userId]) lastLogin[l.userId] = l.createdAt;
    const category: Category =
      l.type === "login" ? "login" : l.type === "embedded_signup" ? "whatsapp" : l.type.startsWith("template") ? "templates" : l.type.startsWith("campaign") ? "campaigns" : l.type === "google_sheets" ? "sheets" : "account";
    events.push({
      id: String(l._id),
      at: new Date(l.createdAt).toISOString(),
      userId: String(l.userId),
      userName: byId.get(String(l.userId))?.name || l.userName || "Deleted account",
      role: (byId.get(String(l.userId))?.role || "Customer") as Role,
      category,
      status: l.status || "info",
      title: l.message || l.type,
      actor: l.actorName || undefined,
    });
  }

  // ---- Accounts and WhatsApp numbers ----
  for (const m of members) {
    const u = m.doc;
    const created = dateOf(u);
    if (created && !loggedCreations.has(m._id)) {
      push({ userId: m._id, at: created.toISOString(), category: "account", status: "success", title: `${m.role} account ${u.name} created` });
    }
    const nums: any[] = u.whatsappNumbers || [];
    for (const n of nums) {
      const label = n.displayPhoneNumber || n.verifiedName || n.name || n.whatsappPhoneNumberId || "a number";
      const added = dateOf(n, "addedAt") || dateOf(n, "createdAt");
      if (added) push({ userId: m._id, at: added.toISOString(), category: "whatsapp", status: "success", title: `WhatsApp number ${label} added`, detail: `Source: ${n.source || "manual"}` });
      const err = n.setupError || n.registrationError || n.subscriptionError || n.creditLineError || n.pinbotEmbeddedDetailError;
      if (n.setupStatus === "FAILED" || err) {
        const at = dateOf(n, "updatedAt") || dateOf(n, "setupStartedAt") || added;
        if (at) push({ userId: m._id, at: at.toISOString(), category: "whatsapp", status: "failed", title: `Number ${label} setup failed`, detail: err || "Setup failed" });
      }
      const done = dateOf(n, "setupCompletedAt");
      if (done) push({ userId: m._id, at: done.toISOString(), category: "whatsapp", status: "success", title: `Number ${label} is ready` });
    }
    if (!nums.length && u.whatsappPhoneNumberId && created) {
      push({ userId: m._id, at: (dateOf(u, "updatedAt") || created).toISOString(), category: "whatsapp", status: "info", title: "WhatsApp number set up (manual credentials)", detail: `Phone ID ${u.whatsappPhoneNumberId}` });
    }
  }

  const idQuery = { userId: { $in: ids } };
  const newest = (q: any) => q.sort({ createdAt: -1 }).limit(PER_SOURCE).lean();
  const [templates, campaigns, sheetCampaigns, sheetConfigs, sheetSyncs, integrations, workflows, forms, drips, agents, apiKeys, requests, txns] = await Promise.all([
    newest(Template.find(idQuery).select("userId name category status error createdAt updatedAt")),
    newest(Campaign.find(idQuery).select("userId name templateName totalMessages sentCount failedCount status createdAt completedAt")),
    newest(SheetCampaign.find(idQuery).select("userId name templateName createdAt")),
    newest(SheetConfig.find(idQuery).select("userId sheetUrl createdAt")),
    newest(SheetSyncConfig.find(idQuery).select("userId name lastRunStatus createdAt")),
    newest(IntegrationConnection.find(idQuery).select("userId appId enabled createdAt")),
    Workflow.find(idQuery).select("userId name active").sort({ _id: -1 }).limit(PER_SOURCE).lean(),
    newest(Form.find(idQuery).select("userId name createdAt")),
    newest(DripCampaign.find(idQuery).select("userId name status createdAt")),
    newest(Agent.find(idQuery).select("userId name createdAt")),
    newest(ApiKey.find(idQuery).select("userId name revokedAt createdAt")),
    newest(SettingsRequest.find(idQuery).select("userId requestType name status adminNote createdAt")),
    newest(Transaction.find({ ...idQuery, type: { $in: ["recharge", "debit", "refund"] } }).select("userId type amount description createdAt")),
  ]);

  for (const t of templates as any[]) {
    const at = dateOf(t);
    const st = String(t.status || "").toUpperCase();
    if (at) push({ userId: t.userId, at: at.toISOString(), category: "templates", status: st === "REJECTED" ? "failed" : "success", title: `Template ${t.name} created`, detail: [t.category, st, t.error].filter(Boolean).join(" · ") });
  }
  for (const c of campaigns as any[]) {
    const at = dateOf(c);
    if (at) push({ userId: c.userId, at: at.toISOString(), category: "campaigns", status: "success", title: `Campaign ${c.name || c.templateName} created`, detail: `${c.totalMessages || 0} recipients · template ${c.templateName || "-"}` });
    const done = dateOf(c, "completedAt");
    if (done) push({ userId: c.userId, at: done.toISOString(), category: "campaigns", status: (c.failedCount || 0) > 0 && !(c.sentCount || 0) ? "failed" : "success", title: `Campaign ${c.name || c.templateName} finished`, detail: `${c.sentCount || 0} sent · ${c.failedCount || 0} failed` });
  }
  for (const s of sheetCampaigns as any[]) { const at = dateOf(s); if (at) push({ userId: s.userId, at: at.toISOString(), category: "sheets", status: "success", title: `Sheet campaign ${s.name || s.templateName} created` }); }
  for (const s of sheetConfigs as any[]) { const at = dateOf(s); if (at) push({ userId: s.userId, at: at.toISOString(), category: "sheets", status: "success", title: "Google Sheet connected for import", detail: s.sheetUrl ? String(s.sheetUrl).slice(0, 120) : undefined }); }
  for (const s of sheetSyncs as any[]) { const at = dateOf(s); if (at) push({ userId: s.userId, at: at.toISOString(), category: "sheets", status: s.lastRunStatus === "failed" ? "failed" : "success", title: `Sheet sync ${s.name || ""} set up`.trim(), detail: s.lastRunStatus ? `Last run: ${s.lastRunStatus}` : undefined }); }
  for (const i of integrations as any[]) { const at = dateOf(i); if (at) push({ userId: i.userId, at: at.toISOString(), category: "integrations", status: "success", title: `Integration ${i.appId} connected`, detail: i.enabled ? "On" : "Off" }); }
  for (const w of workflows as any[]) { const at = dateOf(w); if (at) push({ userId: w.userId, at: at.toISOString(), category: "automation", status: "success", title: `Workflow ${w.name || ""} created`.trim(), detail: w.active ? "Active" : "Inactive" }); }
  for (const x of forms as any[]) { const at = dateOf(x); if (at) push({ userId: x.userId, at: at.toISOString(), category: "automation", status: "success", title: `Form ${x.name || ""} created`.trim() }); }
  for (const d of drips as any[]) { const at = dateOf(d); if (at) push({ userId: d.userId, at: at.toISOString(), category: "campaigns", status: "success", title: `Drip campaign ${d.name || ""} created`.trim(), detail: d.status }); }
  for (const a of agents as any[]) { const at = dateOf(a); if (at) push({ userId: a.userId, at: at.toISOString(), category: "automation", status: "success", title: `AI agent ${a.name || ""} created`.trim() }); }
  for (const k of apiKeys as any[]) { const at = dateOf(k); if (at) push({ userId: k.userId, at: at.toISOString(), category: "integrations", status: k.revokedAt ? "info" : "success", title: `API key ${k.name || ""} created`.trim(), detail: k.revokedAt ? "Revoked" : undefined }); }
  for (const r of requests as any[]) {
    const at = dateOf(r);
    const st = String(r.status || "pending");
    if (at) push({ userId: r.userId, at: at.toISOString(), category: "whatsapp", status: st === "rejected" ? "failed" : st === "approved" ? "success" : "info", title: `Requested to ${r.requestType === "edit" ? "edit" : "add"} WhatsApp number ${r.name || ""}`.trim(), detail: `Status: ${st}${r.adminNote ? ` · ${r.adminNote}` : ""}` });
  }
  for (const t of txns as any[]) {
    const at = dateOf(t);
    if (at) push({ userId: t.userId, at: at.toISOString(), category: "billing", status: "success", title: t.description || `${t.type} ₹${Number(t.amount || 0).toFixed(2)}`, detail: `${t.type === "debit" ? "−" : "+"}₹${Number(t.amount || 0).toFixed(2)}` });
  }

  // ---- Filters ----
  const from = f.from ? new Date(f.from) : null;
  const to = f.to ? new Date(`${f.to}T23:59:59`) : null;
  const q = (f.q || "").trim().toLowerCase();
  let filtered = events.filter((e) => {
    if (f.category && f.category !== "all" && e.category !== f.category) return false;
    if (f.status && f.status !== "all" && e.status !== f.status) return false;
    if (f.userId && f.userId !== "all" && e.userId !== f.userId) return false;
    const at = new Date(e.at);
    if (from && at < from) return false;
    if (to && at > to) return false;
    if (q && !`${e.title} ${e.detail || ""} ${e.userName} ${e.actor || ""}`.toLowerCase().includes(q)) return false;
    return true;
  });
  filtered = filtered.sort((a, b) => (a.at < b.at ? 1 : -1));

  const counts: Record<string, number> = { all: 0, failed: 0 };
  for (const e of events) {
    counts.all++;
    counts[e.category] = (counts[e.category] || 0) + 1;
    if (e.status === "failed") counts.failed++;
  }

  const limit = Math.min(200, Math.max(10, Number(f.limit) || 50));
  const page = Math.max(1, Number(f.page) || 1);
  const total = filtered.length;

  // ---- Per-account summary ----
  const tplCount: Record<string, number> = {};
  for (const t of templates as any[]) tplCount[String(t.userId)] = (tplCount[String(t.userId)] || 0) + 1;
  const campCount: Record<string, number> = {};
  for (const c of campaigns as any[]) campCount[String(c.userId)] = (campCount[String(c.userId)] || 0) + 1;
  const accounts = members.map((m) => ({
    _id: m._id,
    name: m.name,
    role: m.role,
    accountStatus: m.doc.accountStatus || "active",
    createdAt: dateOf(m.doc)?.toISOString() || null,
    planExpiry: m.doc.planExpiry || null,
    balance: m.role === "Customer sub-user" || m.role === "Reseller team" ? null : m.doc.balance || 0,
    numbers: (m.doc.whatsappNumbers || []).length || (m.doc.whatsappPhoneNumberId ? 1 : 0),
    failedNumbers: (m.doc.whatsappNumbers || []).filter((w: any) => w.setupStatus === "FAILED").length,
    templates: tplCount[m._id] || 0,
    campaigns: campCount[m._id] || 0,
    googleSheets: !!m.doc.googleSheetId,
    lastLogin: lastLogin[m._id] ? new Date(lastLogin[m._id]).toISOString() : null,
  }));

  return {
    reseller: {
      _id: String(reseller._id),
      name: reseller.name,
      brand: reseller.whiteLabel?.enabled ? reseller.whiteLabel.appName || "" : "",
      domain: reseller.whiteLabel?.enabled ? reseller.whiteLabel.brandUrl || "" : "",
      balance: reseller.balance || 0,
      maxCustomers: reseller.maxResellerCustomers || 0,
    },
    accounts,
    counts,
    events: filtered.slice((page - 1) * limit, page * limit),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}
