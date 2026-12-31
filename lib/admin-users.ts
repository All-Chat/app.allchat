/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * User management shared by two admin panels:
 *   - AllChat admin (scope "admin"): every user in the database.
 *   - Reseller (scope "reseller"): only the reseller's own customers and their sub-users.
 *
 * Reseller rules (enforced here, on the server):
 *   - Prices can't go below the price AllChat set for the reseller (per category, per country,
 *     and per outgoing message).
 *   - Recharging a customer takes the same amount out of the reseller's own wallet.
 *   - Limits, plan length, free messages and permissions can't exceed the reseller's own.
 *   - Can't touch white label, reseller settings, or anyone outside its scope.
 */
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import { takeBackBalance } from "@/lib/admin-wallet";
import { changeTokens, readTokens, type TokenWallet } from "@/lib/ai-tokens";
import { chosenAccess, MAX_RECHARGE, RECHARGE_ACCESS } from "@/lib/recharge";
import { LIMIT_RESOURCES, defaultLimits, defaultUsage, getNextResetDate } from "@/lib/limitResources";
import { countriesFor, getPriceForCategory } from "@/lib/billing";
import { currentLocks, effectiveSidebar } from "@/lib/sidebar-access";
import { logActivity } from "@/lib/activity";
import { maskToken } from "@/lib/mask";
import { isPlatformAdmin } from "@/lib/platform-admin";
import { hashPassword, passwordProblem } from "@/lib/passwords";
import { stopAutoPay } from "@/lib/autopay";
import { overQuery } from "@/lib/plan-over";
import { TERMS, TRIAL_ID } from "@/lib/plan-features";
import { liftCustomerPrices, priceProblem } from "@/lib/reseller-prices";
import { allPlans, type Before, planAccessOf, PLAN_ACCESS, planFields, snapshot, syncTeam } from "@/lib/plans";
import { setPanelPassword } from "@/lib/panel-password";
import { applyRule, cleanMode } from "@/lib/number-rule";
import { CONTROLLED_APP_IDS } from "@/lib/integration-apps";
import { DeletionError, removeAccount } from "@/lib/user-deletion";
import { clearBlockedAppsCache } from "@/lib/integration-access";

const actorOf = (scope: Scope) => (scope.kind === "reseller" ? scope.reseller.name : "AllChat admin");

/** Plain-language summary of a panel change, for Reseller Reports. */
function describeChange(action: string, body: any, recharge: number): string {
  switch (action) {
    case "billing": {
      const parts: string[] = [];
      if (recharge > 0) parts.push(`recharged ₹${recharge.toFixed(2)}`);
      if (Array.isArray(body.enabledCountries)) parts.push(`set prices for ${body.enabledCountries.length} countr${body.enabledCountries.length === 1 ? "y" : "ies"}`);
      return parts.length ? `Billing: ${parts.join(", ")}` : "Billing settings saved";
    }
    case "plan": return `Plan set to ${[body.planId, body.planDuration].filter(Boolean).join(", ")}`;
    case "usesPriceList": return `India uses the price list: ${body.usesPriceList ? "yes" : "no"}`;
    case "prepaid": return `Campaigns need the full balance first: ${body.prepaid ? "on" : "off"}`;
    case "minPlanMonths": return `Shortest plan: ${body.minPlanMonths ? `${body.minPlanMonths} months` : "same as everyone"}`;
    case "planAccess": return `Buying plans: ${body.planAccess}`;
    case "clearPlan": return "Plan expiry cleared";
    case "suspend": return `Account suspended${body.suspendReason ? `: ${body.suspendReason}` : ""}`;
    case "reactivate": return "Account reactivated";
    case "credentials": return "Login or WhatsApp credentials changed";
    case "limits": return "Usage limits changed";
    case "features": return "Features and limits changed";
    case "tenancy": return body.isTenant ? `Made a main account (max ${body.maxSubUsers} sub-users)` : "Tenancy turned off";
    case "sidebar": return "Sidebar access changed";
    case "reports": return "Report buttons changed";
    case "integrations": return body.hideIntegrations ? "Integrations hidden" : "Integrations shown";
    case "integrationApps": return `Integration apps changed (${(body.disabledIntegrations || []).length} blocked, REST API ${body.restApi ? "on" : "off"})`;
    case "msgBilling": return `Message billing ${body.outgoingMessageBillingEnabled ? `on at ₹${body.pricePerOutgoingMessage}` : "off"}, ${body.freeOutgoingMessages || 0} free`;
    case "reseller": return body.isReseller ? `Made a reseller (max ${body.maxResellerCustomers} customers)` : "Reseller turned off";
    case "disconnectGoogle": return "Google account disconnected";
    case "panelPassword": return body.panelPassword ? "Panel password set" : "Panel password removed";
    case "rechargeAccess": return `Add balance button: ${body.rechargeAccess}`;
    case "minRecharge": return `Smallest recharge: ${Number(body.minRecharge) === 1 ? "any amount" : Number(body.minRecharge) ? `₹${body.minRecharge}` : "usual amount"}`;
    case "leadAlerts": return `New lead alerts switched ${body.leadAlerts ? "on" : "off"}`;
    case "reset2fa": return "Two-factor authentication reset";
    case "kyc": return body?.kyc?.verified ? "Business details saved and marked verified" : "Business details saved";
    case "resetUsage": case "resetAllUsage": return "Usage counters reset";
    default: return `Updated (${action || "settings"})`;
  }
}

export type Scope = { kind: "admin" } | { kind: "reseller"; reseller: any };

export class AdminUsersError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
const fail = (message: string, status = 400): never => {
  throw new AdminUsersError(message, status);
};

// ---------------------------------------------------------------------------
// Transaction log (same shape as the webhook & history routes)
// ---------------------------------------------------------------------------
const TransactionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  type: String,
  amount: Number,
  description: String,
  status: String,
  createdAt: { type: Date, default: Date.now },
  metadata: Object,
});
const Transaction = mongoose.models.Transaction || mongoose.model("Transaction", TransactionSchema);

const LIMITS = LIMIT_RESOURCES as string[];
const DEFAULT_LIMITS: Record<string, { max: number; period: string }> = defaultLimits();
const DEFAULT_USAGE: Record<string, { count: number; resetAt: null }> = defaultUsage();
const round2 = (n: any) => Math.round(Number(n) * 100) / 100;
const isUnlimited = (l: any) => !l || l.period === "unlimited" || Number(l.max) === -1;

/** "1mo", "2w", "30d", "12h", "1y" -> future date; null for unknown/unlimited. */
export function parseDuration(duration: string): Date | null {
  if (!duration || duration === "unlimited") return null;
  const match = duration.match(/^(\d+)\s*(s|m|h|d|w|mo|y)$/i);
  if (!match) return null;
  const value = parseInt(match[1]);
  const unit = match[2].toLowerCase();
  const now = new Date();
  switch (unit) {
    case "s": now.setSeconds(now.getSeconds() + value); break;
    case "m": now.setMinutes(now.getMinutes() + value); break;
    case "h": now.setHours(now.getHours() + value); break;
    case "d": now.setDate(now.getDate() + value); break;
    case "w": now.setDate(now.getDate() + value * 7); break;
    case "mo": now.setMonth(now.getMonth() + value); break;
    case "y": now.setFullYear(now.getFullYear() + value); break;
    default: return null;
  }
  return now;
}

// ---------------------------------------------------------------------------
// Scope
// ---------------------------------------------------------------------------

/** Mongo filter for the users a scope may see. */
async function scopeFilter(scope: Scope): Promise<any> {
  if (scope.kind === "admin") return {};
  const rid = String(scope.reseller._id);
  const tenants: any[] = await User.find({ resellerId: rid, isTenant: true, tenantId: { $ne: null } }).select("tenantId").lean();
  const tenantIds = tenants.map((t) => t.tenantId);
  return { _id: { $ne: scope.reseller._id }, $or: [{ resellerId: rid }, ...(tenantIds.length ? [{ parentTenantId: { $in: tenantIds } }] : [])] };
}

/** Loads a user the scope is allowed to manage, or throws 404. */
async function loadInScope(scope: Scope, userId: string, select?: string): Promise<any> {
  if (!userId || !mongoose.isValidObjectId(userId)) fail("User ID is required");
  const filter = { ...(await scopeFilter(scope)), _id: userId };
  if (scope.kind === "reseller" && String(userId) === String(scope.reseller._id)) fail("User not found", 404);
  const q = User.findOne(filter);
  if (select) q.select(select);
  const user = await q;
  if (!user) fail("User not found", 404);
  return user;
}

/** The reseller's own floors and allowances, shown in its panel. */
export function resellerAllowances(r: any) {
  return {
    name: r.name,
    balance: r.balance || 0,
    maxCustomers: r.maxResellerCustomers || 0,
    priceMarketing: getPriceForCategory(r, "MARKETING"),
    priceUtility: getPriceForCategory(r, "UTILITY"),
    priceAuthentication: getPriceForCategory(r, "AUTHENTICATION"),
    enabledCountries: r.enabledCountries || [],
    maxEnabledCountries: r.maxEnabledCountries || 0,
    outgoingMessageBillingEnabled: r.outgoingMessageBillingEnabled === true,
    pricePerOutgoingMessage: Number(r.pricePerOutgoingMessage ?? 0.5),
    freeOutgoingMessages: Number(r.freeOutgoingMessages ?? 0),
    planExpiry: r.planExpiry || null,
    limits: { ...DEFAULT_LIMITS, ...(r.limits || {}) },
    hideIntegrations: !!r.hideIntegrations,
    disabledIntegrations: Array.isArray(r.disabledIntegrations) ? r.disabledIntegrations : [],
    restApi: r.restApi === true,
    hiddenReportActions: Array.isArray(r.hiddenReportActions) ? r.hiddenReportActions : [],
    sidebar: (() => {
      const e = effectiveSidebar(r);
      return { hidden: e.hiddenSidebarLinks, removed: e.removedSidebarLinks };
    })(),
  };
}

// ---------------------------------------------------------------------------
// List
// ---------------------------------------------------------------------------
export async function listUsers(scope: Scope) {
  await connectDB();
  // Auto-expire any active user whose plan has elapsed
  await User.updateMany({ accountStatus: "active", ...overQuery() }, { accountStatus: "expired" });

  const planNames = new Map([...(await allPlans()).map((p): [string, string] => [p.id, p.name]), [TRIAL_ID, "Free trial"]]);
  const users: any[] = await User.find(await scopeFilter(scope)).select("-password +panelPassword").sort({ createdAt: -1 }).lean();

  // Tenant wallets (sub-users share their tenant's wallet)
  const tenantBalances: Record<string, { balance: number; totalRecharged: number; aiTokens: TokenWallet }> = {};
  for (const u of users) if (u.isTenant && u.tenantId) tenantBalances[u.tenantId] = { balance: u.balance || 0, totalRecharged: u.totalRecharged || 0, aiTokens: readTokens(u) };

  // Names of resellers, so the AllChat admin can see whose customer a user is
  const resellerNames: Record<string, string> = {};
  if (scope.kind === "admin") {
    const ids = [...new Set(users.map((u) => u.resellerId).filter(Boolean))];
    if (ids.length) {
      const rs: any[] = await User.find({ _id: { $in: ids } }).select("name").lean();
      for (const r of rs) resellerNames[String(r._id)] = r.name;
    }
  }
  const customerCounts: Record<string, number> = {};
  if (scope.kind === "admin") {
    const agg = await User.aggregate([{ $match: { resellerId: { $ne: null } } }, { $group: { _id: "$resellerId", n: { $sum: 1 } } }]);
    for (const a of agg) customerCounts[String(a._id)] = a.n;
  }

  const mapped = [];
  for (const u of users) {
    const userLimits = u.limits || {};
    const userUsage = u.usage || {};
    const limits: Record<string, any> = {};
    const usage: Record<string, any> = {};
    for (const resource of LIMITS) {
      limits[resource] = userLimits[resource] || DEFAULT_LIMITS[resource];
      const u0 = userUsage[resource] || DEFAULT_USAGE[resource];
      // A periodic window that has already passed shows as 0 until the next use resets it in the DB.
      usage[resource] = u0.resetAt && new Date() > new Date(u0.resetAt) ? { count: 0, resetAt: null } : u0;
    }

    let subUsersList: { id: string; name: string; under: string | null }[] = [];
    if (u.isTenant && u.tenantId) {
      const subs: any[] = await User.find({ parentTenantId: u.tenantId }).select("name managerId").lean();
      subUsersList = subs.map((s) => ({ id: s._id.toString(), name: s.name, under: s.managerId || null }));
    }

    const sharedWallet = u.parentTenantId ? tenantBalances[u.parentTenantId] : null;

    mapped.push({
      _id: u._id.toString(),
      name: u.name,
      wabaId: u.wabaId || "",
      whatsappPhoneNumberId: u.whatsappPhoneNumberId || "",
      // Never send the real token to the browser
      whatsappAccessToken: maskToken(u.whatsappAccessToken),
      hasRealToken: !!u.whatsappAccessToken,
      balance: sharedWallet ? sharedWallet.balance : u.balance || 0,
      totalRecharged: sharedWallet ? sharedWallet.totalRecharged : u.totalRecharged || 0,
      aiTokens: sharedWallet ? sharedWallet.aiTokens : readTokens(u),
      pricePerMessage: u.pricePerMessage || 0.9,
      priceMarketing: u.priceMarketing ?? u.pricePerMessage ?? 0.9,
      priceUtility: u.priceUtility ?? 0.5,
      priceAuthentication: u.priceAuthentication ?? 0.3,
      outgoingMessageBillingEnabled: u.outgoingMessageBillingEnabled === true,
      pricePerOutgoingMessage: Number(u.pricePerOutgoingMessage ?? 0.5),
      freeOutgoingMessages: Number(u.freeOutgoingMessages ?? 0),
      outgoingMessagesSent: Number(u.outgoingMessagesSent ?? 0),
      accountStatus: u.accountStatus || "active",
      planExpiry: u.planExpiry,
      planDuration: u.planDuration || "",
      planId: u.planId || "",
      planName: planNames.get(u.planId) || "",
      planActivatedAt: u.planActivatedAt,
      suspendedAt: u.suspendedAt,
      suspendedReason: u.suspendedReason || "",
      createdAt: u.createdAt,
      limits,
      usage,
      isTenant: u.isTenant || false,
      tenantId: u.tenantId || null,
      parentTenantId: u.parentTenantId || null,
      maxSubUsers: u.maxSubUsers || 0,
      maxUserLevels: u.maxUserLevels || 0,
      maxDeepUsers: u.maxDeepUsers ?? -1,
      numberMode: u.numberMode || "any",
      numberModeBy: u.numberModeBy || "",
      subUsersList,
      whiteLabel: u.whiteLabel?.enabled ? { enabled: true, appName: u.whiteLabel.appName || "", brandUrl: u.whiteLabel.brandUrl || "" } : null,
      isReseller: !!u.isReseller,
      ...(scope.kind === "admin" ? { hasPanelPassword: !!u.panelPassword, planAccess: planAccessOf(u), minPlanMonths: u.minPlanMonths || 0, prepaid: !!u.prepaid, usesPriceList: !!u.usesPriceList, rechargeAccess: chosenAccess(u), minRecharge: u.minRecharge || 0 } : {}),
      leadAlerts: u.leadAlerts !== false,
      twoFactorEnabled: !!u.twoFactor?.enabled,
      passwordChange: u.passwordChange?.at ? { at: u.passwordChange.at, by: u.passwordChange.by || "" } : null,
      kyc: {
        businessName: u.kyc?.businessName || "",
        gstin: u.kyc?.gstin || "",
        contactName: u.kyc?.contactName || "",
        contactPhone: u.kyc?.contactPhone || "",
        contactEmail: u.kyc?.contactEmail || "",
        address: u.kyc?.address || "",
        verified: !!u.kyc?.verified,
        verifiedAt: u.kyc?.verifiedAt || null,
        verifiedBy: u.kyc?.verifiedBy || "",
        notes: u.kyc?.notes || "",
      },
      termsAcceptedAt: u.termsAccepted?.at || null,
      termsVersion: u.termsAccepted?.version || null,
      maxResellerCustomers: u.maxResellerCustomers || 0,
      resellerCustomers: customerCounts[u._id.toString()] || 0,
      resellerId: u.resellerId || null,
      resellerName: u.resellerId ? resellerNames[u.resellerId] || null : null,
      googleSheetId: u.googleSheetId || null,
      hideIntegrations: u.hideIntegrations || false,
      disabledIntegrations: u.disabledIntegrations || [],
      restApi: u.restApi === true,
      maxEnabledCountries: u.maxEnabledCountries || 0,
      enabledCountries: u.enabledCountries || [],
      hiddenSidebarLinks: currentLocks(u.hiddenSidebarLinks),
      removedSidebarLinks: currentLocks(u.removedSidebarLinks),
      hiddenReportActions: u.hiddenReportActions || [],
    });
  }

  return {
    users: mapped,
    ...(scope.kind === "reseller"
      ? { reseller: { ...resellerAllowances(scope.reseller), countryPrices: await countriesFor(scope.reseller), customers: await User.countDocuments({ resellerId: String(scope.reseller._id) }) } }
      : {}),
  };
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------
export async function createUser(scope: Scope, body: any) {
  await connectDB();
  const name = String(body?.name || "").trim();
  const password = String(body?.password || "");
  if (!name || !password) fail("Username and password are required");
  if (await User.findOne({ name })) fail("Username already exists");

  const weak = passwordProblem(password);
  if (weak) fail(weak);
  const hashed = await hashPassword(password);

  if (scope.kind === "admin") {
    const newUser = await User.create({ name, password: hashed });
    logActivity({ userId: newUser._id.toString(), type: "user_created", status: "success", actorName: actorOf(scope), message: `Account ${name} created by AllChat admin` });
    return { _id: newUser._id.toString(), name: newUser.name };
  }

  const r = scope.reseller;
  const count = await User.countDocuments({ resellerId: String(r._id) });
  if (count >= (r.maxResellerCustomers || 0)) fail(`You can create up to ${r.maxResellerCustomers || 0} customers. Ask AllChat for more.`);

  const a = resellerAllowances(r);
  // A new customer starts with the reseller's own prices and allowances
  const newUser = await User.create({
    name,
    password: hashed,
    resellerId: String(r._id),
    // The reseller pays in advance, so nothing is sent without balance
    prepaid: true,
    priceMarketing: a.priceMarketing,
    priceUtility: a.priceUtility,
    priceAuthentication: a.priceAuthentication,
    enabledCountries: a.enabledCountries,
    maxEnabledCountries: a.maxEnabledCountries,
    outgoingMessageBillingEnabled: a.outgoingMessageBillingEnabled,
    pricePerOutgoingMessage: a.pricePerOutgoingMessage,
    freeOutgoingMessages: 0,
    planExpiry: a.planExpiry,
    limits: a.limits,
    hideIntegrations: a.hideIntegrations,
    disabledIntegrations: a.disabledIntegrations,
    hiddenReportActions: a.hiddenReportActions,
    hiddenSidebarLinks: a.sidebar.hidden,
    removedSidebarLinks: a.sidebar.removed,
  });
  logActivity({ userId: newUser._id.toString(), type: "user_created", status: "success", actorName: r.name, message: `Customer ${name} created by ${r.name}` });
  return { _id: newUser._id.toString(), name: newUser.name };
}

// ---------------------------------------------------------------------------
// Reseller checks
// ---------------------------------------------------------------------------
export async function checkPriceFloors(body: any, r: any) {
  // 0 means "unlimited countries": only allowed when the reseller itself is unlimited
  const ownMax = Number(r.maxEnabledCountries) || 0;
  const custMax = Number(body.maxEnabledCountries) || 0;
  if (body.maxEnabledCountries !== undefined && ownMax > 0 && (custMax === 0 || custMax > ownMax)) {
    fail(`Max allowed countries must be between 1 and ${ownMax}.`);
  }
  const problem = await priceProblem(body, r);
  if (problem) fail(problem);
}

export function checkLimitsAgainst(requested: any, mine: any) {
  for (const key of LIMITS) {
    const req = requested?.[key];
    if (!req) continue;
    const own = mine?.[key];
    if (isUnlimited(own)) continue;
    const label = key.replace(/([A-Z])/g, " $1").toLowerCase();
    if (req.period === "unlimited" || Number(req.max) === -1) fail(`${label}: can't be Unlimited because your own limit is ${own.max} (${own.period}).`);
    if (Number(req.max) > Number(own.max)) fail(`${label}: can't be more than your own limit of ${own.max}.`);
  }
}

// ---------------------------------------------------------------------------
// Update
// ---------------------------------------------------------------------------
export async function updateUser(scope: Scope, body: any) {
  await connectDB();
  const { userId, action } = body || {};
  const user: any = await loadInScope(scope, String(userId || ""));

  // -------------------- Balance taken back, AI tokens given or taken back (AllChat admin only) --------------------
  if (action === "takeBalance" || action === "aiTokens") {
    if (scope.kind !== "admin") fail("Only the AllChat admin can do this.", 403);
    if (user.parentTenantId) fail("This is a sub-user: they share the balance and AI tokens of their main account. Change them there.");
    const id = String(user._id), n = Number(body.amount);
    const done = (message: string) => logActivity({ userId: id, type: "account_changed", status: "success", actorName: actorOf(scope), message: `${message} (by ${actorOf(scope)})` });
    if (action === "takeBalance") {
      const amount = round2(n);
      if (!(amount > 0 && amount <= 1e9)) fail("Write the amount to take away.");
      const taken = await takeBackBalance(id, amount);
      if (!taken) fail("Their balance is less than this amount.");
      done(`Took back ₹${amount.toFixed(2)} of the balance`);
    } else {
      if (!Number.isInteger(n) || !n || Math.abs(n) > 1e10) fail("Write how many tokens.");
      if (!(await changeTokens(id, n))) fail("They have fewer tokens than this.");
      done(`${n > 0 ? "Gave" : "Took back"} ${Math.abs(n).toLocaleString("en-IN")} AI tokens`);
    }
    return { user: { _id: id, name: user.name }, resellerBalance: undefined };
  }
  const reseller = scope.kind === "reseller" ? scope.reseller : null;
  const a = reseller ? resellerAllowances(reseller) : null;

  // The AllChat owner account can't be locked out by mistake
  if (isPlatformAdmin(user.name)) {
    if (body.suspendAccount) fail("The AllChat account can't be suspended.");
    if (body.activatePlan || action === "plan") fail("The AllChat account can't have a plan end date.");
    if (body.name !== undefined && body.name !== null && body.name !== "" && body.name !== user.name) fail("The AllChat account can't be renamed (admin access is tied to its name).");
  }

  // ---------- Reseller-only guards (before anything is changed) ----------
  if (reseller && a) {
    if (action === "billing") await checkPriceFloors(body, reseller);
    if (body.limits && typeof body.limits === "object") checkLimitsAgainst(body.limits, a.limits);
    if (action === "msgBilling") {
      if (a.outgoingMessageBillingEnabled && body.outgoingMessageBillingEnabled === false) {
        fail("Message billing is on for your account, so it must stay on for your customers.");
      }
      if (body.pricePerOutgoingMessage !== undefined && a.outgoingMessageBillingEnabled && round2(body.pricePerOutgoingMessage) < round2(a.pricePerOutgoingMessage)) {
        fail(`Price per message can't be lower than your price of ₹${round2(a.pricePerOutgoingMessage).toFixed(2)}.`);
      }
      if (body.freeOutgoingMessages !== undefined && Number(body.freeOutgoingMessages) > a.freeOutgoingMessages) {
        fail(`Free messages can't be more than your own ${a.freeOutgoingMessages}.`);
      }
      if (body.resetOutgoingMessagesSent === true) fail("Only AllChat can reset the sent message counter.");
    }
    if (body.rechargeAmount !== undefined && Number(body.rechargeAmount) > 0 && user.parentTenantId) {
      fail("This is a sub-user: they share their main account's wallet. Recharge the main account instead.");
    }
  }

  // -------------------- Integrations visibility --------------------
  if (action === "integrations" || body.hideIntegrations !== undefined) {
    user.hideIntegrations = a?.hideIntegrations ? true : body.hideIntegrations;
    user.markModified("hideIntegrations");
  }

  // -------------------- Integration apps (allow / block each app) --------------------
  if (action === "integrationApps" || body.disabledIntegrations !== undefined) {
    const wanted = (Array.isArray(body.disabledIntegrations) ? body.disabledIntegrations : []).filter((x: any) => CONTROLLED_APP_IDS.has(String(x)));
    // Apps AllChat blocked for the reseller stay blocked for its customers
    user.disabledIntegrations = Array.from(new Set([...wanted, ...(a?.disabledIntegrations || [])]));
    user.markModified("disabledIntegrations");
    // A reseller can only pass on what AllChat gave it
    if (body.restApi !== undefined && (!a || a.restApi)) user.restApi = body.restApi === true;
    // Its sub-users get the same
    clearBlockedAppsCache();
  }

  // -------------------- Sidebar visibility --------------------
  if (action === "sidebar" || body.hiddenSidebarLinks !== undefined || body.removedSidebarLinks !== undefined) {
    const clean = (v: any) => (Array.isArray(v) ? Array.from(new Set(v.filter((x: any) => typeof x === "string" && x))) : []) as string[];
    // Pages AllChat turned off for the reseller stay off for its customers
    const removed = Array.from(new Set([...clean(body.removedSidebarLinks), ...(a?.sidebar.removed || [])]));
    user.hiddenSidebarLinks = Array.from(new Set([...clean(body.hiddenSidebarLinks), ...(a?.sidebar.hidden || [])])).filter((l) => !removed.includes(l));
    user.removedSidebarLinks = removed;
    user.markModified("hiddenSidebarLinks");
    user.markModified("removedSidebarLinks");
  }

  // -------------------- Report actions visibility --------------------
  if (action === "reports" || body.hiddenReportActions !== undefined) {
    const wanted = Array.isArray(body.hiddenReportActions) ? body.hiddenReportActions : [];
    user.hiddenReportActions = Array.from(new Set([...wanted, ...(a?.hiddenReportActions || [])]));
    user.markModified("hiddenReportActions");
  }

  // -------------------- Message billing (price + free quota) --------------------
  if (action === "msgBilling") {
    if (body.outgoingMessageBillingEnabled !== undefined) {
      user.outgoingMessageBillingEnabled = Boolean(body.outgoingMessageBillingEnabled);
      user.markModified("outgoingMessageBillingEnabled");
    }
    if (body.pricePerOutgoingMessage !== undefined && body.pricePerOutgoingMessage !== null) {
      user.pricePerOutgoingMessage = Math.max(0, round2(body.pricePerOutgoingMessage) || 0);
      user.markModified("pricePerOutgoingMessage");
    }
    if (body.freeOutgoingMessages !== undefined && body.freeOutgoingMessages !== null && body.freeOutgoingMessages !== "") {
      user.freeOutgoingMessages = Math.max(0, parseInt(String(body.freeOutgoingMessages)) || 0);
      user.markModified("freeOutgoingMessages");
    }
    if (body.resetOutgoingMessagesSent === true) {
      user.outgoingMessagesSent = 0;
      user.markModified("outgoingMessagesSent");
    }
  }

  // -------------------- Business details (know your customer) --------------------
  if (action === "kyc") {
    const k = body.kyc || {};
    const str = (v: any, max = 200) => String(v ?? "").trim().slice(0, max);
    const wasVerified = !!user.kyc?.verified;
    const verified = !!k.verified;
    user.set("kyc", {
      businessName: str(k.businessName),
      gstin: str(k.gstin, 30).toUpperCase(),
      contactName: str(k.contactName),
      contactPhone: str(k.contactPhone, 30),
      contactEmail: str(k.contactEmail, 120),
      address: str(k.address, 400),
      notes: str(k.notes, 1000),
      verified,
      verifiedAt: verified ? (wasVerified ? user.kyc?.verifiedAt || new Date() : new Date()) : null,
      verifiedBy: verified ? (wasVerified ? user.kyc?.verifiedBy || actorOf(scope) : actorOf(scope)) : "",
    });
  }

  // -------------------- Reset two-factor authentication (lost phone) --------------------
  if (action === "reset2fa") {
    user.set("twoFactor", { enabled: false, secret: null, pendingSecret: null, recoveryCodes: [], enabledAt: null });
  }

  // -------------------- Google disconnect --------------------
  if (action === "disconnectGoogle" || body.disconnectGoogle === true) {
    user.googleSheetId = undefined;
    user.googleTokens = undefined;
    user.markModified("googleSheetId");
    user.markModified("googleTokens");
  }

  // -------------------- Tenancy --------------------
  if (body.isTenant !== undefined) {
    if (reseller && user.parentTenantId && body.isTenant) fail("A sub-user can't become a main account.");
    user.isTenant = body.isTenant;
    if (body.isTenant && !user.tenantId) user.tenantId = new mongoose.Types.ObjectId().toString();
    user.markModified("isTenant");
  }
  if (body.maxSubUsers !== undefined) user.maxSubUsers = Math.max(0, Number(body.maxSubUsers) || 0);
  // The tree of users: levels below the main account (0 = no limit) and users below its sub-users (-1 = no limit)
  if (body.maxUserLevels !== undefined) user.maxUserLevels = Math.min(50, Math.max(0, Math.floor(Number(body.maxUserLevels) || 0)));
  if (body.maxDeepUsers !== undefined) user.maxDeepUsers = Number(body.maxDeepUsers) >= 0 ? Math.floor(Number(body.maxDeepUsers)) : -1;

  // -------------------- Panel password (AllChat admin only) --------------------
  if (action === "panelPassword") {
    if (scope.kind !== "admin") fail("Only the AllChat admin can set this.", 403);
    if (!user.isReseller && !user.isTenant) fail("Only resellers and main accounts have a panel.");
    const next = String(body.panelPassword || "");
    const weak = next ? passwordProblem(next) : "";
    if (weak) fail(weak);
    await setPanelPassword(String(user._id), next);
  }

  // -------------------- "Add balance" button in their Settings (AllChat admin only) --------------------
  if (action === "rechargeAccess") {
    if (scope.kind !== "admin") fail("Only the AllChat admin can set this.", 403);
    if (!RECHARGE_ACCESS.includes(body.rechargeAccess)) fail("Choose show, disable or hide.");
    user.rechargeAccess = body.rechargeAccess;
  }

  // Buying plans themselves (AllChat admin only)
  if (action === "planAccess") {
    if (scope.kind !== "admin") fail("Only the AllChat admin can set this.", 403);
    if (!PLAN_ACCESS.includes(body.planAccess)) fail("Choose show, disable or hide.");
    user.planAccess = body.planAccess;
  }

  // India from the price list too (AllChat admin only)
  if (action === "usesPriceList") {
    if (scope.kind !== "admin") fail("Only the AllChat admin can set this.", 403);
    if (typeof body.usesPriceList !== "boolean") fail("Choose yes or no.");
    user.usesPriceList = body.usesPriceList;
  }

  // Campaigns need the full price in the balance (AllChat admin only)
  if (action === "prepaid") {
    if (scope.kind !== "admin") fail("Only the AllChat admin can set this.", 403);
    if (typeof body.prepaid !== "boolean") fail("Choose on or off.");
    user.prepaid = body.prepaid;
  }

  // The shortest plan they may buy (AllChat admin only): 0 = the rule for everyone
  if (action === "minPlanMonths") {
    if (scope.kind !== "admin") fail("Only the AllChat admin can set this.", 403);
    const m = Number(body.minPlanMonths);
    if (m !== 0 && !(TERMS as readonly number[]).includes(m)) fail("Choose 3, 6 or 12 months.");
    user.minPlanMonths = m;
  }

  // The least they may add at once (AllChat admin only): 0 = usual, 1 = any amount
  if (action === "minRecharge") {
    if (scope.kind !== "admin") fail("Only the AllChat admin can set this.", 403);
    const min = Number(body.minRecharge);
    if (!Number.isInteger(min) || min < 0 || min > MAX_RECHARGE) fail(`Enter a full amount up to ₹${MAX_RECHARGE.toLocaleString("en-IN")}.`);
    user.minRecharge = min;
  }

  // -------------------- New lead alerts --------------------
  if (action === "leadAlerts") {
    if (typeof body.leadAlerts !== "boolean") fail("Choose on or off.");
    if (reseller && reseller.leadAlerts === false && body.leadAlerts) fail("New lead alerts are switched off for your own account, so you can't give them to a customer.", 403);
    user.leadAlerts = body.leadAlerts;
  }

  // Same number or own number: for a main account's whole team, or for a sub-user and everyone below
  const newRule = body.numberMode !== undefined && cleanMode(body.numberMode) !== cleanMode(user.numberMode);
  if (newRule) {
    if (reseller && user.numberModeBy === "admin") fail("AllChat set the WhatsApp number rule of this account, so you can't change it.", 403);
    user.numberMode = cleanMode(body.numberMode);
    user.numberModeBy = user.numberMode === "any" ? "" : reseller ? "reseller" : "admin";
  }

  // -------------------- Reseller settings (AllChat admin only) --------------------
  if (scope.kind === "admin" && action === "reseller") {
    user.isReseller = !!body.isReseller;
    user.maxResellerCustomers = Math.max(0, Number(body.maxResellerCustomers) || 0);
  }

  // -------------------- Billing (prices + recharge + country pricing) --------------------
  let rechargeAppliedAmount = 0;
  if (action === "billing") {
    if (body.priceMarketing !== undefined && body.priceMarketing !== null) user.priceMarketing = round2(body.priceMarketing);
    if (body.priceUtility !== undefined && body.priceUtility !== null) user.priceUtility = round2(body.priceUtility);
    if (body.priceAuthentication !== undefined && body.priceAuthentication !== null) user.priceAuthentication = round2(body.priceAuthentication);
    if (body.pricePerMessage !== undefined && body.pricePerMessage !== null) user.pricePerMessage = round2(body.pricePerMessage);

    if (body.rechargeAmount !== undefined && body.rechargeAmount !== null && Number(body.rechargeAmount) > 0) {
      const amount = round2(body.rechargeAmount);
      if (reseller) {
        // Take the same amount from the reseller's wallet, only if it has enough (atomic)
        const paid = await User.findOneAndUpdate(
          { _id: reseller._id, balance: { $gte: amount } },
          { $inc: { balance: -amount } },
          { new: true }
        );
        if (!paid) fail(`Not enough balance in your wallet. You have ₹${round2(reseller.balance || 0).toFixed(2)}.`);
        reseller.balance = paid.balance;
        await Transaction.create({
          userId: reseller._id,
          type: "debit",
          amount,
          description: `Recharged customer ${user.name}`,
          status: "success",
          metadata: { method: "reseller", customerId: String(user._id), newBalance: paid.balance },
        }).catch((e: any) => console.error("Failed to log reseller debit:", e));
      }
      rechargeAppliedAmount = amount; // added below, inside the database
    }

    if (body.maxEnabledCountries !== undefined) user.maxEnabledCountries = Number(body.maxEnabledCountries) || 0;
    if (body.enabledCountries !== undefined && Array.isArray(body.enabledCountries)) {
      user.enabledCountries = body.enabledCountries.map((c: any) => ({
        name: String(c.name || ""),
        code: String(c.code || "").replace(/\D/g, ""),
        priceMarketing: Number(c.priceMarketing) || 0,
        priceUtility: Number(c.priceUtility) || 0,
        priceAuthentication: Number(c.priceAuthentication) || 0,
      }));
      user.markModified("enabledCountries");
    }
  }

  // -------------------- Plan activation/clear --------------------
  const planCap: Date | null = a?.planExpiry ? new Date(a.planExpiry) : null;
  let planBefore: Before | null = null;
  if (body.activatePlan || body.clearPlan) planBefore = snapshot(user);
  if (body.activatePlan && body.planId) {
    if (scope.kind !== "admin") fail("Only the AllChat admin can give a named plan.", 403);
    if (user.parentTenantId) fail("Give the plan to the main account. Its users follow it.");
    const plans = await allPlans();
    const next = plans.find((p) => p.id === body.planId);
    if (!next) return fail("Plan not found");
    // The same plan again only gets a new date, so extras stay
    if (next.id !== user.planId) for (const [k, v] of Object.entries(planFields(user, next, plans.find((p) => p.id === user.planId)))) user.set(k, v);
  }
  if (body.activatePlan && body.planDuration) {
    let expiry = parseDuration(body.planDuration);
    if (reseller && planCap && (!expiry || expiry > planCap)) expiry = planCap; // can't outlast the reseller's plan
    user.planDuration = body.planDuration;
    user.planActivatedAt = new Date();
    user.planExpiry = expiry;
    user.trialWaiting = false;
    user.accountStatus = expiry && expiry < new Date() ? "expired" : "active";
    user.suspendedAt = null;
    user.suspendedReason = null;
  }
  if (body.clearPlan) {
    user.planDuration = null;
    user.planId = "";
    user.planActivatedAt = null;
    user.planExpiry = reseller && planCap ? planCap : null;
    user.accountStatus = "active";
  }

  // -------------------- Credentials --------------------
  if (body.name !== undefined && body.name !== null && body.name !== "" && body.name !== user.name) {
    if (await User.exists({ name: body.name, _id: { $ne: user._id } })) fail("That username is already taken");
    user.name = body.name;
  }
  if (body.password !== undefined && body.password !== null && body.password !== "") {
    const weak = passwordProblem(String(body.password));
    if (weak) fail(weak);
    user.password = await hashPassword(String(body.password));
    user.passwordChange = { at: new Date(), by: actorOf(scope) };
  }
  if (body.whatsappAccessToken !== undefined && body.whatsappAccessToken !== null && body.whatsappAccessToken !== "") user.whatsappAccessToken = body.whatsappAccessToken;
  if (body.whatsappPhoneNumberId !== undefined) user.whatsappPhoneNumberId = body.whatsappPhoneNumberId?.trim() || null;
  if (body.wabaId !== undefined) user.wabaId = body.wabaId?.trim() || null;

  // -------------------- Account status --------------------
  if (body.suspendAccount) {
    user.accountStatus = "suspended";
    user.suspendedAt = new Date();
    user.suspendedReason = body.suspendReason || (reseller ? `Suspended by ${reseller.name}` : "Suspended by admin");
  }
  if (body.reactivateAccount) {
    user.accountStatus = "active";
    user.suspendedAt = null;
    user.suspendedReason = null;
  }

  // -------------------- Resource limits --------------------
  if (body.limits && typeof body.limits === "object") {
    const currentLimits = user.limits || {};
    const newLimits: any = {};
    for (const resource of LIMITS) {
      if (body.limits[resource] !== undefined) {
        const { max, period } = body.limits[resource];
        newLimits[resource] = {
          max: period === "unlimited" ? -1 : Math.max(0, Number(max) || 0),
          period: ["day", "month", "year", "total", "unlimited"].includes(period) ? period : "unlimited",
        };
      } else {
        newLimits[resource] = currentLimits[resource] || DEFAULT_LIMITS[resource];
      }
    }
    user.limits = newLimits;
    user.markModified("limits");

    // When a limit's period changes, restart its window so the reset date matches the new period.
    const usageNow = user.usage || {};
    let usageChanged = false;
    for (const resource of LIMITS) {
      const oldPeriod = currentLimits[resource]?.period;
      const newPeriod = newLimits[resource]?.period;
      if (oldPeriod !== newPeriod) {
        usageNow[resource] = { count: usageNow[resource]?.count || 0, resetAt: getNextResetDate(newPeriod) };
        usageChanged = true;
      }
    }
    if (usageChanged) {
      user.usage = usageNow;
      user.markModified("usage");
    }
  }

  // -------------------- Reset usage --------------------
  if (body.resetUsage && typeof body.resetUsage === "object") {
    const currentUsage = user.usage || {};
    const currentLimits = user.limits || {};
    const newUsage: any = {};
    for (const resource of LIMITS) newUsage[resource] = currentUsage[resource] || DEFAULT_USAGE[resource];
    for (const resource of Object.keys(body.resetUsage)) {
      if (body.resetUsage[resource] && LIMITS.includes(resource)) {
        newUsage[resource] = { count: 0, resetAt: getNextResetDate(currentLimits[resource]?.period || "unlimited") };
      }
    }
    user.usage = newUsage;
    user.markModified("usage");
  }
  if (body.resetAllUsage) {
    const currentLimits = user.limits || {};
    const newUsage: any = {};
    for (const resource of LIMITS) newUsage[resource] = { count: 0, resetAt: getNextResetDate(currentLimits[resource]?.period || "unlimited") };
    user.usage = newUsage;
    user.markModified("usage");
  }

  try {
    await user.save();
    if (planBefore) await syncTeam(String(user._id), planBefore);
    // Another plan, no plan or a suspended account: auto-pay must not take money for the old one
    if (body.suspendAccount || (planBefore && planBefore.planId !== (user.planId || ""))) await stopAutoPay(String(user._id)).catch((e) => console.error("[admin] auto-pay:", e?.message));
    // Other prices for a reseller: its customers never pay less
    if (user.isReseller && (action === "billing" || action === "usesPriceList")) await liftCustomerPrices(String(user._id)).catch((e) => console.error("[admin] reseller prices:", e?.message));
    if (rechargeAppliedAmount > 0) {
      const filled: any = await User.findOneAndUpdate({ _id: user._id }, { $inc: { balance: rechargeAppliedAmount, totalRecharged: rechargeAppliedAmount } }, { returnDocument: "after" }).select("balance totalRecharged").lean();
      user.balance = round2(filled?.balance);
      user.totalRecharged = round2(filled?.totalRecharged);
    }
  if (newRule && (user.isTenant || user.parentTenantId)) await applyRule(user);
  } catch (e) {
    // Saving failed after the reseller paid: give the money back
    if (reseller && rechargeAppliedAmount > 0) {
      await User.updateOne({ _id: reseller._id }, { $inc: { balance: rechargeAppliedAmount } }).catch(() => {});
    }
    throw e;
  }

  if (rechargeAppliedAmount > 0) {
    await Transaction.create({
      userId: user._id,
      type: "recharge",
      amount: rechargeAppliedAmount,
      description: reseller ? `Wallet recharge by ${reseller.name}` : "Wallet recharge by admin",
      status: "success",
      createdAt: new Date(),
      metadata: { method: reseller ? "reseller" : "admin", newBalance: user.balance },
    }).catch((e: any) => console.error("Failed to log recharge transaction:", e));
  }

  logActivity({
    userId: String(user._id),
    type: action === "billing" && rechargeAppliedAmount > 0 ? "recharge" : "account_changed",
    status: "success",
    actorName: actorOf(scope),
    message: `${describeChange(action, body, rechargeAppliedAmount)} (by ${actorOf(scope)})`,
  });

  const safe: any = user.toObject();
  delete safe.password;
  delete safe.panelPassword;
  delete safe.twoFactor;
  delete safe.googleTokens;
  delete safe.whiteLabel; // holds the encrypted app secrets
  if (safe.whatsappAccessToken) safe.whatsappAccessToken = maskToken(safe.whatsappAccessToken);
  return { user: safe, resellerBalance: reseller ? reseller.balance || 0 : undefined };
}

// ---------------------------------------------------------------------------
// Delete
// ---------------------------------------------------------------------------
/** Deletes only the account (the AllChat admin can restore it), or with `allData` everything the user has in AllChat. */
export async function deleteUser(scope: Scope, userId: string, allData?: { confirm: string }) {
  await connectDB();
  const target: any = await loadInScope(scope, userId, "_id name");
  if (isPlatformAdmin(target.name)) fail("The AllChat account can't be deleted.");
  if (allData && scope.kind !== "admin") fail("Only the AllChat admin can delete a user's data.", 403);
  if (allData && allData.confirm !== target.name) fail("Type the username exactly to delete all its data.");
  try {
    await removeAccount(userId, { mode: allData ? "all" : "user", by: actorOf(scope), message: `Account ${target.name} deleted by ${actorOf(scope)}${allData ? ", with all data" : ""}` });
  } catch (e) {
    if (e instanceof DeletionError) fail(e.message, e.status);
    throw e;
  }
}

/** True when the scope may see this user's logs. */
export async function canAccessUser(scope: Scope, userId: string): Promise<boolean> {
  try {
    await loadInScope(scope, userId, "_id");
    return true;
  } catch {
    return false;
  }
}
