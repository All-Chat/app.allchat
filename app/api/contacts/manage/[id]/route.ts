/* eslint-disable @typescript-eslint/no-explicit-any */
import { rightGuard } from "@/lib/rights";
import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import Contact from "@/models/Contact";
import CustomField from "@/models/CustomField";
import { getScopeUserIds } from "@/lib/segments";

type Ctx = { params: Promise<{ id: string }> };

// Edit one contact: name, email, notes, tags and custom field values
export async function PUT(req: NextRequest, { params }: Ctx) {
  const forbidden = await rightGuard("contacts");
  if (forbidden) return forbidden;
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    const userIds = await getScopeUserIds(session.user.id);
    const contact: any = await Contact.findOne({ _id: id, userId: { $in: userIds } });
    if (!contact) return NextResponse.json({ error: "Contact not found" }, { status: 404 });

    const body = await req.json().catch(() => ({}));
    if (body.name !== undefined) contact.name = String(body.name).trim().slice(0, 100) || "Unknown";
    if (body.email !== undefined) contact.email = String(body.email).trim().slice(0, 200);
    if (body.notes !== undefined) contact.notes = String(body.notes).trim().slice(0, 2000);
    if (Array.isArray(body.tags)) contact.tags = Array.from(new Set(body.tags.map((t: any) => String(t).trim()).filter(Boolean))).slice(0, 50);
    if (body.customFields && typeof body.customFields === "object") {
      const keys = new Set((await CustomField.find({ userId: { $in: userIds } }).select("key").lean<any[]>()).map((f) => f.key));
      const next: Record<string, string> = { ...(contact.customFields || {}) };
      for (const [k, v] of Object.entries(body.customFields)) {
        if (!keys.has(k)) continue;
        const val = v == null ? "" : String(v).trim().slice(0, 500);
        if (val) next[k] = val;
        else delete next[k];
      }
      contact.customFields = next;
      contact.markModified("customFields");
    }
    contact.updatedAt = new Date();
    await contact.save();
    return NextResponse.json({ success: true, contact });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const forbidden = await rightGuard("contacts");
  if (forbidden) return forbidden;
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    const userIds = await getScopeUserIds(session.user.id);
    const r = await Contact.deleteOne({ _id: id, userId: { $in: userIds } });
    if (!r.deletedCount) return NextResponse.json({ error: "Contact not found" }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
