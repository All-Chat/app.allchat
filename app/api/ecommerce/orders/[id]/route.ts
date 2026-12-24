/* eslint-disable @typescript-eslint/no-explicit-any */
/* ============================================================================
   ONE ORDER
   GET   -> order + recent WhatsApp messages with the customer
   PATCH -> { action, ... }
     status         { status, trackingNumber?, trackingUrl?, notify?, force? }
     address        { address }
     note           { internalNote }
     markPaid       {}                        manual payment (cash / bank)
     paymentLink    {}                        create + send a Razorpay link
     checkPayment   {}                        ask Razorpay if the link was paid
     askAddress     {}                        re-send the address request
     message        { text }                  free text to the customer (24h window)
   ============================================================================ */

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import mongoose from "mongoose";

import { connectDB } from "@/lib/mongodb";
import { orderMatch } from "@/lib/number-owners";
import { authOptions } from "@/lib/auth";
import Order from "@/models/Order";
import Message from "@/models/Message";
import {
  changeOrderStatus,
  contextForOrder,
  createPaymentLink,
  formatMoney,
  insideServiceWindow,
  markOrderPaid,
  refreshPaymentStatus,
  sendOrderText,
} from "@/lib/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function ev(type: string, text: string, by: string) {
  return { at: new Date(), type, text, by };
}

async function load(context: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  const userId = (session?.user as any)?.id?.toString() || null;
  const { id } = await context.params;
  if (!userId) return { error: NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 }) };
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return { error: NextResponse.json({ success: false, message: "Invalid order." }, { status: 400 }) };
  }
  await connectDB();
  const order: any = await Order.findOne({ $and: [{ _id: id }, await orderMatch(userId)] }).lean();
  if (!order) return { error: NextResponse.json({ success: false, message: "Order not found." }, { status: 404 }) };
  // An order on a shared number keeps the settings and stock of the dashboard that received it
  return { userId: String(order.userId), order };
}

export async function GET(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { error, order, userId } = await load(context);
    if (error) return error;
    const messages = await Message.find({ userId, phone: order.phone, createdAt: { $gte: new Date(new Date(order.createdAt).getTime() - 3600e3) } })
      .select("text direction status createdAt messageType error")
      .sort({ createdAt: 1 })
      .limit(100)
      .lean();
    const windowOpen = await insideServiceWindow(String(userId), order.phone);
    return NextResponse.json({ success: true, order, messages, windowOpen });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error?.message || "Could not load the order." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { error, order, userId } = await load(context);
    if (error) return error;
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "");
    let extra: any = {};

    switch (action) {
      case "status": {
        extra = await changeOrderStatus(String(order._id), String(userId), body.status, {
          trackingNumber: typeof body.trackingNumber === "string" ? body.trackingNumber : undefined,
          trackingUrl: typeof body.trackingUrl === "string" ? body.trackingUrl : undefined,
          notify: body.notify !== false,
          force: !!body.force,
          by: String(userId),
        });
        break;
      }
      case "address": {
        await Order.updateOne(
          { _id: order._id },
          {
            $set: { address: String(body.address || "").slice(0, 1000), ...(order.checkoutStep === "ADDRESS" ? { checkoutStep: "PAYMENT" } : {}) },
            $push: { events: ev("address", "Address edited by team", String(userId)) },
          }
        );
        break;
      }
      case "note": {
        await Order.updateOne(
          { _id: order._id },
          { $set: { internalNote: String(body.internalNote || "").slice(0, 3000) }, $push: { events: ev("note", "Internal note updated", String(userId)) } }
        );
        break;
      }
      case "markPaid": {
        await markOrderPaid(String(order._id), null, String(userId), body.notify !== false);
        break;
      }
      case "markUnpaid": {
        await Order.updateOne(
          { _id: order._id },
          { $set: { paymentStatus: "UNPAID", paidAt: null }, $push: { events: ev("payment", "Marked as unpaid", String(userId)) } }
        );
        break;
      }
      case "paymentLink": {
        const url = await createPaymentLink(order);
        const ctx = await contextForOrder(order);
        if (await insideServiceWindow(String(userId), order.phone)) {
          await sendOrderText(ctx, order.phone, `💳 Pay ${formatMoney(order.total, order.currency)} for order *#${order.orderNumber}* here:\n${url}`);
          extra = { sent: true, url };
        } else {
          extra = { sent: false, url, message: "Link created. The customer is outside the 24-hour window, so share it another way." };
        }
        break;
      }
      case "checkPayment": {
        extra = { paymentStatus: await refreshPaymentStatus(order) };
        break;
      }
      case "askAddress": {
        const ctx = await contextForOrder(order);
        await sendOrderText(ctx, order.phone, `📍 Please reply with your full delivery address for order #${order.orderNumber} (name, house/flat, street, city, PIN code).`);
        await Order.updateOne({ _id: order._id }, { $set: { checkoutStep: "ADDRESS", addressAttempts: 0 }, $push: { events: ev("message", "Asked for the address again", String(userId)) } });
        break;
      }
      case "message": {
        const text = String(body.text || "").trim();
        if (!text) return NextResponse.json({ success: false, message: "Write a message." }, { status: 400 });
        const ctx = await contextForOrder(order);
        await sendOrderText(ctx, order.phone, text);
        await Order.updateOne({ _id: order._id }, { $push: { events: ev("message", `Team message: ${text.slice(0, 120)}`, String(userId)) } });
        break;
      }
      default:
        return NextResponse.json({ success: false, message: "Unknown action." }, { status: 400 });
    }

    const fresh = await Order.findById(order._id).lean();
    return NextResponse.json({ success: true, ...extra, order: fresh });
  } catch (error: any) {
    const outside = error?.code === 131047;
    return NextResponse.json(
      {
        success: false,
        message: outside ? "The customer hasn't messaged in 24 hours, so a free-text message can't be sent." : error?.message || "Action failed.",
        stockIssues: error?.stockIssues,
      },
      { status: error?.status || 400 }
    );
  }
}
