/* eslint-disable @typescript-eslint/no-explicit-any */
// Send one event's template to a phone number with sample order details, to check it looks right.
import StoreConnection from "@/models/StoreConnection";
import { storeRoute } from "@/lib/stores/route";
import { StoreError } from "@/lib/stores/shopify";
import { sendStoreTemplate, COD_PREFIX, type StoreEvent } from "@/lib/stores/service";
import { normalizePhone } from "@/lib/integrations/server";
import { isAppBlocked } from "@/lib/integration-access";

export const POST = storeRoute(
  async (actor, req: Request, ctx: { params: Promise<{ id: string }> }) => {
    const { id } = await ctx.params;
    const b = await req.json().catch(() => ({}));
    const conn: any = await StoreConnection.findOne({ _id: id, userId: actor.ownerId }).lean();
    if (!conn) throw new StoreError("Store not found", 404);
    if (await isAppBlocked(actor.ownerId, conn.platform)) throw new StoreError("This app isn't available on your plan. Contact your admin to turn it on.", 403);
    const event = String(b.event) as StoreEvent;
    if (!conn.events?.[event]?.templateName) throw new StoreError("Choose a template for this message and save first.", 400);
    const to = normalizePhone(b.phone, conn.defaultCountryCode);
    if (!to) throw new StoreError("Enter a valid WhatsApp number.", 400);
    const sample = {
      customerName: "Test Customer",
      orderNumber: conn.platform === "shopify" ? "#1001" : "#1001",
      total: 1499,
      currency: conn.currency || "INR",
      items: "1 × Sample product",
      paymentMethod: event === "cod_verification" ? "Cash on Delivery" : "Online",
      tracking: { number: "TRACK123456", url: `${conn.storeUrl}/`, company: "Sample Courier" },
      statusUrl: `${conn.storeUrl}/`,
      url: `${conn.storeUrl}/`,
    };
    const buttons =
      event === "cod_verification"
        ? [
            { index: 0, type: "quick_reply" as const, payload: `${COD_PREFIX}test:none` },
            { index: 1, type: "quick_reply" as const, payload: `${COD_PREFIX}test:none` },
          ]
        : [];
    // Send even if the event is switched off, so it can be tried before turning it on.
    const r = await sendStoreTemplate({ ...conn, events: { ...conn.events, [event]: { ...conn.events[event], enabled: true } } }, event, to, sample, buttons);
    return Response.json({ success: true, template: r?.template, charged: r?.price || 0 });
  },
  { ownerOnly: true }
);
