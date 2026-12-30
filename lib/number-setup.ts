/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * The steps a new WhatsApp number needs before it can send and receive (Admin Panel → Number Setup):
 *   details   tell Pinbot (our solution partner) about the WABA
 *   credit    share the partner's credit line with the WABA, through Pinbot
 *   subscribe send the WABA's messages to our Meta app
 *   register  register the number for the Cloud API

 * A number connected with "Connect with Meta" goes through all steps by itself (setUpNumber). The admin page is for
 * numbers added by hand and for problems.
 * Each step can be run again safely; a step that is already done is skipped.
 */
import { randomInt } from "crypto";
import User from "@/models/User";
import { graphFetch } from "@/lib/commerce";
import { allchatAppId, publicMetaApp } from "@/lib/meta-app";
import { syncPhoneApp } from "@/lib/phone-app";

export const SETUP_STEPS = ["details", "credit", "subscribe", "register"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];
export type StepResult = { ok: boolean; message: string; needsPin?: boolean };

export class SetupError extends Error {
  constructor(message: string, public needsPin = false) {
    super(message);
  }
}

const PINBOT = "https://consolev1.pinbot.ai/api";
const CURRENCY = "INR";

const save = (userId: string, numberId: string, values: Record<string, any>) =>
  User.updateOne(
    { _id: userId, "whatsappNumbers._id": numberId },
    { $set: Object.fromEntries(Object.entries(values).map(([k, v]) => [`whatsappNumbers.$.${k}`, v])) }
  );

async function load(userId: string, numberId: string): Promise<any> {
  const user: any = await User.findById(userId).select("whatsappNumbers").lean();
  const n = (user?.whatsappNumbers || []).find((x: any) => String(x._id) === numberId);
  if (!n) throw new SetupError("Number not found.");
  const missing = [!n.wabaId && "WABA ID", !n.whatsappPhoneNumberId && "Phone Number ID", !n.whatsappAccessToken && "access token"].filter(Boolean);
  if (missing.length) throw new SetupError(`This number has no ${missing.join(", ")}. Add it first.`);
  return n;
}

export const doneSteps = (n: any): Record<SetupStep, boolean> => ({
  // Sharing the credit line only works once Pinbot knows the WABA
  details: n.pinbotEmbeddedDetailStatus === "SUCCESS" || ["CONNECTED", "READY"].includes(n.creditLineStatus),
  credit: ["CONNECTED", "READY"].includes(n.creditLineStatus),
  subscribe: ["CONNECTED", "SUBSCRIBED"].includes(n.subscriptionStatus),
  register: n.registrationStatus === "REGISTERED",
});

async function pinbot(path: string, body: Record<string, any>) {
  const key = process.env.PINBOT_API_KEY || process.env.PINBOT_RESELLER_API_KEY;
  if (!key) throw new SetupError("PINBOT_API_KEY is missing in .env.local.");
  let r: Response;
  try {
    r = await fetch(`${PINBOT}/${path}`, { method: "POST", headers: { "Content-Type": "application/json", apikey: key }, body: JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(30000) });
  } catch {
    throw new SetupError("Pinbot did not answer. Check in Pinbot if it went through before you try again.");
  }
  const text = await r.text();
  let d: any;
  try {
    d = JSON.parse(text);
  } catch {
    d = { message: text.replace(/<[^>]+>/g, " ").trim().slice(0, 200) };
  }
  // Pinbot can answer 200 with the error inside
  const failed = !r.ok || d?.success === false || d?.error || /^(fail|failed|failure|error)$/i.test(String(d?.status || "")) || Number(d?.code) >= 400;
  if (failed) {
    const why = [d?.message, d?.error?.message, d?.error].find((x) => typeof x === "string" && x);
    throw new SetupError(`Pinbot: ${why || `error ${r.status}`}`);
  }
  return d;
}

/** The business portfolio that owns the WABA. Numbers added by hand don't have it yet. */
async function businessOf(userId: string, n: any): Promise<string> {
  if (n.businessId) return n.businessId;
  const w = await graphFetch(n.wabaId, n.whatsappAccessToken, { query: { fields: "id,name,owner_business_info" } });
  const id = String(w?.owner_business_info?.id || "");
  if (!id) throw new SetupError("Meta did not say which business owns this WABA. Check that the access token has the whatsapp_business_management permission.");
  await save(userId, String(n._id), { businessId: id });
  return id;
}

async function subscribedApps(n: any): Promise<{ id: string; name: string }[]> {
  const d = await graphFetch(`${n.wabaId}/subscribed_apps`, n.whatsappAccessToken);
  return (d?.data || []).map((x: any) => ({ id: String(x.whatsapp_business_api_data?.id || ""), name: String(x.whatsapp_business_api_data?.name || "") }));
}

const phoneInfo = async (n: any) => {
  const [p, app] = await Promise.all([
    graphFetch(n.whatsappPhoneNumberId, n.whatsappAccessToken, { query: { fields: "display_phone_number,verified_name,status,platform_type,code_verification_status" } }),
    graphFetch(n.whatsappPhoneNumberId, n.whatsappAccessToken, { query: { fields: "is_on_biz_app" } }).catch(() => null),
  ]);
  return { ...p, onPhoneApp: !!app?.is_on_biz_app, appKnown: !!app };
};

/** On the Cloud API already. A flagged or limited number is registered too. */
const isLive = (p: any) => (p.platform_type ? p.platform_type === "CLOUD_API" && !["PENDING", "DISCONNECTED", "UNVERIFIED", "DELETED", "MIGRATED"].includes(p.status) : p.status === "CONNECTED");

const RUN: Record<SetupStep, (userId: string, n: any, pin: string) => Promise<string>> = {
  async details(userId, n) {
    const businessId = await businessOf(userId, n);
    const d = await pinbot("client-embedded-detail-receiver", { waba_id: n.wabaId, mmlite: 1, business_id: businessId });
    await save(userId, String(n._id), { pinbotEmbeddedDetailStatus: "SUCCESS", pinbotEmbeddedDetailError: null, pinbotEmbeddedDetailResponse: d, pinbotEmbeddedDetailAt: new Date() });
    return "Details sent to Pinbot.";
  },

  async credit(userId, n) {
    const businessId = await businessOf(userId, n);
    await pinbot("join-solutions-share-creditline-api", { business_id: businessId, waba_currency: CURRENCY, waba_id: n.wabaId });
    await save(userId, String(n._id), { creditLineStatus: "CONNECTED", creditLineError: null });
    return `Credit line shared (${CURRENCY}).`;
  },

  async subscribe(userId, n) {
    // Meta subscribes the app that made the token, so it must be ours or the white label client's own
    let ours = (await publicMetaApp(userId)).appId;
    const app = await graphFetch("app", n.whatsappAccessToken, { query: { fields: "id,name" } }).catch(() => null);
    if (app?.id && String(app.id) === allchatAppId()) ours = allchatAppId(); // connected before they had their own app
    if (app?.id && ours && String(app.id) !== ours) {
      throw new SetupError(`This number's token was made by another Meta app (${app.name || app.id}), so it can't be subscribed. Connect the number with "Connect with Meta".`);
    }
    await graphFetch(`${n.wabaId}/subscribed_apps`, n.whatsappAccessToken, { method: "POST" });
    const apps = await subscribedApps(n).catch(() => null);
    if (apps && ours && !apps.some((a) => a.id === ours)) throw new SetupError("Meta accepted the request, but the app is not in the list yet. Check again in a minute.");
    await save(userId, String(n._id), { subscriptionStatus: "SUBSCRIBED", subscriptionError: null });
    return "The app is subscribed to this WABA.";
  },

  async register(userId, n, typedPin) {
    const id = String(n._id);
    const p = await phoneInfo(n);
    if (isLive(p) || p.onPhoneApp) {
      await save(userId, id, { registrationStatus: "REGISTERED", registrationError: null, phoneStatus: p.status || "CONNECTED", onPhoneApp: p.onPhoneApp });
      // Contacts and old chats can only be asked for in the first 24 hours
      const fresh = Date.now() - new Date(n.setupStartedAt || 0).getTime() < 24 * 3600_000;
      if (p.onPhoneApp && fresh && !(n.syncContactsAt && n.syncHistoryAt)) await save(userId, id, { syncNextAt: new Date() });
      return p.onPhoneApp ? "This number runs together with the WhatsApp Business app, so it needs no registration." : "The number is already registered.";
    }
    // Registering a number that is on the phone app could disconnect the phone
    if (!p.appKnown) throw new SetupError("Meta did not say if this number is on the WhatsApp Business app, so it was not registered. Try again in a minute.");

    const saved = /^\d{6}$/.test(n.registrationPin || "") ? n.registrationPin : "";
    const pin = typedPin || saved || String(randomInt(100000, 1000000));
    // Kept before the call: if the answer gets lost, the PIN is not
    await save(userId, id, { registrationPin: pin });
    try {
      await graphFetch(`${n.whatsappPhoneNumberId}/register`, n.whatsappAccessToken, { method: "POST", body: { messaging_product: "whatsapp", pin } });
    } catch (e: any) {
      if (e?.meta?.code) await save(userId, id, { registrationPin: saved || null }); // Meta said no: this PIN was not set
      if (Number(e?.meta?.code) === 133005) {
        throw new SetupError("This number already has its own two-step verification PIN. Type that 6-digit PIN and try again.", true);
      }
      throw e;
    }
    await save(userId, id, { registrationStatus: "REGISTERED", registrationError: null, phoneStatus: "CONNECTED" });
    return "The number is registered.";
  },
};

const FAILED: Record<SetupStep, (m: string) => Record<string, any>> = {
  details: (m) => ({ pinbotEmbeddedDetailStatus: "FAILED", pinbotEmbeddedDetailError: m }),
  credit: (m) => ({ creditLineStatus: "FAILED", creditLineError: m }),
  subscribe: (m) => ({ subscriptionStatus: "FAILED", subscriptionError: m }),
  register: (m) => ({ registrationStatus: "FAILED", registrationError: m }),
};

/** READY once every step is done. Anything else is out of the background script's queue, so a step never runs twice. */
async function saveOverall(userId: string, numberId: string, error: string | null) {
  const n = await load(userId, numberId);
  const all = Object.values(doneSteps(n)).every(Boolean);
  await save(userId, numberId, {
    setupStatus: all ? "READY" : error ? "FAILED" : "PROCESSING",
    setupError: all ? null : error,
    ...(n.autoSetup ? {} : { nextSetupAttemptAt: null }),
    ...(all && !n.setupCompletedAt ? { setupCompletedAt: new Date() } : {}),
  });
}

/** Pinbot says so when it did this step before; then it is done. */
const ALREADY = /already\b.{0,20}\b(shared|attached|exists?|connected|added|present)/i;
/** Minutes until the next try after a failed one. After the last, the admin has to look. */
const WAIT = [2, 5, 15, 60, 240, 720];

/**
 * Runs every step that is not done yet. Only one process works on a number at a time: the page of the client or the
 * worker, whoever comes first. `pin` = the two-step PIN the client typed, when the number already had one.
 */
export async function setUpNumber(userId: string, numberId: string, pin = ""): Promise<{ busy: boolean; needsPin: boolean }> {
  const now = new Date();
  const mine = await User.updateOne(
    { _id: userId, whatsappNumbers: { $elemMatch: { _id: numberId, autoSetup: true, $or: [{ setupLease: null }, { setupLease: { $lt: now } }] } } },
    { $set: { "whatsappNumbers.$.setupLease": new Date(now.getTime() + 4 * 60_000) }, $inc: { "whatsappNumbers.$.setupTries": 1 } },
  );
  if (!mine.modifiedCount) return { busy: true, needsPin: false };
  let needsPin = false;
  let stop = false;
  try {
    for (const step of SETUP_STEPS) {
      let r = await runStep(userId, numberId, step, step === "register" ? pin : "");
      if (!r.ok && (step === "details" || step === "credit") && ALREADY.test(r.message)) {
        await save(userId, numberId, step === "details" ? { pinbotEmbeddedDetailStatus: "SUCCESS", pinbotEmbeddedDetailError: null } : { creditLineStatus: "CONNECTED", creditLineError: null });
        await saveOverall(userId, numberId, null);
        r = { ok: true, message: r.message };
      }
      // No answer: it may have gone through. The credit line is never asked for twice without a person looking.
      if (!r.ok && step === "credit" && r.message.includes("did not answer")) stop = true;
      if (r.needsPin) needsPin = true;
    }
  } finally {
    const n = await load(userId, numberId);
    const done = Object.values(doneSteps(n)).every(Boolean);
    const next = WAIT[(n.setupTries || 1) - 1];
    // Waiting for the PIN is not a reason to try again and again
    const again = !done && !stop && !needsPin && next !== undefined;
    await save(userId, numberId, { autoSetup: !done && !stop, setupLease: null, nextSetupAttemptAt: again ? new Date(Date.now() + next * 60_000) : null });
  }
  await syncPhoneApp(userId, numberId).catch((e) => console.error("[phone app]", e?.message));
  return { busy: false, needsPin };
}

/** Numbers whose page was closed too early, or where a step failed. For the worker. */
export async function setUpWaitingNumbers(): Promise<number> {
  const now = new Date();
  const users: any[] = await User.find({ whatsappNumbers: { $elemMatch: { autoSetup: true, nextSetupAttemptAt: { $ne: null, $lte: now } } } }).select("whatsappNumbers").limit(10).lean();
  let done = 0;
  for (const u of users)
    for (const n of u.whatsappNumbers) {
      if (!n.autoSetup || !n.nextSetupAttemptAt || new Date(n.nextSetupAttemptAt) > now) continue;
      const r = await setUpNumber(String(u._id), String(n._id)).catch((e) => (console.error("[Number setup]", e?.message), { busy: true }));
      if (!r.busy) done++;
    }
  return done;
}

const running = new Set<string>();

export async function runStep(userId: string, numberId: string, step: SetupStep, pin = "", again = false): Promise<StepResult> {
  if (running.has(numberId)) return { ok: false, message: "A step is already running for this number." };
  running.add(numberId);
  try {
    const n = await load(userId, numberId);
    if (!again && doneSteps(n)[step]) return { ok: true, message: "Already done." };
    if (step === "credit" && !doneSteps(n).details) throw new SetupError("Send the details to Pinbot first.");
    // Takes the number out of the background script's queue
    if (n.setupStatus === "WAITING_CREDIT_LINE") await save(userId, numberId, { setupStatus: "PROCESSING", nextSetupAttemptAt: null });
    try {
      const message = await RUN[step](userId, n, pin);
      await saveOverall(userId, numberId, null);
      return { ok: true, message };
    } catch (e: any) {
      const message = e?.meta?.code === 190 ? "The access token of this number is no longer valid. Connect the number again." : e instanceof SetupError ? e.message : `Meta: ${e?.message || "unknown error"}`;
      console.warn(`[Number setup] ${step} failed:`, message);
      // Running a finished step again must not undo it
      if (!doneSteps(n)[step]) {
        await save(userId, numberId, FAILED[step](message));
        await saveOverall(userId, numberId, message);
      }
      return { ok: false, message, needsPin: e instanceof SetupError && e.needsPin };
    }
  } catch (e: any) {
    return { ok: false, message: e?.message || "Setup failed." };
  } finally {
    running.delete(numberId);
  }
}

/** Asks Meta what is really done, and saves it. Useful for numbers that were set up by hand. */
export async function checkNumber(userId: string, numberId: string) {
  const n = await load(userId, numberId);
  const ours = [...new Set([allchatAppId(), (await publicMetaApp(userId)).appId])].filter(Boolean);
  const problems: string[] = [];
  const soft = async <T>(label: string, job: Promise<T>): Promise<T | null> =>
    job.catch((e: any) => {
      problems.push(`${label}: ${e?.message || "no answer"}`);
      return null;
    });
  const [phone, apps, waba] = await Promise.all([
    soft("Number", phoneInfo(n)),
    soft("App", subscribedApps(n)),
    graphFetch(n.wabaId, n.whatsappAccessToken, { query: { fields: "primary_funding_id" } }).catch(() => null), // only visible to some tokens
  ]);
  const values: Record<string, any> = {};
  if (phone) {
    const ok = isLive(phone) || phone.onPhoneApp;
    values.registrationStatus = ok ? "REGISTERED" : "PENDING";
    if (ok) values.registrationError = null;
    values.phoneStatus = phone.status || "UNKNOWN";
    if (phone.display_phone_number) values.displayPhoneNumber = phone.display_phone_number;
    if (phone.verified_name) values.verifiedName = phone.verified_name;
  }
  if (apps && ours.length) {
    const ok = apps.some((a) => ours.includes(a.id));
    values.subscriptionStatus = ok ? "SUBSCRIBED" : "PENDING";
    if (ok) values.subscriptionError = null;
  }
  if (waba?.primary_funding_id) Object.assign(values, { creditLineStatus: "CONNECTED", creditLineError: null });
  if (Object.keys(values).length) {
    await save(userId, numberId, values);
    // A new number still waits for the background script: leave its place in the queue
    if (n.setupStatus !== "WAITING_CREDIT_LINE") await saveOverall(userId, numberId, null);
  }
  return { problems };
}

/** What the page shows for a number. Tokens and PINs stay on the server. */
export const publicSetup = (user: { _id: unknown; name?: string }, n: any) => ({
  userId: String(user._id),
  userName: user.name || "",
  numberId: String(n._id),
  name: n.name || "",
  phone: n.displayPhoneNumber && n.displayPhoneNumber !== "Unknown" ? n.displayPhoneNumber : "",
  phoneNumberId: n.whatsappPhoneNumberId || "",
  wabaId: n.wabaId || "",
  hasToken: !!n.whatsappAccessToken,
  addedAt: n.addedAt || null,
  waiting: n.setupStatus === "WAITING_CREDIT_LINE",
  /** Works by itself; the client may have to type a PIN */
  auto: !!n.autoSetup,
  done: doneSteps(n),
  errors: { details: n.pinbotEmbeddedDetailError || "", credit: n.creditLineError || "", subscribe: n.subscriptionError || "", register: n.registrationError || "" } as Record<SetupStep, string>,
});
export type SetupRow = ReturnType<typeof publicSetup>;
