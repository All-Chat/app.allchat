/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * The signed-in account's own business details (know your customer).
 * GET -> details + verified status. POST -> saves them. Changing details that were
 * verified sends the account back to "not verified" until the admin/reseller checks again.
 */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import { logActivity } from "@/lib/activity";

const FIELDS = ["businessName", "gstin", "contactName", "contactPhone", "contactEmail", "address"] as const;
const MAX: Record<string, number> = { businessName: 200, gstin: 30, contactName: 120, contactPhone: 30, contactEmail: 120, address: 400 };

async function me() {
  const session: any = await getServerSession(authOptions);
  if (!session?.user?.id) return null;
  await connectDB();
  return User.findById(session.user.id).select("name kyc");
}

const view = (k: any) => ({
  ...Object.fromEntries(FIELDS.map((f) => [f, k?.[f] || ""])),
  verified: !!k?.verified,
  verifiedAt: k?.verifiedAt || null,
});

export async function GET() {
  const user: any = await me();
  if (!user) return NextResponse.json({ success: false }, { status: 401 });
  return NextResponse.json({ success: true, kyc: view(user.kyc) });
}

export async function POST(req: Request) {
  const user: any = await me();
  if (!user) return NextResponse.json({ success: false }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const next: Record<string, string> = {};
  for (const f of FIELDS) next[f] = String(body?.[f] ?? "").trim().slice(0, MAX[f]);
  next.gstin = next.gstin.toUpperCase();

  if (!next.businessName) return NextResponse.json({ success: false, message: "Business name is required" }, { status: 400 });
  if (next.contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.contactEmail)) return NextResponse.json({ success: false, message: "Contact email is not valid" }, { status: 400 });
  if (next.gstin && !/^[0-9A-Z]{8,20}$/.test(next.gstin.replace(/[\s-]/g, ""))) return NextResponse.json({ success: false, message: "GSTIN / ID number looks wrong" }, { status: 400 });

  const before = user.kyc || {};
  const changed = FIELDS.some((f) => (before[f] || "") !== next[f]);
  const wasVerified = !!before.verified;
  const keepVerified = wasVerified && !changed;
  user.set("kyc", {
    ...next,
    notes: before.notes || "",
    verified: keepVerified,
    verifiedAt: keepVerified ? before.verifiedAt : null,
    verifiedBy: keepVerified ? before.verifiedBy : "",
  });
  await user.save();
  if (changed) {
    logActivity({
      userId: String(user._id),
      type: "account_changed",
      status: "info",
      message: wasVerified ? "Changed business details (needs verification again)" : "Updated business details",
    });
  }
  return NextResponse.json({ success: true, kyc: view(user.kyc), unverified: wasVerified && changed });
}
