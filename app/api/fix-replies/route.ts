import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import CampaignReport from "@/models/CampaignReport";
import Message from "@/models/Message";

export async function GET() {
  try {
    await connectDB();
    
    // Find all reports that have replies (to fix both the broken ones and the ones the previous script ruined)
    const reports = await CampaignReport.find({ 
      status: "replied", 
      replies: { $exists: true, $ne: [] } 
    }).limit(10000);
    
    let fixedCount = 0;
    
    for (const report of reports) {
      // If there are no replyTimes, we can't accurately match them, so we skip
      if (!report.replyTimes || report.replyTimes.length === 0) continue;
      
      // Fetch all incoming messages for this phone number
      const messages = await Message.find({ 
        phone: report.phone, 
        direction: "in"
      }).lean();
      
      let isUpdated = false;
      const newReplies = [...report.replies];
      
      for (let i = 0; i < report.replyTimes.length; i++) {
        const replyTimeMs = new Date(report.replyTimes[i]).getTime();
        
        // Find the exact message that matches the time (with a 2-second tolerance for database execution delay)
        const matchingMsg = messages.find(m => {
          if (!m.createdAt) return false;
          const timeDiff = Math.abs(new Date(m.createdAt).getTime() - replyTimeMs);
          return timeDiff <= 2000; // Strict 2-second match
        });
        
        if (matchingMsg && matchingMsg.text) {
          // If the database text is different from what is currently saved in the report
          if (newReplies[i] !== matchingMsg.text) {
            newReplies[i] = matchingMsg.text;
            isUpdated = true;
          }
        }
      }
      
      if (isUpdated) {
        // Using updateOne to bypass schema validation errors
        await CampaignReport.updateOne(
          { _id: report._id },
          { $set: { replies: newReplies } }
        );
        fixedCount++;
      }
    }
    
    return NextResponse.json({ 
      success: true, 
      message: `Strictly fixed ${fixedCount} out of ${reports.length} reports.`,
      fixedCount,
      totalFound: reports.length
    });
  } catch (error) {
    console.error("Fix Replies Error:", error);
    return NextResponse.json({ success: false, error: String(error) }, { status: 500 });
  }
}