/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { currentReseller } from "@/lib/reseller";
import { isAdminRequest } from "@/lib/platform-admin-server";
import { canAccessUser } from "@/lib/admin-users";
import { connectDB } from "@/lib/mongodb";
import mongoose from "mongoose";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import Campaign from "@/models/Campaign";
import User from "@/models/User";
import Transaction from "@/models/Transaction";


// ✅ NEW: Outgoing message charge description patterns
// These match what the webhook writes in chargeOutgoingMessage() descriptions
const MESSAGE_CHARGE_DESCRIPTIONS = [
  "outgoing message charge",
  "workflow/automated message charge",
  "workflow",
  "form message charge",
  "form inactivity message charge",
  "form abandonment message charge",
  "form completion message charge",
  "form restart message charge",
  "form validation message charge",
  "form initiation message charge",
  "ai agent message charge",
  // Appointments: booking chat, plain-text reminders and birthday wishes
  "appointment",
  "birthday wish",
  // Typed, planned or sent by hand in Live Chat, and order updates inside the 24 hours
  "live chat",
  "order update message charge",
];

/** Service messages: every outgoing message without a template. Drip campaigns have their own row under usage. */
const serviceMessageQuery = (userIds: mongoose.Types.ObjectId[]) => ({
  userId: { $in: userIds },
  type: { $in: ["debit", "charge", "usage"] },
  description: { $regex: MESSAGE_CHARGE_DESCRIPTIONS.join("|"), $options: "i" },
  "metadata.source": { $ne: "drip" },
});

/** All-time total for service messages, and the amount per day for the graph (days in the viewer's time zone). */
async function serviceStats(userIds: mongoose.Types.ObjectId[], tz: string) {
  let timezone = "Asia/Kolkata";
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    if (tz) timezone = tz;
  } catch {
    /* unknown time zone: use India's */
  }
  const match = { ...serviceMessageQuery(userIds), status: "success", amount: { $gt: 0 } };
  const [[all], days] = await Promise.all([
    Transaction.aggregate([{ $match: match }, { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } }]),
    Transaction.aggregate([
      { $match: { ...match, createdAt: { $gte: new Date(Date.now() - 31 * 86400_000) } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone } }, amount: { $sum: "$amount" } } },
      { $sort: { _id: 1 } },
    ]),
  ]);
  const round = (n: number) => Math.round((n || 0) * 100) / 100;
  return { total: round(all?.total), count: all?.count || 0, days: days.map((d: any) => ({ day: d._id as string, amount: round(d.amount) })) };
}

export async function GET(req: Request) {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);

    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type") || "recharge";
    const page = parseInt(searchParams.get("page") || "1");
    const limit = parseInt(searchParams.get("limit") || "10");
    const search = searchParams.get("search") || "";
    const skip = (page - 1) * limit;

    const requestedUserId = searchParams.get("userId");
    let targetUserId: string | undefined = session?.user?.id;

    // Another account's logs: the AllChat admin may read anyone's; a reseller only its own customers'
    if (requestedUserId && requestedUserId !== session?.user?.id) {
      if (await isAdminRequest()) {
        targetUserId = requestedUserId;
      } else {
        const reseller = await currentReseller();
        if (!reseller || !(await canAccessUser({ kind: "reseller", reseller }, requestedUserId))) {
          return NextResponse.json({ success: false, message: "Not allowed" }, { status: 403 });
        }
        targetUserId = requestedUserId;
      }
    }

    if (!targetUserId) {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    const userObjId = new mongoose.Types.ObjectId(targetUserId);

    const userDoc = await User.findById(userObjId).select("parentTenantId").lean();
    const parentTenantId = (userDoc as any)?.parentTenantId;

    const userIdsToQuery = [userObjId];
    if (parentTenantId) {
      userIdsToQuery.push(new mongoose.Types.ObjectId(parentTenantId));
    }

    if (type === "service-stats") {
      return NextResponse.json({ success: true, service: await serviceStats(userIdsToQuery, searchParams.get("tz") || "") });
    }

    let transactions: any[] = [];
    let totalRecords = 0;

    let billingUser: any = await User.findById(userObjId).select("balance totalRecharged parentTenantId").lean();
    if (billingUser?.parentTenantId) {
      const parent = await User.findOne({ tenantId: billingUser.parentTenantId }).select("balance totalRecharged").lean();
      if (parent) billingUser = parent;
    }

    // =========================================================================
    // USAGE TAB — Test messages + Campaign usage (UNCHANGED)
    // =========================================================================
    if (type === "usage") {
      const [testMsgs, campaigns] = await Promise.all([
        Transaction.find({
          userId: { $in: userIdsToQuery },
          type: "test_message",
          status: "success"
        })
        .select("amount createdAt metadata.templateName metadata.phone")
        .sort({ createdAt: -1 })
        .limit(500)
        .lean(),

        Campaign.find({
          userId: { $in: userIdsToQuery },
          status: { $in: ["running", "paused", "completed", "failed", "stopped"] }
        })
        .select("name templateName status createdAt pricePerMessage liveStats totalDeducted")
        .sort({ createdAt: -1 })
        .lean()
      ]);

      const testUsages = testMsgs.map((t: any) => ({
        _id: t._id,
        type: "usage",
        amount: t.amount,
        description: "Test Message Sent",
        status: "success",
        createdAt: t.createdAt,
        metadata: {
          campaignName: "-",
          templateName: t.metadata?.templateName,
          phone: t.metadata?.phone,
        }
      }));

      const campaignUsages = campaigns.map((camp: any) => {
        const ls = camp.liveStats || {};
        const deliveredCombined =
          Number(ls.sent || 0) +
          Number(ls.delivered || 0) +
          Number(ls.read || 0) +
          Number(ls.replied || 0);

        const amount = Number(camp.totalDeducted || 0);

        return {
          _id: camp._id,
          type: "usage",
          amount: amount,
          description: `Campaign Usage`,
          status: camp.status === "failed" ? "failed" : "success",
          createdAt: camp.createdAt,
          metadata: {
            campaignName: camp.name,
            templateName: camp.templateName,
            phone: `${deliveredCombined} delivered`,
          }
        };
      });

      // Drip campaigns: one row per campaign, summed from their per-message charges
      const dripAgg = await Transaction.aggregate([
        { $match: { userId: { $in: userIdsToQuery }, "metadata.source": "drip", status: "success" } },
        {
          $group: {
            _id: { $ifNull: ["$metadata.dripCampaignId", "$metadata.campaignName"] },
            campaignName: { $last: "$metadata.campaignName" },
            amount: { $sum: "$amount" },
            messages: { $sum: 1 },
            templates: { $addToSet: "$metadata.templateName" },
            firstAt: { $min: "$createdAt" },
          },
        },
      ]);
      const dripUsages = dripAgg.map((d: any) => ({
        _id: `drip-${d._id}`,
        type: "usage",
        amount: Math.round(Number(d.amount || 0) * 100) / 100,
        description: "Drip Campaign Usage",
        status: "success",
        createdAt: d.firstAt,
        metadata: {
          campaignName: d.campaignName,
          templateName: (d.templates || []).filter(Boolean).join(", "),
          phone: `${d.messages} message${d.messages === 1 ? "" : "s"} charged`,
        },
      }));

      // Appointment reminders & birthday wishes sent with a template:
      // one row per kind + service + month, summed from the per-message charges
      const apptAgg = await Transaction.aggregate([
        { $match: { userId: { $in: userIdsToQuery }, "metadata.source": "appointments", type: "campaign", status: "success" } },
        {
          $group: {
            _id: {
              kind: { $ifNull: ["$metadata.kind", "reminder"] },
              service: { $ifNull: ["$metadata.service", ""] },
              month: { $dateToString: { format: "%Y-%m", date: "$createdAt", timezone: "Asia/Kolkata" } },
            },
            amount: { $sum: "$amount" },
            messages: { $sum: 1 },
            templates: { $addToSet: "$metadata.templateName" },
            lastAt: { $max: "$createdAt" },
          },
        },
      ]);
      const monthName = (ym: string) => {
        const [y, m] = String(ym || "").split("-").map(Number);
        return y && m ? new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }) : "";
      };
      const apptUsages = apptAgg.map((a: any) => {
        const isBirthday = a._id.kind === "birthday";
        return {
          _id: `appt-${a._id.kind}-${a._id.service}-${a._id.month}`,
          type: "usage",
          amount: Math.round(Number(a.amount || 0) * 100) / 100,
          description: isBirthday ? "Birthday Wishes" : "Appointment Reminders",
          status: "success",
          createdAt: a.lastAt,
          metadata: {
            campaignName: `${isBirthday ? "Birthday wishes" : a._id.service || "Appointments"} · ${monthName(a._id.month)}`,
            templateName: (a.templates || []).filter(Boolean).join(", "),
            phone: `${a.messages} message${a.messages === 1 ? "" : "s"} charged`,
          },
        };
      });

      // Google Business moved to its own dashboard. Searches paid before that stay in the list.
      const nearby = (await Transaction.find({ userId: { $in: userIdsToQuery }, "metadata.source": "nearby-search", status: "success" }).select("amount createdAt metadata.query").sort({ createdAt: -1 }).limit(500).lean()).map((t: any) => ({
        _id: t._id, type: "usage", amount: t.amount, description: "Google Business Search", status: "success", createdAt: t.createdAt,
        metadata: { campaignName: `Google Business: ${t.metadata?.query || ""}`, templateName: "", phone: "1 search" },
      }));

      const aiTokens = (await Transaction.find({ userId: { $in: userIdsToQuery }, "metadata.source": "ai-tokens", status: "success" }).select("amount createdAt").sort({ createdAt: -1 }).limit(500).lean()).map((t: any) => ({
        _id: t._id, type: "usage", amount: t.amount, description: "AI tokens", status: "success", createdAt: t.createdAt, metadata: {} as any,
      }));

      let combined = [...aiTokens, ...nearby, ...testUsages, ...campaignUsages, ...dripUsages, ...apptUsages];

      if (search) {
        const searchNum = parseFloat(search);
        const isNum = !isNaN(searchNum);
        combined = combined.filter(t => {
          const matchesText =
            t.description?.toLowerCase().includes(search.toLowerCase()) ||
            t.metadata?.campaignName?.toLowerCase().includes(search.toLowerCase()) ||
            t.metadata?.templateName?.toLowerCase().includes(search.toLowerCase());
          const matchesNum = isNum && t.amount === searchNum;
          return matchesText || matchesNum;
        });
      }

      combined.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      totalRecords = combined.length;
      transactions = combined.slice(skip, skip + limit);
    }

    // =========================================================================
    // ✅ NEW: MESSAGES TAB — Outgoing non-template message charges
    // =========================================================================
    else if (type === "messages") {
      const query: any = serviceMessageQuery(userIdsToQuery);

      if (search) {
        const searchNum = parseFloat(search);
        const isNum = !isNaN(searchNum);
        query.$or = [
          { description: { $regex: search, $options: "i" } },
          { "metadata.phone": { $regex: search, $options: "i" } }
        ];
        if (isNum) {
          query.$or.push({ amount: searchNum });
        }
      }

      totalRecords = await Transaction.countDocuments(query);
      transactions = await Transaction.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean();
    }

    // =========================================================================
    // RECHARGE TAB (UNCHANGED)
    // =========================================================================
    else {
      const query: any = {
        userId: { $in: userIdsToQuery },
        type: "recharge"
      };

      if (search) {
        const searchNum = parseFloat(search);
        const isNum = !isNaN(searchNum);
        query.$or = [
          { description: { $regex: search, $options: "i" } }
        ];
        if (isNum) {
          query.$or.push({ amount: searchNum });
        }
      }

      totalRecords = await Transaction.countDocuments(query);
      transactions = await Transaction.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean();
    }

    // =========================================================================
    // SUMMARY — includes message charges in totalSpent
    // =========================================================================
    let balance = 0;
    let totalRecharged = 0;
    let totalSpent = 0;

    try {
      balance = billingUser?.balance || 0;
      totalRecharged = billingUser?.totalRecharged || 0;

      // ✅ Compute totalSpent as actual sum of all debits (more accurate than recharged-balance)
      const spentAgg = await Transaction.aggregate([
        { $match: { userId: { $in: userIdsToQuery }, type: { $in: ["debit", "charge", "usage", "test_message", "campaign"] } } },
        { $group: { _id: null, total: { $sum: "$amount" } } }
      ]);
      const spentFromAgg = spentAgg[0]?.total || 0;
      const spentFromBalance = Math.round((totalRecharged - balance) * 100) / 100;

      // Use whichever is larger to avoid negative or zero when refunds happened
      totalSpent = Math.max(spentFromAgg, spentFromBalance, 0);
    } catch (summaryErr) {
      console.error("Error computing transaction summary:", summaryErr);
      // Fallback to old method
      balance = billingUser?.balance || 0;
      totalRecharged = billingUser?.totalRecharged || 0;
      totalSpent = Math.round((totalRecharged - balance) * 100) / 100;
    }

    return NextResponse.json({
      success: true,
      transactions,
      summary: {
        totalRecharged,
        totalSpent: Math.max(totalSpent, 0),
        currentBalance: balance,
      },
      pagination: {
        totalPages: Math.ceil(totalRecords / limit),
        currentPage: page,
        totalRecords,
      },
    });
  } catch (error: any) {
    console.error("Error fetching transactions:", error);
    return NextResponse.json(
      { success: false, message: error.message || "Server Error" },
      { status: 500 }
    );
  }
}