/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * One API key for everything (lib/rest-api.ts). The key's owner is signed in for one minute, only between this server
 * and itself, and the dashboard's own address does the work: the same checks, limits and wallet as on the screen.
 */
import { NextResponse } from "next/server";
import { allNavLinks } from "@/components/navConfig";
import { consentToken } from "@/lib/consent-text";
import { addedTo, findEndpoint, methodsOf, targetOf, type Endpoint } from "@/lib/rest-api";
import { effectiveSidebar } from "@/lib/sidebar-access";
import Campaign from "@/models/Campaign";
import User from "@/models/User";
import { apiError, apiUserId, logged } from "./api-auth";
import { customers } from "./api-customers";
import { asUser } from "./as-user";
import { direct } from "./api-direct";

/** Is the page of this feature locked for the account? Then its addresses are too. */
export async function pageLocked(user: any, page?: string) {
  if (!page) return false;
  const parent = user.parentTenantId ? await User.findOne({ tenantId: user.parentTenantId, isTenant: true }).select("hiddenSidebarLinks removedSidebarLinks").lean() : null;
  const s = effectiveSidebar(user, parent), off = [...s.hiddenSidebarLinks, ...s.removedSidebarLinks];
  return off.includes(page) || off.includes(`category:${allNavLinks.find((l) => l.href === page)?.category}`);
}

const isConsent = (v: unknown) => v === true || v === "true";

/** What is sent on: JSON with the added words, or a form where the dashboard wants one */
async function bodyFor(req: Request, item: Endpoint, added: Record<string, string>, user: any): Promise<FormData | string | undefined | Response> {
  if (req.method === "GET" || req.method === "DELETE") return undefined;
  const type = req.headers.get("content-type") || "";
  const more: Record<string, string> = { ...added };
  const usual = (b: { has: (k: string) => boolean; get: (k: string) => unknown }) => {
    if (item.consent && isConsent(b.get("legalConsent"))) more.legalConsent = consentToken(item.consent);
    if (!item.from) return;
    if (!b.has(item.from)) more[item.from] = String(b.get("phoneNumberId") || user.whatsappPhoneNumberId || user.whatsappNumbers?.[0]?.whatsappPhoneNumberId || "");
    if (!b.has("phone") && !more.phone && b.has("to")) more.phone = String(b.get("to"));
  };
  if (type.includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    if (!form) return apiError(400, "The form could not be read");
    usual(form);
    for (const [k, v] of Object.entries(more)) form.set(k, v);
    return form;
  }
  if (item.file) return apiError(400, `Send the file as multipart/form-data in the field "${item.file}"`);
  const text = await req.text();
  let b: any = {};
  try { b = text.trim() ? JSON.parse(text) : {}; } catch { return apiError(400, "The body is not correct JSON"); }
  if (!b || typeof b !== "object" || Array.isArray(b)) return apiError(400, "Send a JSON object");
  usual({ has: (k) => b[k] !== undefined, get: (k) => b[k] });
  Object.assign(b, more);
  if (!item.form) return JSON.stringify(b);
  const form = new FormData();
  for (const [k, v] of Object.entries(b)) if (v !== null && v !== undefined) form.set(k, typeof v === "object" ? JSON.stringify(v) : String(v));
  return form;
}

async function run(req: Request): Promise<Response> {
  const url = new URL(req.url), path = url.pathname.replace(/^\/api\/v1/, "").replace(/\/$/, "");
  const userId = await apiUserId(req);
  if (typeof userId !== "string") return userId;
  const found = findEndpoint(req.method, path);
  if (!found) {
    const others = methodsOf(path);
    return others.length ? apiError(405, `Use ${others.join(" or ")} for this address`) : apiError(404, "This address does not exist. See Integrations → AllChat REST API for the full list.");
  }
  const { group, item, params } = found;
  if (group.forCustomers) return customers(req, item, params, userId);
  const user: any = await User.findById(userId).lean();
  if (await pageLocked(user, group.page)) return apiError(403, `${group.title} is not part of your plan. Please contact your admin.`);
  if (item.own && !(/^[a-f\d]{24}$/i.test(params.id) && (await Campaign.exists({ _id: params.id, userId })))) return apiError(404, "Campaign not found");
  if (!item.to) return direct(req, item, params, user);

  const body = await bodyFor(req, item, addedTo(item, params), user);
  if (body instanceof Response) return body;
  const res = await asUser(user, targetOf(item, params, url.searchParams), req, item.via || req.method, body);
  const type = res.headers.get("content-type") || "application/json";
  if (type.includes("json") && !res.ok) {
    // One shape for every mistake
    const d: any = await res.json().catch(() => ({}));
    const error = [d.error, d.message].find((x) => typeof x === "string" && x) || d.error?.message || `This did not work (${res.status})`;
    return NextResponse.json({ ...d, success: false, error }, { status: res.status });
  }
  if (res.status >= 300 && !type.includes("json")) return apiError(res.status < 400 ? 502 : res.status, "This did not work. Please try again.");
  const headers = new Headers({ "content-type": type, "cache-control": "no-store" });
  const name = res.headers.get("content-disposition");
  if (name) headers.set("content-disposition", name);
  return new Response(res.body, { status: res.status, headers });
}

export const gateway = logged(async (req: Request): Promise<Response> => {
  try { return await run(req); } catch (e: any) {
    console.error("[rest api]", e?.meta || e);
    return apiError(502, e?.message || "This did not work. Please try again.");
  }
});
