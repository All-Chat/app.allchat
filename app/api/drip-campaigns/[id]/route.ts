/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import DripCampaign from "@/models/DripCampaign";
import DripEnrollment from "@/models/DripEnrollment";
import { collectStepReplies, computeNextRunAt, resolveSender } from "@/lib/drip";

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
  await connectDB();
  try {
    const { id } = await params;
    const { campaign, error } = await load(id);
    if (error) return error;

    const { action, startAt: startAtRaw } = await req.json();
    if (action === "start") {
      if (campaign.status !== "draft") return NextResponse.json({ success: false, message: "Only drafts can be started" }, { status: 400 });
      const startAt = startAtRaw ? new Date(startAtRaw) : new Date();
      if (isNaN(startAt.getTime())) return NextResponse.json({ success: false, message: "Invalid start time" }, { status: 400 });
      if (startAtRaw && startAt.getTime() < Date.now() - 60_000) return NextResponse.json({ success: false, message: "Choose a start time in the future" }, { status: 400 });
      if (!campaign.steps?.length) return NextResponse.json({ success: false, message: "This draft has no steps" }, { status: 400 });
      if (!(await resolveSender(String(campaign.userId), campaign.senderPhoneId)))
        return NextResponse.json({ success: false, message: "The WhatsApp number for this campaign isn't connected" }, { status: 400 });

      const firstRun = computeNextRunAt(startAt, campaign.steps[0]);
      await DripEnrollment.updateMany(
        { campaignId: campaign._id, status: "active" },
        { $set: { currentStep: 0, nextRunAt: firstRun, lockedAt: null, lastError: "" } }
      );
      await DripCampaign.updateOne({ _id: campaign._id }, { $set: { status: "active", startAt, lastError: "" } });
      return NextResponse.json({ success: true, startAt, firstRun });
    } else if (action === "pause") {
      if (campaign.status !== "active") return NextResponse.json({ success: false, message: "Only active campaigns can be paused" }, { status: 400 });
      await DripCampaign.updateOne({ _id: campaign._id }, { $set: { status: "paused" } });
    } else if (action === "resume") {
      if (campaign.status !== "paused") return NextResponse.json({ success: false, message: "Only paused campaigns can be resumed" }, { status: 400 });
      await DripCampaign.updateOne({ _id: campaign._id }, { $set: { status: "active", lastError: "" } });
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

// DELETE campaign and all its enrollments
export async function DELETE(_req: NextRequest, { params }: Ctx) {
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
