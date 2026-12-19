/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import {
  validateWhiteLabel,
  clearBrandCache,
  provisionDomain,
  checkDomainDns,
  dnsTargets,
  normalizeDomain,
} from "@/lib/whitelabel";

const ADMIN_SECRET = process.env.ADMIN_SECRET_KEY || "admin123";

function isAdmin(req: Request) {
  return req.headers.get("x-admin-key") === ADMIN_SECRET;
}

const fail = (message: string, status = 400) => NextResponse.json({ success: false, message }, { status });

async function payloadFor(userId: string) {
  const user: any = await User.findById(userId).select("name isTenant tenantId parentTenantId whiteLabel").lean();
  if (!user) return null;
  const subUsers = user.isTenant && user.tenantId ? await User.countDocuments({ parentTenantId: user.tenantId }) : 0;
  let parentTenant: string | null = null;
  if (user.parentTenantId) {
    const p: any = await User.findOne({ tenantId: user.parentTenantId, isTenant: true }).select("name whiteLabel.enabled").lean();
    if (p) parentTenant = p.name + (p.whiteLabel?.enabled ? " (white label on)" : "");
  }
  return {
    user: { _id: String(user._id), name: user.name, isTenant: !!user.isTenant, subUsers, parentTenant },
    whiteLabel: user.whiteLabel || {},
    dns: dnsTargets(),
  };
}

/** GET /api/admin/whitelabel?userId=...  -> current settings, SSL status and DNS targets */
export async function GET(req: Request) {
  if (!isAdmin(req)) return fail("Admin access required", 403);
  const userId = new URL(req.url).searchParams.get("userId") || "";
  if (!userId) return fail("userId is required");
  await connectDB();
  const data = await payloadFor(userId).catch(() => null);
  if (!data) return fail("User not found", 404);
  return NextResponse.json({ success: true, ...data });
}

/**
 * POST /api/admin/whitelabel
 *   { userId, whiteLabel: {...} }        save settings (starts SSL setup when needed)
 *   { userId, action: "checkDns" }       check the domain's DNS
 *   { userId, action: "provision" }      run SSL setup again
 */
export async function POST(req: Request) {
  if (!isAdmin(req)) return fail("Admin access required", 403);
  try {
    await connectDB();
    const body = await req.json().catch(() => ({}));
    const userId = String(body?.userId || "");
    if (!userId) return fail("userId is required");

    const current: any = await User.findById(userId).select("whiteLabel").lean().catch(() => null);
    if (!current) return fail("User not found", 404);
    const currentDomain = normalizeDomain(current.whiteLabel?.brandUrl);

    if (body.action === "checkDns") {
      if (!currentDomain) return fail("Save a custom domain first");
      const check = await checkDomainDns(currentDomain);
      return NextResponse.json({ success: true, dnsCheck: check });
    }

    if (body.action === "provision") {
      if (!current.whiteLabel?.enabled || !currentDomain) return fail("Turn on white label and save a domain first");
      const r = await provisionDomain(userId, currentDomain);
      return NextResponse.json({ success: r.started, message: r.message, ...(await payloadFor(userId)) });
    }

    const { data, error } = validateWhiteLabel(body.whiteLabel);
    if (error || !data) return fail(error || "Invalid settings");

    if (data.brandUrl) {
      const taken = await User.findOne({ _id: { $ne: userId }, "whiteLabel.brandUrl": data.brandUrl }).select("name").lean();
      if (taken) return fail(`This domain is already used by ${(taken as any).name}`, 409);
    }

    const domainChanged = data.brandUrl !== currentDomain;
    const set: Record<string, any> = {};
    for (const [k, v] of Object.entries(data)) set[`whiteLabel.${k}`] = v;
    if (domainChanged || !data.brandUrl) {
      set["whiteLabel.sslStatus"] = "none";
      set["whiteLabel.sslMessage"] = "";
      set["whiteLabel.sslUpdatedAt"] = null;
    }
    await User.updateOne({ _id: userId }, { $set: set });
    clearBrandCache();

    let message = "White label settings saved.";
    const sslActive = !domainChanged && current.whiteLabel?.sslStatus === "active";
    if (data.enabled && data.brandUrl && !sslActive) {
      const r = await provisionDomain(userId, data.brandUrl);
      message += " " + r.message;
    }

    return NextResponse.json({ success: true, message, ...(await payloadFor(userId)) });
  } catch (e: any) {
    console.error("[whitelabel] save failed:", e);
    return fail(e?.message || "Internal server error", 500);
  }
}
