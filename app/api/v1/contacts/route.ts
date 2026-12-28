/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import Contact from "@/models/Contact";
import { apiError, apiUserId, logged } from "@/lib/integrations/api-auth";
import { normalizePhone, upsertContact } from "@/lib/integrations/server";

/** GET /api/v1/contacts?tag=&search=&page=1&limit=50 */
export const GET = logged(async (req: NextRequest) => {
  const userId = await apiUserId(req);
  if (typeof userId !== "string") return userId;
  const sp = req.nextUrl.searchParams;
  const limit = Math.min(Math.max(Number(sp.get("limit")) || 50, 1), 200);
  const page = Math.max(Number(sp.get("page")) || 1, 1);
  const filter: any = { userId };
  if (sp.get("tag")) filter.tags = sp.get("tag");
  const search = (sp.get("search") || "").trim();
  if (search) {
    const safe = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [{ phone: { $regex: safe } }, { name: { $regex: safe, $options: "i" } }];
  }
  const [items, total] = await Promise.all([
    Contact.find(filter).select("phone name tags createdAt").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Contact.countDocuments(filter),
  ]);
  return NextResponse.json({
    success: true,
    page,
    limit,
    total,
    contacts: (items as any[]).map((c) => ({ id: String(c._id), phone: c.phone, name: c.name, tags: c.tags || [], createdAt: c.createdAt })),
  });
});

/** POST /api/v1/contacts { phone, name?, tags?: string[] | "a,b", countryCode? }: create or update. */
export const POST = logged(async (req: NextRequest) => {
  const userId = await apiUserId(req);
  if (typeof userId !== "string") return userId;
  const body = await req.json().catch(() => null);
  if (!body) return apiError(400, "Send a JSON body");
  const phone = normalizePhone(body.phone, body.countryCode || "91");
  if (!phone) return apiError(422, "phone is missing or invalid (include the country code)");
  const tags = typeof body.tags === "string" ? body.tags.split(",") : Array.isArray(body.tags) ? body.tags : [];
  const { contact, created } = await upsertContact(userId, phone, body.name, tags.map(String));
  return NextResponse.json(
    { success: true, created, contact: { id: String((contact as any)._id), phone: (contact as any).phone, name: (contact as any).name, tags: (contact as any).tags || [] } },
    { status: created ? 201 : 200 }
  );
});
