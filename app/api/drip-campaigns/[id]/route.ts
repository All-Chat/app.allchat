/* eslint-disable @typescript-eslint/no-explicit-any */
import { rightGuard } from "@/lib/rights";
import { NextRequest, NextResponse } from "next/server";
import { consentGiven, consentMissing, consentRecord } from "@/lib/consent";
import { logActivity } from "@/lib/activity";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import DripCampaign from "@/models/DripCampaign";
import DripEnrollment from "@/models/DripEnrollment";
import { collectStepReplies, computeNextRunAt, remapProgress, resolveSender } from "@/lib/drip";
import { syncDripSheet } from "@/lib/drip-sheet";
import { syncDripSegment } from "@/lib/drip-segment";
import { parseDripSteps, parseSheetSource, prepareContacts } from "@/lib/drip-input";
import { invalidateDripRows } from "@/lib/drip-report";

type Ctx = { params: Promise<{ id: string }> };

async function load(id: string) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return { error: NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 }) };
  if (!mongoose.isValidObjectId(id)) return { error: NextResponse.json({ success: false, message: "Invalid ID" }, { status: 400 }) };
  const campaign: any = await DripCampaign.findOne({ _id: id, userId }).lean();
  if (!campaign) return { error: NextResponse.json({ success: false, message: "Not found" }, { status: 404 }) };
  return { campaign };
}

// DETAILS: campaign, status counts, and a page of contacts
export async function GET(req: NextRequest, { params }: Ctx) {
  await connectDB();
  try {
    const { id } = await params;
    const { campaign, error } = await load(id);
    if (error) return error;

    const url = new URL(req.url);
    const status = url.searchParams.get("status");
    const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
    const limit = 50;

    const filter: any = { campaignId: campaign._id };
    if (status && ["active", "completed", "stopped"].includes(status)) filter.status = status;
    const q = (url.searchParams.get("q") || "").trim();
    if (q) {
      const digits = q.replace(/\D/g, "");
      const esc = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [{ name: { $regex: esc, $options: "i" } }, ...(digits ? [{ phone: { $regex: digits } }] : [])];
    }

    const [counts, enrollments, total] = await Promise.all([
      DripEnrollment.aggregate([{ $match: { campaignId: campaign._id } }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
      DripEnrollment.find(filter).sort({ nextRunAt: 1 }).skip((page - 1) * limit).limit(limit)
        .select("phone name fields currentStep nextRunAt status stopReason lastError history").lean(),
      DripEnrollment.countDocuments(filter),
    ]);

    const replies = await collectStepReplies(campaign.userId, enrollments);

    return NextResponse.json({
      success: true,
      campaign,
      enrollmentCounts: Object.fromEntries(counts.map((c: any) => [c._id, c.n])),
      enrollments: enrollments.map((e: any) => ({ ...e, stepReplies: replies.get(String(e._id)) || [] })),
      page,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}

// ACTIONS: pause / resume / stop
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const forbidden = await rightGuard("campaigns");
  if (forbidden) return forbidden;
  await connectDB();
  try {
    const { id } = await params;
    const { campaign, error } = await load(id);
    if (error) return error;

    const body = await req.json().catch(() => ({}));
    const { action, startAt: startAtRaw } = body;
    if (action === "start") {
      if (campaign.status !== "draft") return NextResponse.json({ success: false, message: "Only drafts can be started" }, { status: 400 });
      const startAt = startAtRaw ? new Date(startAtRaw) : new Date();
      if (isNaN(startAt.getTime())) return NextResponse.json({ success: false, message: "Invalid start time" }, { status: 400 });
      if (startAtRaw && startAt.getTime() < Date.now() - 60_000) return NextResponse.json({ success: false, message: "Choose a start time in the future" }, { status: 400 });
      if (!campaign.steps?.length) return NextResponse.json({ success: false, message: "This draft has no steps" }, { status: 400 });
      if (!(await resolveSender(String(campaign.userId), campaign.senderPhoneId)))
        return NextResponse.json({ success: false, message: "The WhatsApp number for this campaign isn't connected" }, { status: 400 });

      // Pick up rows added to the Google Sheet since the draft was saved
      if (campaign.sheetSource?.url) await syncDripSheet(campaign._id).catch(() => {});
      if (campaign.segmentSource?.autoAdd) await syncDripSegment(campaign._id).catch(() => {});

      const firstRun = computeNextRunAt(startAt, campaign.steps[0]);
      await DripEnrollment.updateMany(
        { campaignId: campaign._id, status: "active" },
        { $set: { currentStep: 0, nextRunAt: firstRun, lockedAt: null, lastError: "" } }
      );
      await DripCampaign.updateOne({ _id: campaign._id }, { $set: { status: "active", startAt, lastError: "", "sheetSource.lastSyncedAt": new Date() } });
      return NextResponse.json({ success: true, startAt, firstRun });
    } else if (action === "sync") {
      if (!campaign.sheetSource?.url) return NextResponse.json({ success: false, message: "This campaign has no Google Sheet" }, { status: 400 });
      try {
        const r = await syncDripSheet(campaign._id);
        return NextResponse.json({ success: true, ...r });
      } catch (e: any) {
        return NextResponse.json({ success: false, message: e.message }, { status: 400 });
      }
    } else if (action === "autoSync") {
      const { autoSync, intervalValue, intervalUnit } = body;
      await DripCampaign.updateOne({ _id: campaign._id }, {
        $set: {
          "sheetSource.autoSync": !!autoSync,
          ...(intervalValue ? { "sheetSource.intervalValue": Math.max(1, Number(intervalValue) || 5) } : {}),
          ...(["minutes", "hours"].includes(intervalUnit) ? { "sheetSource.intervalUnit": intervalUnit } : {}),
        },
      });
      return NextResponse.json({ success: true });
    } else if (action === "pause") {
      if (campaign.status !== "active") return NextResponse.json({ success: false, message: "Only active campaigns can be paused" }, { status: 400 });
      await DripCampaign.updateOne({ _id: campaign._id }, { $set: { status: "paused" } });
    } else if (action === "resume") {
      if (!["paused", "stopped"].includes(campaign.status)) return NextResponse.json({ success: false, message: "Only paused or stopped campaigns can be resumed" }, { status: 400 });
      if (campaign.status === "stopped") {
        // Restart the contacts that "Stop" halted (not opted-out ones); each continues from its next step
        const halted: any[] = await DripEnrollment.find({ campaignId: campaign._id, status: "stopped", stopReason: "campaign_stopped" })
          .select("currentStep history createdAt").lean();
        const now = new Date();
        const ops: any[] = halted.map((e) => {
          const step = campaign.steps[e.currentStep];
          if (!step) return { updateOne: { filter: { _id: e._id }, update: { $set: { status: "completed", stopReason: "" } } } };
          const lastAt = Math.max(0, ...(e.history || []).map((h: any) => new Date(h.at).getTime() || 0));
          const base = new Date(lastAt || now.getTime());
          return { updateOne: { filter: { _id: e._id }, update: { $set: { status: "active", stopReason: "", lockedAt: null, nextRunAt: computeNextRunAt(base, step) } } } };
        });
        for (let i = 0; i < ops.length; i += 1000) await DripEnrollment.bulkWrite(ops.slice(i, i + 1000), { ordered: false });
      }
      await DripCampaign.updateOne({ _id: campaign._id }, { $set: { status: "active", lastError: "", completedAt: null } });
    } else if (action === "stop") {
      await DripCampaign.updateOne({ _id: campaign._id }, { $set: { status: "stopped" } });
      await DripEnrollment.updateMany({ campaignId: campaign._id, status: "active" }, { $set: { status: "stopped", stopReason: "campaign_stopped" } });
    } else {
      return NextResponse.json({ success: false, message: "Unknown action" }, { status: 400 });
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}

// EDIT: allowed for draft, paused and stopped campaigns.
// Messages already sent stay as they are; contacts continue with the edited
// steps from their next pending step (see remapProgress). New contacts are added.
export async function PUT(req: NextRequest, { params }: Ctx) {
  const forbidden = await rightGuard("campaigns");
  if (forbidden) return forbidden;
  await connectDB();
  try {
    const { id } = await params;
    const { campaign, error } = await load(id);
    if (error) return error;
    if (!["draft", "paused", "stopped"].includes(campaign.status)) {
      return NextResponse.json({ success: false, message: "Pause the campaign before editing it" }, { status: 400 });
    }
    const bad = (message: string) => NextResponse.json({ success: false, message }, { status: 400 });
    const userId = String(campaign.userId);
    const body = await req.json();
    // Editing a drip campaign (contacts or messages) needs the legal confirmations again
    if (!consentGiven(body.legalConsent, "bulk")) return consentMissing("bulk");

    const name = String(body.name || "").trim();
    if (!name) return bad("Campaign name is required");
    if (await DripCampaign.exists({ userId, name, _id: { $ne: campaign._id } })) return bad("A drip campaign with this name already exists");
    const senderPhoneId = String(body.senderPhoneId || "").trim();
    const sender = await resolveSender(userId, senderPhoneId);
    if (!sender) return bad("That WhatsApp number isn't connected to your account");

    const parsed = parseDripSteps(body.steps);
    if (parsed.error) return bad(parsed.error);
    // Keep each step's stats when its id is unchanged
    const oldById = new Map<string, any>(campaign.steps.map((s: any) => [s.id, s]));
    const steps = parsed.steps!.map((s) => {
      const o = oldById.get(s.id);
      return { ...s, sentCount: o?.sentCount || 0, failedCount: o?.failedCount || 0, skippedCount: o?.skippedCount || 0 };
    });

    const includeTags: string[] = Array.isArray(body.includeTags) ? body.includeTags.map(String) : [];
    const excludeTags: string[] = Array.isArray(body.excludeTags) ? body.excludeTags.map(String) : [];
    const fieldNames = [...new Set<string>([...(campaign.fieldNames || []), ...(Array.isArray(body.fieldNames) ? body.fieldNames.map(String) : [])])].slice(0, 30);
    const replaceContacts = campaign.status === "draft" && !!body.replaceContacts;
    const now = new Date();
    const notStarted = campaign.status === "draft";

    // ---------- Existing contacts: move their progress onto the new steps ----------
    let existingPhones = new Set<string>();
    if (replaceContacts) {
      await DripEnrollment.deleteMany({ campaignId: campaign._id });
    } else {
      const enrollments: any[] = await DripEnrollment.find({ campaignId: campaign._id })
        .select("phone currentStep status stopReason history createdAt").lean();
      existingPhones = new Set(enrollments.map((e) => e.phone));
      const ops: any[] = [];
      for (const e of enrollments) {
        const { currentStep, indexMap } = remapProgress(campaign.steps, steps, e.currentStep);
        const history = (e.history || []).map((h: any) => ({ ...h, stepIndex: indexMap[h.stepIndex] ?? -1 }));
        const $set: any = { history };
        // Contacts still in progress (or halted by "Stop") get the edited next step
        const inProgress = e.status === "active" || (e.status === "stopped" && e.stopReason === "campaign_stopped");
        if (inProgress) {
          $set.currentStep = currentStep;
          $set.lockedAt = null;
          if (currentStep >= steps.length) {
            if (e.status === "active") $set.status = "completed";
          } else {
            const lastAt = Math.max(0, ...(e.history || []).map((h: any) => new Date(h.at).getTime() || 0));
            const startAt = campaign.startAt ? new Date(campaign.startAt).getTime() : 0;
            const base = notStarted ? now : new Date(lastAt || Math.max(startAt, new Date(e.createdAt || now).getTime()));
            $set.nextRunAt = computeNextRunAt(base, steps[currentStep]);
          }
        }
        ops.push({ updateOne: { filter: { _id: e._id }, update: { $set } } });
      }
      for (let i = 0; i < ops.length; i += 1000) await DripEnrollment.bulkWrite(ops.slice(i, i + 1000), { ordered: false });
    }

    // ---------- New contacts ----------
    const { contacts, optedOut } = await prepareContacts(userId, body.contacts, fieldNames, excludeTags, existingPhones);
    const firstRun = computeNextRunAt(campaign.startAt && new Date(campaign.startAt) > now ? new Date(campaign.startAt) : now, steps[0]);
    const uid = new mongoose.Types.ObjectId(userId);
    for (let i = 0; i < contacts.length; i += 1000) {
      await DripEnrollment.insertMany(
        contacts.slice(i, i + 1000).map((c) => ({
          campaignId: campaign._id, userId: uid, phone: c.phone, name: c.name, fields: c.fields, currentStep: 0, nextRunAt: firstRun, status: "active",
        })),
        { ordered: false }
      ).catch(() => {});
    }

    // ---------- Google Sheet ----------
    const $set: any = {
      name, senderPhoneId, senderName: sender.senderName, steps, includeTags, excludeTags, fieldNames, lastError: "",
      totalContacts: await DripEnrollment.countDocuments({ campaignId: campaign._id }),
    };
    if (body.removeSheet) {
      $set["sheetSource.url"] = "";
      $set["sheetSource.autoSync"] = false;
    } else if (body.sheetSource?.url && body.sheetSource?.phoneCol) {
      const sheet = parseSheetSource(body.sheetSource, Array.isArray(body.contacts) ? body.contacts.length : 0);
      if (sheet && "error" in sheet) return bad(sheet.error);
      if (sheet) $set.sheetSource = sheet;
    } else if (body.sheetSettings && campaign.sheetSource?.url) {
      $set["sheetSource.autoSync"] = !!body.sheetSettings.autoSync;
      $set["sheetSource.intervalValue"] = Math.max(1, Number(body.sheetSettings.intervalValue) || 5);
      $set["sheetSource.intervalUnit"] = body.sheetSettings.intervalUnit === "hours" ? "hours" : "minutes";
    }
    if (body.uploadedFileName) $set.uploadedFileName = String(body.uploadedFileName);
    if (body.segmentSource !== undefined) {
      const seg = parseSegmentSource(body.segmentSource);
      $set["segmentSource.segmentIds"] = seg?.segmentIds || [];
      $set["segmentSource.excludeSegmentIds"] = seg?.excludeSegmentIds || [];
      $set["segmentSource.autoAdd"] = !!seg?.autoAdd;
      if (seg) $set["segmentSource.countryCode"] = seg.countryCode;
    }

    await DripCampaign.updateOne({ _id: campaign._id }, { $set });
    invalidateDripRows(String(campaign._id));
    return NextResponse.json({ success: true, added: contacts.length, optedOut, totalContacts: $set.totalContacts });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}


/** Segment audience settings from the request (ids only; members are added by lib/drip-segment). */
function parseSegmentSource(v: any) {
  const ids = (x: any) => (Array.isArray(x) ? x.map(String).filter((s: string) => /^[a-f0-9]{24}$/i.test(s)).slice(0, 20) : []);
  const segmentIds = ids(v?.segmentIds);
  if (!segmentIds.length) return null;
  return { segmentIds, excludeSegmentIds: ids(v?.excludeSegmentIds), autoAdd: !!v?.autoAdd, countryCode: String(v?.countryCode || "91").replace(/\D/g, "").slice(0, 4) || "91", intervalMinutes: 10 };
}

// DELETE campaign and all its enrollments
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const forbidden = await rightGuard("campaigns");
  if (forbidden) return forbidden;
  await connectDB();
  try {
    const { id } = await params;
    const { campaign, error } = await load(id);
    if (error) return error;
    await DripEnrollment.deleteMany({ campaignId: campaign._id });
    await DripCampaign.deleteOne({ _id: campaign._id });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
