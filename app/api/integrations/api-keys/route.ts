/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import ApiKey from "@/models/ApiKey";
import { newApiKey, sessionUserId } from "@/lib/integrations/api-auth";
import { isAppBlocked } from "@/lib/integration-access";

const unauthorized = () => NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

export async function GET() {
  const userId = await sessionUserId();
  if (!userId) return unauthorized();
  await connectDB();
  const keys = await ApiKey.find({ userId, revokedAt: null }).select("name prefix lastUsedAt createdAt").sort({ createdAt: -1 }).lean();
  return NextResponse.json({
    success: true,
    keys: (keys as any[]).map((k) => ({ id: String(k._id), name: k.name, prefix: k.prefix, lastUsedAt: k.lastUsedAt, createdAt: k.createdAt })),
  });
}

/** Creates a key. The full key is returned only in this response. */
export async function POST(req: NextRequest) {
  const userId = await sessionUserId();
  if (!userId) return unauthorized();
  const { name } = await req.json().catch(() => ({}));
  if (await isAppBlocked(userId, "rest-api"))
    return NextResponse.json({ success: false, message: "The REST API isn't available on your plan. Contact your admin to turn it on." }, { status: 403 });
  await connectDB();
  if ((await ApiKey.countDocuments({ userId, revokedAt: null })) >= 10) {
    return NextResponse.json({ success: false, message: "You can have up to 10 active keys. Revoke one first." }, { status: 400 });
  }
  const { key, prefix, hash } = newApiKey();
  const doc: any = await ApiKey.create({ userId, name: String(name || "API key").trim().slice(0, 60) || "API key", prefix, hash });
  return NextResponse.json({ success: true, key, item: { id: String(doc._id), name: doc.name, prefix, lastUsedAt: null, createdAt: doc.createdAt } });
}

export async function DELETE(req: NextRequest) {
  const userId = await sessionUserId();
  if (!userId) return unauthorized();
  const id = req.nextUrl.searchParams.get("id") || "";
  if (!mongoose.Types.ObjectId.isValid(id)) return NextResponse.json({ success: false, message: "Invalid key" }, { status: 400 });
  await connectDB();
  await ApiKey.updateOne({ _id: id, userId }, { $set: { revokedAt: new Date() } });
  return NextResponse.json({ success: true });
}
