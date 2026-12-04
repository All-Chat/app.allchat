/* eslint-disable @typescript-eslint/no-explicit-any */
/* ============================================================================
   WHATSAPP ORDERS
   GET   -> list (?status=NEW&payment=PAID&q=AC-1001|phone|name)
   PATCH -> quick status change { id, status, notify?, force? }
   Full actions live in /api/ecommerce/orders/[id].
   ============================================================================ */

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import mongoose from "mongoose";

import { connectDB } from "@/lib/mongodb";
import { authOptions } from "@/lib/auth";
import Order from "@/models/Order";
import { changeOrderStatus } from "@/lib/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUSES = ["NEW", "CONFIRMED", "SHIPPED", "DELIVERED", "CANCELLED"];

async function getUserId() {
  const session = await getServerSession(authOptions);
  return (session?.user as any)?.id?.toString() || null;
}

export async function GET(request: NextRequest) {
  try {
    await connectDB();
    const userId = await getUserId();
    if (!userId) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

    const params = request.nextUrl.searchParams;
    const filter: any = { userId };
    const status = params.get("status");
    const payment = params.get("payment");
    const q = (params.get("q") || "").trim();
    if (status && STATUSES.includes(status)) filter.status = status;
    if (payment && ["UNPAID", "PENDING", "PAID", "REFUNDED"].includes(payment)) filter.paymentStatus = payment;
    if (q) {
      const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/^#/, "");
      filter.$or = [
        { orderNumber: { $regex: safe, $options: "i" } },
        { phone: { $regex: safe.replace(/\D/g, "") || safe } },
        { customerName: { $regex: safe, $options: "i" } },
      ];
    }

    const orders = await Order.find(filter).select("-events").sort({ createdAt: -1 }).limit(500).lean();
    const counts = await Order.aggregate([
      { $match: { userId: new mongoose.Types.ObjectId(userId) } },
      { $group: { _id: "$status", count: { $sum: 1 }, total: { $sum: "$total" } } },
    ]);

    return NextResponse.json({ success: true, orders, counts });
  } catch (error: any) {
    console.error("GET orders error:", error);
    return NextResponse.json({ success: false, message: "Could not load orders." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    await connectDB();
    const userId = await getUserId();
    if (!userId) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

    const body = await request.json().catch(() => ({}));
    if (!mongoose.Types.ObjectId.isValid(String(body.id)) || !STATUSES.includes(String(body.status))) {
      return NextResponse.json({ success: false, message: "Invalid order or status." }, { status: 400 });
    }

    const result = await changeOrderStatus(String(body.id), userId, body.status, {
      notify: body.notify !== false,
      force: !!body.force,
      by: userId,
    });
    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error?.message || "Could not update the order.", stockIssues: error?.stockIssues },
      { status: error?.status || 500 }
    );
  }
}
