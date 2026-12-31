/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Campaign from "@/models/Campaign";
import CampaignReport from "@/models/CampaignReport";
import { sheetRow } from "@/lib/report-rows";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { syncCampaignToGoogleSheet } from "@/lib/googleSheetSync";

export async function POST(req: Request) {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

    const { campaignId } = await req.json();
    if (!campaignId) return NextResponse.json({ success: false, message: "Campaign ID required" }, { status: 400 });

    const campaign = await Campaign.findById(campaignId);
    if (!campaign || campaign.userId.toString() !== session.user.id) return NextResponse.json({ success: false, message: "Campaign not found" }, { status: 404 });

    const additionalFields: string[] = campaign.additionalFields || [];

    // ✅ FIX: Fetch directly from CampaignReport collection
    const reports = await CampaignReport.find({ campaignId }).lean();

    const reportDataForSheet: any[] = reports.map((item: any) => sheetRow(item, additionalFields));

    if (reportDataForSheet.length === 0) return NextResponse.json({ success: false, message: "No report data to sync" }, { status: 400 });

    try {
      const sheetUrl = await syncCampaignToGoogleSheet(session.user.id, {
        name: campaign.name || `Campaign ${campaign._id}`,
        reportData: reportDataForSheet,
        additionalFields: additionalFields,
      });

      campaign.sheetUrl = sheetUrl;
      campaign.markModified('sheetUrl');
      await campaign.save();

      return NextResponse.json({ success: true, message: "Sheet synced successfully", url: sheetUrl });
    } catch (sheetErr: any) {
      console.error("❌ Google Sheet API Error Details:", sheetErr);
      return NextResponse.json({ success: false, message: `Google Sync Failed: ${sheetErr.message}` }, { status: 500 });
    }
  } catch (error: any) {
    console.error("Error syncing sheet:", error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
