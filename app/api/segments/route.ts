/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import Segment from "@/models/Segment";
import { evaluateSegment, getScopeUserIds, sanitizeDefinition } from "@/lib/segments";
import { limitGuard, incrementUsage } from "@/lib/limits";

export const maxDuration = 120;

// LIST segments (your own and your team's)
export async function GET() {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const userIds = await getScopeUserIds(session.user.id);
    const segments = await Segment.find({ userId: { $in: userIds } }).select("-staticContacts").sort({ updatedAt: -1 }).lean();
    return NextResponse.json({ success: true, segments });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// CREATE a segment
export async function POST(req: Request) {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json();
    const name = String(body?.name || "").trim();
    if (!name) return NextResponse.json({ error: "Segment name is required" }, { status: 400 });

    const userIds = await getScopeUserIds(session.user.id);
    const exists = await Segment.findOne({ userId: { $in: userIds }, name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") }).select("_id").lean();
    if (exists) return NextResponse.json({ error: "A segment with this name already exists" }, { status: 400 });

    const blocked = await limitGuard(session.user.id, "segments");
    if (blocked) return blocked;

    const def = sanitizeDefinition(body);
    const members = await evaluateSegment(userIds, def);
    const user: any = session.user;

    const segment = await Segment.create({
      userId: session.user.id,
      tenantId: user?.parentTenantId || user?.tenantId || null,
      createdBy: session.user.id,
      name,
      description: String(body?.description || "").trim(),
      ...def,
      staticCount: def.staticContacts?.length || 0,
      lastCount: members.length,
      lastComputedAt: new Date(),
    });
    await incrementUsage(session.user.id, "segments");
    return NextResponse.json({ success: true, segment });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
