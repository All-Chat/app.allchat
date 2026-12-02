/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import DripCampaign from "@/models/DripCampaign";
import DripEnrollment from "@/models/DripEnrollment";
import Message from "@/models/Message";
import { collectStepReplies } from "@/lib/drip";

// REPORT: per-step funnel (sent / delivered / read / failed / skipped), contact status, replies
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await connectDB();
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ success: false, message: "Invalid ID" }, { status: 400 });
    const campaign: any = await DripCampaign.findOne({ _id: id, userId }).lean();
    if (!campaign) return NextResponse.json({ success: false, message: "Not found" }, { status: 404 });

    const cid = campaign._id;

    // Contact status counts + stop reasons
    const [statusCounts, stopReasons] = await Promise.all([
      DripEnrollment.aggregate([{ $match: { campaignId: cid } }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
      DripEnrollment.aggregate([
        { $match: { campaignId: cid, status: "stopped" } },
        { $group: { _id: "$stopReason", n: { $sum: 1 } } },
      ]),
    ]);

    // Delivery status of every sent message, per step (WhatsApp receipts update Message.status)
    const sentRows = await DripEnrollment.aggregate([
      { $match: { campaignId: cid } },
      { $unwind: "$history" },
      { $match: { "history.status": "sent", "history.wamid": { $ne: null } } },
      { $project: { _id: 0, step: "$history.stepIndex", wamid: "$history.wamid" } },
    ]);
    const statusByWamid = new Map<string, string>();
    const wamids = sentRows.map((r: any) => r.wamid);
    for (let i = 0; i < wamids.length; i += 5000) {
      const msgs = await Message.find({ whatsappMessageId: { $in: wamids.slice(i, i + 5000) } })
        .select("whatsappMessageId status").lean<any[]>();
      msgs.forEach((m) => statusByWamid.set(m.whatsappMessageId, m.status));
    }
    const delivery = campaign.steps.map(() => ({ delivered: 0, read: 0, undelivered: 0 }));
    for (const r of sentRows) {
      const s = statusByWamid.get(r.wamid);
      const d = delivery[r.step];
      if (!d) continue;
      if (s === "read") { d.read++; d.delivered++; }
      else if (s === "delivered") d.delivered++;
      else if (s === "failed" || s === "undelivered" || s === "invalid") d.undelivered++;
    }

    // Replies per step (first 5 after each step, until the next step)
    const all = await DripEnrollment.find({ campaignId: cid }).select("phone history").lean<any[]>();
    const replyMap = await collectStepReplies(campaign.userId, all);
    const stepReplied = campaign.steps.map(() => ({ repliedContacts: 0, replies: 0 }));
    let replied = 0;
    for (const perStep of replyMap.values()) {
      let any = false;
      perStep.forEach((list, i) => {
        if (!list?.length || !stepReplied[i]) return;
        any = true;
        stepReplied[i].repliedContacts++;
        stepReplied[i].replies += list.length;
      });
      if (any) replied++;
    }

    return NextResponse.json({
      success: true,
      campaign,
      statusCounts: Object.fromEntries(statusCounts.map((s: any) => [s._id, s.n])),
      stopReasons: Object.fromEntries(stopReasons.map((s: any) => [s._id || "unknown", s.n])),
      steps: campaign.steps.map((s: any, i: number) => ({
        index: i, type: s.type, templateName: s.templateName, text: s.text,
        sent: s.sentCount || 0, failed: s.failedCount || 0, skipped: s.skippedCount || 0, ...delivery[i], ...stepReplied[i],
      })),
      replied,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
