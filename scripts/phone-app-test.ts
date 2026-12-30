/* eslint-disable @typescript-eslint/no-explicit-any */
/** npx tsx scripts/phone-app-test.ts : Coexistence (lib/phone-app.ts) with Meta's sample webhooks. No database, no internet. */
import assert from "node:assert/strict";
import AccountAlert from "../models/AccountAlert";
import ChatSetting from "../models/ChatSetting";
import Contact from "../models/Contact";
import Message from "../models/Message";
import User from "../models/User";
import { Cache, Job } from "../lib/queue";
import { changeMessage, phoneAppAccount, savePhoneApp, syncPhoneApp, takePhoneApp } from "../lib/phone-app";

const A = "64b000000000000000000001", N = "64b0000000000000000000aa", metadata = { display_phone_number: "15550783881", phone_number_id: "106540352242922" };
const num: any = { _id: N, name: "Shop", whatsappPhoneNumberId: "106540352242922", whatsappAccessToken: "token", wabaId: "102290129340398", displayPhoneNumber: "+1 555-078-3881", onPhoneApp: true, subscriptionStatus: "SUBSCRIBED", setupStartedAt: new Date(), addedAt: new Date() };
const chain = (v: any): any => new Proxy(() => {}, { get: (_, k) => (k === "then" ? (ok: any) => ok(v) : () => chain(v)) });
const wrote: any[] = [], contacts: any[] = [], alerts: any[] = [], state: any[] = [], changed: any[] = [], saved: any[] = [], calls: string[] = [], jobs: any[] = [];
const S = (m: any, o: Record<string, any>) => Object.assign(m, o);
S(User, { find: () => chain([{ _id: A, name: "Me", isTenant: true, whatsappNumbers: [num] }]), findById: () => chain({ _id: A, name: "Me", isTenant: true }), findOne: () => chain(null), findOneAndUpdate: () => chain({ _id: A, whatsappNumbers: [num] }), updateOne: (_: any, u: any) => { saved.push(u.$set); return chain({}); }, updateMany: (_: any, u: any) => { saved.push(u.$set); return chain({}); } });
S(AccountAlert, { create: async (a: any) => { alerts.push(a); return { _id: 1 }; }, updateOne: () => chain({}) });
S(ChatSetting, { updateOne: (f: any, u: any) => { state.push([f, u.$set]); return chain({}); } });
S(Message, { updateMany: (f: any, u: any) => { changed.push([f, u.$set]); return chain({}); } });
S(Job, { create: async (j: any) => jobs.push(j), updateOne: async (_: any, u: any) => jobs.push(u) });
S(Cache, { findOne: () => chain(null), updateOne: () => chain({}) });
// The step after Mongoose: this is what the database would really get
(Message.collection as any).bulkWrite = async (ops: any[]) => { wrote.push(...ops); return {}; };
(Contact.collection as any).bulkWrite = async (ops: any[]) => { contacts.push(...ops); return {}; };
let fields = ["messages", "history", "smb_app_state_sync", "smb_message_echoes"];
globalThis.fetch = (async (url: any, o: any = {}) => {
  if (String(url).includes("/subscriptions")) return Response.json({ data: [{ object: "whatsapp_business_account", fields: fields.map((name) => ({ name })) }] });
  if (String(url).includes("smb_app_data")) { calls.push(JSON.parse(o.body).sync_type); return Response.json({ request_id: "r" }); }
  return Response.json({ error: { message: "not in this test" } }, { status: 400 });
}) as any;
const reset = () => [wrote, contacts, alerts, state, changed, saved, calls, jobs].forEach((l) => (l.length = 0));
const put = (i = 0) => ({ ...wrote[i].updateOne.update.$set, ...wrote[i].updateOne.update.$setOnInsert });

async function main() {
  // Looks connected already, so the real database is never opened
  (globalThis as any).mongooseCache.conn = {};
  // A message typed on the phone
  assert.equal(await takePhoneApp({ field: "smb_message_echoes", value: { messaging_product: "whatsapp", metadata, message_echoes: [{ from: "15550783881", to: "16505551234", id: "wamid.E", timestamp: "1739321024", type: "text", text: { body: "Here's the info you requested!" } }] } }, "1"), true);
  assert.equal(wrote.length, 1);
  assert.deepEqual([put().direction, put().phone, put().source, put().text, put().status], ["out", "16505551234", "phone-app", "Here's the info you requested!", "sent"]);
  assert.equal(+put().createdAt, 1739321024000);
  assert.equal(state[0][0].phone, "16505551234");
  assert.ok(state[0][1].phoneReplyAt instanceof Date && state[0][1].unread === 0);

  // Old chats: both directions, the real time, states, and nothing unread
  reset();
  await savePhoneApp("history", { metadata, history: [{ metadata: { phase: 0, chunk_order: 1, progress: 100 }, threads: [{ id: "16505551234", messages: [
    { from: "15550783881", id: "wamid.1", timestamp: "1739230955", type: "text", text: { body: "Hi" }, history_context: { status: "READ" } },
    { from: "16505551234", id: "wamid.2", timestamp: "1739230970", type: "media_placeholder", history_context: { status: "read" } },
    { from: "16505551234", id: "wamid.3", timestamp: "1739230971", type: "reaction", reaction: { emoji: "x" } }] }] }] });
  assert.deepEqual([0, 1].map((i) => [put(i).direction, put(i).phone, put(i).messageType]), [["out", "16505551234", "text"], ["in", "16505551234", "text"]]);
  assert.equal(put(0).status, "read");
  assert.equal(+put(0).createdAt, 1739230955000);
  assert.deepEqual([wrote.length, state.length, alerts[0].title], [2, 0, "The chats of +15550783881 are here"]);

  // The photo comes later and fills the same message
  reset();
  await savePhoneApp("history", { metadata, messages: [{ from: "16505551234", id: "wamid.2", timestamp: "1739230970", type: "image", image: { id: "24230790383178626", caption: "Look" } }] });
  assert.equal(wrote[0].updateOne.filter.whatsappMessageId, "wamid.2");
  assert.deepEqual(wrote[0].updateOne.update.$set, { text: "Look", messageType: "image", mediaUrl: "24230790383178626" });

  // The customer did not want to share old chats
  reset();
  await savePhoneApp("history", { metadata, history: [{ errors: [{ code: 2593109 }] }] });
  assert.match(alerts[0].title, /not shared/);
  assert.equal(wrote.length, 0);

  // Contacts: added, never removed
  reset();
  await savePhoneApp("smb_app_state_sync", { metadata, state_sync: [{ type: "contact", contact: { full_name: "Pablo Morales", first_name: "Pablo", phone_number: "16505551234" }, action: "add" }, { type: "contact", contact: { phone_number: "16505550000" }, action: "remove" }] });
  assert.equal(contacts.length, 2);
  assert.equal(contacts[0].updateOne.update.$setOnInsert.name, "Pablo Morales");

  // Changed and deleted
  reset();
  await changeMessage({ type: "edit", edit: { original_message_id: "w", message: { type: "text", text: { body: "New" } } } }, "1");
  await changeMessage({ type: "revoke", revoke: { original_message_id: "w" } }, "1");
  assert.deepEqual([changed[0][1].text, changed[1][1].mediaUrl], ["New (edited)", null]);

  // Asked for once each; not at all while the fields are off or after a day
  reset();
  num.syncNextAt = new Date(0);
  assert.equal(await syncPhoneApp(A, N), true);
  assert.deepEqual(calls, ["smb_app_state_sync", "history"]);
  reset(); num.syncContactsAt = new Date();
  await syncPhoneApp(A, N);
  assert.deepEqual(calls, ["history"]);
  reset(); fields = ["messages"];
  assert.equal(await syncPhoneApp(A, N), false);
  assert.deepEqual([calls.length, alerts[0].title], [0, "Turn on webhook fields in your Meta app"]);
  reset(); num.setupStartedAt = new Date(Date.now() - 25 * 3600_000);
  assert.equal(await syncPhoneApp(A, N), false);
  assert.deepEqual([calls.length, alerts.length], [0, 1]);

  // Disconnected on the phone
  reset();
  await phoneAppAccount("PARTNER_REMOVED", "102290129340398", "PRIMARY_INACTIVITY");
  assert.match(alerts[0].text, /14 days/);
  assert.equal(saved[0]["whatsappNumbers.$[n].phoneStatus"], "DISCONNECTED");
  assert.equal(await takePhoneApp({ field: "messages", value: {} }, "1"), false);
  console.log("phone app: all right");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
