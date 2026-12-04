/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import CampaignReport from "@/models/CampaignReport";
import Message from "@/models/Message";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, message: "Unauthorized. Please log in first." }, { status: 401 });
    }

    await connectDB();

    // 1. Fetch all incoming messages that have a valid contactName
    const messages = await Message.find({
      direction: 'in',
      contactName: { $exists: true, $ne: null, $nin: [""] }
    }).select("phone contactName").lean();

    // 2. Create a map of last 10 digits -> contactName
    const nameMap: Record<string, string> = {};
    messages.forEach(m => {
      const p10 = m.phone.replace(/\D/g, '').slice(-10);
      if (p10 && !nameMap[p10]) {
        nameMap[p10] = m.contactName;
      }
    });

    // 3. Find all campaign reports where the name is missing, "Unknown", "N/A", or "—"
    const reportsToUpdate = await CampaignReport.find({
      $or: [
        { name: { $exists: false } },
        { name: null },
        { name: "" },
        { name: "Unknown" },
        { name: "unknown" },
        { name: "N/A" },
        { name: "—" },
        { name: "-" }
      ]
    }).select("_id phone name").lean();

    // 4. Prepare bulk update operations
    const bulkOps: any[] = [];
    for (const report of reportsToUpdate) {
      const p10 = report.phone ? report.phone.replace(/\D/g, '').slice(-10) : '';
      if (p10 && nameMap[p10]) {
        bulkOps.push({
          updateOne: {
            filter: { _id: report._id },
            update: { $set: { name: nameMap[p10] } }
          }
        });
      }
    }

    // 5. Execute the bulk update if there are records to update
    if (bulkOps.length > 0) {
      const result = await CampaignReport.bulkWrite(bulkOps);
      return NextResponse.json({ 
        success: true, 
        message: `Successfully updated ${result.modifiedCount} existing report names.`,
        totalChecked: reportsToUpdate.length
      });
    } else {
      return NextResponse.json({ 
        success: true, 
        message: "No existing reports needed updating. All names are already correct!",
        totalChecked: 0
      });
    }

  } catch (error: any) {
    console.error("Error fixing report names:", error);
    return NextResponse.json(
      { success: false, message: error.message || "Server Error" },
      { status: 500 }
    );
  }
}