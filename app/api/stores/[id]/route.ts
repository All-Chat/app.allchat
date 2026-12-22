/* eslint-disable @typescript-eslint/no-explicit-any */
// One store: recent orders + carts (GET), settings (PATCH), reconnect (POST), disconnect (DELETE).
import StoreConnection from "@/models/StoreConnection";
import StoreOrder from "@/models/StoreOrder";
import StoreCart from "@/models/StoreCart";
import Template from "@/models/Template";
import { storeRoute } from "@/lib/stores/route";
import { connectStore, disconnectStore, StoreError } from "@/lib/stores/connect";
import { storeCreds, STORE_EVENTS, STORE_VARIABLES } from "@/lib/stores/service";

type Ctx = { params: Promise<{ id: string }> };
export const maxDuration = 60;

export const GET = storeRoute(async (actor, _req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const store = await StoreConnection.findOne({ _id: id, userId: actor.ownerId }).select("_id").lean();
  if (!store) throw new StoreError("Store not found", 404);
  const [orders, carts] = await Promise.all([
    StoreOrder.find({ connectionId: id }).sort({ placedAt: -1 }).limit(50).lean(),
    StoreCart.find({ connectionId: id }).sort({ createdAt: -1 }).limit(50).lean(),
  ]);
  return Response.json({ orders, carts });
});

const VAR_IDS = new Set(STORE_VARIABLES.map((v) => v.id));

export const PATCH = storeRoute(
  async (actor, req: Request, ctx: Ctx) => {
    const { id } = await ctx.params;
    const b = await req.json().catch(() => ({}));
    const conn: any = await StoreConnection.findOne({ _id: id, userId: actor.ownerId });
    if (!conn) throw new StoreError("Store not found", 404);

    if (typeof b.enabled === "boolean") conn.enabled = b.enabled;
    if (b.cartDelayMinutes !== undefined) conn.cartDelayMinutes = Math.min(1440, Math.max(15, Math.round(Number(b.cartDelayMinutes) || 60)));
    if (typeof b.defaultCountryCode === "string") conn.defaultCountryCode = b.defaultCountryCode.replace(/\D/g, "").slice(0, 4) || "91";
    if (typeof b.phoneNumberId === "string") conn.phoneNumberId = b.phoneNumberId.replace(/\D/g, "").slice(0, 30);

    if (b.events && typeof b.events === "object") {
      for (const ev of STORE_EVENTS) {
        const e = b.events[ev.id];
        if (!e) continue;
        const name = String(e.templateName || "").trim();
        if (e.enabled && !name) throw new StoreError(`Choose a template for “${ev.label}”.`, 400);
        if (name && !(await Template.exists({ userId: actor.ownerId, name, status: { $regex: /^approved$/i } })))
          throw new StoreError(`Template “${name}” isn't approved in this account.`, 400);
        conn.events[ev.id] = {
          enabled: !!e.enabled,
          templateName: name,
          templateLanguage: String(e.templateLanguage || "").slice(0, 20),
          variables: (Array.isArray(e.variables) ? e.variables : []).map(String).filter((v: string) => VAR_IDS.has(v)).slice(0, 20),
          urlButton: VAR_IDS.has(String(e.urlButton || "")) ? String(e.urlButton) : "",
        };
      }
      conn.markModified("events");
    }
    await conn.save();
    return Response.json({ success: true });
  },
  { ownerOnly: true }
);

export const POST = storeRoute(
  async (actor, req: Request, ctx: Ctx) => {
    const { id } = await ctx.params;
    const b = await req.json().catch(() => ({}));
    if (b.action !== "reconnect") throw new StoreError("Unknown action", 400);
    const conn: any = await StoreConnection.findOne({ _id: id, userId: actor.ownerId });
    if (!conn) throw new StoreError("Store not found", 404);
    const creds = storeCreds(conn);
    const r = await connectStore(actor.ownerId, { platform: conn.platform, storeUrl: conn.storeUrl, ...creds });
    return Response.json({ success: true, warning: r.warning });
  },
  { ownerOnly: true }
);

export const DELETE = storeRoute(
  async (actor, _req: Request, ctx: Ctx) => {
    const { id } = await ctx.params;
    await disconnectStore(actor.ownerId, id);
    return Response.json({ success: true });
  },
  { ownerOnly: true }
);
