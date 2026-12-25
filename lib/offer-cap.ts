/* eslint-disable @typescript-eslint/no-explicit-any */
/** "Not too many offers": how many marketing messages one customer may get from an account in some days (Chat Settings). */
import mongoose from "mongoose";
import Campaign from "@/models/Campaign";
import CampaignReport from "@/models/CampaignReport";
import User from "@/models/User";
import { keyOfUser } from "@/lib/account-key";
import { checkLimit } from "@/lib/limits";
import { getScopeUserIds } from "@/lib/segments";
import { chatOptions } from "@/lib/stop-words";

export type Cap = { most: number; days: number; users: unknown[] };
/** null = no limit is set */
export async function capOf(userId: string): Promise<Cap | null> {
  const u = await User.findById(userId).select("isTenant tenantId parentTenantId").lean();
  if (!u) return null;
  const o = await chatOptions(keyOfUser(u));
  if (!o.capOn || !(o.capMost > 0) || !(o.capDays > 0) || !(await checkLimit(userId, "customerCap")).allowed) return null;
  return { most: o.capMost, days: o.capDays, users: await getScopeUserIds(userId) };
}

/** Of these people, the ones who already got enough offers. The campaign itself does not count. */
export async function hadEnough(cap: Cap, phones: string[], campaignId: string): Promise<Set<string>> {
  const users = cap.users.map((u) => new mongoose.Types.ObjectId(String(u))), digits = phones.map((p) => p.replace(/\D/g, ""));
  const got: any[] = await CampaignReport.find({ phone: { $in: [...new Set([...phones, ...digits, ...digits.map((d) => `+${d}`)])] }, userId: { $in: users }, campaignId: { $ne: campaignId }, status: { $in: ["sent", "delivered", "read", "replied"] }, createdAt: { $gt: new Date(Date.now() - cap.days * 86400_000) } }).select("phone campaignId").lean();
  if (!got.length) return new Set();
  const offers = new Set((await Campaign.find({ _id: { $in: [...new Set(got.map((g) => String(g.campaignId)))] }, templateCategory: "MARKETING" }).select("_id").lean()).map((c: any) => String(c._id)));
  const n = new Map<string, number>();
  for (const g of got) if (offers.has(String(g.campaignId))) { const p = String(g.phone).replace(/\D/g, ""); n.set(p, (n.get(p) || 0) + 1); }
  return new Set([...n].filter(([, x]) => x >= cap.most).map(([p]) => p));
}
