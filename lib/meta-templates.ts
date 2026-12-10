/* eslint-disable @typescript-eslint/no-explicit-any */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";

export const META_GRAPH = "https://graph.facebook.com/v21.0";

/** Template statuses Meta accepts an edit for. */
export const EDITABLE_STATUSES = ["APPROVED", "REJECTED", "PAUSED"];

export interface MetaTemplateContext {
  userId: string;
  wabaId: string;
  token: string;
}

/**
 * The signed-in user's WhatsApp Business Account and token, resolved the same way
 * the template list does. Returns an error response body + status when unavailable.
 */
export async function getMetaTemplateContext(): Promise<
  { ok: true; ctx: MetaTemplateContext } | { ok: false; status: number; message: string }
> {
  await connectDB();
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return { ok: false, status: 401, message: "Unauthorized" };

  const user: any = await User.findById(userId);
  const wabaId = user?.wabaId || process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;
  const token = user?.whatsappAccessToken || process.env.META_ACCESS_TOKEN;
  if (!wabaId || !token) {
    return {
      ok: false,
      status: 400,
      message: "WhatsApp Business Account ID or Access Token not configured. Please update your Settings.",
    };
  }
  return { ok: true, ctx: { userId: String(userId), wabaId: String(wabaId), token: String(token) } };
}

/** Readable message from a Graph API error response. */
export function metaErrorMessage(data: any, fallback: string): string {
  return data?.error?.error_user_msg || data?.error?.message || fallback;
}

/**
 * Find a template by name inside this WhatsApp Business Account and check the id belongs to it.
 * This stops a user from editing or deleting another account's template by guessing its id.
 */
export async function findOwnTemplate(
  ctx: MetaTemplateContext,
  name: string,
  id: string,
): Promise<{ ok: true; template: any } | { ok: false; status: number; message: string }> {
  const params = new URLSearchParams({
    name,
    fields: "id,name,status,category,language,components",
    limit: "100",
  });
  const res = await fetch(`${META_GRAPH}/${ctx.wabaId}/message_templates?${params}`, {
    headers: { Authorization: `Bearer ${ctx.token}` },
    cache: "no-store",
  });
  const data = await res.json();
  if (!res.ok) {
    return { ok: false, status: 400, message: metaErrorMessage(data, "Could not look up the template on Meta.") };
  }
  const template = (data.data || []).find((t: any) => String(t.id) === String(id) && t.name === name);
  if (!template) {
    return { ok: false, status: 404, message: "Template not found in your WhatsApp Business Account." };
  }
  return { ok: true, template };
}
