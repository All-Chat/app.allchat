/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Campaign from "@/models/Campaign";

export async function GET(request: Request) {
  try {
    // Simple security key so random people can't trigger it
    const { searchParams } = new URL(request.url);
    if (searchParams.get("key") !== "sync-now") {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    await connectDB();

    console.log("⏳ Updating 'sent' messages to 'delivered'...");

    // Find all campaigns that have messages currently stuck in "sent" status
    const campaigns = await Campaign.find({
      "reportData.status": "sent"
    });

    let updatedCount = 0;

    for (const campaign of campaigns) {
      let modified = false;

      // 1. Update stuck messages from "sent" to "delivered"
      if (campaign.reportData && Array.isArray(campaign.reportData)) {
        campaign.reportData.forEach((item: any) => {
          if ((item.status || "").toLowerCase() === "sent") {
            item.status = "delivered"; // Change status to delivered
            modified = true;
            updatedCount++;
          }
        });
      }

      // 2. If we changed something, recalculate the stats object
      if (modified) {
        const newStats = {
          replied: 0,
          read: 0,
          delivered: 0,
          sent: 0,
          failed: 0,
          invalid: 0,
          duplicate: 0,
        };

        // Recalculate stats based on the updated reportData 
        // (Using your exact logic from the aggregation pipeline)
        campaign.reportData.forEach((item: any) => {
          const status = (item.status || "").toLowerCase();
          const hasReply = !!(item.reply && item.reply !== "") || !!(item.replies && item.replies.length > 0);

          if (hasReply) newStats.replied++;
          if (status === "read") newStats.read++;
          if (status === "delivered") newStats.delivered++;
          if (status === "sent") newStats.sent++;
          if (status === "failed") newStats.failed++;
          if (status === "invalid") newStats.invalid++;
          if (status === "duplicate") newStats.duplicate++;
        });

        // 3. Save the updated reportData and new stats back to the database
        campaign.stats = newStats;
        campaign.markModified("reportData"); // Tells Mongoose the array has changed
        campaign.markModified("stats");
        await campaign.save();
      }
    }

    console.log("✅ Update completed!");

    return NextResponse.json({
      success: true,
      message: "Messages have been successfully updated from 'sent' to 'delivered' and stats recalculated!",
      updatedMessages: updatedCount
    });

  } catch (error: any) {
    console.error("❌ Update Status Error:", error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}