/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Tells Meta which chats became a sale or a lead (Conversions API for business messaging).
 * Off until the account owner switches it on for a number, Page or Instagram account: it shares customer data with Meta.
 */
import { accountKey } from "@/lib/account-key";
import { CREDIT_DAYS, phoneKey } from "@/lib/ad-referrals";
import { resolveWhatsAppCredentials } from "@/lib/commerce";
import { graph, MetaError, withPermission } from "@/lib/meta-social";
import AdReferral from "@/models/AdReferral";
import SalesEvent, { type ISalesEvent } from "@/models/SalesEvent";
import SalesTracking, { type SalesChannel } from "@/models/SalesTracking";
import User from "@/models/User";

/** ownId = WhatsApp business account id, Page id or Instagram account id: where Meta keeps the sales. */
export type Source = { channel: SalesChannel; sourceId: string; ownId: string; token: string };

const SCOPES: Record<SalesChannel, string> = { whatsapp: "whatsapp_business_manage_events", messenger: "page_events", instagram: "instagram_manage_events" };

/** Switches tracking on. Meta makes the place for the sales, or gives the one it already has. */
export async function startTracking(team: string, s: Source) {
  if (!s.token || !s.ownId) throw new MetaError("This number is not fully connected, so sales can't be tracked.");
  const r = await withPermission(SCOPES[s.channel], () => graph(`/${s.ownId}/dataset`, { token: s.token, method: "POST", unsigned: s.channel === "whatsapp" }));
  const datasetId = String(r.id || r.dataset_id || "");
  if (!datasetId) throw new MetaError("Meta did not give a place for the sales. Please try again later.");
  await SalesTracking.updateOne({ team, channel: s.channel, sourceId: s.sourceId }, { $set: { enabled: true, datasetId } }, { upsert: true });
}

/** The last ad this WhatsApp customer tapped, in the days an ad is credited. Meta can only match sales that came from an ad. */
export async function adClick(phoneNumberId: string, phone: string, at = new Date()): Promise<string> {
  const key = phoneKey(phone);
  if (key.length < 8) return "";
  const r: any = await AdReferral.findOne({
    phoneNumberId,
    phone: new RegExp(`${key}$`),
    ctwaClid: { $ne: "" },
    clickedAt: { $gte: new Date(at.getTime() - CREDIT_DAYS * 86400_000), $lte: at },
  }).sort({ clickedAt: -1 }).select("ctwaClid").lean();
  return r?.ctwaClid || "";
}

async function send(ev: ISalesEvent, s: Source, datasetId: string) {
  const user_data =
    ev.channel === "whatsapp"
      ? { whatsapp_business_account_id: s.ownId, ctwa_clid: ev.person }
      : ev.channel === "messenger"
        ? { page_id: s.ownId, page_scoped_user_id: ev.person }
        : { instagram_business_account_id: s.ownId, ig_sid: ev.person };
  const data = [
    {
      event_name: ev.event,
      event_time: Math.floor(new Date(ev.at).getTime() / 1000),
      event_id: ev.key, // Meta counts the same id once
      action_source: "business_messaging",
      messaging_channel: ev.channel,
      user_data,
      ...(ev.value > 0 ? { custom_data: { currency: ev.currency, value: ev.value } } : {}),
    },
  ];
  try {
    await withPermission(SCOPES[ev.channel], () => graph(`/${datasetId}/events`, { token: s.token, method: "POST", unsigned: s.channel === "whatsapp", body: { data, partner_agent: "AllChat" } }));
    await SalesEvent.updateOne({ _id: ev._id }, { $set: { status: "sent", error: "" } });
    return "";
  } catch (e: any) {
    const error = String(e?.message || "Meta could not be reached.").slice(0, 500);
    await SalesEvent.updateOne({ _id: ev._id }, { $set: { status: "failed", error } });
    return error;
  }
}

export type NewSale = Pick<ISalesEvent, "key" | "event" | "person" | "name" | "value" | "currency" | "label" | "at">;

/** Saves a sale once and tells Meta. Returns Meta's error, or "" when all is well. */
export async function trackSale(team: string, s: Source, sale: NewSale): Promise<string> {
  const on = await SalesTracking.findOne({ team, channel: s.channel, sourceId: s.sourceId, enabled: true }).lean();
  if (!on) throw new MetaError("Sales tracking is off for this account. The owner can switch it on in Social Tools → Sales Tracking.");
  let ev: ISalesEvent;
  try {
    ev = await SalesEvent.create({ ...sale, team, channel: s.channel, sourceId: s.sourceId });
  } catch (e: any) {
    if (e?.code === 11000) return ""; // already told
    throw e;
  }
  return send(ev, s, on.datasetId);
}

/** Sends one that failed again. */
export async function retrySale(team: string, id: string, find: (channel: SalesChannel, sourceId: string) => Promise<Source>): Promise<string> {
  const ev = await SalesEvent.findOne({ _id: id, team, status: { $ne: "sent" } }).lean();
  if (!ev) throw new MetaError("That sale was not found.", 404);
  const on = await SalesTracking.findOne({ team, channel: ev.channel, sourceId: ev.sourceId, enabled: true }).lean();
  if (!on) throw new MetaError("Switch sales tracking on for this account first.");
  return send(ev, await find(ev.channel, ev.sourceId), on.datasetId);
}

/** A WhatsApp order was paid. Never throws: an order must not fail because of this. */
export async function trackOrder(order: any): Promise<void> {
  try {
    if (!(Number(order?.total) > 0)) return;
    const user: any = await User.findById(order.userId).select("whatsappNumbers whatsappPhoneNumberId whatsappAccessToken wabaId").lean();
    const { phoneNumberId, token, wabaId } = resolveWhatsAppCredentials(user, order.whatsappPhoneNumberId || undefined);
    const team = await accountKey(order.userId);
    if (!(await SalesTracking.exists({ team, channel: "whatsapp", sourceId: phoneNumberId, enabled: true }))) return;
    const person = await adClick(phoneNumberId, order.phone);
    if (!person) return; // not from an ad
    await trackSale(
      team,
      { channel: "whatsapp", sourceId: phoneNumberId, ownId: wabaId, token },
      { key: `order:${order._id}`, event: "Purchase", person, name: order.customerName || order.phone, value: Number(order.total), currency: order.currency || "INR", label: `Order #${order.orderNumber}`, at: new Date() },
    );
  } catch (e: any) {
    console.error("[sales tracking]", e?.message || e);
  }
}
