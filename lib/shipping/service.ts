/* eslint-disable @typescript-eslint/no-explicit-any */
/** Ships WhatsApp orders with a connected shipping app and follows the parcels (lib/shipping/apps.ts). */
import { connectDB } from "@/lib/mongodb";
import { requireApp } from "@/lib/integration-access";
import { changeOrderStatus } from "@/lib/orders";
import { decryptSecret } from "@/lib/totp";
import Order from "@/models/Order";
import ShippingConnection from "@/models/ShippingConnection";
import { STATES, shipApp } from "./app-list";
import { APPS, ShipError, stateOf, type Creds, type Parcel, type Rate, type ShipAppId } from "./apps";

const event = (type: string, text: string, by = "system") => ({ at: new Date(), type, text, by });
const HOUR = 3600_000;

export async function connection(userId: string, app: unknown) {
  const info = shipApp(app);
  if (!info) throw new ShipError("Choose a shipping app.");
  await requireApp(userId, info.id, info.name);
  const conn = await ShippingConnection.findOne({ userId, app: info.id }).lean();
  if (!conn) throw new ShipError(`Connect ${info.name} first.`);
  return { info, conn, creds: JSON.parse(decryptSecret(conn.credentialsEnc)) as Creds, api: APPS[info.id] };
}

/** What can be read out of the address the customer typed in the chat. The team checks it before booking. */
export function fromAddress(text: string) {
  const pincode = [...text.matchAll(/(?<!\d)([1-9]\d{2})[ -]?(\d{3})(?!\d)/g)].map((m) => m[1] + m[2]).pop() || "";
  const low = text.toLowerCase();
  // The last one named: "Delhi Road, Meerut, Uttar Pradesh"
  const state = STATES.map((s) => ({ s, at: low.lastIndexOf(s.toLowerCase()) })).filter((x) => x.at >= 0).sort((a, b) => b.at - a.at)[0]?.s || "";
  return { pincode, state };
}

export function parcelOf(order: any, b: any, ref: string): Parcel {
  const text = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  const digits = String(b.phone ?? order.phone).replace(/\D/g, "");
  const phone = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  const size = (v: unknown) => Number(v);
  const p: Parcel = {
    ref, name: text(b.name, 100), phone, email: text(b.email, 100), address: text(b.address, 190), city: text(b.city, 40), state: text(b.state, 40), pincode: text(b.pincode, 6),
    cod: order.paymentStatus !== "PAID", amount: Number(order.total),
    grams: size(b.grams), length: size(b.length), width: size(b.width), height: size(b.height),
    items: (order.items || []).map((i: any) => ({ id: String(i.productId).slice(0, 50), name: String(i.name || "Product").slice(0, 120), quantity: Number(i.quantity) || 1, price: Number(i.itemPrice) || 0 })),
  };
  if ((order.currency || "INR") !== "INR") throw new ShipError("These shipping apps work for orders in rupees only.");
  if (!p.name) throw new ShipError("Write the customer's name.");
  if (!/^[6-9]\d{9}$/.test(p.phone)) throw new ShipError("The phone must be an Indian mobile number with 10 digits.");
  if (p.address.length < 10) throw new ShipError("Write the full address.");
  if (!p.city || !STATES.includes(p.state)) throw new ShipError("Write the city and choose the state.");
  if (!/^[1-9]\d{5}$/.test(p.pincode)) throw new ShipError("The PIN code must have 6 digits.");
  if (!(p.grams >= 10 && p.grams <= 50000)) throw new ShipError("The weight must be between 10 grams and 50 kg.");
  if (![p.length, p.width, p.height].every((n) => n >= 1 && n <= 300)) throw new ShipError("Length, width and height must be between 1 and 300 cm.");
  if (!(p.amount > 0) || !p.items.length) throw new ShipError("This order has no amount.");
  if (p.amount >= 50000) throw new ShipError("Parcels worth ₹50,000 or more need an e-way bill. Book this one in the shipping app itself, then type its tracking number here.");
  return p;
}

const refOf = (order: any, attempt: number) => `${order.orderNumber || String(order._id).slice(-10)}${attempt > 1 ? `-${attempt}` : ""}`.slice(0, 20);

export async function ratesFor(order: any, b: any): Promise<Rate[]> {
  const { conn, creds, api, info } = await connection(String(order.userId), b.app);
  if (!conn.pickup) throw new ShipError(`Choose the pickup place of ${info.name} first (Orders → Shipping apps).`);
  return api.rates(creds, conn.pickup, parcelOf(order, b, refOf(order, 1)));
}

/** Books the parcel. One at a time for an order, so a double click never pays twice. */
export async function bookOrder(order: any, b: any, by: string) {
  const userId = String(order.userId);
  const { conn, creds, api, info } = await connection(userId, b.app);
  if (!conn.pickup) throw new ShipError(`Choose the pickup place of ${info.name} first (Orders → Shipping apps).`);
  if (!["NEW", "CONFIRMED"].includes(order.status)) throw new ShipError("Only new and confirmed orders can be booked.");
  const old = order.shipment || {};
  // No clear answer last time: only the same app with the same number can tell if the parcel is there already
  if (old.state === "unsure" && old.app !== info.id && !b.checked) throw new ShipError(`The last try with ${shipApp(old.app)?.name} got no clear answer. Look there first, so that you don't pay twice.`);
  const same = old.state === "unsure" && old.app === info.id;
  const attempt = same ? old.attempt || 1 : (old.attempt || 0) + 1;
  const ref = same ? old.ref : refOf(order, attempt);
  const parcel = parcelOf(order, b, ref);
  const courier: Rate | null = b.courier?.id ? { id: String(b.courier.id), name: String(b.courier.name || ""), price: Number(b.courier.price) || 0, days: "" } : null;

  const mine = await Order.updateOne(
    {
      _id: order._id,
      $or: [{ "shipment.state": { $nin: ["booking", "booked"] } }, { "shipment.state": "booking", "shipment.bookedAt": { $lt: new Date(Date.now() - 5 * 60_000) } }],
    },
    { $set: { shipment: { app: info.id, state: "booking", attempt, ref, bookedAt: new Date() } } },
  );
  if (!mine.modifiedCount) throw new ShipError("This order is already booked, or is being booked right now.", false, 409);

  try {
    const r = await api.book(creds, conn.pickup, parcel, courier);
    await Order.updateOne(
      { _id: order._id },
      {
        $set: {
          shipment: { app: info.id, state: "booked", attempt, ref, bookedAt: new Date(), awb: r.awb, courier: r.courier, label: r.label, appOrderId: r.appOrderId, parcelId: r.parcelId, price: courier?.price || 0, status: "Booked", checkAt: new Date(Date.now() + HOUR) },
          trackingNumber: r.awb, trackingUrl: r.trackingUrl,
        },
        $push: { events: event("status", `Parcel booked with ${info.name}${r.courier ? ` (${r.courier})` : ""}: ${r.awb}${r.note ? `. ${r.note}` : ""}`, by) },
      },
    );
    return r.note;
  } catch (e: any) {
    const unsure = !(e instanceof ShipError) || e.unsure;
    const message = `${e.message}${unsure ? ` The parcel may be booked already: look in ${info.name} before you try again.` : ""}`;
    await Order.updateOne({ _id: order._id }, { $set: { "shipment.state": unsure ? "unsure" : "failed" }, $push: { events: event("error", `Not booked: ${message}`, by) } });
    throw new ShipError(message, unsure);
  }
}

function booked(order: any) {
  if (order.shipment?.state !== "booked") throw new ShipError("This order has no booked parcel.");
  return order.shipment;
}

export async function labelOf(order: any): Promise<string> {
  const s = booked(order);
  if (s.label) return s.label;
  const { creds, api, info } = await connection(String(order.userId), s.app);
  const url = await api.label(creds, s);
  if (!/^https?:\/\//.test(url)) throw new ShipError(`${info.name} has no label ready yet. Try again in a minute, or print it there.`);
  await Order.updateOne({ _id: order._id }, { $set: { "shipment.label": url } });
  return url;
}

export async function cancelParcel(order: any, by: string) {
  const s = booked(order);
  const { creds, api, info } = await connection(String(order.userId), s.app);
  await api.cancel(creds, s);
  await Order.updateOne(
    { _id: order._id },
    { $set: { "shipment.state": "cancelled", "shipment.status": "Cancelled", "shipment.checkAt": null, trackingNumber: "", trackingUrl: "" }, $push: { events: event("status", `Parcel ${s.awb} cancelled in ${info.name}`, by) } },
  );
}

/** Asks where a parcel is. Picked up = order shipped, delivered = order delivered, and the customer gets the message. */
export async function followParcel(order: any): Promise<string> {
  const s = booked(order);
  const { creds, api } = await connection(String(order.userId), s.app);
  const status = await api.track(creds, s.awb);
  const state = stateOf(status);
  const ended = state === "delivered" || state === "cancelled" || state === "problem" || /rto delivered|returned/i.test(status);
  const tooOld = Date.now() - new Date(s.bookedAt).getTime() > 60 * 24 * HOUR;
  const changed = !!status && status !== s.status;
  await Order.updateOne(
    { _id: order._id, "shipment.awb": s.awb },
    {
      $set: { "shipment.checkAt": ended || tooOld ? null : new Date(Date.now() + 2 * HOUR), ...(changed ? { "shipment.status": status } : {}), ...(state === "cancelled" ? { "shipment.state": "cancelled" } : {}) },
      ...(changed ? { $push: { events: event(state === "returned" || state === "problem" || state === "cancelled" ? "error" : "status", `Courier: ${status}`) } } : {}),
    },
  );
  const next = state === "moving" && ["NEW", "CONFIRMED"].includes(order.status) ? "SHIPPED" : state === "delivered" && ["NEW", "CONFIRMED", "SHIPPED"].includes(order.status) ? "DELIVERED" : null;
  // The parcel is on its way, so too little stock can't stop it any more
  if (next) await changeOrderStatus(String(order._id), String(order.userId), next, { force: true });
  return status || s.status;
}

/** For the worker: parcels to ask about now. */
export async function followParcels(): Promise<number> {
  await connectDB();
  let n = 0;
  for (; n < 20; n++) {
    // Taken first, so two workers never send the customer the same message; after an error it waits 6 hours
    const order: any = await Order.findOneAndUpdate({ "shipment.state": "booked", "shipment.checkAt": { $ne: null, $lte: new Date() } }, { $set: { "shipment.checkAt": new Date(Date.now() + 6 * HOUR) } }, { sort: { "shipment.checkAt": 1 } }).lean();
    if (!order) break;
    await followParcel(order).catch((e) => console.error("[shipping]", e?.message));
  }
  return n;
}
export type { ShipAppId };
