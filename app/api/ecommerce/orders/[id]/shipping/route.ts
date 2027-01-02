/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Ship one order with a connected shipping app.
 * GET   the connected apps and what the address says already
 * POST  { action: "rates" | "book" | "label" | "track" | "cancel", app, name, phone, address, city, state, pincode, grams, length, width, height, courier? }
 */
import { NextRequest, NextResponse } from "next/server";
import { loadOrder } from "@/lib/order-access";
import { shipApp } from "@/lib/shipping/app-list";
import { bookOrder, cancelParcel, followParcel, fromAddress, labelOf, ratesFor } from "@/lib/shipping/service";
import ShippingConnection from "@/models/ShippingConnection";

export const runtime = "nodejs";
export const maxDuration = 120;
type Context = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, context: Context) {
  const { error, order, userId } = await loadOrder(context);
  if (error) return error;
  const conns = await ShippingConnection.find({ userId }).select("app pickup").lean();
  return NextResponse.json({
    success: true,
    apps: conns.map((c) => ({ id: c.app, name: shipApp(c.app)?.name, ready: !!c.pickup, pickup: c.pickup?.label || "", note: shipApp(c.app)?.pickupNote })),
    guess: fromAddress(order.address || ""),
  });
}

export async function POST(req: NextRequest, context: Context) {
  const { error, order, actorId } = await loadOrder(context);
  if (error) return error;
  const b: any = await req.json().catch(() => ({}));
  try {
    switch (b.action) {
      case "rates":
        return NextResponse.json({ success: true, rates: await ratesFor(order, b) });
      case "book":
        return NextResponse.json({ success: true, message: (await bookOrder(order, b, actorId!)) || "The parcel is booked." });
      case "label":
        return NextResponse.json({ success: true, url: await labelOf(order) });
      case "track":
        return NextResponse.json({ success: true, message: `Courier says: ${await followParcel(order)}` });
      case "cancel":
        await cancelParcel(order, actorId!);
        return NextResponse.json({ success: true, message: "The parcel is cancelled." });
      default:
        return NextResponse.json({ success: false, message: "Unknown action." }, { status: 400 });
    }
  } catch (e: any) {
    // 401 of a shipping app must not look like our own login has ended
    return NextResponse.json({ success: false, message: e?.message || "It did not work." }, { status: e?.status === 401 ? 400 : e?.status || 400 });
  }
}
