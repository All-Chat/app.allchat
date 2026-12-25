/* eslint-disable @typescript-eslint/no-explicit-any */
import { rightGuard } from "@/lib/rights";
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Campaign from "@/models/Campaign";
import ScheduledTrigger from "@/models/ScheduledTrigger";
import User from "@/models/User";
import Contact from "@/models/Contact";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { checkLimit, incrementUsage, limitGuard } from "@/lib/limits";
import { consentGiven, consentMissing, consentRecord } from "@/lib/consent";
import { logActivity } from "@/lib/activity";

export async function POST(req: Request) {
  const forbidden = await rightGuard("campaigns");
  if (forbidden) return forbidden;
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

    const tenantId = (session?.user as any)?.parentTenantId || (session?.user as any)?.tenantId || null;
    const limitCheck = await checkLimit(userId, "campaigns");
    if (!limitCheck.allowed) {
      return NextResponse.json({
        success: false,
        message: `Campaign limit reached. You have used ${limitCheck.currentUsage}/${limitCheck.limit} campaigns per ${limitCheck.period}. Contact admin to increase your limit.`,
        limitExceeded: true,
        limitInfo: { resource: "campaigns", currentUsage: limitCheck.currentUsage, limit: limitCheck.limit, period: limitCheck.period, remaining: limitCheck.remaining },
      }, { status: 429 });
    }

    const contentType = req.headers.get("content-type") || "";
    let body: any = {};
    let mediaFile: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      body.name = formData.get("name");
      body.templateName = formData.get("templateName");
      body.templateCategory = formData.get("templateCategory");
      body.variables = JSON.parse((formData.get("variables") as string) || "[]");
      body.mappedVariables = JSON.parse((formData.get("mappedVariables") as string) || "[]");
      body.generateOtp = JSON.parse((formData.get("generateOtp") as string) || "false");
      body.otpLength = JSON.parse((formData.get("otpLength") as string) || "0");
      body.phoneNumbers = JSON.parse((formData.get("phoneNumbers") as string) || "[]");
      body.names = JSON.parse((formData.get("names") as string) || "[]");
      
      // ✅ NEW: Parse additional fields
      body.additionalFields = JSON.parse((formData.get("additionalFields") as string) || "[]");
      body.additionalFieldsData = JSON.parse((formData.get("additionalFieldsData") as string) || "[]");
      
      body.mediaUrl = (formData.get("mediaUrl") as string) || "";
      body.mediaType = (formData.get("mediaType") as string) || "";
      body.languageCode = (formData.get("languageCode") as string) || "en";
      body.scheduledAt = JSON.parse((formData.get("scheduledAt") as string) || "null");
      mediaFile = formData.get("file") as File | null;
      body.trackLinks = formData.get("trackLinks") === "true";
      body.legalConsent = formData.get("legalConsent");
      body.senderPhoneId = formData.get("senderPhoneId");
    } else {
      body = await req.json();
    }

    // The sender must tick the legal confirmations (consent, law, responsibility)
    if (!consentGiven(body.legalConsent, "bulk")) return consentMissing("bulk");

    const { name, templateName, templateCategory, variables, mappedVariables, generateOtp, otpLength, phoneNumbers, names, mediaUrl, mediaType, languageCode, scheduledAt, additionalFields, additionalFieldsData } = body;

    if (!name || !templateName || !phoneNumbers || phoneNumbers.length === 0) {
      return NextResponse.json({ success: false, message: "Name, template, and phone numbers are required." }, { status: 400 });
    }

    // The number to send from; empty = the active number when the campaign starts
    const senderPhoneId = String(body.senderPhoneId || "").replace(/"/g, "").trim();
    const user = await User.findById(userId);
    const sender: any = senderPhoneId ? user?.whatsappNumbers?.find((n: any) => n.whatsappPhoneNumberId === senderPhoneId) : null;
    if (senderPhoneId && !sender) return NextResponse.json({ success: false, message: "Choose one of your own WhatsApp numbers to send from." }, { status: 400 });

    let finalMediaUrl = mediaUrl;
    if (mediaFile) {
      const token = sender?.whatsappAccessToken || user?.whatsappAccessToken || process.env.META_ACCESS_TOKEN;
      const phoneNumberId = sender?.whatsappPhoneNumberId || user?.whatsappPhoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID;
      if (!token || !phoneNumberId) return NextResponse.json({ success: false, message: "WhatsApp credentials not configured for file upload." }, { status: 400 });

      const mediaFormData = new FormData();
      mediaFormData.append("file", mediaFile);
      mediaFormData.append("messaging_product", "whatsapp");
      const uploadRes = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/media`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: mediaFormData });
      const uploadData = await uploadRes.json();
      if (!uploadRes.ok || uploadData.error || !uploadData.id) {
        console.error("Media upload error:", uploadData.error);
        return NextResponse.json({ success: false, message: uploadData.error?.message || "Failed to upload media to WhatsApp" }, { status: 500 });
      }
      finalMediaUrl = uploadData.id;
    }

    if (scheduledAt) {
      const blocked = await limitGuard(userId, "scheduledCampaigns");
      if (blocked) return blocked;
    }
    const existingCampaign = await Campaign.findOne({ name: { $regex: new RegExp(`^${name.trim()}$`, "i") }, userId });
    if (existingCampaign) return NextResponse.json({ success: false, message: "A campaign with this name already exists. Please use another name." }, { status: 400 });

    const existingContacts = await Contact.find({ userId, phone: { $in: phoneNumbers } }).select('phone tags');
    const contactTagsMap = new Map();
    existingContacts.forEach(c => { contactTagsMap.set(c.phone, c.tags || []); });

    // ✅ Updated reportData mapping to include additionalData
    const reportData = phoneNumbers.map((phone: string, index: number) => ({
      name: names?.[index] || "", 
      phone, 
      status: "pending", 
      replies: [], 
      tags: contactTagsMap.get(phone) || [],
      additionalData: additionalFieldsData?.[index] || []
    }));

    const newCampaign = await Campaign.create({
      userId, tenantId, createdBy: userId, name: name.trim(), templateName, templateCategory, variables, mappedVariables, generateOtp, otpLength,
      phoneNumbers, names: names || [], mediaUrl: finalMediaUrl, mediaType, languageCode: languageCode || "en",
      scheduledAt: scheduledAt || null, totalMessages: phoneNumbers.length, status: scheduledAt ? "scheduled" : "saved",
      sentCount: 0, failedCount: 0, reportData,
      // ✅ NEW: Save additional fields
      additionalFields: additionalFields || [],
      additionalFieldsData: additionalFieldsData || [],
      trackLinks: body.trackLinks === true,
      senderPhoneId: senderPhoneId || null,
      // The save button only works after ticking the consent boxes: keep proof of that
      consent: consentRecord(req, "bulk"),
    });
    logActivity({ userId: String(userId), type: "campaign_consent", status: "success", message: `Confirmed consent and responsibility for campaign ${name.trim()} (${phoneNumbers.length} contacts)` });

    if (scheduledAt) {
      await ScheduledTrigger.create({ userId, tenantId, campaignId: newCampaign._id, expireAt: new Date(scheduledAt), processed: false });
    }

    await incrementUsage(userId, "campaigns");
    if (scheduledAt) await incrementUsage(userId, "scheduledCampaigns");

    return NextResponse.json({ success: true, campaign: newCampaign });
  } catch (error: any) {
    console.error("❌ Save Campaign Error:", error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
