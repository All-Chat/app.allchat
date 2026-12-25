/* eslint-disable @typescript-eslint/no-explicit-any */
import { rightGuard } from "@/lib/rights";
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Campaign from "@/models/Campaign";
import { Job } from "@/lib/queue";
import { releaseInterrupted, startCampaign } from "@/lib/start-campaign";
import { campaignNumber, checkCampaign } from "@/lib/message-limit";
import { missingBalance } from "@/lib/prepaid";
import User from "@/models/User";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export async function POST(req: Request) {
  const forbidden = await rightGuard("campaigns");
  if (forbidden) return forbidden;
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

    const { campaignId } = await req.json();
    if (!campaignId) return NextResponse.json({ success: false, message: "Campaign ID required" }, { status: 400 });

    const campaign = await Campaign.findById(campaignId).select("status userId senderPhoneId phoneNumbers templateCategory").lean();
    if (!campaign || campaign.userId.toString() !== session.user.id) return NextResponse.json({ success: false, message: "Not found" }, { status: 404 });

    // Same daily limit check as starting, for the people still waiting
    const user: any = await User.findById(session.user.id).lean();
    const payer: any = user?.parentTenantId ? await User.findOne({ tenantId: user.parentTenantId }).lean() : null;
    const missing = await missingBalance(payer || user, campaign as any);
    if (missing) return NextResponse.json({ success: false, message: missing }, { status: 402 });
    const number = campaignNumber(campaign, user, payer);
    if (number) {
      const limit = await checkCampaign(campaign, number).catch((e: any) => {
        console.error("[campaign resume] limit check failed:", e?.message);
        return null;
      });
      if (limit?.status === "over") return NextResponse.json({ success: false, code: "DAILY_LIMIT", message: limit.message, check: limit }, { status: 409 });
    }

    // 1. Update status to running
    await Campaign.updateOne(
      { _id: campaignId },
      { $set: { status: "running" } }
    );

    // 2. Reset any "queued" reports back to "pending" so they actually get sent!
    // (not the ones a worker is sending right now, or they would be sent twice)
    await releaseInterrupted(campaignId);

    // 3. Create a new master job if one doesn't already exist
    await Job.updateMany({ queue: "campaign-processing", "data.campaignId": campaignId, status: "paused" }, { $set: { status: "pending" } });
    const existingJob = await Job.findOne({ queue: "campaign-processing", "data.campaignId": campaignId, status: { $in: ["pending", "processing"] } }).lean();
    if (!existingJob) {
      // Start it the normal way, so the job has the number, token and payer it needs.
      const { status, body } = await startCampaign(campaignId, session.user.id);
      if (!body.success) {
        await Campaign.updateOne({ _id: campaignId, status: "running" }, { $set: { status: "paused" } });
        return NextResponse.json(body, { status });
      }
    }

    return NextResponse.json({ success: true, message: "Campaign resumed. Worker will continue sending." });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
