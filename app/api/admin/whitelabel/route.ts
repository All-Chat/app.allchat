/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/platform-admin-server";
import { encryptSecret } from "@/lib/totp";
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

/** Only the AllChat admin account (no admin key). */
const isAdmin = (req: Request): Promise<boolean> => (void req, isAdminRequest());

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
    // Never send the (encrypted) Google secret to the browser: only whether one is saved
    whiteLabel: (() => {
      const { google: g, ...rest } = user.whiteLabel || {};
      return { ...rest, google: { clientId: g?.clientId || "", secretSet: !!g?.clientSecretEnc } };
    })(),
    dns: dnsTargets(),
  };
}

/** GET /api/admin/whitelabel?userId=...  -> current settings, SSL status and DNS targets */
export async function GET(req: Request) {
  if (!(await isAdmin(req))) return fail("Admin access required", 403);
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
  if (!(await isAdmin(req))) return fail("Admin access required", 403);
  try {
    await connectDB();
    const body = await req.json().catch(() => ({}));
    const userId = String(body?.userId || "");
    if (!userId) return fail("userId is required");

    const current: any = await User.findById(userId).select("whiteLabel").lean().catch(() => null);
    if (!current) return fail("User not found", 404);
    const currentDomain = normalizeDomain(current.whiteLabel?.brandUrl);

    if (body.action === "checkDns") {
      // Check the domain typed in the tab (even before saving), else the saved one
      const domain = body.domain ? normalizeDomain(body.domain) : currentDomain;
      if (!domain) return fail(body.domain ? "That domain isn't valid" : "Enter a custom domain first");
      const check = await checkDomainDns(domain);

      // DNS is ready for the saved, enabled domain but SSL isn't done yet: start SSL now
      let sslStarted = false;
      const ssl = current.whiteLabel?.sslStatus || "none";
      if (check.ok && domain === currentDomain && current.whiteLabel?.enabled && ["none", "failed", "waiting"].includes(ssl)) {
        sslStarted = (await provisionDomain(userId, domain)).started;
      }
      return NextResponse.json({ success: true, dnsCheck: check, sslStarted, ...(sslStarted ? await payloadFor(userId) : {}) });
    }

    // The client's own Google Cloud app for Google Sheets (optional)
    if (body.action === "google") {
      if (body.clear) {
        await User.updateOne({ _id: userId }, { $set: { "whiteLabel.google": { clientId: "", clientSecretEnc: "" } } });
        clearBrandCache();
        return NextResponse.json({ success: true, message: "Removed. Google Sheets on this domain now uses AllChat's Google app.", ...(await payloadFor(userId)) });
      }
      const clientId = String(body.clientId || "").trim();
      const clientSecret = String(body.clientSecret || "").trim();
      if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)) return fail("Client ID should end with .apps.googleusercontent.com");
      const had: any = await User.findById(userId).select("whiteLabel.google").lean();
      const keepSecret = !clientSecret && had?.whiteLabel?.google?.clientSecretEnc;
      if (!clientSecret && !keepSecret) return fail("Paste the Client Secret");
      if (clientSecret && clientSecret.length < 10) return fail("That Client Secret looks too short");
      await User.updateOne(
        { _id: userId },
        { $set: { "whiteLabel.google": { clientId, clientSecretEnc: keepSecret ? had.whiteLabel.google.clientSecretEnc : encryptSecret(clientSecret) } } }
      );
      clearBrandCache();
      return NextResponse.json({ success: true, message: "Saved. Google Sheets on this client's domain now uses their own Google app.", ...(await payloadFor(userId)) });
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
    let dnsCheck = null;
    const sslActive = !domainChanged && current.whiteLabel?.sslStatus === "active";
    if (data.enabled && data.brandUrl && !sslActive) {
      // Only ask for a certificate once DNS points here; failed attempts count against Let's Encrypt limits
      dnsCheck = await checkDomainDns(data.brandUrl);
      if (dnsCheck.ok) {
        message += " " + (await provisionDomain(userId, data.brandUrl)).message;
      } else {
        await User.updateOne(
          { _id: userId },
          { $set: { "whiteLabel.sslStatus": "waiting", "whiteLabel.sslMessage": "Waiting for DNS. SSL starts by itself when DNS is ready.", "whiteLabel.sslUpdatedAt": new Date() } }
        );
        message += " SSL will start once the DNS record works.";
      }
    }

    return NextResponse.json({ success: true, message, dnsCheck, ...(await payloadFor(userId)) });
  } catch (e: any) {
    console.error("[whitelabel] save failed:", e);
    return fail(e?.message || "Internal server error", 500);
  }
}
