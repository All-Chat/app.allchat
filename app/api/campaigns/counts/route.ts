/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import Campaign from "@/models/Campaign";
import { NO_STATS, readCampaignStats } from "@/lib/campaign-stats";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export async function GET(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

    await connectDB();
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "25", 10)));
    const skip = (page - 1) * limit;

    const campaigns = await Campaign.aggregate([
      { $match: { userId: new mongoose.Types.ObjectId(userId) } },
      { $sort: { createdAt: -1 } },
      { $skip: skip },
      { $limit: limit },
      {
        $project: {
          name: 1, templateName: 1, templateCategory: 1, languageCode: 1, status: 1,
          totalMessages: 1, totalDeducted: 1, scheduledAt: 1, scheduleNote: 1, createdAt: 1, completedAt: 1,
          sheetUrl: 1, standaloneSheetUrl: 1
        }
      }
    ]);

    if (!campaigns || campaigns.length === 0) {
      return NextResponse.json({ success: true, campaigns: [], page, limit });
    }

    const { stats: statsMap, refreshing } = await readCampaignStats(campaigns);

    const fixedCampaigns = campaigns.map((c: any) => {
      const stats = statsMap.get(String(c._id)) || NO_STATS;
      const docCount = stats.docCount || 0;
      const total = c.totalMessages || docCount || 0;

      const sent = stats.sent || 0;
      const delivered = stats.delivered || 0;
      const read = stats.read || 0;
      const replied = stats.replied || 0;
      const failed = stats.failed || 0;
      const invalid = stats.invalid || 0;
      const duplicate = stats.duplicate || 0;

      const processed = sent + delivered + read + replied + failed + invalid + duplicate;
      const pending = Math.max(0, total - processed);

      return {
        ...c,
        liveStats: { total, sent, delivered, read, replied, failed, invalid, duplicate, pending },
        languageCode: c.languageCode || "en",
        totalDeducted: c.totalDeducted || 0,
      };
    });

    return NextResponse.json({ success: true, campaigns: fixedCampaigns, refreshing, page, limit });
  } catch (error: any) {
    console.error("❌ Counts API Error:", error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
