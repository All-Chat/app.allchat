/* eslint-disable @typescript-eslint/no-explicit-any */
/** REST API addresses that ask Meta themselves, because no page of the dashboard does it. */
import { NextResponse } from "next/server";
import { COMMERCE_GRAPH_VERSION, graphFetch, resolveWhatsAppCredentials } from "@/lib/commerce";
import { siteOf } from "@/lib/api-guide-files";
import { backAddress, LINK_DAYS, makeConnectToken } from "@/lib/connect-link";
import { markRead } from "@/lib/read-ticks";
import type { Endpoint } from "@/lib/rest-api";
import { apiError } from "./api-auth";

/** The number to work with: one of the account's own, or null. */
export function ownNumber(user: any, wanted?: string | null) {
  const own = [user?.whatsappPhoneNumberId, ...(user?.whatsappNumbers || []).map((n: any) => n.whatsappPhoneNumberId)].filter(Boolean).map(String);
  if (wanted && !own.includes(String(wanted))) return null;
  const c = resolveWhatsAppCredentials(user, wanted || own[0]);
  return own.length && c.token ? c : null;
}
const NOT_YOURS = "This WhatsApp number is not in your account. See GET /api/v1/numbers.";
const ok = (d: object) => NextResponse.json({ success: true, ...d });
const seconds = (day: string | null, last = false) => (day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? Math.floor(new Date(`${day}T${last ? "23:59:59" : "00:00:00"}Z`).getTime() / 1000) : NaN);
/** Meta uses the biggest size of a file by kind; more than this it never takes */
const MOST_BYTES = 100 * 1024 * 1024;

export async function direct(req: Request, item: Endpoint, params: Record<string, string>, user: any): Promise<Response> {
  const q = new URL(req.url).searchParams, does = `${item.m} ${item.path}`;
  const form = item.file ? await req.formData().catch(() => null) : null;
  const b: any = item.file || item.m === "GET" || item.m === "DELETE" ? {} : await req.json().catch(() => ({}));
  if (does === "POST /connect-link") {
    const back = b.back ? backAddress(b.back) : "";
    if (b.back && !back) return apiError(422, "back must be an address that starts with https://");
    const link = `${await siteOf(String(user._id), new URL(req.url).origin)}/connect-whatsapp#${await makeConnectToken(String(user._id), back)}`;
    return ok({ url: link, worksUntil: new Date(Date.now() + LINK_DAYS * 86400_000).toISOString() });
  }
  const c = ownNumber(user, does.startsWith("GET /numbers/") ? params.id : q.get("phoneNumberId") || b?.phoneNumberId || (form?.get("phoneNumberId") as string));
  if (!c) return apiError(403, NOT_YOURS);
  const at = c.phoneNumberId;
  switch (does) {
    case "GET /numbers/:id/health":
      return ok({ number: await graphFetch(at, c.token, { query: { fields: "id,display_phone_number,verified_name,quality_rating,code_verification_status,messaging_limit_tier,throughput,platform_type" } }) });
    case "GET /qr-codes":
      return ok({ codes: (await graphFetch(`${at}/message_qrdls`, c.token, { query: { fields: "code,prefilled_message,deep_link_url,qr_image_url.format(PNG)" } })).data || [] });
    case "POST /qr-codes": case "PATCH /qr-codes/:id": {
      const message = String(b.message || "").trim();
      if (!message || message.length > 140) return apiError(422, "message is needed, up to 140 letters");
      return ok({ code: await graphFetch(`${at}/message_qrdls`, c.token, { method: "POST", body: { prefilled_message: message, ...(params.id ? { code: params.id } : { generate_qr_image: "PNG" }) } }) });
    }
    case "DELETE /qr-codes/:id":
      await graphFetch(`${at}/message_qrdls/${params.id}`, c.token, { method: "DELETE" });
      return ok({});
    case "GET /blocked":
      return ok({ blocked: (await graphFetch(`${at}/block_users`, c.token)).data || [] });
    case "GET /analytics/messages": case "GET /analytics/templates": {
      const start = seconds(q.get("start")), end = seconds(q.get("end"), true);
      if (!(start < end)) return apiError(422, "start and end must be days like 2026-12-01");
      if (item.path.endsWith("messages")) return ok({ analytics: (await graphFetch(c.wabaId, c.token, { query: { fields: `analytics.start(${start}).end(${end}).granularity(DAY)` } })).analytics || {} });
      const ids = (q.get("ids") || "").split(",").map((x) => x.trim()).filter((x) => /^\d+$/.test(x)).slice(0, 10);
      if (!ids.length) return apiError(422, "ids is needed: up to 10 template ids with commas");
      return ok({ analytics: (await graphFetch(`${c.wabaId}/template_analytics`, c.token, { query: { start: String(start), end: String(end), granularity: "DAILY", metric_types: "SENT,DELIVERED,READ,CLICKED", template_ids: `[${ids.join(",")}]` } })).data || [] });
    }
    case "POST /messages/read": case "POST /messages/typing": {
      const phone = String(b.phone || b.to || "").replace(/\D/g, "");
      if (phone.length < 8) return apiError(422, "phone is missing (with the country code)");
      await markRead(c, phone, item.path.endsWith("typing"));
      return ok({});
    }
    case "POST /media": {
      const file = form?.get("file");
      if (!(file instanceof File) || !file.size) return apiError(400, 'Send the file as multipart/form-data in the field "file"');
      if (file.size > MOST_BYTES) return apiError(413, "The file can have 100 MB at most");
      const up = new FormData();
      up.append("messaging_product", "whatsapp");
      up.append("type", file.type);
      up.append("file", file, file.name);
      const res = await fetch(`https://graph.facebook.com/${COMMERCE_GRAPH_VERSION}/${at}/media`, { method: "POST", headers: { Authorization: `Bearer ${c.token}` }, body: up });
      const d: any = await res.json().catch(() => ({}));
      return d.id ? ok({ id: d.id }) : apiError(502, d.error?.message || "WhatsApp did not take the file");
    }
  }
  return apiError(404, "This address does not exist.");
}
