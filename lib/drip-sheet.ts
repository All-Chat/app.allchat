/* eslint-disable @typescript-eslint/no-explicit-any */
// ============================================================================
// DRIP CAMPAIGN ← GOOGLE SHEET
// Reads a Google Sheet (shared as "Anyone with the link", same as the Sheet
// Sync Manager) and adds rows whose number isn't in the campaign yet. Each new
// contact starts at step 1 from the moment it is added, so contacts added on
// different days each follow their own timeline.
// Relative imports: also loaded by the tsx utility worker.
// ============================================================================
import * as XLSX from "xlsx";
import DripCampaign from "../models/DripCampaign";
import DripEnrollment from "../models/DripEnrollment";
import Contact from "../models/Contact";
import { computeNextRunAt, getOptOutSet, isOptedOut, normalizePhone } from "./drip";

const MAX_ROWS = 50000;

/** Turn any Google Sheets link into its CSV export URL (keeps the tab via gid). */
export function sheetCsvUrl(url: string): string | null {
  const id = /docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/.exec(url || "")?.[1];
  if (!id) return null;
  const gid = /[#&?]gid=(\d+)/.exec(url)?.[1];
  return `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gid ? `&gid=${gid}` : ""}`;
}

/** Fetch a sheet as { headers, rows }. First row = column names. */
export async function fetchSheet(url: string): Promise<{ headers: string[]; rows: string[][] }> {
  const csvUrl = sheetCsvUrl(url);
  if (!csvUrl) throw new Error("That doesn't look like a Google Sheets link");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  let res: Response;
  try {
    // no-store + cache-buster: always read the sheet as it is right now
    res = await fetch(`${csvUrl}&_=${Date.now()}`, {
      signal: controller.signal,
      redirect: "follow",
      cache: "no-store",
      headers: { "Cache-Control": "no-cache" },
    });
  } finally {
    clearTimeout(timer);
  }
  const type = res.headers.get("content-type") || "";
  if (!res.ok || type.includes("text/html")) {
    throw new Error("Couldn't read the sheet. In Google Sheets, click Share → General access → “Anyone with the link” (Viewer).");
  }

  // xlsx handles quoted cells, commas and line breaks inside cells
  const wb = XLSX.read(await res.text(), { type: "string", raw: true });
  const data: any[][] = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: "" });
  const all = data.map((r) => r.map((c) => String(c ?? "").trim())).filter((r) => r.some((c) => c));
  if (!all.length) return { headers: [], rows: [] };

  const width = Math.max(...all.map((r) => r.length));
  const headers = Array.from({ length: width }, (_, i) => all[0][i] || `Column ${i + 1}`);
  return { headers, rows: all.slice(1, MAX_ROWS + 1) };
}

/**
 * Add new contacts to a sheet campaign: new rows from its Google Sheet, plus
 * contacts that now carry one of its "include" tags. Both are fetched together
 * on the sheet's auto-fetch timer and by "Fetch now".
 * Returns how many contacts were added.
 */
export async function syncDripSheet(campaignId: any): Promise<{ added: number; total: number; skipped: number }> {
  const campaign: any = await DripCampaign.findById(campaignId).lean();
  const src = campaign?.sheetSource;
  if (!campaign || !src?.url) return { added: 0, total: 0, skipped: 0 };

  try {
    // A broken sheet must not stop the tag contacts from being added
    let headers: string[] = [];
    let rows: string[][] = [];
    let sheetError = "";
    try {
      ({ headers, rows } = await fetchSheet(src.url));
      if (headers.indexOf(src.phoneCol) < 0) throw new Error(`Column “${src.phoneCol}” is no longer in the sheet`);
    } catch (e: any) {
      sheetError = String(e?.message || e);
      rows = [];
    }
    const includeTags: string[] = campaign.includeTags || [];
    if (sheetError && !includeTags.length) throw new Error(sheetError);

    const pi = headers.indexOf(src.phoneCol);
    const ni = src.nameCol ? headers.indexOf(src.nameCol) : -1;
    const fieldIdx = (campaign.fieldNames || []).map((f: string) => [f, headers.indexOf(f)] as const);

    // Who is already in the campaign, opted out, or excluded by tag
    const existing = new Set<string>(
      (await DripEnrollment.find({ campaignId: campaign._id }).select("phone -_id").lean<any[]>()).map((e) => e.phone)
    );
    const optOut = await getOptOutSet(String(campaign.userId));
    const excluded = new Set<string>();
    if (campaign.excludeTags?.length) {
      (await Contact.find({ userId: campaign.userId, tags: { $in: campaign.excludeTags } }).select("phone").lean<any[]>())
        .forEach((c) => excluded.add(String(c.phone).replace(/\D/g, "")));
    }

    const now = new Date();
    // Drafts get their real first-run time when started; scheduled campaigns wait for their start
    const base = campaign.startAt && new Date(campaign.startAt) > now ? new Date(campaign.startAt) : now;
    const firstRun = computeNextRunAt(base, campaign.steps[0]);

    const fresh: any[] = [];
    let skipped = 0;
    for (const r of rows) {
      const phone = normalizePhone(r[pi], src.countryCode || "91");
      if (!phone || phone.length < 11 || phone.length > 15) { if (r[pi]) skipped++; continue; }
      if (existing.has(phone)) continue;
      existing.add(phone);
      if (excluded.has(phone) || isOptedOut(optOut, phone)) { skipped++; continue; }
      const fields: Record<string, string> = {};
      fieldIdx.forEach(([f, i]: readonly [string, number]) => { if (i >= 0) fields[f] = String(r[i] ?? "").slice(0, 500); });
      fresh.push({
        campaignId: campaign._id, userId: campaign.userId, phone,
        name: ni >= 0 ? String(r[ni] || "").trim() : "", fields,
        currentStep: 0, nextRunAt: firstRun, status: "active", createdAt: now,
      });
    }

    // Contacts with any of the campaign's "include" tags (tagged since the last fetch, or missed before)
    let tagged = 0;
    if (includeTags.length) {
      const tagContacts = await Contact.find({ userId: campaign.userId, tags: { $in: includeTags } })
        .select("phone name -_id").lean<any[]>();
      for (const c of tagContacts) {
        // Contacts are saved with their country code; only bare 10-digit numbers get one added
        // (normalizePhone would mistake a number starting with "91" for one that already has it)
        const digits = String(c.phone || "").replace(/\D/g, "").replace(/^0+/, "");
        const phone = digits.length <= 10 ? `${src.countryCode || "91"}${digits}` : digits;
        if (phone.length < 11 || phone.length > 15) continue;
        if (existing.has(phone)) continue;
        existing.add(phone);
        if (excluded.has(phone) || isOptedOut(optOut, phone)) { skipped++; continue; }
        tagged++;
        fresh.push({
          campaignId: campaign._id, userId: campaign.userId, phone,
          name: c.name && c.name !== "Unknown" ? String(c.name).trim() : "", fields: {},
          currentStep: 0, nextRunAt: firstRun, status: "active", createdAt: now,
        });
      }
    }

    let added = 0;
    for (let i = 0; i < fresh.length; i += 1000) {
      try {
        const res = await DripEnrollment.insertMany(fresh.slice(i, i + 1000), { ordered: false });
        added += res.length;
      } catch (e: any) {
        added += e?.insertedDocs?.length ?? e?.result?.insertedCount ?? 0; // duplicates from a parallel sync are fine
      }
    }

    await DripCampaign.updateOne(
      { _id: campaign._id },
      {
        $inc: { totalContacts: added },
        $set: {
          "sheetSource.lastSyncedAt": now,
          "sheetSource.lastAdded": added,
          "sheetSource.lastSyncStatus": sheetError
            ? `Sheet error: ${sheetError.slice(0, 150)} · tags: ${tagged} new`
            : `OK · ${rows.length} rows${includeTags.length ? ` + tags` : ""} · ${added} new`,
          ...(campaign.status === "completed" ? { status: "active", completedAt: null } : {}),
        },
      }
    );
    return { added, total: rows.length, skipped };
  } catch (err: any) {
    await DripCampaign.updateOne(
      { _id: campaign._id },
      { $set: { "sheetSource.lastSyncedAt": new Date(), "sheetSource.lastSyncStatus": `Error: ${String(err?.message || err).slice(0, 200)}` } }
    );
    throw err;
  }
}

/** Fetch every sheet whose interval is due (running, scheduled and paused campaigns). */
export async function syncDueDripSheets(): Promise<number> {
  // Sheet campaigns stay active until stopped: undo "completed" from older versions
  await DripCampaign.updateMany(
    { status: "completed", "sheetSource.url": { $nin: ["", null] } },
    { $set: { status: "active", completedAt: null } }
  );

  const campaigns: any[] = await DripCampaign.find({
    status: { $in: ["active", "paused"] },
    "sheetSource.autoSync": true,
    "sheetSource.url": { $nin: ["", null] },
  }).select("sheetSource").lean();

  let added = 0;
  const now = Date.now();
  for (const c of campaigns) {
    const s = c.sheetSource;
    const everyMs = Math.max(1, Number(s.intervalValue) || 5) * (s.intervalUnit === "hours" ? 3_600_000 : 60_000);
    if (s.lastSyncedAt && now - new Date(s.lastSyncedAt).getTime() < everyMs) continue;
    try {
      added += (await syncDripSheet(c._id)).added;
    } catch (e: any) {
      console.error(`[drip-sheet] ${c._id}:`, e?.message || e);
    }
  }
  return added;
}
