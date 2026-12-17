/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import Segment from "@/models/Segment";
import { evaluateSegment, getScopeUserIds, sanitizeDefinition } from "@/lib/segments";

export const maxDuration = 120;
type Ctx = { params: Promise<{ id: string }> };

async function load(id: string) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (!mongoose.isValidObjectId(id)) return { error: NextResponse.json({ error: "Invalid ID" }, { status: 400 }) };
  const userIds = await getScopeUserIds(session.user.id);
  const segment: any = await Segment.findOne({ _id: id, userId: { $in: userIds } }).lean();
  if (!segment) return { error: NextResponse.json({ error: "Segment not found" }, { status: 404 }) };
  return { segment, userIds };
}

export async function GET(_req: NextRequest, { params }: Ctx) {
  try {
    await connectDB();
    const { id } = await params;
    const { segment, error } = await load(id);
    if (error) return error;
    return NextResponse.json({ success: true, segment });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: Ctx) {
  try {
    await connectDB();
    const { id } = await params;
    const { segment, userIds, error } = await load(id);
    if (error) return error;

    const body = await req.json();
    const name = String(body?.name || "").trim();
    if (!name) return NextResponse.json({ error: "Segment name is required" }, { status: 400 });

    const clash = await Segment.findOne({
      _id: { $ne: segment._id }, userId: { $in: userIds },
      name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
    }).select("_id").lean();
    if (clash) return NextResponse.json({ error: "A segment with this name already exists" }, { status: 400 });

    const def = sanitizeDefinition(body);
    const members = await evaluateSegment(userIds!, def, id); // also blocks self-reference loops

    const updated = await Segment.findByIdAndUpdate(
      segment._id,
      { name, description: String(body?.description || "").trim(), ...def, staticCount: def.staticContacts?.length || 0, lastCount: members.length, lastComputedAt: new Date() },
      { new: true }
    ).select("-staticContacts").lean();
    return NextResponse.json({ success: true, segment: updated });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  try {
    await connectDB();
    const { id } = await params;
    const { segment, userIds, error } = await load(id);
    if (error) return error;

    // Don't break other segments that import this one.
    const usedBy = await Segment.find({
      userId: { $in: userIds },
      $or: [{ baseSegments: id }, { excludeSegments: id }, { "groups.conditions": { $elemMatch: { field: "segment", value: id } } }],
    }).select("name").lean<any[]>();
    if (usedBy.length) {
      return NextResponse.json({ error: `This segment is used by: ${usedBy.map((s) => s.name).join(", ")}. Remove it there first.` }, { status: 400 });
    }

    await Segment.deleteOne({ _id: segment._id });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
