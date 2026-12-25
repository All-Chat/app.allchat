/* eslint-disable @typescript-eslint/no-explicit-any */
import { rightGuard } from "@/lib/rights";
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Campaign from "@/models/Campaign";
import ScheduledTrigger from "@/models/ScheduledTrigger";
import { forgetCampaignStats } from "@/lib/campaign-stats";
import { Job } from "@/lib/queue";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { withActivity } from "@/lib/activity-route";

async function handlePOST(req: Request) {
  const forbidden = await rightGuard("campaigns");
  if (forbidden) return forbidden;
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

    const { campaignId } = await req.json();
    if (!campaignId) return NextResponse.json({ success: false, message: "Campaign ID required" }, { status: 400 });

    const campaign = await Campaign.findOneAndDelete({ _id: campaignId, userId });
    if (!campaign) return NextResponse.json({ success: false, message: "Campaign not found or not authorized" }, { status: 404 });

    await forgetCampaignStats(campaign._id);
    await ScheduledTrigger.deleteMany({ campaignId });
    await Job.deleteMany({ queue: "campaign-processing", "data.campaignId": campaignId, status: { $in: ["pending", "paused"] } });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export const POST = withActivity("campaign_deleted", (ok, data) => (ok ? "Deleted a campaign" : `Campaign delete failed: ${data?.message || data?.error || "error"}`), handlePOST);
