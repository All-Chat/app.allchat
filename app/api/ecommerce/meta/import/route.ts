/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { importFromMeta } from "@/lib/meta-import";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

// POST: bring catalogues, products and categories in line with Meta
export async function POST() {
  try {
    const session: any = await getServerSession(authOptions);
    const userId = session?.user?.id?.toString() || session?.user?._id?.toString();
    if (!userId) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
    await connectDB();
    const result = await importFromMeta(userId);
    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    console.error("Meta import error:", error);
    return NextResponse.json({ success: false, message: error?.message || "Couldn't sync with Meta" }, { status: 500 });
  }
}
