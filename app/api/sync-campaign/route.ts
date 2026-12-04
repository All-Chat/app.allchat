/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Campaign from "@/models/Campaign";

export const runtime = "nodejs";

export async function POST() {
  try {
    await connectDB();

    const campaigns = await Campaign.find({});

    let updated = 0;

    for (const campaign of campaigns) {
      const stats = {
        sent: 0,
        delivered: 0,
        read: 0,
        failed: 0,
        replied: 0,
      };

      for (const row of campaign.reportData || []) {
        switch (row.status) {
          case "sent":
            stats.sent++;
            break;
          case "delivered":
            stats.delivered++;
            break;
          case "read":
            stats.read++;
            break;
          case "failed":
          case "invalid":
            stats.failed++;
            break;
          case "replied":
            stats.replied++;
            break;
        }
      }

      await Campaign.updateOne(
        { _id: campaign._id },
        {
          $set: {
            sentCount: stats.sent,
            deliveredCount: stats.delivered,
            readCount: stats.read,
            failedCount: stats.failed,
            repliedCount: stats.replied,
            totalMessages: campaign.reportData?.length || 0,
            lastSyncedAt: new Date(),
          },
        }
      );

      updated++;
    }

    return NextResponse.json({
      success: true,
      campaignsUpdated: updated,
    });
  } catch (e: any) {
    return NextResponse.json(
      {
        success: false,
        error: e.message,
      },
      { status: 500 }
    );
  }
}