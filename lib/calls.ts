/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * WhatsApp calls in the browser. The sound goes straight between WhatsApp and the browser (WebRTC); the server only
 * passes on the connection data. Needs the "calls" webhook field in the Meta app and calling switched on for the number.
 */
import WaCall from "@/models/WaCall";
import { addAlert } from "@/lib/alerts";
import { graphFetch } from "@/lib/commerce";
import { numberOwners } from "@/lib/number-owners";
import { pushChat } from "@/lib/push";

type Num = { phoneNumberId: string; token: string };
type Person = { id: string; name: string };
const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const post = (n: Num, body: Record<string, unknown>) => graphFetch(`${n.phoneNumberId}/calls`, n.token, { method: "POST", body: { messaging_product: "whatsapp", ...body } });
const time = (v: unknown) => (Number(v) > 0 ? new Date(Number(v) * 1000) : null);

/** Everything Meta tells about calls (webhook field "calls"). Safe to get twice. */
export async function handleCallWebhook(value: any): Promise<void> {
  const phoneNumberId = String(value?.metadata?.phone_number_id || "");
  if (!phoneNumberId) return;
  for (const c of value.calls || []) {
    const callId = String(c.id || "");
    if (!callId) continue;
    const mine = c.direction === "BUSINESS_INITIATED" || c.session?.sdp_type === "answer";
    if (c.event === "connect" && mine) await WaCall.updateOne({ callId }, { $set: { answer: String(c.session?.sdp || c.connection?.webrtc?.sdp || "") }, $setOnInsert: { phoneNumberId, phone: digits(c.to), direction: "out", status: "ringing" } }, { upsert: true });
    else if (c.event === "connect") {
      if (!(await numberOwners(phoneNumberId)).length) continue;
      await WaCall.updateOne({ callId }, { $setOnInsert: { phoneNumberId, phone: digits(c.from), name: String(value.contacts?.[0]?.profile?.name || ""), direction: "in", status: "ringing", offer: String(c.session?.sdp || "") } }, { upsert: true });
      const name = String(value.contacts?.[0]?.profile?.name || "") || `+${digits(c.from)}`;
      await pushChat(await numberOwners(phoneNumberId), digits(c.from), { title: `${name} is calling`, body: "WhatsApp call. Open AllChat to answer.", tag: `call:${callId}` }).catch((e: any) => console.error("[calls] push:", e?.message));
    } else if (c.event === "terminate") {
      const old: any = await WaCall.findOne({ callId }).lean();
      if (!old || ["ended", "missed", "rejected"].includes(old.status)) continue;
      const talked = old.status === "answered";
      await WaCall.updateOne({ callId }, { $set: { status: talked ? "ended" : "missed", endedAt: time(c.end_time) || new Date(), seconds: talked ? Math.max(0, Number(c.duration) || 0) : 0, offer: "", answer: "" } });
      if (!talked && old.direction === "in")
        await addAlert((await numberOwners(phoneNumberId)).map((o) => o.userId), { key: `call:${callId}`, kind: "message", title: "Missed WhatsApp call", text: `${old.name || `+${old.phone}`} called you.`, link: `/chat?phone=${old.phone}&number=${phoneNumberId}` }, { whatsapp: false }).catch((e: any) => console.error("[calls] alert:", e?.message));
    }
  }
  for (const s of value.statuses || []) {
    if (s.type !== "call") continue;
    if (s.status === "ACCEPTED") await WaCall.updateOne({ callId: String(s.id), status: { $in: ["ringing", "connecting"] } }, { $set: { status: "answered", answeredAt: time(s.timestamp) || new Date() } });
    if (s.status === "REJECTED") await WaCall.updateOne({ callId: String(s.id), status: { $in: ["ringing", "connecting"] } }, { $set: { status: "rejected", endedAt: new Date(), offer: "", answer: "" } });
  }
}

/** Someone clicked Answer. Only one person can take a call. */
export async function takeCall(callId: string, n: Num, sdp: string, by: Person) {
  const got = await WaCall.updateOne({ callId, phoneNumberId: n.phoneNumberId, direction: "in", status: "ringing" }, { $set: { status: "connecting", byId: by.id, byName: by.name, answer: sdp } });
  if (!got.modifiedCount) throw new Error("Someone else took this call, or it is over.");
  try {
    await post(n, { call_id: callId, action: "pre_accept", session: { sdp_type: "answer", sdp } });
  } catch (e) {
    await WaCall.updateOne({ callId, status: "connecting" }, { $set: { status: "ringing", byId: "", byName: "", answer: "" } });
    throw e;
  }
}

/** The connection stands: now the customer's side is opened. Must be the same connection data as in takeCall. */
export async function openCall(callId: string, n: Num, by: Person) {
  const c: any = await WaCall.findOne({ callId, phoneNumberId: n.phoneNumberId, byId: by.id, status: "connecting" }).lean();
  if (!c) throw new Error("This call is over.");
  await post(n, { call_id: callId, action: "accept", session: { sdp_type: "answer", sdp: c.answer } });
  await WaCall.updateOne({ callId, status: "connecting" }, { $set: { status: "answered", answeredAt: new Date() } });
}

export async function rejectCall(callId: string, n: Num, by: Person) {
  const got = await WaCall.updateOne({ callId, phoneNumberId: n.phoneNumberId, direction: "in", status: "ringing" }, { $set: { status: "rejected", byId: by.id, byName: by.name, endedAt: new Date(), offer: "" } });
  if (got.modifiedCount) await post(n, { call_id: callId, action: "reject" });
}

export async function endCall(callId: string, n: Num, by: Person) {
  const c: any = await WaCall.findOne({ callId, phoneNumberId: n.phoneNumberId, byId: by.id }).lean();
  if (!c || ["ended", "missed", "rejected"].includes(c.status)) return;
  await post(n, { call_id: callId, action: "terminate" }).catch((e: any) => console.log("[calls] end:", e?.message));
  const talked = c.status === "answered";
  await WaCall.updateOne({ callId, status: c.status }, { $set: { status: talked ? "ended" : "missed", endedAt: new Date(), seconds: talked ? Math.round((Date.now() - +new Date(c.answeredAt)) / 1000) : 0, offer: "", answer: "" } });
}

/** May we call this person? The customer decides that in WhatsApp. */
export async function callPermission(n: Num, phone: string): Promise<{ call: boolean; ask: boolean }> {
  const d = await graphFetch(`${n.phoneNumberId}/call_permissions`, n.token, { query: { user_wa_id: phone } });
  const can = (name: string) => !!(d?.actions || []).find((a: any) => a.action_name === name)?.can_perform_action;
  return { call: can("start_call"), ask: can("send_call_permission_request") };
}

export async function startCall(n: Num, phone: string, name: string, sdp: string, by: Person): Promise<string> {
  const d = await post(n, { to: phone, action: "connect", session: { sdp_type: "offer", sdp } });
  const callId = String(d?.calls?.[0]?.id || "");
  if (!callId) throw new Error("WhatsApp did not start the call. Please try again.");
  // The answer can be here before we are: then only the missing fields are added
  await WaCall.updateOne({ callId }, { $set: { phoneNumberId: n.phoneNumberId, phone, name, direction: "out", byId: by.id, byName: by.name }, $setOnInsert: { status: "ringing" } }, { upsert: true });
  return callId;
}

/** Calling on or off for one number. People who call us may be called back for 7 days. */
export const switchCalling = (n: Num, on: boolean) =>
  graphFetch(`${n.phoneNumberId}/settings`, n.token, { method: "POST", body: { calling: { status: on ? "ENABLED" : "DISABLED", ...(on ? { call_icon_visibility: "DEFAULT", callback_permission_status: "ENABLED" } : {}) } } });
