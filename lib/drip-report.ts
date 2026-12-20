/* eslint-disable @typescript-eslint/no-explicit-any */
// ============================================================================
// DRIP CAMPAIGN REPORT ROWS + GOOGLE SHEETS
// One row per contact with each step's outcome (sent → delivered → read →
// replied, or failed / skipped / pending) and the first 5 replies per step.
// Used by the Drip Reports page filters, Excel download and Google Sheets.
// ============================================================================
import { google } from "googleapis";
import { googleAppForUser, oauthClientFor } from "@/lib/google-oauth";
import DripEnrollment from "@/models/DripEnrollment";
import Message from "@/models/Message";
import Template from "@/models/Template";
import User from "@/models/User";
import { collectStepReplies, type StepReply } from "@/lib/drip";

export const DRIP_STATUSES = ["replied", "read", "delivered", "sent", "pending", "failed", "skipped", "stopped"] as const;
export type DripStatus = (typeof DRIP_STATUSES)[number];

// Higher = better outcome. "Overall" status is the best outcome across steps.
const RANK: Record<string, number> = { replied: 7, read: 6, delivered: 5, sent: 4, failed: 3, skipped: 2, pending: 1, stopped: 0 };

export type StepCell = { status: DripStatus; at: string | null; error: string; replies: StepReply[] };
export type DripRow = {
  _id: string;
  phone: string;
  name: string;
  fields: Record<string, string>;
  enrollmentStatus: string;
  stopReason: string;
  currentStep: number;
  nextRunAt: string | null;
  createdAt: string | null;
  lastActivity: number; // ms, for "latest first" sorting
  steps: StepCell[];
  overall: DripStatus;
};

// ---------- Build rows (cached briefly: filters/pages re-use the same data) ----------

const cache = new Map<string, { at: number; rows: DripRow[] }>();
const CACHE_MS = 20_000;

export async function buildDripRows(campaign: any, fresh = false): Promise<DripRow[]> {
  const key = String(campaign._id);
  const hit = cache.get(key);
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.rows;

  const enrollments: any[] = await DripEnrollment.find({ campaignId: campaign._id })
    .select("phone name fields history status stopReason currentStep nextRunAt createdAt")
    .sort({ createdAt: 1 })
    .lean();

  // Delivery status of each sent message (WhatsApp receipts update Message.status)
  const wamids = enrollments.flatMap((e) => (e.history || []).map((h: any) => h.wamid).filter(Boolean));
  const statusByWamid = new Map<string, string>();
  for (let i = 0; i < wamids.length; i += 5000) {
    const msgs = await Message.find({ whatsappMessageId: { $in: wamids.slice(i, i + 5000) } }).select("whatsappMessageId status").lean<any[]>();
    msgs.forEach((m) => statusByWamid.set(m.whatsappMessageId, m.status));
  }

  const replies = await collectStepReplies(campaign.userId, enrollments);
  const stepCount = campaign.steps.length;

  const rows: DripRow[] = enrollments.map((e) => {
    const byStep = new Map<number, any>((e.history || []).map((h: any) => [h.stepIndex, h]));
    const rep = replies.get(String(e._id)) || [];
    let lastActivity = new Date(e.createdAt || 0).getTime();

    const steps: StepCell[] = Array.from({ length: stepCount }, (_, i) => {
      const h = byStep.get(i);
      const r = rep[i] || [];
      if (r.length) lastActivity = Math.max(lastActivity, new Date(r[r.length - 1].at).getTime());
      if (!h) return { status: e.status === "stopped" ? "stopped" : "pending", at: null, error: "", replies: r };
      lastActivity = Math.max(lastActivity, new Date(h.at).getTime());
      let status: DripStatus;
      if (h.status === "failed") status = "failed";
      else if (h.status === "skipped") status = "skipped";
      else if (r.length) status = "replied";
      else {
        const s = statusByWamid.get(h.wamid);
        status = s === "read" ? "read" : s === "delivered" ? "delivered" : s === "failed" || s === "undelivered" || s === "invalid" ? "failed" : "sent";
      }
      return { status, at: h.at ? new Date(h.at).toISOString() : null, error: h.error || "", replies: r };
    });

    let overall: DripStatus = steps.reduce<DripStatus>((best, s) => (RANK[s.status] > RANK[best] ? s.status : best), "stopped");
    if (overall === "stopped" && e.status !== "stopped") overall = "pending";

    return {
      _id: String(e._id),
      phone: e.phone,
      name: e.name || "",
      fields: e.fields || {},
      enrollmentStatus: e.status,
      stopReason: e.stopReason || "",
      currentStep: e.currentStep,
      nextRunAt: e.status === "active" && e.nextRunAt ? new Date(e.nextRunAt).toISOString() : null,
      createdAt: e.createdAt ? new Date(e.createdAt).toISOString() : null,
      lastActivity,
      steps,
      overall,
    };
  });

  cache.set(key, { at: Date.now(), rows });
  return rows;
}

export function invalidateDripRows(campaignId: string) {
  cache.delete(String(campaignId));
}

// ---------- Template buttons per step ----------

export async function stepButtons(campaign: any): Promise<string[][]> {
  return Promise.all(
    campaign.steps.map(async (s: any) => {
      if (s.type !== "template") return [];
      if (s.buttons?.length) return s.buttons;
      // Older campaigns: look the template up in the user's saved templates
      const t: any = await Template.findOne({ name: s.templateName, userId: campaign.userId }).lean();
      const comp = t?.components?.find((c: any) => c.type === "BUTTONS" && Array.isArray(c.buttons));
      return (comp?.buttons || []).map((b: any) => (typeof b === "string" ? b : b?.text || "")).filter(Boolean);
    })
  );
}

// ---------- Filtering ----------

export type DripFilter = {
  scope: "all" | number; // which step the status/button filter looks at
  showOnly: string[];
  filterOut: string[];
  button: string; // "all" | "other" | button text
  q: string;
};

const norm = (s: string) => String(s || "").trim().toLowerCase();

export function statusFor(row: DripRow, scope: "all" | number): DripStatus {
  return scope === "all" ? row.overall : row.steps[scope]?.status || "pending";
}

export function filterDripRows(rows: DripRow[], f: DripFilter, buttons: string[][]): DripRow[] {
  const q = f.q.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, "");
  const scopeButtons = new Set(
    (f.scope === "all" ? buttons.flat() : buttons[f.scope] || []).map(norm)
  );

  return rows.filter((r) => {
    if (q) {
      const hit = r.name.toLowerCase().includes(q) || (qDigits && r.phone.includes(qDigits)) ||
        Object.values(r.fields || {}).some((v) => String(v).toLowerCase().includes(q));
      if (!hit) return false;
    }
    const status = statusFor(r, f.scope);
    if (f.showOnly.length && !f.showOnly.includes(status)) return false;
    if (f.filterOut.length && f.filterOut.includes(status)) return false;

    if (f.button !== "all") {
      const texts = (f.scope === "all" ? r.steps.flatMap((s) => s.replies) : r.steps[f.scope]?.replies || []).map((x) => norm(x.text));
      if (f.button === "other") {
        // Replied, but never with one of the template's buttons
        if (!texts.length || texts.some((t) => scopeButtons.has(t))) return false;
      } else if (!texts.includes(norm(f.button))) return false;
    }
    return true;
  });
}

export function statusCounts(rows: DripRow[], scope: "all" | number) {
  const counts: Record<string, number> = Object.fromEntries(DRIP_STATUSES.map((s) => [s, 0]));
  rows.forEach((r) => counts[statusFor(r, scope)]++);
  return counts;
}

// ---------- Flat table (Excel + Google Sheets) ----------

const fmt = (d: any) => (d ? new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
const label = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function dripTable(campaign: any, rows: DripRow[]) {
  const fieldNames: string[] = campaign.fieldNames || [];
  const headers = ["Name", "Phone Number", ...fieldNames, "Overall Status", "Progress", "Contact Status", "Next Message"];
  campaign.steps.forEach((s: any, i: number) => {
    const n = i + 1;
    headers.push(`Step ${n} (${s.type === "template" ? s.templateName : "free text"})`, `Step ${n} Time`, `Step ${n} Error`);
    for (let k = 1; k <= 5; k++) headers.push(`Step ${n} Reply ${k}`, `Step ${n} Reply ${k} Time`);
  });

  const values = rows.map((r) => {
    const replyCount = r.steps.reduce((a, s) => a + s.replies.length, 0);
    const row: string[] = [
      r.name || "N/A",
      `+${r.phone}`,
      ...fieldNames.map((f) => String(r.fields?.[f] ?? "")),
      r.overall === "replied" ? `Replied (${replyCount})` : label(r.overall),
      `${Math.min(r.currentStep, campaign.steps.length)}/${campaign.steps.length}`,
      r.enrollmentStatus === "active" ? "In progress" : r.enrollmentStatus === "completed" ? "Finished" : `Stopped${r.stopReason ? ` (${r.stopReason.replace(/_/g, " ")})` : ""}`,
      fmt(r.nextRunAt),
    ];
    r.steps.forEach((s) => {
      row.push(s.status === "replied" ? `Replied (${s.replies.length})` : label(s.status), fmt(s.at), s.error);
      for (let k = 0; k < 5; k++) row.push(s.replies[k]?.text || "", fmt(s.replies[k]?.at));
    });
    return row;
  });
  return { headers, values };
}

// ---------- Google Sheets ----------

// Uses the same Google app that made the user's connection (client's own or AllChat's)
async function oauthFor(user: any) {
  const client = oauthClientFor(await googleAppForUser(user));
  client.setCredentials({
    access_token: user.googleTokens.access_token,
    refresh_token: user.googleTokens.refresh_token,
    expiry_date: user.googleTokens.expiry_date,
  });
  client.on("tokens", async (tokens) => {
    if (!tokens.access_token) return;
    await User.updateOne(
      { _id: user._id },
      { $set: { "googleTokens.access_token": tokens.access_token, "googleTokens.expiry_date": tokens.expiry_date } }
    ).catch(() => {});
  });
  return client;
}

const colLetter = (i: number) => { let s = ""; for (let n = i; n >= 0; n = Math.floor(n / 26) - 1) s = String.fromCharCode((n % 26) + 65) + s; return s; };
const tabName = (name: string) => (`Drip - ${name}`.replace(/[[\]?/\\*:]/g, " ").trim().slice(0, 95) || "Drip Report");

async function writeTab(sheets: any, spreadsheetId: string, sheetId: number, title: string, headers: string[], values: string[][]) {
  const total = values.length + 1;
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        { updateSheetProperties: { properties: { sheetId, gridProperties: { rowCount: Math.max(total, 1000), columnCount: Math.max(headers.length, 26), frozenRowCount: 1 } }, fields: "gridProperties(rowCount,columnCount,frozenRowCount)" } },
        { repeatCell: { range: { sheetId, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true }, backgroundColor: { red: 0.93, green: 0.97, blue: 0.95 } } }, fields: "userEnteredFormat(textFormat,backgroundColor)" } },
      ],
    },
  });
  const range = `'${title.replace(/'/g, "''")}'`;
  await sheets.spreadsheets.values.clear({ spreadsheetId, range });
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `${range}!A1:${colLetter(headers.length - 1)}${total}`,
    valueInputOption: "RAW",
    requestBody: { values: [headers, ...values] },
  });
  sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: { requests: [{ autoResizeDimensions: { dimensions: { sheetId, dimension: "COLUMNS", startIndex: 0, endIndex: Math.min(headers.length, 12) } } }] },
  }).catch(() => {});
}

/** Combined: a tab named "Drip - <campaign>" inside the user's connected "All Reports" sheet. */
export async function syncDripToCombinedSheet(userId: string, campaign: any, rows: DripRow[]) {
  const user: any = await User.findById(userId).lean();
  if (!user?.googleSheetId) throw new Error("Connect a Google Sheet in Integrations first (the sheet used for “All Reports”).");
  if (!user?.googleTokens?.refresh_token) throw new Error("Google account not connected. Please reconnect it in Integrations.");

  const sheets = google.sheets({ version: "v4", auth: (await oauthFor(user)) as any });
  const spreadsheetId = user.googleSheetId;
  const title = tabName(campaign.name);

  const meta = await sheets.spreadsheets.get({ spreadsheetId });
  let sheetId = meta.data.sheets?.find((s: any) => s.properties?.title === title)?.properties?.sheetId;
  if (sheetId == null) {
    const add = await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests: [{ addSheet: { properties: { title } } }] } });
    sheetId = add.data.replies?.[0]?.addSheet?.properties?.sheetId ?? 0;
  }

  const { headers, values } = dripTable(campaign, rows);
  await writeTab(sheets, spreadsheetId, sheetId!, title, headers, values);
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit#gid=${sheetId}`;
}

/** Single: a separate Google Sheet just for this campaign (created once, then updated). */
export async function syncDripToStandaloneSheet(userId: string, campaign: any, rows: DripRow[]) {
  const user: any = await User.findById(userId).lean();
  if (!user?.googleTokens?.refresh_token) throw new Error("Please connect your Google Account in Integrations first.");

  const auth = (await oauthFor(user)) as any;
  const sheets = google.sheets({ version: "v4", auth, timeout: 60000 });
  const drive = google.drive({ version: "v3", auth, timeout: 60000 });

  let spreadsheetId = /\/d\/(.*?)(\/|$)/.exec(campaign.standaloneSheetUrl || "")?.[1] || "";
  let created = false;
  if (!spreadsheetId) {
    const file = await drive.files.create({ requestBody: { name: `${campaign.name} - Drip Report`, mimeType: "application/vnd.google-apps.spreadsheet" } });
    spreadsheetId = file.data.id as string;
    created = true;
  }

  const meta = await sheets.spreadsheets.get({ spreadsheetId });
  const first = meta.data.sheets?.[0]?.properties;
  const { headers, values } = dripTable(campaign, rows);
  await writeTab(sheets, spreadsheetId, first?.sheetId ?? 0, first?.title || "Sheet1", headers, values);
  return { url: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`, created };
}
