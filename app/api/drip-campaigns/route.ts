/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import DripCampaign from "@/models/DripCampaign";
import DripEnrollment from "@/models/DripEnrollment";
import Contact from "@/models/Contact";
import { computeNextRunAt, getOptOutSet, isOptedOut, resolveSender } from "@/lib/drip";

const MAX_CONTACTS = 50000;
const MAX_STEPS = 20;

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
  await connectDB();
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

    const body = await req.json();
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

    const steps = (Array.isArray(body.steps) ? body.steps : []).map((s: any, i: number) => ({
      id: String(s.id || `step_${i + 1}`),
      type: s.type === "text" ? "text" : "template",
      delayValue: Math.max(0, Number(s.delayValue) || 0),
      delayUnit: ["minutes", "hours", "days"].includes(s.delayUnit) ? s.delayUnit : "days",
      sendTime: s.delayUnit === "days" && /^\d{1,2}:\d{2}$/.test(s.sendTime || "") ? s.sendTime : "",
      templateName: String(s.templateName || ""),
      templateCategory: String(s.templateCategory || "MARKETING").toUpperCase(),
      languageCode: String(s.languageCode || "en"),
      headerFormat: String(s.headerFormat || "").toUpperCase(),
      mediaUrl: String(s.mediaUrl || ""),
      variables: Array.isArray(s.variables) ? s.variables.map((v: any) => String(v ?? "")) : [],
      bodyText: String(s.bodyText || ""),
      buttons: Array.isArray(s.buttons) ? s.buttons.map((b: any) => String(b || "").trim()).filter(Boolean).slice(0, 10) : [],
      text: String(s.text || ""),
    }));
    if (steps.length === 0) return bad("Add at least one step");
    if (steps.length > MAX_STEPS) return bad(`A drip campaign can have at most ${MAX_STEPS} steps`);
    for (const [i, s] of steps.entries()) {
      if (s.type === "template" && !s.templateName) return bad(`Step ${i + 1}: choose a template`);
      if (s.type === "template" && s.variables.some((v: string) => !v.trim())) return bad(`Step ${i + 1}: fill every template variable`);
      if (s.type === "template" && ["IMAGE", "VIDEO", "DOCUMENT"].includes(s.headerFormat) && !s.mediaUrl)
        return bad(`Step ${i + 1}: this template needs a ${s.headerFormat.toLowerCase()} URL`);
      if (s.type === "text" && !s.text.trim()) return bad(`Step ${i + 1}: write the message`);
    }

    const sender = await resolveSender(userId, senderPhoneId);
    if (!sender) return bad("That WhatsApp number isn't connected to your account");

    // ---------- Audience: dedupe, remove excluded tags and opt-outs ----------
    const optOut = await getOptOutSet(userId);
    const excluded = new Set<string>();
    if (excludeTags.length) {
      const rows = await Contact.find({ userId, tags: { $in: excludeTags } }).select("phone").lean<any[]>();
      rows.forEach((r) => excluded.add(String(r.phone).replace(/\D/g, "")));
    }

    const fieldNames: string[] = (Array.isArray(body.fieldNames) ? body.fieldNames : []).map(String).filter(Boolean).slice(0, 30);
    const seen = new Set<string>();
    const contacts: { phone: string; name: string; fields: Record<string, string> }[] = [];
    let optedOut = 0;
    for (const c of rawContacts) {
      const phone = String(c?.phone || "").replace(/\D/g, "");
      if (phone.length < 7 || seen.has(phone)) continue;
      seen.add(phone);
      if (excluded.has(phone)) continue;
      if (isOptedOut(optOut, phone)) { optedOut++; continue; }
      const fields: Record<string, string> = {};
      for (const f of fieldNames) if (c?.fields?.[f] != null) fields[f] = String(c.fields[f]).slice(0, 500);
      contacts.push({ phone, name: String(c?.name || "").trim(), fields });
      if (contacts.length >= MAX_CONTACTS) break;
    }
    if (contacts.length === 0) return bad("No contacts left to enroll after removing duplicates, excluded tags and opted-out numbers");

    // ---------- Create ----------
    const tenantId = (session.user as any)?.parentTenantId || (session.user as any)?.tenantId || null;
    const campaign = await DripCampaign.create({
      userId, tenantId, createdBy: userId, name, senderPhoneId, senderName: sender.senderName,
      status: "draft", steps, includeTags, excludeTags,
      uploadedFileName: String(body.uploadedFileName || ""),
      fieldNames,
      totalContacts: contacts.length, startAt,
    });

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

    return NextResponse.json({ success: true, campaign, enrolled: contacts.length, optedOut });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

function bad(message: string) {
  return NextResponse.json({ success: false, message }, { status: 400 });
}
