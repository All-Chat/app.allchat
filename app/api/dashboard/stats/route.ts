/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import Workflow from "@/models/Workflow";
import Campaign from "@/models/Campaign";
import { readCampaignStats } from "@/lib/campaign-stats";
import { readDashboardNumbers } from "@/lib/dashboard-numbers";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getMinPrice } from "@/lib/billing";
import mongoose from "mongoose";

export async function GET() {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

    const userObjId = new mongoose.Types.ObjectId(userId);
    const user = await User.findById(userObjId).select("balance totalRecharged pricePerMessage whatsappAccessToken whatsappPhoneNumberId parentTenantId isTenant tenantId");
    if (!user) return NextResponse.json({ success: false, message: "User not found" }, { status: 404 });

    // Slow numbers are saved ones, brought up to date by the stats worker
    const [numbers, totalWorkflows, totalCampaigns, activeCampaigns] = await Promise.all([
      readDashboardNumbers(user),
      Workflow.countDocuments({ userId: userObjId }),
      Campaign.countDocuments({ userId: userObjId }),
      Campaign.aggregate([
      { $match: { userId: userObjId, status: { $in: ["running", "scheduled", "completed"] } } },
      { $sort: { createdAt: -1 } },
      { $limit: 5 },
      {
        $project: {
          name: 1, status: 1,
          total: { $ifNull: ["$totalMessages", 0] },
          sentCount: { $ifNull: ["$sentCount", 0] },
          totalDeducted: { $ifNull: ["$totalDeducted", 0] },
          completedAt: 1,
        },
      },
      ]),
    ]);

    const { stats, refreshing } = await readCampaignStats(activeCampaigns);

    const campaignData = activeCampaigns.map((camp: any) => {
      const total = camp.total || 0;
      const readCount = stats.get(String(camp._id))?.read || 0;
      const sentCount = camp.sentCount || 0;
      return {
        _id: camp._id, name: camp.name, status: camp.status, total,
        sentCount, readCount,
        readPercent: total > 0 ? Math.round((readCount / total) * 100) : 0,
        progress: total > 0 ? Math.round((sentCount / total) * 100) : 0,
        totalDeducted: camp.totalDeducted || 0,
      };
    });

    let billingUser: any = user;
    if (user.parentTenantId) {
      const parent = await User.findOne({ tenantId: user.parentTenantId }).select("balance totalRecharged priceMarketing priceUtility priceAuthentication");
      if (parent) billingUser = parent;
    }

    const balance = billingUser?.balance || 0;
    const totalRecharged = billingUser?.totalRecharged || 0;
    const totalSpent = Math.round((totalRecharged - balance) * 100) / 100;
    const minPrice = getMinPrice(billingUser);
    const canSendMessage = minPrice === 0 || balance >= minPrice;

    return NextResponse.json({
      success: true,
      totalChats: numbers.totalChats,
      totalWorkflows, totalCampaigns,
      campaigns: campaignData,
      phoneDetails: numbers.phoneDetails,
      refreshing: refreshing || numbers.refreshing,
      billing: { balance, totalRecharged, totalSpent: Math.max(totalSpent, 0), canSendMessage },
    });
  } catch (error: any) {
    console.error("Dashboard Stats Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
