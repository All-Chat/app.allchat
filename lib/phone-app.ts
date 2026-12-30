/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Coexistence: a number that stays in the WhatsApp Business app and also works in AllChat.
 *   - after connecting, Meta is asked for the contacts and the old chats (syncPhoneApp). Meta allows that once each, in
 *     the first 24 hours; later the customer has to disconnect in the phone app and connect again
 *   - Meta then sends them, and from now on every message typed on the phone (takePhoneApp, called by the webhooks)
 *   - the owner is told when the phone app was disconnected
 * Meta's guide: developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users
 */
import { createHash } from "crypto";
import { addAlert } from "@/lib/alerts";
import { keepSoon } from "@/lib/chat-file-store";
import { graphFetch } from "@/lib/commerce";
import { metaAppForUser } from "@/lib/meta-app";
import { numberOwners, type NumberOwner } from "@/lib/number-owners";
import { PLATFORM_ADMIN_NAMES } from "@/lib/platform-admin";
import { parseMessage } from "@/lib/wa-message";
import { handOver } from "@/lib/work/hand-over";
import ChatSetting from "@/models/ChatSetting";
import Contact from "@/models/Contact";
import Message from "@/models/Message";
import User from "@/models/User";

/** Has to be turned on in the Meta app: WhatsApp → Configuration → Webhook fields */
export const PHONE_APP_FIELDS = ["history", "smb_app_state_sync", "smb_message_echoes"];
const ACCOUNT_EVENTS = ["PARTNER_REMOVED", "ACCOUNT_OFFBOARDED", "ACCOUNT_RECONNECTED"];
export const FROM_PHONE = "phone-app";
/** After an answer from the phone the AI Agent stays quiet in that chat, because the phone has no "Pause AI" button */
export const AI_QUIET_MS = 60 * 60_000;
const DAY = 24 * 3600_000;
const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");

// ---------------------------------------------------------------------------
// Asking Meta for the contacts and old chats
// ---------------------------------------------------------------------------
const set = (userId: string, numberId: string, values: Record<string, unknown>) =>
  User.updateOne({ _id: userId, "whatsappNumbers._id": numberId }, { $set: Object.fromEntries(Object.entries(values).map(([k, v]) => [`whatsappNumbers.$.${k}`, v])) });

/** Fields that are off in the Meta app. Asking for old chats then would lose them for good. No clear answer = none. */
async function fieldsOff(userId: string): Promise<string[]> {
  const { appId, appSecret } = await metaAppForUser(userId);
  const d = await graphFetch(`${appId}/subscriptions`, `${appId}|${appSecret}`).catch(() => null);
  const wa = d?.data?.find((x: any) => x.object === "whatsapp_business_account");
  if (!wa) return [];
  const on = (wa.fields || []).map((f: any) => f.name || f);
  return PHONE_APP_FIELDS.filter((f) => !on.includes(f));
}

/** Only when it is due, and only one process at a time. Tried again until it works or the 24 hours are over. */
export async function syncPhoneApp(userId: string, numberId: string): Promise<boolean> {
  const now = new Date();
  const user: any = await User.findOneAndUpdate(
    { _id: userId, whatsappNumbers: { $elemMatch: { _id: numberId, onPhoneApp: true, syncNextAt: { $ne: null, $lte: now } } } },
    { $set: { "whatsappNumbers.$.syncNextAt": new Date(now.getTime() + 10 * 60_000) } },
    { returnDocument: "after" },
  ).select("whatsappNumbers").lean();
  const n = user?.whatsappNumbers.find((x: any) => String(x._id) === numberId);
  if (!n) return false;
  const name = n.displayPhoneNumber || n.name, since = new Date(n.setupStartedAt || n.addedAt).getTime();
  if (now.getTime() - since > DAY) {
    await set(userId, numberId, { syncNextAt: null });
    await addAlert([userId], {
      key: `phone-app:${numberId}:${since}:late`, kind: "number", level: "warning", link: "/settings", title: `Old chats of ${name} could not be brought over`,
      text: "WhatsApp only allows this in the first 24 hours. New messages work. To try again, open the WhatsApp Business app, go to Settings, Account, Business Platform, disconnect, and connect the number here again.",
    });
    return false;
  }
  // The number setup is not that far yet
  if (!["CONNECTED", "SUBSCRIBED"].includes(n.subscriptionStatus)) return false;
  try {
    const off = await fieldsOff(userId);
    if (off.length) {
      const admins = await User.find({ name: { $in: PLATFORM_ADMIN_NAMES } }).select("_id").lean();
      await addAlert(admins.map((x: any) => x._id), {
        key: `phone-app:fields:${off.join()}:${now.toISOString().slice(0, 10)}`, kind: "number", level: "danger", link: "/admin/number-setup", title: "Turn on webhook fields in your Meta app",
        text: `Old chats of ${name} are waiting. In the Meta App Dashboard open WhatsApp, Configuration, and turn on: ${off.join(", ")}. It must be done in the first 24 hours after connecting.`,
      });
      throw new Error(`Webhook fields are off in the Meta app: ${off.join(", ")}`);
    }
    for (const [type, at] of [["smb_app_state_sync", "syncContactsAt"], ["history", "syncHistoryAt"]]) {
      if (n[at]) continue;
      await graphFetch(`${n.whatsappPhoneNumberId}/smb_app_data`, n.whatsappAccessToken, { method: "POST", body: { messaging_product: "whatsapp", sync_type: type } });
      await set(userId, numberId, { [at]: new Date() });
    }
    await set(userId, numberId, { syncNextAt: null, syncError: null });
    await addAlert([userId], {
      key: `phone-app:${numberId}:${since}:start`, kind: "number", level: "good", link: "/chat", title: `Bringing over the chats of ${name}`,
      text: "Your contacts and old chats are coming from the WhatsApp Business app. Keep the app open on your phone. This can take some minutes.",
    }, { whatsapp: false });
    return true;
  } catch (e: any) {
    console.warn("[phone app] sync:", e?.message);
    await set(userId, numberId, { syncError: String(e?.message || "No answer").slice(0, 300) });
    return false;
  }
}

/** For the worker: when the page was closed, or Meta did not answer */
export async function syncWaitingPhoneApps(): Promise<number> {
  const now = new Date(), due = { onPhoneApp: true, syncNextAt: { $ne: null, $lte: now } };
  const users: any[] = await User.find({ whatsappNumbers: { $elemMatch: due } }).select("whatsappNumbers").limit(10).lean();
  let done = 0;
  for (const u of users) for (const n of u.whatsappNumbers) if (n.onPhoneApp && n.syncNextAt && new Date(n.syncNextAt) <= now && (await syncPhoneApp(String(u._id), String(n._id)))) done++;
  return done;
}

// ---------------------------------------------------------------------------
// What Meta sends
// ---------------------------------------------------------------------------
/** For the webhooks. True = it was one of these fields. An error means it was not kept, so Meta has to send it again. */
export async function takePhoneApp(change: any, entryId: unknown): Promise<boolean> {
  const { field, value } = change;
  if (field === "account_update" && ACCOUNT_EVENTS.includes(value?.event)) await handOver("integrations", "phone-app-account", { event: value.event, wabaId: digits(value.waba_info?.waba_id || entryId), reason: value.disconnection_info?.reason || "" });
  if (!PHONE_APP_FIELDS.includes(field)) return false;
  // At once, so the AI Agent knows that a person answered. The rest can be thousands of messages.
  if (field === "smb_message_echoes") await saveEchoes(value);
  else await handOver("integrations", "phone-app", { field, value }, `phone-app:${createHash("sha256").update(JSON.stringify(value)).digest("hex")}`);
  return true;
}

export async function savePhoneApp(field: string, value: any) {
  for (let left = 3; ; left--) {
    try {
      return await (field === "history" ? saveHistory(value) : saveContacts(value));
    } catch (e) {
      // Meta sends old chats only once, and saving the same ones again does no harm
      if (left <= 1) throw e;
      await new Promise((ok) => setTimeout(ok, 5000));
    }
  }
}

const STATUS: Record<string, string> = { delivered: "delivered", read: "read", played: "read", error: "failed" };

/** One message as a database step. The same message twice is saved once. `fill` = the file of a message that came before without it. */
export function messageStep(owner: Pick<NumberOwner, "userId" | "phoneNumberId">, m: any, phone: string, incoming: boolean, fill = false) {
  const waiting = m.type === "media_placeholder";
  const { text, messageType, mediaId } = waiting ? { text: "[Photo, voice note or file]", messageType: "text", mediaId: null } : parseMessage(m);
  const at = Number(m.timestamp) ? new Date(Number(m.timestamp) * 1000) : new Date();
  const content = { text, messageType, mediaUrl: mediaId || null };
  const once = {
    phone, direction: incoming ? "in" : "out", whatsappPhoneNumberId: owner.phoneNumberId, source: FROM_PHONE,
    status: incoming ? "delivered" : STATUS[String(m.history_context?.status).toLowerCase()] || "sent",
    ...(incoming ? { senderNumber: phone } : {}), ...(m.context?.id ? { replyToId: String(m.context.id) } : {}), createdAt: at, updatedAt: at,
  };
  return {
    updateOne: {
      filter: { userId: owner.userId, whatsappMessageId: String(m.id) },
      update: fill ? { $set: content, $setOnInsert: once } : { $setOnInsert: { ...content, ...once } },
      upsert: true, timestamps: false,
    },
  };
}

const run = async (model: any, steps: any[]) => {
  for (let i = 0; i < steps.length; i += 500) await model.bulkWrite(steps.slice(i, i + 500), { ordered: false });
};
/** Incoming messages are kept once for each dashboard with the number, sent ones only once: Live Chat shows them to all */
const keepers = (owners: NumberOwner[], incoming: boolean) => (incoming ? owners : owners.slice(0, 1));

/** The customer or the business changed or deleted a message */
export async function changeMessage(m: any, phoneNumberId: string) {
  const old = String(m.edit?.original_message_id || m.revoke?.original_message_id || "");
  if (!old) return;
  const now = m.type === "revoke" ? { text: "🚫 This message was deleted", messageType: "text", mediaUrl: null } : { text: `${parseMessage(m.edit?.message || {}).text} (edited)` };
  await Message.updateMany({ whatsappMessageId: old, whatsappPhoneNumberId: phoneNumberId }, { $set: now });
}

async function saveEchoes(value: any) {
  const id = String(value?.metadata?.phone_number_id || ""), owners = await numberOwners(id);
  if (!owners.length) return;
  for (const m of value.message_echoes || []) {
    if (m.type === "edit" || m.type === "revoke") { await changeMessage(m, id); continue; }
    if (m.type === "reaction") {
      await Message.updateMany({ whatsappMessageId: String(m.reaction?.message_id || ""), whatsappPhoneNumberId: id }, { $set: { reactionOut: String(m.reaction?.emoji || "").slice(0, 16) } });
      continue;
    }
    const phone = digits(m.to);
    // A customer who hides the phone number: AllChat keeps chats by number
    if (!phone || !m.id) continue;
    await run(Message, [messageStep(owners[0], m, phone, false)]);
    keepSoon(parseMessage(m).mediaId, owners[0].accessToken);
    // Answered on the phone, so it was read there too
    await ChatSetting.updateOne({ phoneNumberId: id, phone }, { $set: { phoneReplyAt: new Date(), unread: 0 } }, { upsert: true });
  }
}

async function saveHistory(value: any) {
  const id = String(value?.metadata?.phone_number_id || ""), owners = await numberOwners(id);
  if (!owners.length) return;
  // They only come after both were asked for, also when Meta's answer to us got lost
  await User.updateMany(
    { whatsappNumbers: { $elemMatch: { whatsappPhoneNumberId: id, onPhoneApp: true, syncNextAt: { $ne: null } } } },
    { $set: { "whatsappNumbers.$.syncNextAt": null, "whatsappNumbers.$.syncError": null, "whatsappNumbers.$.syncHistoryAt": new Date() } },
  );
  const business = digits(value.metadata.display_phone_number), steps: any[] = [];
  const add = (m: any, phone: string, incoming: boolean, fill = false) => {
    if (!phone || !m?.id || ["reaction", "edit", "revoke", "system"].includes(m.type)) return;
    for (const o of keepers(owners, incoming)) steps.push(messageStep(o, m, phone, incoming, fill));
  };
  for (const h of value.history || []) for (const t of h.threads || []) {
    const phone = digits(t.context?.wa_id || t.id);
    for (const m of t.messages || []) add(m, phone, digits(m.from) !== business);
  }
  // The files of the last 14 days come on their own
  for (const m of [...(value.message_echoes || []), ...(value.messages || [])]) {
    const incoming = digits(m.from) !== business;
    add(m, digits(incoming ? m.from : m.to), incoming, true);
    keepSoon(parseMessage(m).mediaId, owners[0].accessToken);
  }
  await run(Message, steps);

  const name = `+${business}`, day = new Date().toISOString().slice(0, 10), people = owners.map((o) => o.userId);
  if ((value.history || []).some((h: any) => h.errors?.some((e: any) => Number(e.code) === 2593109)))
    await addAlert(people, { key: `phone-app:${id}:declined:${day}`, kind: "number", level: "warning", link: "/chat", title: `Old chats of ${name} were not shared`, text: "Sharing old chats was turned off in the WhatsApp Business app. New messages work normally." }, { whatsapp: false });
  else if ((value.history || []).some((h: any) => Number(h.metadata?.progress) === 100))
    await addAlert(people, { key: `phone-app:${id}:done:${day}`, kind: "number", level: "good", link: "/chat", title: `The chats of ${name} are here`, text: "Old chats from the WhatsApp Business app are now in Live Chat." }, { whatsapp: false });
}

/** Contacts removed on the phone stay in AllChat, and a name that was given here is kept. */
async function saveContacts(value: any) {
  const owners = await numberOwners(String(value?.metadata?.phone_number_id || "")), steps: any[] = [];
  for (const s of value?.state_sync || []) {
    const phone = digits(s.contact?.phone_number), name = String(s.contact?.full_name || s.contact?.first_name || "").trim().slice(0, 200);
    if (s.type !== "contact" || s.action !== "add" || !phone) continue;
    for (const { userId } of owners) {
      steps.push({ updateOne: { filter: { userId, phone }, update: { $setOnInsert: { name: name || "Unknown", source: FROM_PHONE } }, upsert: true } });
      if (name) steps.push({ updateOne: { filter: { userId, phone, name: { $in: ["Unknown", "", null] } }, update: { $set: { name } } } });
    }
  }
  await run(Contact, steps);
}

const WHY: Record<string, string> = {
  PRIMARY_INACTIVITY: "The phone with the WhatsApp Business app was not used for about 14 days.",
  COMPANION_INACTIVITY: "A linked device was not used for about 30 days.",
  CHANGE_NUMBER: "The phone number was changed in the app.",
  USER_RE_REGISTERED: "WhatsApp was set up again on a phone.",
  BUSINESS_DOWNGRADE: "The number was moved to the normal WhatsApp app.",
  ACCOUNT_DISCONNECTED: "The WhatsApp account was disconnected.",
};

/** Disconnected in the phone app, or connected again. Other numbers of AllChat are not touched. */
export async function phoneAppAccount(event: string, wabaId: string, reason: string) {
  if (!wabaId) return;
  const users: any[] = await User.find({ whatsappNumbers: { $elemMatch: { wabaId, onPhoneApp: true } } }).select("whatsappNumbers").lean();
  if (!users.length) return;
  const back = event === "ACCOUNT_RECONNECTED";
  await User.updateMany(
    { whatsappNumbers: { $elemMatch: { wabaId, onPhoneApp: true } } },
    // phoneAppOffAt stays until the number is connected here again: the old chats may then be asked for once more
    { $set: { "whatsappNumbers.$[n].phoneStatus": back ? "CONNECTED" : "DISCONNECTED", ...(back ? {} : { "whatsappNumbers.$[n].phoneAppOffAt": new Date(), "whatsappNumbers.$[n].syncNextAt": null }) } },
    { arrayFilters: [{ "n.wabaId": wabaId, "n.onPhoneApp": true }] },
  );
  const n = users[0].whatsappNumbers.find((x: any) => x.wabaId === wabaId && x.onPhoneApp), name = n.displayPhoneNumber || n.name;
  const key = `phone-app:${wabaId}:${back ? "on" : "off"}:${new Date().toISOString().slice(0, 10)}`;
  await addAlert(users.map((u) => u._id), back
    ? { key, kind: "number", level: "good", link: "/settings", title: `${name} is connected again`, text: "The WhatsApp Business app and this dashboard work together again." }
    : { key, kind: "number", level: "danger", link: "/settings", title: `${name} was disconnected`, text: `${WHY[reason] || "The connection was ended in the WhatsApp Business app."} Messages can't be sent from here until you connect the number again in Settings.` });
}
