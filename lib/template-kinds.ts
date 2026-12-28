/* eslint-disable @typescript-eslint/no-explicit-any */
/** The kinds of WhatsApp templates besides plain ones: forms, payments, order updates, call requests and login codes. Safe for the browser and the workers. */

export type TemplateType = "DEFAULT" | "CATALOG" | "FLOW" | "ORDER_DETAILS" | "ORDER_STATUS" | "CALL" | "CAROUSEL";
/** These need something from our database with every message (lib/commerce.ts) */
export const FILLED_KINDS = ["FLOW", "ORDER_DETAILS", "ORDER_STATUS"];

type Choice = { id: TemplateType; label: string; what: string; href?: string };
const FLOW = (what: string): Choice => ({ id: "FLOW", label: "Flows", what });
const PAY: Choice = { id: "ORDER_DETAILS", label: "Order details (payment)", what: "Send messages through which customers can pay you." };
const CALL: Choice = { id: "CALL", label: "Calling permissions request", what: "Ask customers if you can call them on WhatsApp." };
/** The same choices as in Meta's WhatsApp Manager */
export const TEMPLATE_TYPES: Record<string, Choice[]> = {
  MARKETING: [
    { id: "DEFAULT", label: "Default", what: "Send messages with media and customised buttons to engage your customers." },
    { id: "CATALOG", label: "Catalogue", what: "Send messages that drive sales by connecting your product catalogue.", href: "/ecommerce/templates?kind=CATALOG" },
    FLOW("Send a flow to capture customer interests, appointment requests or run surveys."),
    PAY,
    CALL,
    { id: "CAROUSEL", label: "Carousel", what: "One text message with up to 10 photo or video cards to swipe.", href: "/dashboard/carousel-template" },
  ],
  UTILITY: [
    { id: "DEFAULT", label: "Default", what: "Send messages about an existing order or account." },
    FLOW("Send a flow to collect feedback, send reminders or manage orders."),
    { id: "ORDER_STATUS", label: "Order status", what: "Tell customers about the progress of an order they got a payment message for." },
    PAY,
    CALL,
  ],
};

const t = (v: unknown) => String(v ?? "").trim();
/** Highest {{n}} in a text */
export const boxesIn = (text: unknown) => Math.max(0, ...(String(text ?? "").match(/\{\{\s*\d+\s*\}\}/g) || []).map((m) => Number(m.replace(/\D/g, ""))));

/* ---------- buttons ---------- */
/** The same choices, in the same order, as in Meta's WhatsApp Manager. `text` = WhatsApp writes the button itself. */
export const BUTTON_KINDS: { type: string; label: string; most: number; text?: string; letters?: number }[] = [
  { type: "QUICK_REPLY", label: "Custom reply", most: 10 },
  { type: "URL", label: "Visit website", most: 2 },
  { type: "VOICE_CALL", label: "Call on WhatsApp", most: 1, letters: 20 },
  { type: "PHONE_NUMBER", label: "Call phone number", most: 1 },
  { type: "FLOW", label: "Complete flow", most: 1 },
  { type: "COPY_CODE", label: "Copy offer code", most: 1, text: "Copy offer code" },
  { type: "ORDER_DETAILS", label: "Request payment", most: 1, text: "Review and Pay" },
  { type: "REQUEST_CONTACT_INFO", label: "Share contact info", most: 1, text: "Share contact info" },
];
export const MOST_BUTTONS = 10;
export const buttonKind = (type: unknown) => BUTTON_KINDS.find((k) => k.type === String(type).toUpperCase());
/** What the customer reads on a button */
export const buttonText = (b: any): string => buttonKind(b?.type)?.text || b?.text || (String(b?.type).toUpperCase() === "OTP" ? "Copy code" : "Button");
/** Buttons that can be opened in the editor again; a form or payment needs a new template */
export const canEditButton = (type: unknown) => !!buttonKind(type) && !FILLED_KINDS.includes(String(type).toUpperCase());

/** Meta wants all reply buttons next to each other, so a new button goes behind the last one of its group. */
export function addToButtons<T extends { type: string }>(list: T[], b: T): T[] {
  const reply = (x: T) => x.type === "QUICK_REPLY";
  const at = list.findLastIndex((x) => reply(x) === reply(b));
  return at < 0 ? [...list, b] : [...list.slice(0, at + 1), b, ...list.slice(at + 1)];
}

/** The buttons as Meta wants them, or what is wrong. */
export function cleanButtons(raw: any[]): any[] | string {
  if (raw.length > MOST_BUTTONS) return `A template can have up to ${MOST_BUTTONS} buttons.`;
  const out: any[] = [];
  for (const b of raw) {
    const kind = buttonKind(b?.type), text = t(b?.text);
    if (!kind) return "WhatsApp does not have this kind of button.";
    if (raw.filter((x) => buttonKind(x?.type) === kind).length > kind.most) return `Only ${kind.most} "${kind.label}" ${kind.most > 1 ? "buttons are" : "button is"} possible.`;
    if (!kind.text && !text) return "Write a text on every button.";
    if (text.length > (kind.letters || 40)) return `The text of the "${kind.label}" button can have up to ${kind.letters || 40} letters.`;
    if (kind.type === "COPY_CODE") {
      const example = t([b.example].flat()[0]);
      if (!/^[A-Za-z0-9]{1,20}$/.test(example)) return "The offer code can have up to 20 letters and numbers, without spaces.";
      out.push({ type: kind.type, example });
    } else if (kind.type === "REQUEST_CONTACT_INFO") out.push({ type: kind.type });
    // Meta's guide writes this one small. The button works for 7 days after the message arrived
    else if (kind.type === "VOICE_CALL") out.push({ type: "voice_call", text, ttl_minutes: 10080 });
    else out.push({ type: kind.type, text: kind.text || text, ...(kind.type === "URL" && b.url ? { url: b.url } : {}), ...(kind.type === "PHONE_NUMBER" && b.phone_number ? { phone_number: b.phone_number } : {}) });
  }
  const groups = raw.map((b) => b.type === "QUICK_REPLY").filter((x, i, a) => i === 0 || x !== a[i - 1]);
  if (groups.length > 2) return "Put all custom reply buttons next to each other.";
  if (out.length > 1 && out.some((b) => b.type === "ORDER_DETAILS")) return "A payment button has to be the only button.";
  return out;
}

/* ---------- payments (India, rupees) ---------- */
export const GATEWAYS = [{ id: "razorpay", label: "Razorpay" }, { id: "payu", label: "PayU" }, { id: "billdesk", label: "BillDesk" }, { id: "zaakpay", label: "Zaakpay" }];
export const MOST_RUPEES = 500_000; // UPI's limit
export type Payment = {
  item: string; gateway: string; configuration: string;
  /** The same amount for everyone, or the number of the box in the message that has it */
  amount?: number; amountBox?: number;
  seller: { name: string; address: string; city: string; postal: string };
};

/** "₹1,250.50" becomes 125050 paise. null = not an amount that can be asked for. */
export function paise(value: unknown): number | null {
  const s = t(value).replace(/^(₹|rs\.?|inr)\s*/i, "").replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = Math.round(Number(s) * 100);
  return n >= 100 && n <= MOST_RUPEES * 100 ? n : null;
}

/** Checks what was typed. Returns the payment, or what is wrong. */
export function cleanPayment(raw: any, body: string): Payment | string {
  const p = { item: t(raw?.item), gateway: t(raw?.gateway), configuration: t(raw?.configuration) };
  if (!p.item || p.item.length > 60) return "Write what the customer pays for, up to 60 letters.";
  if (!GATEWAYS.some((g) => g.id === p.gateway)) return "Choose the company that takes the payment.";
  if (!p.configuration || p.configuration.length > 60) return "Write the name of the payment configuration from WhatsApp Manager.";
  const seller = { name: t(raw?.seller?.name), address: t(raw?.seller?.address), city: t(raw?.seller?.city), postal: t(raw?.seller?.postal) };
  if (!seller.name || !seller.address || !seller.city || !/^\d{6}$/.test(seller.postal)) return "Fill in the seller's name, address, city and 6-digit PIN code. Meta needs them.";
  if (raw?.amountBox) {
    const box = Number(raw.amountBox);
    return Number.isInteger(box) && new RegExp(`\\{\\{\\s*${box}\\s*\\}\\}`).test(body) ? { ...p, seller, amountBox: box } : "Choose the box of the message that has the amount.";
  }
  const amount = paise(raw?.amount);
  return amount ? { ...p, seller, amount: amount / 100 } : "Enter an amount from ₹1 to ₹5,00,000.";
}

/** The payment button of one message. Throws when the amount of this person is not clear: never ask for a wrong amount. */
export function paymentButton(p: Payment, variables: string[], boxes: number, reference: string) {
  let value = p.amount ? paise(p.amount) : null;
  if (p.amountBox) {
    // Empty boxes are taken out before sending, so with one missing the amount could be read from the wrong box
    if (variables.length !== boxes) throw new Error("Not sent: a box of the message is empty, so the amount is not clear.");
    value = paise(variables[p.amountBox - 1]);
  }
  if (!value) throw new Error(`Not sent: "${p.amountBox ? variables[p.amountBox - 1] : p.amount}" is not an amount from ₹1 to ₹5,00,000.`);
  const money = (v: number) => ({ value: v, offset: 100 });
  return {
    type: "button", sub_type: "order_details", index: 0,
    parameters: [{ type: "action", action: { order_details: {
      reference_id: reference, type: "digital-goods", currency: "INR", total_amount: money(value),
      payment_settings: [{ type: "payment_gateway", payment_gateway: { type: p.gateway, configuration_name: p.configuration } }],
      order: {
        status: "pending", subtotal: money(value), tax: money(0),
        items: [{
          retailer_id: "item_1", name: p.item, amount: money(value), quantity: 1, country_of_origin: "India", importer_name: p.seller.name,
          importer_address: { address_line1: p.seller.address, city: p.seller.city, country_code: "IN", postal_code: p.seller.postal },
        }],
      },
    } } }],
  };
}

export const ORDER_STATES = [{ id: "processing", label: "Being prepared" }, { id: "shipped", label: "Shipped" }, { id: "completed", label: "Completed" }, { id: "canceled", label: "Cancelled" }];

/* ---------- login codes ---------- */
export const CODE_WAYS = [
  { id: "ZERO_TAP", label: "Zero-tap auto-fill", what: "The code goes to your Android app without a tap. When that is not possible, the customer gets auto-fill or the copy button." },
  { id: "ONE_TAP", label: "One-tap auto-fill", what: "The code goes to your app when the customer taps the button. When that is not possible, they get the copy button." },
  { id: "COPY_CODE", label: "Copy code", what: "Quick to set up. Customers copy the code and paste it into your app." },
];
export const CODE_LIFE = [60, 120, 300, 600];

/** What Meta needs for a login code template, or what is wrong. Meta writes the text itself; only these parts can be chosen. */
export function codeComponents(raw: any[]): any[] | string {
  const part = (type: string) => raw.find((c) => String(c?.type).toUpperCase() === type);
  const out: any[] = [{ type: "BODY", add_security_recommendation: part("BODY")?.add_security_recommendation !== false }];
  const minutes = part("FOOTER")?.code_expiration_minutes;
  if (minutes !== undefined && minutes !== null && minutes !== "") {
    const n = Number(minutes);
    if (!Number.isInteger(n) || n < 1 || n > 90) return "The code can expire after 1 to 90 minutes.";
    out.push({ type: "FOOTER", code_expiration_minutes: n });
  }
  const b = part("BUTTONS")?.buttons?.[0] || {};
  const way = CODE_WAYS.some((w) => w.id === b.otp_type) ? b.otp_type : "COPY_CODE", text = t(b.text), fill = t(b.autofill_text);
  if (text.length > 25 || fill.length > 25) return "The text of a button can have up to 25 letters.";
  // Without a text Meta writes the button in the language of the template
  const button: any = { type: "OTP", otp_type: way, ...(text ? { text } : {}) };
  if (way !== "COPY_CODE") {
    const apps = (Array.isArray(b.supported_apps) ? b.supported_apps : []).map((a: any) => ({ package_name: t(a?.package_name), signature_hash: t(a?.signature_hash) }));
    if (!apps.length || apps.length > 5) return "Add your Android app, up to 5 apps.";
    for (const a of apps) {
      if (a.package_name.length > 224 || !/^[a-zA-Z]\w*(\.[a-zA-Z]\w*)+$/.test(a.package_name)) return "The package name of the app looks like com.example.app.";
      if (!/^[a-zA-Z0-9+/=]{11}$/.test(a.signature_hash)) return "The signature hash of the app has exactly 11 letters and numbers.";
    }
    if (fill) button.autofill_text = fill;
    button.supported_apps = apps;
    if (way === "ZERO_TAP") {
      if (b.zero_tap_terms_accepted !== true) return "Accept Meta's zero-tap terms first.";
      button.zero_tap_terms_accepted = true;
    }
  }
  return [...out, { type: "BUTTONS", buttons: [button] }];
}

/** WhatsApp wants the code a second time, for the button */
export const codeButton = (code: string) => ({ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: String(code) }] });

/** The questions of a form as one text. A template keeps the form it was made with, so a changed form no longer fits its answers. */
export const formShape = (form: any) => JSON.stringify((form?.fields || []).slice(0, 20).map((f: any) => [f.label, f.type, !!f.required, [...(f.options || [])]]));
