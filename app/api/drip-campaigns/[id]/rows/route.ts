/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import DripCampaign from "@/models/DripCampaign";
import { buildDripRows, DRIP_STATUSES, filterDripRows, statusCounts, stepButtons } from "@/lib/drip-report";

// Report rows with the same filters as Campaign Reports:
// ?scope=all|<stepIndex> &showOnly=a,b &filterOut=c &button=all|other|<text> &q= &page= &sort=original|latest &download=true
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await connectDB();
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ success: false, message: "Invalid ID" }, { status: 400 });
    const campaign: any = await DripCampaign.findOne({ _id: id, userId }).lean();
    if (!campaign) return NextResponse.json({ success: false, message: "Not found" }, { status: 404 });

    const sp = new URL(req.url).searchParams;
    const scopeRaw = sp.get("scope") || "all";
    const scope = scopeRaw === "all" ? "all" : Math.min(Math.max(0, Number(scopeRaw) || 0), campaign.steps.length - 1);
    const list = (k: string) => (sp.get(k) || "").split(",").map((s) => s.trim()).filter((s) => (DRIP_STATUSES as readonly string[]).includes(s));

    const [rows, buttons] = await Promise.all([buildDripRows(campaign, sp.get("fresh") === "true"), stepButtons(campaign)]);
    const filtered = filterDripRows(rows, {
      scope, showOnly: list("showOnly"), filterOut: list("filterOut"), button: sp.get("button") || "all", q: sp.get("q") || "",
    }, buttons);
    if (sp.get("sort") === "latest") filtered.sort((a, b) => b.lastActivity - a.lastActivity);

    const base = { success: true, campaign, buttons, counts: statusCounts(rows, scope), totalFiltered: filtered.length, total: rows.length };
    if (sp.get("download") === "true") return NextResponse.json({ ...base, rows: filtered });

    const limit = 25;
    const totalPages = Math.max(1, Math.ceil(filtered.length / limit));
    const page = Math.min(Math.max(1, Number(sp.get("page")) || 1), totalPages);
    return NextResponse.json({ ...base, rows: filtered.slice((page - 1) * limit, page * limit), page, totalPages });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
