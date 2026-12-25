/* eslint-disable @typescript-eslint/no-explicit-any */
// ============================================================================
// DRIP CAMPAIGN ← SEGMENT (auto-add)
// Re-checks a campaign's segments every few minutes and enrolls people who
// newly match. Each new contact starts at step 1 from the moment it is added.
// ============================================================================
import mongoose from "mongoose";
import DripCampaign from "@/models/DripCampaign";
import DripEnrollment from "@/models/DripEnrollment";
import Contact from "@/models/Contact";
import Segment from "@/models/Segment";
import { computeNextRunAt, getOptOutSet, isOptedOut, normalizePhone } from "@/lib/drip";
import { evaluateSegment, getScopeUserIds, sanitizeDefinition } from "@/lib/segments";

async function members(userIds: mongoose.Types.ObjectId[], ids: string[], code: string) {
  const out = new Map<string, { phone: string; name: string }>();
  for (const id of ids) {
    if (!mongoose.isValidObjectId(id)) continue;
    const seg: any = await Segment.findOne({ _id: id, userId: { $in: userIds } }).lean();
    if (!seg) continue;
    for (const m of await evaluateSegment(userIds, sanitizeDefinition(seg), id)) {
      const phone = normalizePhone(m.phone, code);
      if (phone && !out.has(phone)) out.set(phone, { phone, name: m.name || "" });
    }
  }
  return out;
}

/** Add people who newly match the campaign's segments. Returns how many were added. */
export async function syncDripSegment(campaignId: any): Promise<number> {
  const campaign: any = await DripCampaign.findById(campaignId).lean();
  const src = campaign?.segmentSource;
  if (!campaign || !src?.segmentIds?.length || !campaign.steps?.length) return 0;
  const now = new Date();
  const code = src.countryCode || "91";
  try {
    const userIds = await getScopeUserIds(String(campaign.userId));
    const include = await members(userIds, src.segmentIds, code);
    const exclude = await members(userIds, src.excludeSegmentIds || [], code);
    const existing = new Set<string>(
      (await DripEnrollment.find({ campaignId: campaign._id }).select("phone -_id").lean<any[]>()).map((e) => e.phone)
    );
    const optOut = await getOptOutSet(String(campaign.userId));
    const excludedByTag = new Set<string>();
    if (campaign.excludeTags?.length) {
      (await Contact.find({ userId: { $in: userIds }, tags: { $in: campaign.excludeTags } }).select("phone").lean<any[]>())
        .forEach((c) => excludedByTag.add(normalizePhone(c.phone, code)));
    }

    const base = campaign.startAt && new Date(campaign.startAt) > now ? new Date(campaign.startAt) : now;
    const firstRun = computeNextRunAt(base, campaign.steps[0]);
    const fresh = [...include.values()]
      .filter((m) => !existing.has(m.phone) && !exclude.has(m.phone) && !excludedByTag.has(m.phone) && !isOptedOut(optOut, m.phone))
      .map((m) => ({
        campaignId: campaign._id, userId: campaign.userId, phone: m.phone, name: m.name, fields: {},
        currentStep: 0, nextRunAt: firstRun, status: "active", createdAt: now,
      }));

    let added = 0;
    for (let i = 0; i < fresh.length; i += 1000) {
      try {
        added += (await DripEnrollment.insertMany(fresh.slice(i, i + 1000), { ordered: false })).length;
      } catch (e: any) {
        added += e?.insertedDocs?.length ?? e?.result?.insertedCount ?? 0; // duplicates from a parallel run are fine
      }
    }
    await DripCampaign.updateOne(
      { _id: campaign._id },
      {
        $inc: { totalContacts: added },
        $set: {
          "segmentSource.lastSyncedAt": now,
          "segmentSource.lastAdded": added,
          "segmentSource.lastSyncStatus": `OK · ${include.size} in segment · ${added} new`,
          ...(added && campaign.status === "completed" ? { status: "active", completedAt: null } : {}),
        },
      }
    );
    return added;
  } catch (err: any) {
    await DripCampaign.updateOne(
      { _id: campaign._id },
      { $set: { "segmentSource.lastSyncedAt": now, "segmentSource.lastSyncStatus": `Error: ${String(err?.message || err).slice(0, 200)}` } }
    );
    return 0;
  }
}

/** Run every campaign whose segment auto-add is due (running, scheduled, paused or finished). */
export async function syncDueDripSegments(): Promise<number> {
  const list: any[] = await DripCampaign.find({
    "segmentSource.autoAdd": true,
    "segmentSource.segmentIds.0": { $exists: true },
    status: { $in: ["active", "paused", "completed"] },
  })
    .select("_id segmentSource")
    .lean();
  let total = 0;
  const now = Date.now();
  for (const c of list) {
    const every = Math.max(5, Number(c.segmentSource?.intervalMinutes) || 10) * 60_000;
    const last = c.segmentSource?.lastSyncedAt ? new Date(c.segmentSource.lastSyncedAt).getTime() : 0;
    if (now - last < every) continue;
    // Claim it so two processes don't evaluate the same campaign at once
    const claimed = await DripCampaign.updateOne(
      { _id: c._id, "segmentSource.lastSyncedAt": c.segmentSource?.lastSyncedAt ?? null },
      { $set: { "segmentSource.lastSyncedAt": new Date() } }
    );
    if (!claimed.modifiedCount) continue;
    total += await syncDripSegment(c._id);
  }
  return total;
}
