/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import Campaign from "@/models/Campaign";
import DripCampaign from "@/models/DripCampaign";
import LeadType from "@/models/LeadType";
import Form from "@/models/Form";
import Tag from "@/models/Tag";
import Segment from "@/models/Segment";
import { getScopeUserIds } from "@/lib/segments";

// Everything the condition builder's dropdowns need, in one call.
export async function GET() {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const userIds = await getScopeUserIds(session.user.id);
    const strIds = userIds.map(String);

    const [campaigns, drips, leadTypes, forms, tags, segments] = await Promise.all([
      Campaign.find({ userId: { $in: userIds } }).select("name createdAt").sort({ createdAt: -1 }).lean<any[]>(),
      DripCampaign.find({ userId: { $in: userIds } }).select("name createdAt").sort({ createdAt: -1 }).lean<any[]>(),
      LeadType.find({ userId: { $in: userIds } }).select("name").sort({ name: 1 }).lean<any[]>(),
      Form.find({ userId: { $in: strIds } }).select("name").sort({ createdAt: -1 }).lean<any[]>(),
      Tag.find({ userId: { $in: userIds } }).select("name").lean<any[]>(),
      Segment.find({ userId: { $in: userIds } }).select("name lastCount").sort({ name: 1 }).lean<any[]>(),
    ]);

    const opt = (rows: any[]) => rows.map((r) => ({ value: String(r._id), label: r.name || "(unnamed)" }));
    return NextResponse.json({
      success: true,
      campaigns: opt(campaigns),
      drips: opt(drips),
      leadTypes: opt(leadTypes),
      forms: opt(forms),
      segments: segments.map((s) => ({ value: String(s._id), label: s.name, count: s.lastCount })),
      tags: [...new Set(tags.map((t) => String(t.name)))].sort((a, b) => a.localeCompare(b)),
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
