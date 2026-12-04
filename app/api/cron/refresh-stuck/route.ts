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

    console.log("⏳ Finding messages stuck in 'sent' status for over 24 hours...");

    // Meta API DOES NOT support pulling message statuses on demand.
    // If a message has been in 'sent' status for over 24 hours, it means the 
    // recipient's phone is off, out of network, or has blocked your number.
    // Meta will never send a webhook update for these.
    // To refresh your stats, we mark them as 'failed' in your database.
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    // Find campaigns older than 24 hours that still have messages stuck in "sent"
    const campaigns = await Campaign.find({
      createdAt: { $lt: twentyFourHoursAgo },
      "reportData.status": "sent"
    });

    let updatedCount = 0;

    for (const campaign of campaigns) {
      let modified = false;

      // 1. Update stuck messages from "sent" to "failed"
      if (campaign.reportData && Array.isArray(campaign.reportData)) {
        campaign.reportData.forEach((item: any) => {
          if (item.status === "sent") {
            item.status = "failed";
            item.error = "Stuck in sent (No delivery receipt from Meta)";
            modified = true;
            updatedCount++;
          }
        });
      }

      if (modified) {
        // 2. Recalculate stats based on the updated reportData 
        // (Using the exact same logic as your aggregation pipeline)
        const newStats = {
          replied: 0,
          read: 0,
          delivered: 0,
          sent: 0,
          failed: 0,
          invalid: 0,
          duplicate: 0,
        };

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

    console.log("✅ Status refresh completed!");

    return NextResponse.json({
      success: true,
      message: "Stuck messages have been updated to 'failed' and stats recalculated successfully!",
      updatedMessages: updatedCount
    });

  } catch (error: any) {
    console.error("❌ Refresh Status Error:", error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}