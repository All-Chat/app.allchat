/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import CampaignReport from "@/models/CampaignReport";
import Message from "@/models/Message";
import mongoose from "mongoose";

export async function GET(req: Request) {
  try {
    await connectDB();

    const nameMap: Record<string, string> = {};
    const possibleNameFields = ['contactName', 'name', 'senderName', 'profileName', 'fromName', 'pushName', 'waName', 'sender'];
    const fieldsFound = new Set();

    // 1. Scan Message Collection for ANY possible name field
    const messages = await Message.find({ direction: 'in' }).lean();
    messages.forEach(m => {
      const p10 = m.phone ? String(m.phone).replace(/\D/g, '').slice(-10) : '';
      if (!p10) return;
      
      for (const field of possibleNameFields) {
        if (m[field] && typeof m[field] === 'string' && m[field].trim() !== '') {
          if (!nameMap[p10]) {
            nameMap[p10] = m[field].trim();
            fieldsFound.add(`Message.${field}`);
          }
          break;
        }
      }
    });

    // 2. Check if a Contact model exists and scan it too
    let contactModel = null;
    try {
      contactModel = mongoose.model('Contact');
    } catch (e) {
      // Contact model doesn't exist, ignore
    }

    if (contactModel) {
      const contacts = await contactModel.find({}).limit(10000).lean();
      contacts.forEach((c: any) => {
        const p10 = c.phone ? String(c.phone).replace(/\D/g, '').slice(-10) : '';
        if (!p10) return;
        
        for (const field of possibleNameFields) {
          if (c[field] && typeof c[field] === 'string' && c[field].trim() !== '') {
            if (!nameMap[p10]) {
              nameMap[p10] = c[field].trim();
              fieldsFound.add(`Contact.${field}`);
            }
            break;
          }
        }
      });
    }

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
      const p10 = report.phone ? String(report.phone).replace(/\D/g, '').slice(-10) : '';
      if (p10 && nameMap[p10]) {
        bulkOps.push({
          updateOne: {
            filter: { _id: report._id },
            update: { $set: { name: nameMap[p10] } }
          }
        });
      }
    }

    // 5. Execute the bulk update
    let modifiedCount = 0;
    if (bulkOps.length > 0) {
      const result = await CampaignReport.bulkWrite(bulkOps);
      modifiedCount = result.modifiedCount;
    }

    return NextResponse.json({ 
      success: true, 
      message: `Successfully updated ${modifiedCount} existing report names.`,
      totalChecked: reportsToUpdate.length,
      fieldsFound: Array.from(fieldsFound), // Tells us exactly where the names were hiding!
      sampleNames: Object.entries(nameMap).slice(0, 5) // Shows 5 sample names to prove it worked
    });

  } catch (error: any) {
    console.error("Error fixing report names:", error);
    return NextResponse.json(
      { success: false, message: error.message || "Server Error" },
      { status: 500 }
    );
  }
}