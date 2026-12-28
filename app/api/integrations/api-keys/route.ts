/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import ApiKey from "@/models/ApiKey";
import { createApiKey, sessionUserId, showApiKey } from "@/lib/integrations/api-auth";
import { decrementUsage } from "@/lib/limits";
import { isAppBlocked } from "@/lib/integration-access";

const unauthorized = () => NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

export async function GET() {
  const userId = await sessionUserId();
  if (!userId) return unauthorized();
  await connectDB();
  const keys = await ApiKey.find({ userId, revokedAt: null }).select("name prefix lastUsedAt createdAt +viewPassword").sort({ createdAt: -1 }).lean();
  return NextResponse.json({
    success: true,
    keys: (keys as any[]).map((k) => ({ id: String(k._id), name: k.name, prefix: k.prefix, canShow: !!k.viewPassword, lastUsedAt: k.lastUsedAt, createdAt: k.createdAt })),
  });
}

/** Creates a key { name, password }, or shows one again { show: id, password }. */
export async function POST(req: NextRequest) {
  const userId = await sessionUserId();
  if (!userId) return unauthorized();
  const { name, password, show } = await req.json().catch(() => ({}));
  if (await isAppBlocked(userId, "rest-api"))
    return NextResponse.json({ success: false, message: "This is not available for your account." }, { status: 403 });
  await connectDB();
  if (show) return showApiKey(req, String(show), password, userId);
  const made = await createApiKey(userId, name, password);
  if (made instanceof NextResponse) return made;
  const { key, doc } = made;
  return NextResponse.json({ success: true, key, item: { id: String(doc._id), name: doc.name, prefix: doc.prefix, lastUsedAt: null, createdAt: doc.createdAt } });
}

export async function DELETE(req: NextRequest) {
  const userId = await sessionUserId();
  if (!userId) return unauthorized();
  const id = req.nextUrl.searchParams.get("id") || "";
  if (!mongoose.Types.ObjectId.isValid(id)) return NextResponse.json({ success: false, message: "Invalid key" }, { status: 400 });
  await connectDB();
  const done = await ApiKey.updateOne({ _id: id, userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
  if (done.modifiedCount) await decrementUsage(userId, "apiKeys");
  return NextResponse.json({ success: true });
}
