/* eslint-disable @typescript-eslint/no-explicit-any */
/* ============================================================================
   RAZORPAY WEBHOOK  (POST /api/ecommerce/razorpay/webhook?u=<userId>)
   Set this URL in Razorpay Dashboard → Settings → Webhooks with the event
   "payment_link.paid" and the same secret as in Order settings.
   ============================================================================ */

import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { createHmac, timingSafeEqual } from "crypto";

import { connectDB } from "@/lib/mongodb";
import Order from "@/models/Order";
import { getCommerceSettings, markOrderPaid } from "@/lib/orders";
import { markChatPaymentPaid } from "@/lib/chat-payments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const userId = request.nextUrl.searchParams.get("u") || "";
  if (!mongoose.Types.ObjectId.isValid(userId)) {
    return NextResponse.json({ ok: false, message: "Unknown account." }, { status: 400 });
  }

  const raw = await request.text();
  await connectDB();

  const settings = await getCommerceSettings(userId, true);
  const secret = String(settings?.razorpayWebhookSecret || "");
  const signature = request.headers.get("x-razorpay-signature") || "";
  if (!secret) return NextResponse.json({ ok: false, message: "Webhook secret not set." }, { status: 400 });

  const expected = createHmac("sha256", secret).update(raw).digest("hex");
  const valid =
    /^[a-f0-9]{64}$/i.test(signature) &&
    timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(signature, "hex"));
  if (!valid) return NextResponse.json({ ok: false, message: "Invalid signature." }, { status: 401 });

  let body: any;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  if (body.event === "payment_link.paid") {
    const link = body.payload?.payment_link?.entity || {};
    const payment = body.payload?.payment?.entity || {};
    const order: any = await Order.findOne({
      userId,
      $or: [{ paymentLinkId: link.id }, ...(mongoose.Types.ObjectId.isValid(link.notes?.orderId) ? [{ _id: link.notes.orderId }] : [])],
    }).lean();
    if (order) await markOrderPaid(String(order._id), payment.id || null, "razorpay");
    else if (link.id) await markChatPaymentPaid({ razorpayUserId: userId, linkId: String(link.id) }, String(payment.id || ""));
  }

  return NextResponse.json({ ok: true });
}
