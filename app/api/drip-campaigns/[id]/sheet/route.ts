/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import DripCampaign from "@/models/DripCampaign";
import { buildDripRows, syncDripToCombinedSheet, syncDripToStandaloneSheet } from "@/lib/drip-report";

// Google Sheet report for a drip campaign.
// body.mode = "combined" → tab in the user's "All Reports" sheet
// body.mode = "single"   → separate sheet for this campaign
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await connectDB();
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ success: false, message: "Invalid ID" }, { status: 400 });
    const campaign: any = await DripCampaign.findOne({ _id: id, userId }).lean();
    if (!campaign) return NextResponse.json({ success: false, message: "Not found" }, { status: 404 });

    const { mode } = await req.json();
    const rows = await buildDripRows(campaign, true);
    if (!rows.length) return NextResponse.json({ success: false, message: "No contacts in this campaign yet" }, { status: 400 });

    try {
      if (mode === "combined") {
        const url = await syncDripToCombinedSheet(userId, campaign, rows);
        await DripCampaign.updateOne({ _id: campaign._id }, { $set: { sheetUrl: url } });
        return NextResponse.json({ success: true, url });
      }
      if (mode === "single") {
        const { url, created } = await syncDripToStandaloneSheet(userId, campaign, rows);
        await DripCampaign.updateOne({ _id: campaign._id }, { $set: { standaloneSheetUrl: url } });
        return NextResponse.json({ success: true, url, created });
      }
      return NextResponse.json({ success: false, message: "Unknown mode" }, { status: 400 });
    } catch (sheetErr: any) {
      console.error("Drip sheet error:", sheetErr?.response?.data?.error || sheetErr?.message);
      return NextResponse.json({ success: false, message: `Google Sheets: ${sheetErr?.message || "failed"}` }, { status: 500 });
    }
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
