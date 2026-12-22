/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from "crypto";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import ApiKey from "@/models/ApiKey";
import { sha256 } from "@/lib/integrations/server";
import { isAppBlocked } from "@/lib/integration-access";

/** Logged-in dashboard user id, or null. */
export async function sessionUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  return (session?.user as any)?.id || null;
}

export function newApiKey() {
  const key = `ac_live_${crypto.randomBytes(24).toString("base64url")}`;
  return { key, prefix: key.slice(0, 14), hash: sha256(key) };
}

/** Account id for a REST API request ("Authorization: Bearer <key>" or "X-API-Key: <key>"). */
export async function apiUserId(req: Request): Promise<string | null> {
  const auth = req.headers.get("authorization") || "";
  const key = (auth.toLowerCase().startsWith("bearer ") ? auth.slice(7) : req.headers.get("x-api-key") || "").trim();
  if (!key.startsWith("ac_live_")) return null;
  await connectDB();
  const doc: any = await ApiKey.findOneAndUpdate(
    { hash: sha256(key), revokedAt: null },
    { $set: { lastUsedAt: new Date() } },
    { new: true }
  ).lean();
  if (!doc) return null;
  // The admin blocked the REST API for this account: its keys stop working.
  if (await isAppBlocked(String(doc.userId), "rest-api")) return null;
  return String(doc.userId);
}

export function apiError(status: number, message: string) {
  return NextResponse.json({ success: false, error: message }, { status });
}

export const UNAUTHORIZED = () =>
  apiError(401, "Missing or invalid API key. Send it as 'Authorization: Bearer <key>'. Create keys in AllChat → Integrations → AllChat REST API.");
