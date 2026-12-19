/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { buildCombinedReport, type ReportType } from "@/lib/combined-report";

export const maxDuration = 120;

// GET /api/reports/combined?type=campaigns|drip|sheet&days=30 (days=0: all time)
export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
    await connectDB();
    const sp = new URL(req.url).searchParams;
    const type = (["campaigns", "drip", "sheet"].includes(sp.get("type") || "") ? sp.get("type") : "campaigns") as ReportType;
    const days = [0, 7, 30, 90, 365].includes(Number(sp.get("days"))) ? Number(sp.get("days")) : 30;
    const report = await buildCombinedReport(session.user.id, type, days);
    return NextResponse.json({ success: true, ...report });
  } catch (error: any) {
    console.error("Combined report error:", error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
