/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import SheetSyncConfig from "@/models/SheetSyncConfig";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export async function POST(req: Request) {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;

    if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { configId, isSyncing, intervalValue, intervalUnit, countryCode } = await req.json();
    
    if (!configId) return NextResponse.json({ error: "Config ID is required" }, { status: 400 });

    // Only the country of the numbers is changed
    if (countryCode !== undefined) {
      const code = String(countryCode).replace(/\D/g, "").slice(0, 4);
      if (!code) return NextResponse.json({ error: "Choose a country" }, { status: 400 });
      const saved = await SheetSyncConfig.findOneAndUpdate({ _id: configId, userId }, { countryCode: code }, { new: true });
      return saved ? NextResponse.json({ success: true, config: saved }) : NextResponse.json({ error: "Config not found" }, { status: 404 });
    }

    // If turning on, we reset lastSynced so the background worker picks it up immediately
    const updateData: any = { isSyncing, intervalValue, intervalUnit };
    if (isSyncing) {
      updateData.lastSynced = null; 
      updateData.lastRunStatus = "Waiting for first run...";
    } else {
      updateData.lastRunStatus = "Stopped";
    }

    const updatedConfig = await SheetSyncConfig.findOneAndUpdate(
      { _id: configId, userId },
      updateData,
      { new: true }
    );

    if (!updatedConfig) return NextResponse.json({ error: "Config not found" }, { status: 404 });

    return NextResponse.json({ success: true, config: updatedConfig });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
