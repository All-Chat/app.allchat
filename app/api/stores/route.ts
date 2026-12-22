/* eslint-disable @typescript-eslint/no-explicit-any */
// Online Stores: connected Shopify / WooCommerce stores + the approved templates they can use (GET),
// connect a store (POST).
import StoreConnection from "@/models/StoreConnection";
import Template from "@/models/Template";
import { storeRoute } from "@/lib/stores/route";
import { connectStore } from "@/lib/stores/connect";
import { STORE_EVENTS, STORE_VARIABLES } from "@/lib/stores/service";
import { getPublicBaseUrl } from "@/lib/commerce";
import { blockedApps } from "@/lib/integration-access";

export const maxDuration = 60;

/** What the settings page needs to know about each template. */
function templateInfo(t: any) {
  const comps: any[] = Array.isArray(t.components) ? t.components : [];
  const body = comps.find((c) => String(c.type).toUpperCase() === "BODY")?.text || "";
  const header = comps.find((c) => String(c.type).toUpperCase() === "HEADER");
  const buttons: any[] = comps.find((c) => String(c.type).toUpperCase() === "BUTTONS")?.buttons || [];
  const vars = Array.from(new Set((body.match(/\{\{\s*(\d+)\s*\}\}/g) || []).map((m: string) => m.replace(/\D/g, "")))).length;
  return {
    name: t.name,
    language: t.language,
    category: t.category,
    body,
    variables: vars,
    // Media headers and header variables can't be filled automatically.
    usable: !header || (String(header.format || "TEXT").toUpperCase() === "TEXT" && !/\{\{/.test(header.text || "")),
    quickReplies: buttons.filter((b) => String(b.type).toUpperCase() === "QUICK_REPLY").length,
    urlButtonDynamic: buttons.some((b) => String(b.type).toUpperCase() === "URL" && /\{\{\s*1\s*\}\}/.test(b.url || "")),
  };
}

export const GET = storeRoute(async (actor) => {
  const [stores, templates] = await Promise.all([
    StoreConnection.find({ userId: actor.ownerId }).sort({ createdAt: 1 }).lean(),
    Template.find({ userId: actor.ownerId, status: { $regex: /^approved$/i } }).select("name language category components").sort({ name: 1 }).lean(),
  ]);
  const base = getPublicBaseUrl() || "";
  const blocked = await blockedApps(actor.ownerId);
  return Response.json({
    isOwner: actor.isOwner,
    blocked: ["shopify", "woocommerce"].filter((p) => blocked.has(p)),
    webhookReady: /^https:\/\//.test(base) && !/localhost|127\.0\.0\.1/.test(base),
    stores: stores.map((s: any) => ({ ...s, _id: String(s._id), credentialsEnc: undefined })),
    templates: templates.map(templateInfo),
    events: STORE_EVENTS,
    variables: STORE_VARIABLES,
  });
});

export const POST = storeRoute(
  async (actor, req: Request) => {
    const body = await req.json().catch(() => ({}));
    const r = await connectStore(actor.ownerId, body);
    return Response.json({ success: true, store: { ...(r.connection as any), _id: String((r.connection as any)._id), credentialsEnc: undefined }, warning: r.warning });
  },
  { ownerOnly: true }
);
