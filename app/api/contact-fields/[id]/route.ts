/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import CustomField from "@/models/CustomField";
import Contact from "@/models/Contact";
import { getScopeUserIds } from "@/lib/segments";

type Ctx = { params: Promise<{ id: string }> };

async function load(id: string) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (!mongoose.isValidObjectId(id)) return { error: NextResponse.json({ error: "Invalid ID" }, { status: 400 }) };
  const userIds = await getScopeUserIds(session.user.id);
  const field: any = await CustomField.findOne({ _id: id, userId: { $in: userIds } });
  if (!field) return { error: NextResponse.json({ error: "Field not found" }, { status: 404 }) };
  return { field, userIds };
}

// Rename a field or change its options (the key stays, so saved values and {{field:key}} keep working)
export async function PUT(req: NextRequest, { params }: Ctx) {
  try {
    await connectDB();
    const { id } = await params;
    const { field, error } = await load(id);
    if (error) return error;
    const body = await req.json().catch(() => ({}));
    if (body?.label) field.label = String(body.label).trim().slice(0, 60);
    if (field.type === "select" && Array.isArray(body?.options)) {
      field.options = body.options.map((o: any) => String(o).trim()).filter(Boolean).slice(0, 50);
    }
    await field.save();
    return NextResponse.json({ success: true, field });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// Delete a field and its values on the team's contacts
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  try {
    await connectDB();
    const { id } = await params;
    const { field, userIds, error } = await load(id);
    if (error) return error;
    await Contact.updateMany({ userId: { $in: userIds } }, { $unset: { [`customFields.${field.key}`]: "" } });
    await CustomField.deleteMany({ userId: { $in: userIds }, key: field.key });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
