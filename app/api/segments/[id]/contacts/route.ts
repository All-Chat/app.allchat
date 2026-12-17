/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import Segment from "@/models/Segment";
import { evaluateSegment, getScopeUserIds } from "@/lib/segments";

export const maxDuration = 120;
type Ctx = { params: Promise<{ id: string }> };

// The live member list of a segment — used by campaigns ("Load from segment")
// and by the Segments page. Same shape as /api/contacts?tag=…
export async function GET(_req: NextRequest, { params }: Ctx) {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ error: "Invalid ID" }, { status: 400 });

    const userIds = await getScopeUserIds(session.user.id);
    const segment: any = await Segment.findOne({ _id: id, userId: { $in: userIds } }).lean();
    if (!segment) return NextResponse.json({ error: "Segment not found" }, { status: 404 });

    const contacts = await evaluateSegment(userIds, segment, id);
    Segment.updateOne({ _id: id }, { lastCount: contacts.length, lastComputedAt: new Date() }).catch(() => {});
    return NextResponse.json({ success: true, segment: { _id: segment._id, name: segment.name }, contacts });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
