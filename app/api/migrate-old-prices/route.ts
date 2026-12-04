/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Campaign from "@/models/Campaign";
import CampaignReport from "@/models/CampaignReport";
import User from "@/models/User";
import { getPriceForCategory } from "@/lib/billing";
import mongoose from "mongoose";

export async function GET() {
  try {
    await connectDB();

    // Fetch ALL campaigns that have been started
    const campaigns = await Campaign.find({ 
      status: { $in: ["running", "paused", "completed", "failed", "stopped"] } 
    }).lean();

    let updatedCampaignsCount = 0;
    let updatedReportsCount = 0;

    for (const campaign of campaigns) {
      console.log(`Processing Campaign: ${campaign.name} (${campaign._id})`);

      // 1. Fetch the payer to get their pricing settings
      const payer: any = await User.findById(campaign.userId).lean();
      if (!payer) {
        console.log(` -> Skipping: Payer not found.`);
        continue;
      }

      // 2. Calculate the EXACT price per message
      let pp = Number(campaign.pricePerMessage);
      if (!pp || pp <= 0) {
        pp = getPriceForCategory(payer, campaign.templateCategory || "MARKETING");
      }

      if (pp <= 0) {
        console.log(` -> Skipping: Price calculated as 0.`);
        continue;
      }

      console.log(` -> Calculated Price Per Message: ${pp}`);

      // 3. Update all successfully sent reports with the correct chargedAmount
      const reportResult = await CampaignReport.updateMany(
        { 
          campaignId: new mongoose.Types.ObjectId(campaign._id), 
          status: { $in: ["sent", "delivered", "read", "replied"] } 
        },
        { 
          $set: { charged: true, chargedAmount: pp } 
        }
      );

      updatedReportsCount += reportResult.modifiedCount || 0;

      // 4. Recalculate the totalDeducted for the campaign from CampaignReport
      const aggResult = await CampaignReport.aggregate([
        { 
          $match: { 
            campaignId: new mongoose.Types.ObjectId(campaign._id), 
            status: { $in: ["sent", "delivered", "read", "replied"] } 
          } 
        },
        { 
          $group: { 
            _id: null, 
            total: { $sum: "$chargedAmount" } 
          } 
        }
      ]);

      let newTotalDeducted = aggResult[0]?.total ? Math.round(aggResult[0].total * 100) / 100 : 0;

      // 4.5 FALLBACK: For very old campaigns where CampaignReport is empty, use sentCount
      if (newTotalDeducted === 0 && (campaign.sentCount || 0) > 0) {
        newTotalDeducted = Math.round((campaign.sentCount * pp) * 100) / 100;
        console.log(` -> Fallback used: Calculated from sentCount (${campaign.sentCount} * ${pp}) = ${newTotalDeducted}`);
      }

      // 5. Forcefully Update the Campaign document with the new price and deduction
      await Campaign.updateOne(
        { _id: campaign._id },
        { 
          $set: { 
            totalDeducted: newTotalDeducted, 
            pricePerMessage: pp // Lock in the price so the UI shows it correctly
          } 
        }
      );

      console.log(` -> Updated Campaign totalDeducted: ${newTotalDeducted}`);
      updatedCampaignsCount++;
    }

    return NextResponse.json({ 
      success: true, 
      message: `✅ Migration complete! Fixed prices for ${updatedCampaignsCount} campaigns and ${updatedReportsCount} message reports.` 
    });

  } catch (error: any) {
    console.error("❌ Migration Error:", error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}