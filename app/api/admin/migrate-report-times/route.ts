/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Campaign from "@/models/Campaign";

export async function GET() {
  try {
    await connectDB();
    
    const campaigns = await Campaign.find({ "reportData.0": { $exists: true } });
    let updatedCount = 0;

    for (const camp of campaigns) {
      let modified = false;
      
      // Use the campaign's creation date as the historical fallback time
      const fallbackTime = camp.createdAt || new Date();
      
      for (const item of camp.reportData) {
        // 1. Backfill Delivered Time
        if (item.status === "delivered" || item.status === "read" || item.status === "replied") {
          if (!item.deliveredAt) {
            item.deliveredAt = fallbackTime;
            modified = true;
          }
        }
        
        // 2. Backfill Read Time
        if (item.status === "read" || item.status === "replied") {
          if (!item.readAt) {
            item.readAt = fallbackTime;
            modified = true;
          }
        }
        
        // 3. Backfill Replied Time & Reply Times
        const repliesArray = item.replies || (item.reply ? [item.reply] : []);
        if (repliesArray.length > 0) {
          if (!item.repliedAt) {
            item.repliedAt = fallbackTime;
            modified = true;
          }
          
          if (!item.replyTimes || item.replyTimes.length < repliesArray.length) {
            item.replyTimes = repliesArray.map((_: any, idx: string | number) => item.replyTimes?.[idx] || fallbackTime);
            modified = true;
          }
        }
      }

      if (modified) {
        camp.markModified("reportData");
        await camp.save();
        updatedCount++;
      }
    }

    return NextResponse.json({ 
      success: true, 
      message: `Migration complete! Updated timestamps for ${updatedCount} campaigns.`,
    });
  } catch (error) {
    console.error("Migration error:", error);
    return NextResponse.json({ 
      success: false, 
      message: "Migration failed", 
      error: error instanceof Error ? error.message : "Unknown error" 
    }, { status: 500 });
  }
}