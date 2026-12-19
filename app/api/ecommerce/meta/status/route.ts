/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { getMetaCatalogState } from "@/lib/catalog-sync";

export const dynamic = "force-dynamic";

// GET: what is live on Meta right now (catalogues and which products are in them)
export async function GET() {
  try {
    const session: any = await getServerSession(authOptions);
    const userId = session?.user?.id?.toString() || session?.user?._id?.toString();
    if (!userId) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
    await connectDB();
    const state = await getMetaCatalogState(userId);
    return NextResponse.json({ success: true, ...state });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error?.message || "Couldn't read Meta" }, { status: 500 });
  }
}
