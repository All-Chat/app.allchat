/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * The slow part of the dashboard: number of chats and the phone details from Meta. Saved per
 * user; the page shows the saved ones and the stats worker brings them up to date.
 */
import { createHash } from "crypto";
import mongoose from "mongoose";
import Message from "@/models/Message";
import User from "@/models/User";
import { Cache } from "@/lib/queue";
import { coOwned } from "@/lib/number-owners";
import { handOver } from "@/lib/work/hand-over";

const FRESH_MS = 25_000;
const KEEP_MS = 7 * 24 * 3600_000;

export interface DashboardNumbers {
  totalChats: number;
  phoneDetails: any;
}

/** Another number or token = other phone details: never show the old ones. */
const sender = (u: any) => createHash("sha1").update(`${u.whatsappPhoneNumberId || ""}|${u.whatsappAccessToken || ""}`).digest("hex").slice(0, 12);
const keyOf = (userId: string) => `dashnum:${userId}`;
const FIELDS = "whatsappAccessToken whatsappPhoneNumberId parentTenantId isTenant tenantId";

export async function refreshDashboardNumbers(userId: string): Promise<DashboardNumbers | null> {
  const user: any = await User.findById(userId).select(FIELDS).lean();
  if (!user) return null;
  const userIds = new Map<string, mongoose.Types.ObjectId>([[String(user._id), user._id]]);
  const tenant = user.isTenant ? user.tenantId || String(user._id) : user.parentTenantId || null;
  if (tenant) {
    const team: any[] = await User.find({ $or: [{ tenantId: tenant, isTenant: true }, { parentTenantId: tenant }] }).select("_id").lean();
    for (const t of team) userIds.set(String(t._id), t._id);
  }
  const shared = await coOwned([...userIds.keys()]);
  const [chats, phoneDetails] = await Promise.all([
    Message.aggregate([
      { $match: { $or: [{ userId: { $in: [...userIds.values()] } }, ...shared], direction: "in" } },
      { $group: { _id: "$phone" } },
      { $count: "n" },
    ]).allowDiskUse(true),
    readPhone(user),
  ]);
  const numbers = { totalChats: chats[0]?.n || 0, phoneDetails };
  await Cache.updateOne(
    { key: keyOf(userId) },
    { $set: { value: JSON.stringify({ ...numbers, at: Date.now(), sender: sender(user) }), expireAt: new Date(Date.now() + KEEP_MS) } },
    { upsert: true },
  );
  return numbers;
}

export async function readDashboardNumbers(user: any): Promise<DashboardNumbers & { refreshing: boolean }> {
  const userId = String(user._id);
  const row: any = await Cache.findOne({ key: keyOf(userId) }).lean();
  const saved = row ? JSON.parse(row.value) : null;
  if (!saved || saved.sender !== sender(user)) return { ...(await refreshDashboardNumbers(userId))!, refreshing: false };
  const refreshing = Date.now() - saved.at > FRESH_MS;
  if (refreshing) await handOver("stats", "dashboard", { userId }, `dash:${userId}`);
  return { totalChats: saved.totalChats, phoneDetails: saved.phoneDetails, refreshing };
}

async function readPhone(user: any) {
  const none = { displayPhoneNumber: "Not Configured", verifiedName: "Add Credentials in Settings", qualityRating: "N/A", status: "DISCONNECTED", messagingLimitTier: "N/A", twoFactorEnabled: "N/A" };
  const id = user.whatsappPhoneNumberId || null;
  if (!user.whatsappAccessToken || !id) return { ...none, phoneNumberId: id };
  try {
    const res = await fetch(`https://graph.facebook.com/v21.0/${id}?fields=display_phone_number,verified_name,quality_rating,status,whatsapp_business_manager_messaging_limit,is_pin_enabled`, {
      headers: { Authorization: `Bearer ${user.whatsappAccessToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    const m = await res.json();
    if (!res.ok) return { ...none, phoneNumberId: id };
    return {
      displayPhoneNumber: m.display_phone_number || "Not Available",
      verifiedName: m.verified_name || "Not Available",
      qualityRating: m.quality_rating || "N/A",
      status: m.status || "N/A",
      messagingLimitTier: m.whatsapp_business_manager_messaging_limit || "N/A",
      twoFactorEnabled: typeof m.is_pin_enabled === "boolean" ? m.is_pin_enabled : "N/A",
      phoneNumberId: id,
    };
  } catch {
    return { ...none, phoneNumberId: id };
  }
}
