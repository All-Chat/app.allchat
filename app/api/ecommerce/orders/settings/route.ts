/* eslint-disable @typescript-eslint/no-explicit-any */
/* ============================================================================
   ORDER SETTINGS
   GET  -> settings (secrets masked) + Razorpay webhook URL
   PUT  -> update settings (blank secrets keep the stored value)
   POST -> { action: "createTemplates", language } submit status templates
   ============================================================================ */

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { connectDB } from "@/lib/mongodb";
import { authOptions } from "@/lib/auth";
import CommerceSettings from "@/models/CommerceSettings";
import { getPublicBaseUrl } from "@/lib/commerce";
import { createStatusTemplates, getCommerceSettings, STATUS_TEMPLATE_DEFS } from "@/lib/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function getUserId() {
  const session = await getServerSession(authOptions);
  return (session?.user as any)?.id?.toString() || null;
}

function view(settings: any, userId: string) {
  const base = getPublicBaseUrl() || "";
  return {
    orderPrefix: settings.orderPrefix,
    nextOrderNumber: settings.nextOrderNumber,
    autoReplyOnOrder: settings.autoReplyOnOrder,
    askAddress: settings.askAddress,
    codEnabled: settings.codEnabled,
    onlineEnabled: settings.onlineEnabled,
    blockOutOfStock: settings.blockOutOfStock,
    razorpayKeyId: settings.razorpayKeyId || "",
    hasRazorpaySecret: !!settings.razorpayKeySecret,
    hasWebhookSecret: !!settings.razorpayWebhookSecret,
    razorpayWebhookUrl: `${base}/api/ecommerce/razorpay/webhook?u=${userId}`,
    templateLanguage: settings.templateLanguage,
    statusTemplates: settings.statusTemplates || {},
    templateDefs: STATUS_TEMPLATE_DEFS,
  };
}

export async function GET() {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  await connectDB();
  const settings = await getCommerceSettings(userId, true);
  return NextResponse.json({ success: true, settings: view(settings, userId) });
}

export async function PUT(request: NextRequest) {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  await connectDB();
  const body = await request.json().catch(() => ({}));

  const set: any = {};
  for (const key of ["autoReplyOnOrder", "askAddress", "codEnabled", "onlineEnabled", "blockOutOfStock"]) {
    if (typeof body[key] === "boolean") set[key] = body[key];
  }
  if (typeof body.orderPrefix === "string") {
    const prefix = body.orderPrefix.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    if (prefix) set.orderPrefix = prefix;
  }
  if (typeof body.razorpayKeyId === "string") set.razorpayKeyId = body.razorpayKeyId.trim();
  if (typeof body.razorpayKeySecret === "string" && body.razorpayKeySecret.trim()) set.razorpayKeySecret = body.razorpayKeySecret.trim();
  if (typeof body.razorpayWebhookSecret === "string" && body.razorpayWebhookSecret.trim()) {
    set.razorpayWebhookSecret = body.razorpayWebhookSecret.trim();
  }
  if (body.statusTemplates && typeof body.statusTemplates === "object") {
    for (const s of ["CONFIRMED", "SHIPPED", "DELIVERED", "CANCELLED"]) {
      if (typeof body.statusTemplates[s] === "string") set[`statusTemplates.${s}`] = body.statusTemplates[s].trim();
    }
  }
  if (set.codEnabled === false && set.onlineEnabled === false) {
    return NextResponse.json({ success: false, message: "Keep at least one payment method on." }, { status: 400 });
  }

  await getCommerceSettings(userId);
  await CommerceSettings.updateOne({ userId }, { $set: set });
  const settings = await getCommerceSettings(userId, true);
  return NextResponse.json({ success: true, message: "Settings saved.", settings: view(settings, userId) });
}

export async function POST(request: NextRequest) {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  await connectDB();
  const body = await request.json().catch(() => ({}));
  if (body.action !== "createTemplates") {
    return NextResponse.json({ success: false, message: "Unknown action." }, { status: 400 });
  }
  try {
    const results = await createStatusTemplates(userId, String(body.language || "en"));
    const settings = await getCommerceSettings(userId, true);
    return NextResponse.json({ success: true, results, settings: view(settings, userId) });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error?.message || "Could not create templates." }, { status: 400 });
  }
}
