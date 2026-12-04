/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Campaign from "@/models/Campaign";
import CampaignReport from "@/models/CampaignReport";

export async function GET() {
  try {
    await connectDB();
    
    const campaigns = await Campaign.find({ status: { $in: ["running", "paused", "saved", "scheduled"] } }).lean();
    let totalFixed = 0;

    for (const campaign of campaigns) {
      const existingReports = await CampaignReport.find({ campaignId: campaign._id }).select("phone index").lean();
      const existingPhones = new Set(existingReports.map(r => r.phone));
      
      const missingReports: any[] = [];
      
      campaign.phoneNumbers.forEach((phone: any, index: string | number) => {
        if (!existingPhones.has(phone)) {
          missingReports.push({
            campaignId: campaign._id,
            userId: campaign.userId,
            index: index, // ✅ CRITICAL: Map the exact index for variables
            phone,
            name: campaign.names?.[index] || "",
            additionalData: campaign.additionalFieldsData?.[index] || [],
            status: "pending",
          });
        }
      });

      if (missingReports.length > 0) {
        try {
          await CampaignReport.insertMany(missingReports, { ordered: false });
          totalFixed += missingReports.length;
        } catch (err: any) {
          if (err.code !== 11000) console.error("Error inserting missing reports:", err.message);
        }
      }
      
      // Also ensure existing reports have the correct index if they were migrated without it
      for (const report of existingReports) {
        if (report.index === undefined || report.index === null) {
           const correctIndex = campaign.phoneNumbers.indexOf(report.phone);
           if (correctIndex !== -1) {
             await CampaignReport.updateOne({ _id: report._id }, { $set: { index: correctIndex } });
           }
        }
      }
    }

    return NextResponse.json({ 
      success: true, 
      message: `✅ Fix complete! Created ${totalFixed} missing pending contacts and fixed indexes. You can now resume your campaigns.`
    });

  } catch (error: any) {
    console.error("Fix Pending Campaigns Error:", error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}