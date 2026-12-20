/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * GET  -> which documents the signed-in account still has to accept
 * POST { accept: ["terms", "reseller"] } -> records acceptance (version, time, IP, browser)
 */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import { RESELLER_TERMS_VERSION, TERMS_VERSION } from "@/lib/legal";
import { clientIp } from "@/lib/login-throttle";
import { termsNeeded } from "@/lib/terms-status";
import { isPlatformAdmin } from "@/lib/platform-admin";
import { logActivity } from "@/lib/activity";

async function me() {
  const session: any = await getServerSession(authOptions);
  const u = session?.user;
  // Acceptance belongs to the person who logged in, not a dashboard they switched into
  const id = u?.originalId || u?.id;
  if (!id) return null;
  await connectDB();
  return User.findById(id).select("name isReseller termsAccepted resellerTermsAccepted");
}

const needs = (user: any) => termsNeeded(user);

export async function GET(req: Request) {
  const user: any = await me();
  if (!user) return NextResponse.json({ success: false }, { status: 401 });

  // The AllChat owner account accepts its own Terms automatically (recorded like everyone else's)
  if (isPlatformAdmin(user.name) && user.termsAccepted?.version !== TERMS_VERSION) {
    const proof = { at: new Date(), ip: clientIp(req.headers), userAgent: String(req.headers.get("user-agent") || "").slice(0, 300) };
    user.set("termsAccepted", { version: TERMS_VERSION, ...proof });
    await user.save();
    logActivity({
      userId: String(user._id),
      type: "terms_accepted",
      status: "success",
      message: `Accepted Terms of Service, Acceptable Use and Privacy Policy (v${TERMS_VERSION}) as the platform owner`,
      meta: { ip: proof.ip },
    });
  }

  return NextResponse.json({
    success: true,
    needs: needs(user),
    isReseller: !!user.isReseller,
    versions: { terms: TERMS_VERSION, reseller: RESELLER_TERMS_VERSION },
    accepted: {
      terms: user.termsAccepted?.version ? { version: user.termsAccepted.version, at: user.termsAccepted.at } : null,
      reseller: user.resellerTermsAccepted?.version ? { version: user.resellerTermsAccepted.version, at: user.resellerTermsAccepted.at } : null,
    },
  });
}

export async function POST(req: Request) {
  const user: any = await me();
  if (!user) return NextResponse.json({ success: false }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const accept: string[] = Array.isArray(body.accept) ? body.accept : [];
  const n = needs(user);
  if (n.terms && !accept.includes("terms")) return NextResponse.json({ success: false, message: "Please accept the Terms to continue." }, { status: 400 });
  if (n.reseller && !accept.includes("reseller")) return NextResponse.json({ success: false, message: "Please accept the Reseller Agreement to continue." }, { status: 400 });

  const proof = { at: new Date(), ip: clientIp(req.headers), userAgent: String(req.headers.get("user-agent") || "").slice(0, 300) };
  if (n.terms) user.set("termsAccepted", { version: TERMS_VERSION, ...proof });
  if (n.reseller) user.set("resellerTermsAccepted", { version: RESELLER_TERMS_VERSION, ...proof });
  await user.save();
  const what = [n.terms && `Terms of Service, Acceptable Use and Privacy Policy (v${TERMS_VERSION})`, n.reseller && `Reseller Agreement (v${RESELLER_TERMS_VERSION})`].filter(Boolean).join(" and ");
  if (what) logActivity({ userId: String(user._id), type: "terms_accepted", status: "success", message: `Accepted ${what}`, meta: { ip: proof.ip } });
  return NextResponse.json({ success: true });
}
