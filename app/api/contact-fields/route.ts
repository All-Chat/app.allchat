/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import CustomField from "@/models/CustomField";
import { getScopeUserIds } from "@/lib/segments";
import { limitGuard, incrementUsage } from "@/lib/limits";

const FIELD_TYPES = ["text", "number", "date", "select"];

/** "Lead Budget (₹)" → "lead_budget" */
function fieldKey(label: string) {
  return String(label || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
}

// List the custom fields of the user's team
export async function GET() {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const userIds = await getScopeUserIds(session.user.id);
    const docs = await CustomField.find({ userId: { $in: userIds } }).sort({ createdAt: 1 }).lean<any[]>();
    // Same key from two team members → show it once
    const seen = new Set<string>();
    const fields = docs.filter((f) => !seen.has(f.key) && seen.add(f.key));
    return NextResponse.json({ success: true, fields });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// Create a custom field
export async function POST(req: Request) {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const label = String(body?.label || "").trim().slice(0, 60);
    const key = fieldKey(body?.key || label);
    if (!label || !key) return NextResponse.json({ error: "Field name is required" }, { status: 400 });
    if (["name", "phone", "email", "notes", "tags", "message", "date", "time"].includes(key)) {
      return NextResponse.json({ error: `"${label}" is a built-in field. Pick another name.` }, { status: 400 });
    }
    const type = FIELD_TYPES.includes(body?.type) ? body.type : "text";
    const options = type === "select" ? (Array.isArray(body?.options) ? body.options : []).map((o: any) => String(o).trim()).filter(Boolean).slice(0, 50) : [];
    if (type === "select" && !options.length) return NextResponse.json({ error: "Add at least one option" }, { status: 400 });

    const userIds = await getScopeUserIds(session.user.id);
    if (await CustomField.exists({ userId: { $in: userIds }, key })) {
      return NextResponse.json({ error: "A field with this name already exists" }, { status: 400 });
    }
    const blocked = await limitGuard(session.user.id, "customFields");
    if (blocked) return blocked;

    const user: any = session.user;
    const field = await CustomField.create({
      userId: session.user.id, tenantId: user?.parentTenantId || user?.tenantId || null, key, label, type, options,
    });
    await incrementUsage(session.user.id, "customFields");
    return NextResponse.json({ success: true, field });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
