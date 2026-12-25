/* eslint-disable @typescript-eslint/no-explicit-any */
import { rightGuard } from "@/lib/rights";
import { NextResponse } from "next/server";
import { consentGiven, consentMissing, consentRecord } from "@/lib/consent";
import { logActivity } from "@/lib/activity";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import DripCampaign from "@/models/DripCampaign";
import DripEnrollment from "@/models/DripEnrollment";
import { computeNextRunAt, resolveSender } from "@/lib/drip";
import { parseDripSteps, parseSheetSource, prepareContacts } from "@/lib/drip-input";
import { limitGuard, incrementUsage } from "@/lib/limits";

// LIST DRIP CAMPAIGNS (with progress counts)
export async function GET() {
  await connectDB();
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

    const campaigns = await DripCampaign.find({ userId }).sort({ createdAt: -1 }).lean<any[]>();
    const counts = await DripEnrollment.aggregate([
      { $match: { campaignId: { $in: campaigns.map((c) => c._id) } } },
      { $group: { _id: { c: "$campaignId", s: "$status" }, n: { $sum: 1 } } },
    ]);
    const byCampaign: Record<string, Record<string, number>> = {};
    for (const r of counts) (byCampaign[String(r._id.c)] ||= {})[r._id.s] = r.n;

    return NextResponse.json({
      success: true,
      campaigns: campaigns.map((c) => ({ ...c, enrollmentCounts: byCampaign[String(c._id)] || {} })),
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// CREATE + START A DRIP CAMPAIGN
export async function POST(req: Request) {
  const forbidden = await rightGuard("campaigns");
  if (forbidden) return forbidden;
  await connectDB();
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

    const blocked = await limitGuard(userId, "dripCampaigns");
    if (blocked) return blocked;

    const body = await req.json();
    // The sender must tick the legal confirmations (consent, law, responsibility)
    if (!consentGiven(body.legalConsent, "bulk")) return consentMissing("bulk");
    const name = String(body.name || "").trim();
    const senderPhoneId = String(body.senderPhoneId || "").trim();
    const includeTags: string[] = Array.isArray(body.includeTags) ? body.includeTags.map(String) : [];
    const excludeTags: string[] = Array.isArray(body.excludeTags) ? body.excludeTags.map(String) : [];
    const rawContacts: any[] = Array.isArray(body.contacts) ? body.contacts : [];
    // New campaigns are saved as drafts; they start from the list page (PATCH action "start").
    const startAt = new Date();

    // ---------- Validate ----------
    if (!name) return bad("Campaign name is required");
    if (await DripCampaign.exists({ userId, name })) return bad("A drip campaign with this name already exists");
    if (!senderPhoneId) return bad("Choose the WhatsApp number to send from");

    const parsed = parseDripSteps(body.steps);
    if (parsed.error) return bad(parsed.error);
    const steps = parsed.steps!;

    const sender = await resolveSender(userId, senderPhoneId);
    if (!sender) return bad("That WhatsApp number isn't connected to your account");

    // ---------- Audience: dedupe, remove excluded tags and opt-outs ----------
    const fieldNames: string[] = (Array.isArray(body.fieldNames) ? body.fieldNames : []).map(String).filter(Boolean).slice(0, 30);
    const { contacts, optedOut } = await prepareContacts(userId, rawContacts, fieldNames, excludeTags);

    // Google Sheet audience (re-read on a timer; new rows become new contacts)
    const sheetParsed = parseSheetSource(body.sheetSource, rawContacts.length);
    if (sheetParsed && "error" in sheetParsed) return bad(sheetParsed.error);
    const sheetSource = sheetParsed;

    const segmentSource = parseSegmentSource(body.segmentSource);

    // A sheet or segment that auto-adds may start empty; anything else needs contacts now
    if (contacts.length === 0 && !sheetSource?.autoSync && !segmentSource?.autoAdd) return bad("No contacts left to enroll after removing duplicates, excluded tags and opted-out numbers");

    // ---------- Create ----------
    const tenantId = (session.user as any)?.parentTenantId || (session.user as any)?.tenantId || null;
    const campaign: any = await DripCampaign.create({
      consent: consentRecord(req, "bulk"),
      userId, tenantId, createdBy: userId, name, senderPhoneId, senderName: sender.senderName,
      status: "draft", steps, includeTags, excludeTags,
      uploadedFileName: String(body.uploadedFileName || ""),
      fieldNames,
      ...(sheetSource ? { sheetSource } : {}),
      ...(segmentSource ? { segmentSource } : {}),
      totalContacts: contacts.length, startAt,
    } as any);

    const firstRun = computeNextRunAt(startAt, steps[0]); // recalculated when the draft is started
    const uid = new mongoose.Types.ObjectId(userId);
    for (let i = 0; i < contacts.length; i += 1000) {
      await DripEnrollment.insertMany(
        contacts.slice(i, i + 1000).map((c) => ({
          campaignId: campaign._id, userId: uid, phone: c.phone, name: c.name, fields: c.fields, currentStep: 0, nextRunAt: firstRun, status: "active",
        })),
        { ordered: false }
      );
    }

    await incrementUsage(userId, "dripCampaigns");

    return NextResponse.json({ success: true, campaign, enrolled: contacts.length, optedOut });
    logActivity({ userId: String(userId), type: "campaign_consent", status: "success", message: `Confirmed consent and responsibility for drip campaign ${name}` });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/** Segment audience settings from the request (ids only; members are added by lib/drip-segment). */
function parseSegmentSource(v: any) {
  const ids = (x: any) => (Array.isArray(x) ? x.map(String).filter((s: string) => /^[a-f0-9]{24}$/i.test(s)).slice(0, 20) : []);
  const segmentIds = ids(v?.segmentIds);
  if (!segmentIds.length) return null;
  return { segmentIds, excludeSegmentIds: ids(v?.excludeSegmentIds), autoAdd: !!v?.autoAdd, countryCode: String(v?.countryCode || "91").replace(/\D/g, "").slice(0, 4) || "91", intervalMinutes: 10 };
}

function bad(message: string) {
  return NextResponse.json({ success: false, message }, { status: 400 });
}
