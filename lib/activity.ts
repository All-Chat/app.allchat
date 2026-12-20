/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * logActivity(): records an event for Reseller Reports. Never throws and never slows
 * the request down noticeably: failures are only logged to the console.
 */
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import ActivityLog from "@/models/ActivityLog";

/** The reseller an account belongs to: itself (if a reseller), its own resellerId, or its main account's. */
export async function resellerOf(user: any): Promise<string | null> {
  if (!user) return null;
  if (user.isReseller) return String(user._id);
  if (user.resellerId) return String(user.resellerId);
  if (user.parentTenantId) {
    const parent: any = await User.findOne({ tenantId: user.parentTenantId, isTenant: true }).select("_id isReseller resellerId").lean();
    if (parent?.isReseller) return String(parent._id);
    if (parent?.resellerId) return String(parent.resellerId);
  }
  return null;
}

export type ActivityInput = {
  userId: string | null | undefined;
  type: string;
  message?: string;
  status?: "success" | "failed" | "info";
  actorName?: string;
  meta?: Record<string, any>;
};

const SECRET_KEY = /pass|token|secret|key|code/i;
function cleanMeta(meta: Record<string, any> = {}) {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (SECRET_KEY.test(k) && !/^(category|countryCode)$/i.test(k)) continue; // never store secrets
    out[k] = typeof v === "string" ? v.slice(0, 500) : v;
  }
  return out;
}

export async function logActivity(input: ActivityInput): Promise<void> {
  try {
    if (!input.userId) return;
    await connectDB();
    const user: any = await User.findById(input.userId).select("_id name isReseller resellerId parentTenantId").lean().catch(() => null);
    await ActivityLog.create({
      userId: String(input.userId),
      userName: user?.name || "",
      actorName: input.actorName || "",
      resellerId: await resellerOf(user),
      type: input.type,
      status: input.status || "info",
      message: String(input.message || "").slice(0, 1000),
      meta: cleanMeta(input.meta),
    });
  } catch (e) {
    console.error("[activity] could not log", input.type, e);
  }
}
