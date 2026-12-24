/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Signing up alone, with a free demo (/signup). Google proves who the person is; that proof is kept for 30 minutes in a
 * signed cookie while they type their business name and password. The same proof sets a new password when it is lost.
 */
import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import mongoose from "mongoose";
import DemoUsed from "@/models/DemoUsed";
import User from "@/models/User";
import { CONTROLLED_APP_IDS } from "@/lib/integration-apps";
import { TERMS_VERSION } from "@/lib/legal";
import { hashPassword, passwordProblem } from "@/lib/passwords";
import { findBrandOwnerByHost, hostFromHeaders } from "@/lib/whitelabel";
import { type Plan, PLAN_FEATURES, planLimits, type SignupRules, TRIAL_ID } from "@/lib/plan-features";

export const PROOF_COOKIE = "ac-signup";
export const STATE_COOKIE = "ac-signup-state";
export type Proof = { id: string; email: string; name: string };

const mac = (text: string) => createHmac("sha256", `signup:${process.env.NEXTAUTH_SECRET || ""}`).update(text).digest("hex");
export function sealProof(p: Proof, now = Date.now()): string {
  const text = Buffer.from(JSON.stringify({ ...p, until: now + 30 * 60_000 })).toString("base64url");
  return `${text}.${mac(text)}`;
}
export function openProof(sealed: string | undefined, now = Date.now()): Proof | null {
  const [text, sign] = String(sealed || "").split(".");
  if (!process.env.NEXTAUTH_SECRET || !text || !/^[a-f\d]{64}$/.test(sign || "") || !timingSafeEqual(Buffer.from(sign, "hex"), Buffer.from(mac(text), "hex"))) return null;
  try {
    const p = JSON.parse(Buffer.from(text, "base64url").toString());
    return p.until > now && p.id && p.email ? { id: String(p.id), email: String(p.email), name: String(p.name || "") } : null;
  } catch {
    return null;
  }
}

/** Signing up is only for AllChat's own website, not for the domain of a white label client. */
export const ownSite = async (headers: Headers) => !(await findBrandOwnerByHost(hostFromHeaders(headers)));

/** The way to Google and back. Uses AllChat's own Google app, only to read the name and email. */
export function googleUrl(origin: string) {
  const state = randomBytes(24).toString("hex");
  const q = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID || "", redirect_uri: `${origin}/api/signup/google/callback`, response_type: "code", scope: "openid email profile", state, prompt: "select_account" });
  return { url: `https://accounts.google.com/o/oauth2/v2/auth?${q}`, state };
}
export async function readGoogle(code: string, origin: string): Promise<Proof> {
  const t = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: process.env.GOOGLE_CLIENT_ID || "", client_secret: process.env.GOOGLE_CLIENT_SECRET || "", redirect_uri: `${origin}/api/signup/google/callback`, grant_type: "authorization_code" }),
    signal: AbortSignal.timeout(15_000),
  }).then((r) => r.json());
  if (!t.access_token) throw new Error("Google did not confirm the login");
  const u: any = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${t.access_token}` }, signal: AbortSignal.timeout(15_000) }).then((r) => r.json());
  if (!u?.sub || !u.email || u.email_verified === false) throw new Error("This Google account has no confirmed email address");
  return { id: String(u.sub), email: String(u.email).toLowerCase(), name: String(u.name || "").slice(0, 100) };
}

export const accountOf = (googleId: string): Promise<any> => User.findOne({ "signup.googleId": googleId }).select("name").lean() as any;

/**
 * The demo: Basic's limits, 0 for everything above it, and all pages stay open to look at. Report downloads and apps
 * have no limit of their own, so those buttons are switched off (they stay visible).
 */
export function demoFields(basic: Plan, rules: SignupRules, now = Date.now(), waiting = false) {
  return {
    // Waiting for auto-pay: until then the account can't be used, and logging in leads to the plans
    trialWaiting: waiting,
    planId: TRIAL_ID,
    planDuration: `${rules.days}d`,
    planActivatedAt: new Date(now),
    planExpiry: waiting ? new Date(now - 1000) : new Date(now + rules.days * 24 * 3600_000),
    accountStatus: waiting ? "expired" : "active",
    prepaid: true,
    limits: planLimits(basic),
    maxSubUsers: 0,
    hiddenReportActions: PLAN_FEATURES.filter((f) => !basic.features.includes(f.id)).flatMap((f) => f.reports || []),
    disabledIntegrations: basic.features.includes("apps") ? [] : [...CONTROLLED_APP_IDS],
    usesPriceList: true,
  };
}

export type SignupForm = { name: string; business: string; phone: string; password: string };
/** Checks what was typed. Returns the clean form, or what is wrong. */
export function readForm(raw: any): SignupForm | string {
  const name = String(raw?.name ?? "").trim().toLowerCase();
  const business = String(raw?.business ?? "").replace(/\s+/g, " ").trim().slice(0, 150);
  let phone = String(raw?.phone ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if (phone.length === 10) phone = `91${phone}`;
  // +91 098… is the same number as +91 98…
  phone = phone.replace(/^910(?=\d{10}$)/, "91");
  if (!business) return "Enter your business name";
  if (!/^[a-z\d][a-z\d._-]{2,29}$/.test(name)) return "The username needs 3 to 30 letters or numbers, without spaces";
  if (phone.length < 11 || phone.length > 15) return "Enter your mobile number with 10 digits";
  const weak = passwordProblem(String(raw?.password ?? ""));
  if (weak) return weak;
  if (raw?.terms !== true) return "Please accept the Terms to continue";
  return { name, business, phone, password: String(raw.password) };
}

const RESERVED = /^(all[-._]?chat.*|admin\d*|administrator|support|help|root|system)$/;
/** Makes the account with its demo. Returns the username, or what is wrong. */
export async function createDemo(proof: Proof, form: SignupForm, basic: Plan, rules: SignupRules, from: { ip: string; userAgent: string }): Promise<{ name: string; id: string } | string> {
  if (RESERVED.test(form.name) || (await User.exists({ name: new RegExp(`^${form.name.replace(/[.\-]/g, "\\$&")}$`, "i") }))) return "This username is already taken. Please choose another one.";
  const _id = new mongoose.Types.ObjectId();
  const usedPhone = "This mobile number already had a free trial. Please log in to that account and choose a plan.";
  // Accounts from before mobile numbers were noted
  if (await User.exists({ "signup.googleId": { $gt: "" }, "kyc.contactPhone": form.phone })) return usedPhone;
  // One free trial for each Google account and each mobile number, for life
  const undo = () => DemoUsed.deleteMany({ userId: String(_id) });
  for (const [key, used] of [[`google:${proof.id}`, "You already had a free trial with this Google account. Please log in and choose a plan."], [`phone:${form.phone}`, usedPhone]]) {
    try {
      await DemoUsed.create({ key, userId: String(_id) });
    } catch (e: any) {
      await undo();
      if (e?.code === 11000) return used;
      throw e;
    }
  }
  const now = new Date();
  // Google confirmed this address; it is used for a new password unless another account has it already
  const free = !(await User.exists({ loginEmail: proof.email }));
  try {
    await User.create({
      _id, name: form.name, password: await hashPassword(form.password), balance: 0,
      ...demoFields(basic, rules, now.getTime(), rules.autopay),
      ...(free ? { loginEmail: proof.email } : {}),
      kyc: { businessName: form.business, contactName: proof.name, contactPhone: form.phone, contactEmail: proof.email },
      signup: { googleId: proof.id, email: proof.email, at: now },
      termsAccepted: { version: TERMS_VERSION, at: now, ip: from.ip, userAgent: from.userAgent },
    });
  } catch (e: any) {
    await undo();
    if (e?.code === 11000) return "This username is already taken. Please choose another one.";
    throw e;
  }
  return { name: form.name, id: String(_id) };
}
