/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Campaign from "@/models/Campaign";
import CampaignReport from "@/models/CampaignReport";

export async function GET() {
  try {
    await connectDB();

    // Find 5 campaigns that still have the old reportData array populated
    const campaigns = await Campaign.find({
      "reportData.0": { $exists: true } // Only get campaigns where reportData has at least 1 item
    }).limit(5).lean();

    if (campaigns.length === 0) {
      return NextResponse.json({ 
        success: true, 
        message: "✅ Migration complete! No more campaigns with old reportData found." 
      });
    }

    let totalMigrated = 0;

    for (const campaign of campaigns) {
      if (!campaign.reportData || campaign.reportData.length === 0) continue;

      // Prepare bulk operations for CampaignReport
      const bulkOps = campaign.reportData.map((item: any) => ({
        updateOne: {
          filter: { campaignId: campaign._id, phone: item.phone },
          update: { 
            $set: {
              campaignId: campaign._id,
              userId: campaign.userId,
              phone: item.phone,
              name: item.name || "",
              status: item.status || "pending",
              sentWamid: item.sentWamid || null,
              error: item.error || null,
              replies: item.replies || [],
              reply: item.reply || null,
              deliveredAt: item.deliveredAt || null,
              readAt: item.readAt || null,
              repliedAt: item.repliedAt || null,
              replyTimes: item.replyTimes || [],
              tags: item.tags || [],
              additionalData: item.additionalData || []
            }
          },
          upsert: true // Create if it doesn't exist, update if it does
        }
      }));

      try {
        // Insert into the new CampaignReport collection
        await CampaignReport.bulkWrite(bulkOps, { ordered: false });
        totalMigrated += campaign.reportData.length;
        
        // Clear the old reportData array to free up space and prevent remigration
        await Campaign.updateOne(
          { _id: campaign._id }, 
          { $set: { reportData: [] } }
        );
        
        console.log(`✅ Migrated ${campaign.reportData.length} contacts for campaign: ${campaign.name}`);
      } catch (err: any) {
        console.error(`❌ Error migrating campaign ${campaign._id}:`, err.message);
      }
    }

    return NextResponse.json({ 
      success: true, 
      message: `Migrated ${totalMigrated} contacts from ${campaigns.length} campaigns. Refresh the page to continue migrating the rest.`
    });

  } catch (error: any) {
    console.error("Migration Error:", error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}