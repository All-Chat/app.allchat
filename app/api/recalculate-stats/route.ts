/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Campaign from "@/models/Campaign";
import CampaignReport from "@/models/CampaignReport";
import mongoose from "mongoose";

export async function GET() {
  try {
    await connectDB();

    // Get all campaigns (or you can add a limit if you have thousands)
    const campaigns = await Campaign.find({}).select("_id name").lean();

    if (campaigns.length === 0) {
      return NextResponse.json({ success: true, message: "No campaigns found." });
    }

    let updatedCount = 0;

    for (const campaign of campaigns) {
      // Count all documents for this campaign grouped by status
      const statsAgg = await CampaignReport.aggregate([
        { $match: { campaignId: new mongoose.Types.ObjectId(campaign._id) } },
        { $group: { _id: "$status", count: { $sum: 1 } } }
      ]);

      // Build the stats object
      const liveStats: any = {
        total: 0,
        sent: 0,
        delivered: 0,
        read: 0,
        replied: 0,
        failed: 0,
        invalid: 0,
        pending: 0,
        duplicate: 0
      };

      statsAgg.forEach(s => {
        const status = s._id || "pending";
        if (liveStats.hasOwnProperty(status)) {
          liveStats[status] = s.count;
        }
        liveStats.total += s.count;
      });

      // Update the campaign with the exact calculated stats
      await Campaign.updateOne(
        { _id: campaign._id },
        { $set: { liveStats } }
      );

      updatedCount++;
    }

    return NextResponse.json({ 
      success: true, 
      message: `✅ Successfully recalculated stats for ${updatedCount} campaigns. Refresh your dashboard to see the updated numbers.`
    });

  } catch (error: any) {
    console.error("Recalculate Stats Error:", error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}