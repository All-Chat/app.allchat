/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * What each shipping app can do: pickup places, prices, book, label, track, cancel.
 * Guides: apidocs.shiprocket.in · delhivery-express-api-doc.readme.io · documenter.getpostman.com/view/9692837/TW6wHnoz
 * (NimbusPost) · docs.ithinklogistics.com. Booking costs the customer money in their own account there.
 */
import type { ShipAppId } from "./app-list";

export type { ShipAppId } from "./app-list";
export type Creds = Record<string, string>;
/** label = the name shown; id = its number in the app, when it has one */
export type Pickup = { label: string; id?: string; pincode: string; name?: string; phone?: string; address?: string; city?: string; state?: string; gstin?: string };
export type Parcel = {
  ref: string; name: string; phone: string; email: string; address: string; city: string; state: string; pincode: string;
  cod: boolean; amount: number; grams: number; length: number; width: number; height: number;
  items: { id: string; name: string; quantity: number; price: number }[];
};
export type Rate = { id: string; name: string; price: number; days: string };
export type Booked = { awb: string; courier: string; trackingUrl: string; label: string; appOrderId: string; parcelId: string; note: string };
export type ParcelState = "waiting" | "moving" | "delivered" | "returned" | "cancelled" | "problem";
type Shipment = { awb: string; appOrderId?: string; parcelId?: string };

/** unsure: no clear answer came, so the parcel may have been booked */
export class ShipError extends Error {
  constructor(message: string, public unsure = false, public status = 400) {
    super(message);
  }
}

export interface ShippingApp {
  /** Checks the login, and lists the pickup places when the app can */
  pickups(c: Creds): Promise<Pickup[]>;
  rates(c: Creds, from: Pickup, p: Parcel): Promise<Rate[]>;
  book(c: Creds, from: Pickup, p: Parcel, courier: Rate | null): Promise<Booked>;
  label(c: Creds, s: Shipment): Promise<string>;
  track(c: Creds, awb: string): Promise<string>;
  cancel(c: Creds, s: Shipment): Promise<void>;
}

const words = (v: any): string => {
  if (!v) return "";
  if (typeof v === "string") return v.replace(/<[^>]+>/g, " ").trim();
  if (Array.isArray(v)) return v.map(words).filter(Boolean).join(", ");
  if (typeof v === "object") return Object.values(v).map(words).filter(Boolean).join(", ");
  return String(v);
};

async function call(name: string, url: string, init: { method?: string; headers?: Record<string, string>; json?: any; body?: string } = {}) {
  const write = (init.method || "GET") !== "GET";
  let r: Response, d: any;
  try {
    r = await fetch(url, {
      method: init.method || "GET",
      headers: { Accept: "application/json", ...(init.json ? { "Content-Type": "application/json" } : {}), ...init.headers },
      body: init.json ? JSON.stringify(init.json) : init.body,
      cache: "no-store",
      signal: AbortSignal.timeout(30000),
    });
    const text = await r.text();
    try { d = JSON.parse(text); } catch { d = r.ok ? { notJson: true, message: text } : { message: text }; }
  } catch {
    throw new ShipError(`${name} did not answer.`, write);
  }
  if (r.status >= 500) throw new ShipError(`${name} has a problem right now (${r.status}).`, write);
  if (r.status === 401 || r.status === 403) throw new ShipError(`${name} did not accept the login or key. Connect it again.`, false, 401);
  if (r.status === 429) throw new ShipError(`${name} got too many requests. Wait a minute and try again.`);
  if (!r.ok) throw new ShipError(`${name}: ${(words(d?.errors) || words(d?.message) || words(d?.error) || `error ${r.status}`).slice(0, 300)}`);
  return d;
}

/** Login tokens, kept in memory until shortly before they end */
const tokens = new Map<string, { token: string; until: number }>();
async function login(name: string, url: string, c: Creds, pick: (d: any) => unknown, minutes: number) {
  const key = `${url}|${c.email}|${c.password}`;
  const hit = tokens.get(key);
  if (hit && hit.until > Date.now()) return hit.token;
  const d = await call(name, url, { method: "POST", json: { email: c.email, password: c.password } }).catch((e) => {
    throw new ShipError(e.message, false, e.status); // signing in books nothing
  });
  const token = pick(d);
  if (typeof token !== "string" || !token) throw new ShipError(`${name}: ${words(d?.message) || "the email or password is wrong"}`, false, 401);
  tokens.set(key, { token, until: Date.now() + minutes * 60_000 });
  return token;
}
/** Runs a call with a login token, and signs in again once when the token has ended */
const signedIn = (name: string, url: string, pick: (d: any) => unknown, minutes: number) => async (c: Creds, to: string, init: Parameters<typeof call>[2] = {}) => {
  const run = async () => call(name, to, { ...init, headers: { Authorization: `Bearer ${await login(name, url, c, pick, minutes)}` } });
  try {
    return await run();
  } catch (e: any) {
    if (e.status !== 401 || !tokens.delete(`${url}|${c.email}|${c.password}`)) throw e;
    return run();
  }
};

const kg = (p: Parcel) => Math.max(0.01, Math.round(p.grams) / 1000);
const cheapest = (r: Rate[]) => r.filter((x) => x.id && x.name).sort((a, b) => a.price - b.price);
/** Date and time in India */
const india = (d = new Date()) => new Date(d.getTime() + 330 * 60_000).toISOString();

// ------------------------------- Shiprocket -------------------------------
const SR = "https://apiv2.shiprocket.in/v1/external";
const sr = signedIn("Shiprocket", `${SR}/auth/login`, (d) => d?.token, 9 * 24 * 60);
const shiprocket: ShippingApp = {
  async pickups(c) {
    const d = await sr(c, `${SR}/settings/company/pickup`);
    return (d?.data?.shipping_address || []).map((a: any) => ({ id: String(a.id), label: a.pickup_location, pincode: String(a.pin_code), address: [a.address, a.address_2, a.city].filter(Boolean).join(", ") }));
  },
  async rates(c, from, p) {
    const q = new URLSearchParams({ pickup_postcode: from.pincode, delivery_postcode: p.pincode, cod: p.cod ? "1" : "0", weight: String(kg(p)), declared_value: String(p.amount), is_return: "0", length: String(p.length), breadth: String(p.width), height: String(p.height) });
    const d = await sr(c, `${SR}/courier/serviceability/?${q}`);
    return cheapest((d?.data?.available_courier_companies || []).map((x: any) => ({ id: String(x.courier_company_id), name: x.courier_name, price: Number(x.rate) || 0, days: String(x.estimated_delivery_days || "") })));
  },
  async book(c, from, p, courier) {
    const [first, ...rest] = p.name.split(/\s+/);
    // The same ref gives the same order back, so trying again after no answer is safe
    const o = await sr(c, `${SR}/orders/create/adhoc`, {
      method: "POST",
      json: {
        order_id: p.ref, order_date: india().slice(0, 16).replace("T", " "), pickup_location: from.label,
        billing_customer_name: first, billing_last_name: rest.join(" "), billing_address: p.address, billing_city: p.city.slice(0, 30), billing_pincode: p.pincode, billing_state: p.state,
        billing_country: "India", billing_email: p.email || c.email, billing_phone: p.phone, shipping_is_billing: true,
        order_items: p.items.map((i) => ({ name: i.name, sku: i.id, units: i.quantity, selling_price: i.price })),
        payment_method: p.cod ? "COD" : "Prepaid", sub_total: p.amount, length: p.length, breadth: p.width, height: p.height, weight: kg(p),
      },
    });
    if (!o?.shipment_id) throw new ShipError(`Shiprocket: ${words(o?.message) || "the order was not made"}`);
    const appOrderId = String(o.order_id), parcelId = String(o.shipment_id);
    let awb = String(o.awb_code || ""), name = String(o.courier_name || "");
    if (!awb) {
      let d: any;
      let why = "";
      try {
        d = await sr(c, `${SR}/courier/assign/awb`, { method: "POST", json: { shipment_id: Number(parcelId), is_return: 0, ...(courier ? { courier_id: Number(courier.id) } : {}) } });
        why = words(d?.response?.data?.awb_assign_error) || words(d?.message) || "no courier took this parcel";
      } catch (e: any) {
        if (e.unsure) throw e;
        why = e.message.replace(/^Shiprocket: /, "");
      }
      const got = d?.awb_assign_status === 1 ? d?.response?.data : null;
      awb = String(got?.awb_code || why.match(/already assigned with awb\s*-?\s*(\w{6,})/i)?.[1] || "");
      name = String(got?.courier_name || courier?.name || "");
      if (!awb) {
        // Don't leave a half order behind
        await sr(c, `${SR}/orders/cancel`, { method: "POST", json: { ids: [Number(appOrderId)] } }).catch(() => {});
        throw new ShipError(`Shiprocket: ${why.slice(0, 300)}`);
      }
    }
    const note = await sr(c, `${SR}/courier/generate/pickup`, { method: "POST", json: { shipment_id: [Number(parcelId)] } }).then(() => "", (e) => `Booked, but the pickup was not asked for. Do it in Shiprocket. (${e.message})`);
    return { awb, courier: name, trackingUrl: `https://shiprocket.co/tracking/${awb}`, label: "", appOrderId, parcelId, note };
  },
  async label(c, s) {
    const d = await sr(c, `${SR}/courier/generate/label`, { method: "POST", json: { shipment_id: [Number(s.parcelId)] } });
    return d?.label_created ? String(d.label_url || "") : "";
  },
  async track(c, awb) {
    const t = (await sr(c, `${SR}/courier/track/awb/${encodeURIComponent(awb)}`))?.tracking_data;
    if (Number(t?.shipment_status) === 7) return "Delivered";
    if (/awb has been cancelled/i.test(t?.error || "")) return "Cancelled";
    return String(t?.shipment_track?.[0]?.current_status || "");
  },
  async cancel(c, s) {
    await sr(c, `${SR}/orders/cancel`, { method: "POST", json: { ids: [Number(s.appOrderId)] } });
  },
};

// ------------------------------- Delhivery -------------------------------
const DL = "https://track.delhivery.com";
const dl = (c: Creds, path: string, init: Parameters<typeof call>[2] = {}) => call("Delhivery", `${DL}${path}`, { ...init, headers: { ...init.headers, Authorization: `Token ${c.token}` } });
/** Delhivery refuses these letters */
const plain = (s: string) => s.replace(/[&#%;\\]/g, " ").replace(/\s+/g, " ").trim();
const delhivery: ShippingApp = {
  async pickups(c) {
    await dl(c, "/c/api/pin-codes/json/?filter_codes=110001"); // it can't list warehouses, so this only tries the token
    return [];
  },
  async rates(c, from, p) {
    const one = async (mode: "S" | "E", name: string): Promise<Rate[]> => {
      const q = new URLSearchParams({ md: mode, ss: "Delivered", o_pin: from.pincode, d_pin: p.pincode, cgm: String(Math.round(p.grams)), pt: p.cod ? "COD" : "Pre-paid", ...(p.cod ? { cod: String(p.amount) } : {}) });
      const d = await dl(c, `/api/kinko/v1/invoice/charges/.json?${q}`);
      const price = Number((Array.isArray(d) ? d[0] : d)?.total_amount);
      return price > 0 ? [{ id: mode === "S" ? "Surface" : "Express", name, price, days: "" }] : [];
    };
    const r = await Promise.allSettled([one("S", "Delhivery Surface"), one("E", "Delhivery Express")]);
    if (r.every((x) => x.status === "rejected")) throw (r[0] as PromiseRejectedResult).reason;
    return cheapest(r.flatMap((x) => (x.status === "fulfilled" ? x.value : [])));
  },
  async book(c, from, p, courier) {
    const data = {
      pickup_location: { name: from.label },
      shipments: [
        {
          name: plain(p.name), add: plain(p.address), pin: p.pincode, city: plain(p.city), state: plain(p.state), country: "India", phone: p.phone, order: p.ref,
          payment_mode: p.cod ? "COD" : "Prepaid", cod_amount: p.cod ? String(p.amount) : "0", total_amount: String(p.amount), order_date: india().slice(0, 19).replace("T", " "),
          products_desc: plain(p.items.map((i) => `${i.quantity} x ${i.name}`).join(", ")).slice(0, 200), quantity: String(p.items.reduce((n, i) => n + i.quantity, 0)),
          weight: String(Math.round(p.grams)), shipment_length: p.length, shipment_width: p.width, shipment_height: p.height, shipping_mode: courier?.id === "Express" ? "Express" : "Surface",
          ...(from.gstin ? { seller_gst_tin: from.gstin } : {}),
        },
      ],
    };
    const d = await dl(c, "/api/cmu/create.json", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ format: "json", data: JSON.stringify(data) }).toString() });
    const pack = d?.packages?.[0];
    if (!pack?.waybill || /^fail/i.test(String(pack.status))) throw new ShipError(`Delhivery: ${(words(pack?.remarks) || words(d?.rmk) || "the parcel was not booked").slice(0, 300)}`);
    return { awb: String(pack.waybill), courier: "Delhivery", trackingUrl: `https://www.delhivery.com/track-v2/package/${pack.waybill}`, label: "", appOrderId: p.ref, parcelId: "", note: "" };
  },
  async label(c, s) {
    return String((await dl(c, `/api/p/packing_slip?wbns=${encodeURIComponent(s.awb)}&pdf=true`))?.packages?.[0]?.pdf_download_link || "");
  },
  async track(c, awb) {
    const t = (await dl(c, `/api/v1/packages/json/?waybill=${encodeURIComponent(awb)}`))?.ShipmentData?.[0]?.Shipment?.Status;
    // On its way back it also says "In Transit"; only the type tells
    return t ? (/^RT/i.test(t.StatusType || "") ? `RTO ${t.Status}` : String(t.Status || "")) : "";
  },
  async cancel(c, s) {
    const d = await dl(c, "/api/p/edit", { method: "POST", json: { waybill: s.awb, cancellation: "true" } });
    if (d?.status === false || d?.error) throw new ShipError(`Delhivery: ${words(d.remark) || words(d.error) || "it could not be cancelled"}`);
  },
};

// ------------------------------- NimbusPost -------------------------------
const NP = "https://api.nimbuspost.com/v1";
const npCall = signedIn("NimbusPost", `${NP}/users/login`, (d) => d?.status && d.data, 120);
const np = async (c: Creds, path: string, json?: any) => {
  const d = await npCall(c, `${NP}${path}`, json ? { method: "POST", json } : {});
  if (d?.status === false) throw new ShipError(`NimbusPost: ${words(d.message) || "it did not work"}`);
  return d;
};
const nimbuspost: ShippingApp = {
  async pickups(c) {
    await np(c, "/courier");
    return [];
  },
  async rates(c, from, p) {
    const d = await np(c, "/courier/serviceability", { origin: from.pincode, destination: p.pincode, payment_type: p.cod ? "cod" : "prepaid", order_amount: String(p.amount), weight: String(Math.round(p.grams)), length: String(p.length), breadth: String(p.width), height: String(p.height) });
    return cheapest((d.data || []).map((x: any) => ({ id: String(x.id), name: x.name, price: Number(x.total_charges) || 0, days: "" })));
  },
  async book(c, from, p, courier) {
    const two = (s: string) => ({ address: s.slice(0, 200), address_2: s.slice(200, 400) });
    const { data: d } = await np(c, "/shipments", {
      order_number: p.ref.slice(0, 20), payment_type: p.cod ? "cod" : "prepaid", order_amount: p.amount, package_weight: Math.round(p.grams), package_length: p.length, package_breadth: p.width, package_height: p.height, request_auto_pickup: "yes",
      consignee: { name: p.name, ...two(p.address), city: p.city, state: p.state, pincode: p.pincode, phone: p.phone },
      pickup: { warehouse_name: from.label.slice(0, 20), name: from.name, ...two(from.address || ""), city: from.city, state: from.state, pincode: from.pincode, phone: from.phone },
      order_items: p.items.map((i) => ({ name: i.name, qty: String(i.quantity), price: String(i.price), sku: i.id })),
      ...(courier ? { courier_id: courier.id } : {}),
    });
    if (!d?.awb_number) throw new ShipError("NimbusPost gave no tracking number. Look in NimbusPost if the parcel is there.", true);
    return { awb: String(d.awb_number), courier: d.courier_name || "", trackingUrl: `https://ship.nimbuspost.com/track/${d.awb_number}`, label: String(d.label || ""), appOrderId: String(d.order_id || ""), parcelId: String(d.shipment_id || ""), note: "" };
  },
  async label() {
    return ""; // it comes with the booking
  },
  async track(c, awb) {
    return String((await np(c, `/shipments/track/${encodeURIComponent(awb)}`)).data?.status || "");
  },
  async cancel(c, s) {
    await np(c, "/shipments/cancel", { awb: s.awb });
  },
};

// ------------------------------- iThink Logistics -------------------------------
const it = async (c: Creds, path: string, data: any, host = "my") => {
  const d = await call("iThink", `https://${host}.ithinklogistics.com/api_v3/${path}.json`, { method: "POST", json: { data: { ...data, access_token: c.token, secret_key: c.secret } } });
  if (d?.notJson || (d?.status && !/^success$/i.test(d.status)) || (d?.status_code && Number(d.status_code) !== 200)) throw new ShipError(`iThink: ${(words(d.html_message) || words(d.message) || "it did not work").slice(0, 300)}`);
  return d;
};
/** Its answers are numbered: { "1": {…} } */
const rows = (d: any): any[] => Object.values(d?.data || {});
const ithink: ShippingApp = {
  async pickups(c) {
    return rows(await it(c, "warehouse/get", {})).filter((w) => !w.status || /approved/i.test(w.status)).map((w) => ({ id: String(w.id), label: w.company_name || `Warehouse ${w.id}`, pincode: String(w.pincode || "").replace(/\D/g, ""), address: [w.address1, w.address2, w.city_name].filter(Boolean).join(", ") }));
  },
  async rates(c, from, p) {
    const d = await it(c, "rate/check", { from_pincode: from.pincode, to_pincode: p.pincode, shipping_length_cms: String(p.length), shipping_width_cms: String(p.width), shipping_height_cms: String(p.height), shipping_weight_kg: String(kg(p)), order_type: "forward", payment_method: p.cod ? "cod" : "prepaid", product_mrp: String(p.amount) });
    return cheapest(
      rows(d)
        .filter((x) => x?.logistic_name && /^y/i.test(String((p.cod ? x.cod : x.prepaid) || "")))
        .map((x) => ({ id: [x.logistic_name, x.logistic_service_type].filter(Boolean).join("|"), name: [x.logistic_name, x.logistic_service_type].filter(Boolean).join(" "), price: Number(x.rate) || 0, days: String(x.delivery_tat || "") })),
    );
  },
  async book(c, from, p, courier) {
    const [logistics, service = ""] = (courier?.id || "").split("|");
    const [y, m, d1] = india().slice(0, 10).split("-");
    const who = { name: p.name, add: p.address, pin: p.pincode, city: p.city, state: p.state, country: "India", phone: p.phone, email: p.email };
    const d = await it(c, "order/add", {
      shipments: [
        {
          waybill: "", order: p.ref, sub_order: "", order_date: `${d1}-${m}-${y}`, total_amount: String(p.amount), ...who, add2: "", add3: "", is_billing_same_as_shipping: "yes",
          ...Object.fromEntries(Object.entries(who).map(([k, v]) => [`billing_${k}`, v])),
          products: p.items.map((i) => ({ product_name: i.name, product_sku: i.id, product_quantity: String(i.quantity), product_price: String(i.price) })),
          // Their guide says kg
          shipment_length: String(p.length), shipment_width: String(p.width), shipment_height: String(p.height), weight: String(kg(p)),
          cod_amount: p.cod ? String(p.amount) : "0", payment_mode: p.cod ? "COD" : "Prepaid", return_address_id: from.id,
        },
      ],
      pickup_address_id: from.id, logistics, s_type: /^(air|surface)$/i.test(service) ? service.toLowerCase() : "", order_type: "",
    });
    const r = rows(d)[0];
    if (!r?.waybill || !/^success$/i.test(String(r.status))) throw new ShipError(`iThink: ${words(r?.remark) || "the parcel was not booked"}`);
    return { awb: String(r.waybill), courier: r.logistic_name || courier?.name || "", trackingUrl: String(r.tracking_url || ""), label: "", appOrderId: String(r.refnum || p.ref), parcelId: "", note: "" };
  },
  async label(c, s) {
    return String((await it(c, "shipping/label", { awb_numbers: s.awb, page_size: "A4", display_cod_prepaid: "", display_shipper_mobile: "", display_shipper_address: "" })).file_name || "");
  },
  async track(c, awb) {
    // By the words, not the code: a parcel that came back also has the code of "Delivered"
    return String((await it(c, "order/track", { awb_number_list: awb }, "api")).data?.[awb]?.current_status || "");
  },
  async cancel(c, s) {
    const r = rows(await it(c, "order/cancel", { awb_numbers: s.awb }))[0];
    if (r && !/^success$/i.test(String(r.status))) throw new ShipError(`iThink: ${words(r.remark) || "it could not be cancelled"}`);
  },
};

export const APPS: Record<ShipAppId, ShippingApp> = { shiprocket, delhivery, nimbuspost, ithink };

/** The many words the couriers use, in six that matter to us */
export function stateOf(status: string): ParcelState {
  const s = status.toLowerCase().replace(/_/g, " ");
  if (/\brto\b|return/.test(s)) return "returned";
  if (/cancel/.test(s)) return "cancelled";
  if (/\b(lost|destroyed|damaged?|shortage)\b/.test(s)) return "problem";
  if (/^(partial )?delivered$/.test(s.trim())) return "delivered";
  if (/pickup|not picked/.test(s)) return "waiting";
  if (/picked up|transit|^shipped|out for delivery|out of delivery|undelivered|dispatched|reached|delay|misrout|exception/.test(s)) return "moving";
  return "waiting";
}
