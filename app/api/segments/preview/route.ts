/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { evaluateSegment, getScopeUserIds, sanitizeDefinition } from "@/lib/segments";

export const maxDuration = 120;

// Preview an unsaved segment: count + the first 100 matching contacts.
export async function POST(req: Request) {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const body = await req.json();
    const userIds = await getScopeUserIds(session.user.id);
    const members = await evaluateSegment(userIds, sanitizeDefinition(body), body?.selfId ? String(body.selfId) : undefined);
    return NextResponse.json({ success: true, count: members.length, sample: members.slice(0, 100) });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
}
