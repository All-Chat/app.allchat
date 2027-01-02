/* eslint-disable @typescript-eslint/no-explicit-any */
/* npx tsx scripts/shipping-test.ts : shipping apps and bringing a number. Pretend couriers, Meta and database. */
Object.assign(process.env, { MONGODB_URI: "mongodb://127.0.0.1:1/none", NEXTAUTH_SECRET: "test-only-secret", META_APP_ID: "111" });
import assert from "node:assert/strict";
import mongoose from "mongoose";

const calls: { path: string; body: any; auth: string }[] = [];
let answer: (path: string, body: any) => any = () => ({});
globalThis.fetch = (async (u: any, init: any = {}) => {
  const url = new URL(String(u)), raw = String(init.body || "");
  const body = raw.startsWith("{") ? JSON.parse(raw) : raw ? JSON.parse(new URLSearchParams(raw).get("data")!) : Object.fromEntries(url.searchParams);
  calls.push({ path: url.pathname, body, auth: new Headers(init.headers).get("authorization") || "" });
  const a = answer(url.pathname, body);
  if (a === null) throw new Error("timeout");
  return new Response(JSON.stringify(a), { status: a.code || 200 });
}) as any;

async function main() {
  const q = (v: any): any => ({ select: () => q(v), lean: () => q(v), catch: () => q(v), then: (a: any, b: any) => Promise.resolve(v).then(a, b) });
  (mongoose as any).connect = async () => mongoose;
  const { APPS, stateOf, ShipError } = await import("../lib/shipping/apps");
  const s = await import("../lib/shipping/service");
  const load = async (n: string) => (await import(`../models/${n}`)).default as any;
  const [Order, Conn, User] = await Promise.all(["Order", "ShippingConnection", "User"].map(load));

  // The couriers' words
  for (const [w, x] of Object.entries({ Delivered: "delivered", "RTO Delivered": "returned", Undelivered: "moving", "In Transit": "moving", "Out For Delivery": "moving", "Pickup Scheduled": "waiting", "Out for Pickup": "waiting", "Picked Up": "moving", "RTO In Transit": "returned", "pending pickup": "waiting", booked: "waiting", Manifested: "waiting", Canceled: "cancelled", Lost: "problem", "": "waiting", "Not Picked": "waiting", "PICKED UP": "moving", rto: "returned" })) assert.equal(stateOf(w), x, w);
  assert.deepEqual(s.fromAddress("12 MG Road, Delhi Road, Pune, Maharashtra 411 001, call 9876543210"), { pincode: "411001", state: "Maharashtra" });
  assert.deepEqual(s.fromAddress("no pin"), { pincode: "", state: "" });

  const order: any = { _id: "64b7f0c2a1b2c3d4e5f60718", userId: "u", orderNumber: "ORD-7", phone: "919876543210", total: 999, currency: "INR", status: "NEW", paymentStatus: "UNPAID", items: [{ productId: "p1", name: "Shirt & tie", quantity: 2, itemPrice: 499.5 }] };
  const form = { app: "shiprocket", name: "Asha Verma", address: "12 MG Road, near park", city: "Pune", state: "Maharashtra", pincode: "411001", grams: "500", length: "20", width: "15", height: "10" };
  const p = s.parcelOf(order, form, "ORD-7");
  assert.equal(p.phone, "9876543210"); assert.equal(p.cod, true);
  assert.equal(s.parcelOf({ ...order, paymentStatus: "PAID" }, form, "x").cod, false);
  for (const wrong of [{ pincode: "4110" }, { state: "Pune" }, { grams: "" }, { height: "0" }, { phone: "12345" }, { address: "x" }]) assert.throws(() => s.parcelOf(order, { ...form, ...wrong }, "x"), ShipError);
  assert.throws(() => s.parcelOf({ ...order, total: 50000 }, form, "x"), /e-way/);
  assert.throws(() => s.parcelOf({ ...order, currency: "USD" }, form, "x"), /rupees/);

  // Shiprocket: order, courier, pickup; a refused courier leaves no half order
  const from = { id: "1", label: "Home", pincode: "110001", name: "Ravi", phone: "9876500000", address: "1 Road", city: "Delhi", state: "Delhi" };
  const login = { email: "a@b.c", password: "x", token: "t", secret: "s" };
  let awb: any = { awb_assign_status: 1, response: { data: { awb_code: "AWB1", courier_name: "Blue" } } };
  const shiprocket = (path: string) => path.endsWith("login") ? { token: "jwt" } : path.endsWith("adhoc") ? { order_id: 5, shipment_id: 6 } : path.endsWith("awb") ? awb : {};
  answer = shiprocket;
  const got = await APPS.shiprocket.book(login, from, p, { id: "43", name: "Blue", price: 54, days: "4" });
  assert.equal(got.awb, "AWB1"); assert.equal(got.parcelId, "6");
  const made = calls.find((c) => c.path.endsWith("adhoc"))!;
  assert.equal(made.auth, "Bearer jwt"); assert.equal(made.body.weight, 0.5); assert.equal(made.body.payment_method, "COD"); assert.equal(made.body.billing_last_name, "Verma");
  awb = { awb_assign_status: 0, message: "Wallet balance is low" };
  await assert.rejects(APPS.shiprocket.book(login, from, p, null), /Wallet balance is low/);
  assert.equal(calls.at(-1)!.path.split("/").pop(), "cancel");
  awb = null; // no answer: maybe booked, so nothing is cancelled
  await assert.rejects(APPS.shiprocket.book(login, from, p, null), (e: any) => e.unsure === true);
  assert.ok(calls.at(-1)!.path.endsWith("awb"));

  // Delhivery: failure inside a 200, letters it refuses, grams
  answer = () => ({ success: true, packages: [{ waybill: "D1", status: "Success" }] });
  assert.equal((await APPS.delhivery.book(login, from, p, null)).awb, "D1");
  const d = calls.at(-1)!;
  assert.equal(d.auth, "Token t"); assert.equal(d.body.shipments[0].weight, "500"); assert.ok(!/[&#%;]/.test(d.body.shipments[0].products_desc)); assert.equal(d.body.shipments[0].cod_amount, "999");
  answer = () => ({ success: false, packages: [{ waybill: "", status: "Fail", remarks: ["Pin not served"] }] });
  await assert.rejects(APPS.delhivery.book(login, from, p, null), /Pin not served/);
  answer = () => ({ ShipmentData: [{ Shipment: { Status: { Status: "In Transit", StatusType: "RT" } } }] });
  assert.equal(stateOf(await APPS.delhivery.track(login, "D1")), "returned");

  // NimbusPost and iThink
  answer = (path) => path.endsWith("login") ? { status: true, data: "np" } : path.endsWith("serviceability") ? { status: true, data: [{ id: "2", name: "B", total_charges: 90 }, { id: "1", name: "A", total_charges: 70 }] } : { status: true, data: { awb_number: "N1", label: "https://l" } };
  assert.deepEqual((await APPS.nimbuspost.rates(login, from, p)).map((r) => r.price), [70, 90]);
  assert.equal((await APPS.nimbuspost.book(login, from, p, null)).label, "https://l");
  answer = () => ({ status: false, message: "Wrong password" });
  await assert.rejects(APPS.nimbuspost.pickups({ email: "z", password: "z" }), /Wrong password/);
  answer = () => ({ status: "success", status_code: 200, data: { "1": { status: "Success", waybill: "I1", logistic_name: "delhivery", tracking_url: "https://t" } } });
  assert.equal((await APPS.ithink.book(login, from, p, { id: "Delhivery|Surface", name: "", price: 1, days: "" })).awb, "I1");
  const ith = calls.at(-1)!.body.data;
  assert.equal(ith.s_type, "surface"); assert.equal(ith.logistics, "Delhivery"); assert.equal(ith.access_token, "t"); assert.equal(ith.shipments[0].billing_name, "Asha Verma");

  // Booking an order: once only, and no clear answer is never tried again blindly
  const { encryptSecret } = await import("../lib/totp");
  const conn = { app: "shiprocket", pickup: from, credentialsEnc: encryptSecret(JSON.stringify(login)) };
  Conn.findOne = (x: any) => q(x.app === "shiprocket" || x.app === "nimbuspost" ? { ...conn, app: x.app } : null);
  User.findById = () => q({ _id: "u", name: "Shop", whatsappNumbers: [], limits: {}, disabledIntegrations: [] }); User.findOne = () => q(null);
  const saved: any[] = [];
  let free = 1;
  Order.updateOne = async (w: any, u: any) => { saved.push(u); return { modifiedCount: w.$or ? free : 1 }; };
  answer = shiprocket; awb = { awb_assign_status: 1, response: { data: { awb_code: "AWB2", courier_name: "Blue" } } };
  await s.bookOrder(order, form, "u");
  assert.equal(saved[0].$set.shipment.state, "booking"); assert.equal(saved[1].$set.shipment.awb, "AWB2"); assert.equal(saved[1].$set.trackingNumber, "AWB2");
  free = 0; const n = calls.length;
  await assert.rejects(s.bookOrder(order, form, "u"), /already booked/); assert.equal(calls.length, n);
  free = 1; awb = null;
  await assert.rejects(s.bookOrder(order, form, "u"), /may be booked already/); assert.equal(saved.at(-1).$set["shipment.state"], "unsure");
  const unsure = { ...order, shipment: { state: "unsure", app: "shiprocket", ref: "ORD-7", attempt: 1 } };
  await assert.rejects(s.bookOrder(unsure, { ...form, app: "nimbuspost" }, "u"), /no clear answer/);
  awb = { awb_assign_status: 0, message: "AWB is already assigned with awb - AWB9999" };
  saved.length = 0; await s.bookOrder(unsure, form, "u");
  assert.equal(saved[0].$set.shipment.ref, "ORD-7"); assert.equal(saved[1].$set.shipment.awb, "AWB9999");
  await s.bookOrder({ ...order, shipment: { state: "cancelled", attempt: 1 } }, form, "u"); // a cancelled number can't be used again
  assert.equal(calls.filter((c) => c.path.endsWith("adhoc")).at(-1)!.body.order_id, "ORD-7-2");
  await assert.rejects(s.bookOrder({ ...order, status: "CANCELLED" }, form, "u"), /Only new and confirmed/);

  // Bringing a number
  const m = await import("../lib/number-move");
  const T = "EAA-pretend-token-long-enough";
  let app = "111";
  answer = (path) => {
    const a = path.replace(/^\/v[\d.]+\//, "");
    if (a === "app") return { id: app, name: "Other" };
    if (a === "777777/client_whatsapp_business_accounts") return { data: [{ id: "900001", name: "Cust" }] };
    if (a === "777777/owned_whatsapp_business_accounts") return { code: 400, error: { message: "no" } };
    if (a === "900001/phone_numbers") return { data: [{ id: "500001", display_phone_number: "+91 1" }, { id: "500002", display_phone_number: "+91 2", verified_name: "Two" }] };
    return { code: 400, error: { message: "unknown" } };
  };
  User.find = () => q([{ name: "Old", whatsappNumbers: [{ whatsappPhoneNumberId: "500001" }] }]);
  const found = await m.findNumbers(T, "777777");
  assert.deepEqual(found.map((x) => [x.phoneNumberId, x.userName]), [["500002", ""], ["500001", "Old"]]);
  await assert.rejects(m.findNumbers("short", "777777"), m.MoveError); await assert.rejects(m.findNumbers(T, "me/accounts"), m.MoveError);
  User.exists = async () => null;
  const move = await m.checkMove({ token: T, businessId: "777777", wabaId: "900001", phoneNumberId: "500002" });
  await assert.rejects(m.checkMove({ token: T, businessId: "777777", wabaId: "900001", phoneNumberId: "500009" }), /not in that WhatsApp account/);
  const writes: any[] = []; User.updateOne = async (_: any, u: any) => { writes.push(u); return { modifiedCount: 1 }; };
  await m.giveNumber("64b7f0c2a1b2c3d4e5f60718", move);
  const num = writes.find((w) => w.$push).$push.whatsappNumbers, root = writes.find((w) => w.$push).$set;
  assert.equal(num.isActive, true); assert.equal(num.autoSetup, false); assert.equal(num.whatsappPhoneNumberId, "500002"); assert.equal(root.whatsappPhoneNumberId, "500002");
  assert.equal(new User({ name: "x", password: "x", whatsappNumbers: [num] }).validateSync(), undefined);
  User.exists = async () => ({ _id: 1 });
  await assert.rejects(m.checkMove({ token: T, businessId: "777777", wabaId: "900001", phoneNumberId: "500002" }), /already in an AllChat/);
  app = "222"; await assert.rejects(m.findNumbers(T, "777777"), /another Meta app/);
  console.log("shipping and number move: all good");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
