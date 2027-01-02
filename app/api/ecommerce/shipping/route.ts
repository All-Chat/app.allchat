/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Shipping apps of this dashboard.
 * GET     which are connected, and their pickup place. ?places=<app> lists the places saved in that app
 * POST    { app, login: {…} }    checks the login and connects
 * PUT     { app, pickup: {…} }   where parcels are picked up
 * DELETE  ?app=
 */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { requireApp } from "@/lib/integration-access";
import { connectDB } from "@/lib/mongodb";
import { SHIP_APPS, shipApp } from "@/lib/shipping/app-list";
import { APPS, ShipError, type Pickup } from "@/lib/shipping/apps";
import { connection } from "@/lib/shipping/service";
import { encryptSecret } from "@/lib/totp";
import Order from "@/models/Order";
import ShippingConnection from "@/models/ShippingConnection";

export const runtime = "nodejs";
export const maxDuration = 60;

const route = (fn: (userId: string, req: Request) => Promise<object>) => async (req: Request) => {
  const session = await getServerSession(authOptions);
  const userId = (session?.user as any)?.id?.toString();
  if (!userId) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  try {
    await connectDB();
    return NextResponse.json({ success: true, ...(await fn(userId, req)) });
  } catch (e: any) {
    return NextResponse.json({ success: false, message: e?.message || "It did not work." }, { status: e?.status === 401 ? 400 : e?.status || 400 });
  }
};
const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

export const GET = route(async (userId, req) => {
  const places = new URL(req.url).searchParams.get("places");
  if (places) {
    const { creds, api } = await connection(userId, places);
    return { places: await api.pickups(creds) };
  }
  const conns = await ShippingConnection.find({ userId }).select("app pickup").lean();
  return { apps: SHIP_APPS.map((a) => { const c = conns.find((x) => x.app === a.id); return { id: a.id, connected: !!c, pickup: c?.pickup || null }; }) };
});

export const POST = route(async (userId, req) => {
  const b: any = await req.json().catch(() => ({}));
  const app = shipApp(b.app);
  if (!app) throw new ShipError("Choose a shipping app.");
  await requireApp(userId, app.id, app.name);
  const login = Object.fromEntries(app.login.map((f) => [f.key, text(b.login?.[f.key], 2000)]));
  if (Object.values(login).some((v) => !v)) throw new ShipError("Fill in every field.");
  await APPS[app.id].pickups(login); // tries the login
  await ShippingConnection.updateOne({ userId, app: app.id }, { $set: { credentialsEnc: encryptSecret(JSON.stringify(login)) } }, { upsert: true });
  return {};
});

export const PUT = route(async (userId, req) => {
  const b: any = await req.json().catch(() => ({}));
  const { info, creds, api } = await connection(userId, b.app);
  let pickup: Pickup | undefined;
  if (info.pickup === "list") {
    pickup = (await api.pickups(creds)).find((p) => p.id === String(b.pickup?.id));
    if (!pickup) throw new ShipError("Choose a pickup place.");
  } else {
    const typed = Object.fromEntries(info.pickup.map((f) => [f.key, text(b.pickup?.[f.key], 200)]));
    const missing = info.pickup.find((f) => !f.optional && !typed[f.key]);
    if (missing) throw new ShipError(`Fill in: ${missing.label}.`);
    if (typed.phone && !/^[6-9]\d{9}$/.test(typed.phone)) throw new ShipError("The phone must have 10 digits.");
    pickup = typed as unknown as Pickup;
  }
  if (!/^[1-9]\d{5}$/.test(pickup.pincode)) throw new ShipError("The PIN code of the pickup place must have 6 digits.");
  await ShippingConnection.updateOne({ userId, app: info.id }, { $set: { pickup } });
  return {};
});

export const DELETE = route(async (userId, req) => {
  const app = shipApp(new URL(req.url).searchParams.get("app"));
  if (!app) throw new ShipError("Choose a shipping app.");
  const open = await Order.countDocuments({ userId, "shipment.app": app.id, "shipment.state": "booked", "shipment.checkAt": { $ne: null } });
  await ShippingConnection.deleteOne({ userId, app: app.id });
  return { message: open ? `Disconnected. ${open} parcel${open === 1 ? "" : "s"} on the way will not be followed any more.` : "Disconnected." };
});
