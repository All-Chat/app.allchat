/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Contacts page API (the older /api/contacts stays as it is for campaigns, chat and reports).
 * GET    list with search, tag and custom-field filters, paged
 * POST   add one contact or import many ({ contacts: [...] }); existing numbers are updated
 * PATCH  bulk actions on { ids }: addTag / removeTag
 * DELETE bulk delete { ids }
 */
import { rightGuard } from "@/lib/rights";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import mongoose from "mongoose";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import Contact from "@/models/Contact";
import CustomField from "@/models/CustomField";
import { getScopeUserIds } from "@/lib/segments";
import { normalizePhone } from "@/lib/drip";
import { checkLimit, incrementUsage } from "@/lib/limits";

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function auth() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return null;
  return { userId: session.user.id, userIds: await getScopeUserIds(session.user.id) };
}

function cleanTags(v: any): string[] {
  const list = Array.isArray(v) ? v : String(v || "").split(",");
  return Array.from(new Set(list.map((t: any) => String(t).trim()).filter(Boolean))).slice(0, 50) as string[];
}

export async function GET(req: Request) {
  try {
    await connectDB();
    const a = await auth();
    if (!a) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const sp = new URL(req.url).searchParams;
    const q = (sp.get("q") || "").trim();
    const tag = (sp.get("tag") || "").trim();
    const field = (sp.get("field") || "").trim();
    const fieldValue = (sp.get("fieldValue") || "").trim();
    const page = Math.max(1, Number(sp.get("page")) || 1);
    const limit = Math.min(200, Math.max(1, Number(sp.get("limit")) || 25));
    const all = sp.get("all") === "1"; // export: every matching contact
    if (all) { const no = await rightGuard("export"); if (no) return no; }

    const query: any = { userId: { $in: a.userIds } };
    if (q) {
      const rx = new RegExp(escape(q), "i");
      const digits = q.replace(/\D/g, "");
      query.$or = [{ name: rx }, { email: rx }, ...(digits.length >= 3 ? [{ phone: new RegExp(escape(digits)) }] : [])];
    }
    if (tag === "__none") query.$and = [{ $or: [{ tags: { $size: 0 } }, { tags: { $exists: false } }] }];
    else if (tag) query.tags = tag;
    if (field && /^[a-z0-9_]+$/.test(field)) {
      query[`customFields.${field}`] = fieldValue ? new RegExp(`^${escape(fieldValue)}$`, "i") : { $nin: [null, ""] };
    }

    const [total, contacts, tagAgg] = await Promise.all([
      Contact.countDocuments(query),
      Contact.find(query)
        .sort({ createdAt: -1 })
        .skip(all ? 0 : (page - 1) * limit)
        .limit(all ? 50000 : limit)
        .select("name phone email notes tags customFields source createdAt updatedAt")
        .lean(),
      Contact.aggregate([
        { $match: { userId: { $in: a.userIds } } },
        { $unwind: "$tags" },
        { $group: { _id: "$tags", n: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
    ]);
    return NextResponse.json({
      success: true,
      contacts,
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      tags: tagAgg.map((t: any) => ({ name: t._id, count: t.n })),
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const forbidden = await rightGuard("contacts");
  if (forbidden) return forbidden;
  try {
    await connectDB();
    const a = await auth();
    if (!a) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const rows: any[] = Array.isArray(body?.contacts) ? body.contacts.slice(0, 20000) : [body];
    const countryCode = String(body?.countryCode || "91").replace(/\D/g, "") || "91";

    const fieldKeys = new Set(
      (await CustomField.find({ userId: { $in: a.userIds } }).select("key").lean<any[]>()).map((f) => f.key)
    );

    // Clean rows; later duplicates of the same number win
    const byPhone = new Map<string, any>();
    let invalid = 0;
    for (const r of rows) {
      const phone = normalizePhone(r?.phone, countryCode);
      if (!phone || phone.length < 8 || phone.length > 15) {
        invalid++;
        continue;
      }
      const customFields: Record<string, string> = {};
      for (const [k, v] of Object.entries(r?.customFields || {})) {
        if (fieldKeys.has(k) && v != null && String(v).trim() !== "") customFields[k] = String(v).trim().slice(0, 500);
      }
      byPhone.set(phone, {
        phone,
        name: String(r?.name || "").trim().slice(0, 100),
        email: String(r?.email || "").trim().slice(0, 200),
        notes: String(r?.notes || "").trim().slice(0, 2000),
        tags: cleanTags(r?.tags),
        customFields,
      });
    }
    if (!byPhone.size) {
      return NextResponse.json({ error: invalid ? "No valid phone numbers found" : "Phone number is required" }, { status: 400 });
    }

    // Which numbers already exist in the team?
    const phones = Array.from(byPhone.keys());
    const existing = await Contact.find({ userId: { $in: a.userIds }, phone: { $in: phones } }).select("_id phone").lean<any[]>();
    const existingByPhone = new Map(existing.map((c) => [c.phone, c._id]));
    const fresh = phones.filter((p) => !existingByPhone.has(p));

    // Only new contacts count toward the limit
    const lim = await checkLimit(a.userId, "contacts");
    const room = lim.limit === -1 ? Infinity : Math.max(0, lim.remaining);
    if (fresh.length && room === 0) {
      return NextResponse.json({ error: lim.message || "Contact limit reached", limitReached: true }, { status: 429 });
    }
    const allowedFresh = new Set(fresh.slice(0, room === Infinity ? fresh.length : room));

    const now = new Date();
    const ops: any[] = [];
    for (const [phone, c] of byPhone) {
      const set: any = { updatedAt: now };
      if (c.name) set.name = c.name;
      if (c.email) set.email = c.email;
      if (c.notes) set.notes = c.notes;
      for (const [k, v] of Object.entries(c.customFields)) set[`customFields.${k}`] = v;
      if (existingByPhone.has(phone)) {
        ops.push({ updateOne: { filter: { _id: existingByPhone.get(phone) }, update: { $set: set, ...(c.tags.length ? { $addToSet: { tags: { $each: c.tags } } } : {}) } } });
      } else if (allowedFresh.has(phone)) {
        ops.push({
          insertOne: {
            document: {
              userId: new mongoose.Types.ObjectId(a.userId), phone, name: c.name || "Unknown", email: c.email, notes: c.notes,
              tags: c.tags, customFields: c.customFields, source: rows.length > 1 ? "import" : "manual", createdAt: now, updatedAt: now,
            },
          },
        });
      }
    }
    for (let i = 0; i < ops.length; i += 1000) await Contact.bulkWrite(ops.slice(i, i + 1000), { ordered: false });
    if (allowedFresh.size) await incrementUsage(a.userId, "contacts", allowedFresh.size);

    return NextResponse.json({
      success: true,
      added: allowedFresh.size,
      updated: existing.length,
      skippedByLimit: fresh.length - allowedFresh.size,
      invalid,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const forbidden = await rightGuard("contacts");
  if (forbidden) return forbidden;
  try {
    await connectDB();
    const a = await auth();
    if (!a) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const ids = (Array.isArray(body?.ids) ? body.ids : []).filter((id: any) => mongoose.isValidObjectId(id));
    const tags = cleanTags(body?.tags);
    if (!ids.length || !tags.length) return NextResponse.json({ error: "Pick contacts and a tag" }, { status: 400 });
    const filter = { _id: { $in: ids }, userId: { $in: a.userIds } };
    const update = body?.action === "removeTag" ? { $pull: { tags: { $in: tags } } } : { $addToSet: { tags: { $each: tags } } };
    const r = await Contact.updateMany(filter, { ...update, $set: { updatedAt: new Date() } } as any);
    return NextResponse.json({ success: true, modified: r.modifiedCount });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const forbidden = await rightGuard("contacts");
  if (forbidden) return forbidden;
  try {
    await connectDB();
    const a = await auth();
    if (!a) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const ids = (Array.isArray(body?.ids) ? body.ids : []).filter((id: any) => mongoose.isValidObjectId(id));
    if (!ids.length) return NextResponse.json({ error: "No contacts selected" }, { status: 400 });
    const r = await Contact.deleteMany({ _id: { $in: ids }, userId: { $in: a.userIds } });
    return NextResponse.json({ success: true, deleted: r.deletedCount });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
