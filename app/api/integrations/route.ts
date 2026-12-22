/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import IntegrationConnection from "@/models/IntegrationConnection";
import ApiKey from "@/models/ApiKey";
import { sessionUserId } from "@/lib/integrations/api-auth";
import { blockedApps } from "@/lib/integration-access";

/** Which apps this account has connected (for the Integrations page badges). */
export async function GET() {
  const userId = await sessionUserId();
  if (!userId) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  await connectDB();
  const [connections, keys] = await Promise.all([
    IntegrationConnection.find({ userId }).select("appId enabled stats").lean(),
    ApiKey.countDocuments({ userId, revokedAt: null }),
  ]);
  return NextResponse.json({
    success: true,
    connections: (connections as any[]).map((c) => ({ appId: c.appId, enabled: !!c.enabled, stats: c.stats || {} })),
    activeApiKeys: keys,
    // Apps the admin blocked for this account: shown as "not available".
    blockedApps: Array.from(await blockedApps(userId)),
  });
}
