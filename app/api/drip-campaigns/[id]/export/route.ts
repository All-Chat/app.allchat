/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import DripCampaign from "@/models/DripCampaign";
import DripEnrollment from "@/models/DripEnrollment";
import Message from "@/models/Message";
import { collectStepReplies, MAX_REPLIES_PER_STEP } from "@/lib/drip";

const csv = (v: any) => {
  const s = v == null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const ist = (d: any) => (d ? new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "");

// CSV report: one row per contact, with each step's result and delivery status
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

    const enrollments: any[] = await DripEnrollment.find({ campaignId: campaign._id }).sort({ createdAt: 1 }).lean();

    const wamids = enrollments.flatMap((e) => (e.history || []).map((h: any) => h.wamid).filter(Boolean));
    const statusByWamid = new Map<string, string>();
    for (let i = 0; i < wamids.length; i += 5000) {
      const msgs = await Message.find({ whatsappMessageId: { $in: wamids.slice(i, i + 5000) } }).select("whatsappMessageId status").lean<any[]>();
      msgs.forEach((m) => statusByWamid.set(m.whatsappMessageId, m.status));
    }

    const replyMap = await collectStepReplies(campaign.userId, enrollments);

    const fieldNames: string[] = campaign.fieldNames || [];
    const header = [
      "Phone", "Name", ...fieldNames, "Status", "Stop reason", "Steps done", "Next message (IST)",
      ...campaign.steps.flatMap((_: any, i: number) => [
        `Step ${i + 1} result`, `Step ${i + 1} delivery`, `Step ${i + 1} time (IST)`, `Step ${i + 1} error`,
        ...Array.from({ length: MAX_REPLIES_PER_STEP }, (_, r) => `Step ${i + 1} reply ${r + 1}`),
      ]),
    ];
    const lines = [header.map(csv).join(",")];
    for (const e of enrollments) {
      const byStep = new Map<number, any>();
      (e.history || []).forEach((h: any) => byStep.set(h.stepIndex, h));
      const replies = replyMap.get(String(e._id)) || [];
      lines.push([
        `+${e.phone}`, e.name, ...fieldNames.map((f) => e.fields?.[f] ?? ""),
        e.status, e.stopReason, Math.min(e.currentStep, campaign.steps.length), e.status === "active" ? ist(e.nextRunAt) : "",
        ...campaign.steps.flatMap((_: any, i: number) => {
          const h = byStep.get(i);
          const r = Array.from({ length: MAX_REPLIES_PER_STEP }, (_, k) => {
            const rep = replies[i]?.[k];
            return rep ? `${rep.text} (${ist(rep.at)})` : "";
          });
          return h ? [h.status, h.wamid ? statusByWamid.get(h.wamid) || "sent" : "", ist(h.at), h.error, ...r] : ["", "", "", "", ...r];
        }),
      ].map(csv).join(","));
    }

    const filename = `drip-${String(campaign.name).replace(/[^a-z0-9-_]+/gi, "-").toLowerCase()}-report.csv`;
    return new NextResponse("﻿" + lines.join("\r\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
