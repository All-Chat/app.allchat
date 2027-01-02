/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { orderMatch } from "@/lib/number-owners";
import { authOptions } from "@/lib/auth";
import Order from "@/models/Order";

/** The signed-in user's order of an /orders/[id] address, or the answer to send back. */
export async function loadOrder(context: { params: Promise<{ id: string }> }) {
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
  return { userId: String(order.userId), order, actorId: userId as string };
}
