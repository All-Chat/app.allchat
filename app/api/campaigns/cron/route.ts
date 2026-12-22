/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { runDueCampaigns } from "@/lib/start-campaign";

export const dynamic = "force-dynamic";

/** Starts scheduled campaigns that are due. The utility worker already does this every 30 seconds. */
export async function GET() {
  try {
    return NextResponse.json({ success: true, triggered: await runDueCampaigns() });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
