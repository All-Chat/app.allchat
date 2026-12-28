/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * A tenant manages ITS OWN sub-users here (the admin panel manages everyone).
 * A tenant can set each sub-user's usage limits and sidebar access, but never
 * beyond its own: a limited resource can't be given more (or unlimited), and
 * pages the admin turned off for the tenant stay off for its sub-users.
 */
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import { refreshShared, setShared, shareable, sharedIds } from "@/lib/shared-numbers";
import { removeAccount } from "@/lib/user-deletion";
import { panelLocked } from "@/lib/panel-password";
import { applyRule, cleanMode, giveByRule, ruleOf, setFromPanel, teamRules } from "@/lib/number-rule";
import { canGoDeeper, capTeamOf, capToManager, fillPaths, freeSlots, isManager, levelOf, managedBy } from "@/lib/team-levels";
import { LIMIT_RESOURCES, firstLimit, LIMIT_PERIODS, defaultLimits } from "@/lib/limitResources";
import { cleanSidebarLists, currentLocks, effectiveSidebar } from "@/lib/sidebar-access";
import { logActivity } from "@/lib/activity";
import { checkLimit } from "@/lib/limits";
import { missing } from "@/lib/rights";
import { cleanRights } from "@/lib/rights-list";
import { hashPassword, passwordProblem } from "@/lib/passwords";

type Limit = { max: number; period: string };

/** Report buttons a sub-user can be allowed or denied (same keys as the AllChat admin panel). */
const REPORT_ACTIONS = ["brief", "loadSheet", "generateReport", "downloadExcel"];

/** "1mo", "2w", "30d", "1y" -> future date; null for unknown input. */
function parseDuration(duration: string): Date | null {
  const m = String(duration || "").match(/^(\d{1,4})\s*(d|w|mo|y)$/i);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  const d = new Date();
  const unit = m[2].toLowerCase();
  if (unit === "d") d.setDate(d.getDate() + n);
  else if (unit === "w") d.setDate(d.getDate() + n * 7);
  else if (unit === "mo") d.setMonth(d.getMonth() + n);
  else d.setFullYear(d.getFullYear() + n);
  return d;
}

/**
 * Who manages users here: the main account (everyone in the team), or a user below it who may have users of its own
 * (everyone in that branch). `tenant` is the one asking: nobody can give more than they have themselves.
 */
async function tenantContext(namesOnly = false) {
  const session: any = await getServerSession(authOptions);
  const u = session?.user;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  await connectDB();
  const tenant: any = await User.findById(u.id);
  if (!tenant) return { error: NextResponse.json({ error: "Account not found" }, { status: 404 }) };
  const isMain = !!tenant.isTenant && !!tenant.tenantId;
  if (!isMain && !isManager(tenant)) return { error: NextResponse.json({ error: "Only the main account can manage users." }, { status: 403 }) };
  // The account's own panel password; someone above who opened this dashboard is not asked
  const own = !u.originalId || String(u.originalId) === String(u.id);
  if (isMain && own && !namesOnly && (await panelLocked(String(u.id)))) return { error: NextResponse.json({ error: "Enter the panel password again: reload this page.", code: "panel" }, { status: 403 }) };
  const tenantKey = String(isMain ? tenant.tenantId : tenant.parentTenantId);
  const main: any = isMain ? tenant : await User.findOne({ tenantId: tenantKey, isTenant: true });
  if (!main) return { error: NextResponse.json({ error: "Your main account was not found." }, { status: 404 }) };
  await fillPaths(tenantKey);
  return { tenant, tenantKey, isMain, main, mine: managedBy(tenant, tenantKey) };
}

const isUnlimited = (l: any) => !l || l.period === "unlimited" || Number(l.max) === -1;

/** Validate requested limits against the tenant's own. Returns the clean limits or an error message. */
function checkLimits(requested: any, tenantLimits: any): { limits?: Record<string, Limit>; error?: string } {
  const out: Record<string, Limit> = {};
  for (const key of LIMIT_RESOURCES) {
    const req = requested?.[key] || firstLimit(key);
    const period = (LIMIT_PERIODS as readonly string[]).includes(req.period) ? req.period : "unlimited";
    const max = period === "unlimited" ? -1 : Math.max(0, Math.floor(Number(req.max) || 0));
    const mine = tenantLimits?.[key];
    if (!isUnlimited(mine)) {
      if (period === "unlimited") return { error: `${key}: can't be Unlimited because your own limit is ${mine.max} (${mine.period}).` };
      if (max > Number(mine.max)) return { error: `${key}: can't be more than your own limit of ${mine.max}.` };
    }
    out[key] = { max, period };
  }
  return { limits: out };
}

/** ?names=1: only ids and names, to pick someone for a lead; works without the panel password. */
export async function GET(req: Request) {
  try {
    const namesOnly = new URL(req.url).searchParams.get("names") === "1";
    const ctx = await tenantContext(namesOnly);
    if (ctx.error) return ctx.error;
    if (namesOnly) {
      const list: any[] = await User.find(ctx.mine).select("name").sort({ createdAt: -1 }).lean();
      return NextResponse.json({ success: true, users: list.map((x) => ({ _id: String(x._id), name: x.name })) });
    }
    const { tenant, tenantKey, isMain, main, mine } = ctx;
    const free = await freeSlots(main, tenant, tenantKey);
    const ruleBy = await teamRules(main, tenantKey);

    const subUsers: any[] = await User.find(mine)
      .select("name accountStatus suspendedReason limits usage whatsappNumbers whatsappPhoneNumberId tenantHiddenSidebarLinks tenantRemovedSidebarLinks hiddenSidebarLinks removedSidebarLinks planExpiry hideIntegrations hiddenReportActions createdAt managerId managerPath userSlots numberMode numberModeBy noRights")
      .sort({ createdAt: -1 })
      .lean();

    return NextResponse.json({
      success: true,
      users: subUsers.map((s) => ({
        _id: String(s._id),
        name: s.name,
        // Added by a sub-user, and how many users this one may add
        managerId: s.managerId || null,
        managerPath: s.managerPath || [],
        userSlots: s.userSlots || 0,
        level: levelOf(s),
        // Same number or own number: the rule that counts, and whether it is set higher up or by the admin
        numberRule: (() => {
          const r = ruleBy(s);
          const here = !!r.from && String(r.from._id) === String(s._id);
          return { mode: r.mode, locked: !!r.from && (!here || setFromPanel(s)), from: r.from && !here ? r.from.name : "" };
        })(),
        canHaveUsers: canGoDeeper(main, levelOf(s)),
        accountStatus: s.accountStatus || "active",
        suspendedReason: s.suspendedReason || null,
        limits: { ...defaultLimits(), ...(s.limits || {}) },
        usage: s.usage || {},
        sharedNumbers: sharedIds(s, tenant._id),
        numbers: (s.whatsappNumbers || []).length || (s.whatsappPhoneNumberId ? 1 : 0),
        // What this tenant set; the admin's own lists for the user are shown as locked
        sidebar: { disabled: currentLocks(s.tenantHiddenSidebarLinks), removed: currentLocks(s.tenantRemovedSidebarLinks) },
        adminSidebar: { disabled: currentLocks(s.hiddenSidebarLinks), removed: currentLocks(s.removedSidebarLinks) },
        planExpiry: s.planExpiry || null,
        hideIntegrations: !!s.hideIntegrations,
        hiddenReportActions: Array.isArray(s.hiddenReportActions) ? s.hiddenReportActions : [],
        noRights: s.noRights || [],
        createdAt: s.createdAt || null,
      })),
      // Your own numbers, to give to users
      myNumbers: shareable(tenant),
      isMain,
      myId: String(tenant._id),
      // The rule new users start with
      newUserRule: ruleBy(tenant).mode,
      // The main account's rule for its whole team
      teamRule: isMain ? { mode: cleanMode(main.numberMode), locked: setFromPanel(main) } : null,
      freeSlots: free,
      // The most users this account can give someone else
      mySlots: isMain ? tenant.maxSubUsers || 0 : tenant.userSlots || 0,
      maxSubUsers: subUsers.length + free,
      currentSubUsersCount: subUsers.length,
      tenantLimits: { ...defaultLimits(), ...(tenant.limits || {}) },
      // The tenant's own plan and permissions: sub-users can never get more than these
      tenantPlanExpiry: tenant.planExpiry || null,
      tenantHideIntegrations: !!tenant.hideIntegrations,
      tenantHiddenReportActions: Array.isArray(tenant.hiddenReportActions) ? tenant.hiddenReportActions : [],
      // Pages the admin turned off for the tenant itself (locked for every sub-user)
      tenantSidebar: (() => {
        const e = effectiveSidebar(tenant, isMain ? null : main);
        return { disabled: e.hiddenSidebarLinks, removed: e.removedSidebarLinks };
      })(),
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await tenantContext();
    if (ctx.error) return ctx.error;
    const { tenant, tenantKey, isMain, main } = ctx;

    const body = await req.json().catch(() => ({}));
    const name = String(body?.name || "").trim();
    const password = String(body?.password || "");
    if (!name || !password) return NextResponse.json({ error: "Username and password are required" }, { status: 400 });
    const weak = passwordProblem(password);
    if (weak) return NextResponse.json({ error: weak }, { status: 400 });
    if (await User.exists({ name })) return NextResponse.json({ error: "That username is already taken" }, { status: 400 });

    if (!canGoDeeper(main, levelOf(tenant))) return NextResponse.json({ error: "You can't add users. Your plan does not allow it." }, { status: 400 });
    if ((await freeSlots(main, tenant, tenantKey)) < 1) {
      return NextResponse.json({ error: isMain ? `Limit reached. Your account can have ${tenant.maxSubUsers || 0} users in total.` : "You can't add more users. Ask the person who manages your account for more." }, { status: 400 });
    }

    const checked = checkLimits(body?.limits, tenant.limits || {});
    if (checked.error) return NextResponse.json({ error: checked.error }, { status: 400 });
    const sidebar = cleanSidebarLists(body?.sidebar?.disabled, body?.sidebar?.removed);

    const created: any = new User({
      name,
      password: await hashPassword(password),
      parentTenantId: tenantKey,
      managerId: isMain ? null : String(tenant._id),
      managerPath: isMain ? [] : [...(tenant.managerPath || []), String(tenant._id)],
      isTenant: false,
      accountStatus: "active",
      balance: 0,
      limits: checked.limits,
      tenantHiddenSidebarLinks: sidebar.disabled,
      tenantRemovedSidebarLinks: sidebar.removed,
      // Start with the owner's plan and permissions; the owner can narrow them later
      planExpiry: tenant.planExpiry || null,
      hideIntegrations: !!tenant.hideIntegrations,
      hiddenReportActions: Array.isArray(tenant.hiddenReportActions) ? tenant.hiddenReportActions : [],
      noRights: missing(tenant),
    });

    if (!isMain) capToManager(created, tenant);
    const rule = (await teamRules(main, tenantKey))(tenant).mode;
    if (rule !== "own" && Array.isArray(body?.numbers) && body.numbers.length) setShared(tenant, created, body.numbers.map(String));
    giveByRule(tenant, created, rule);
    await created.save();

    logActivity({ userId: String(created._id), type: "user_created", status: "success", actorName: tenant.name, message: `Sub-user ${created.name} created by ${tenant.name}` });
    return NextResponse.json({ success: true, user: { _id: String(created._id), name: created.name } });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const ctx = await tenantContext();
    if (ctx.error) return ctx.error;
    const { tenant, tenantKey, isMain, main, mine } = ctx;

    const body = await req.json().catch(() => ({}));
    const { userId, action } = body || {};
    if (action === "teamNumberMode") {
      if (!isMain) return NextResponse.json({ error: "Only the main account can set this." }, { status: 403 });
      if (setFromPanel(tenant)) return NextResponse.json({ error: "Your admin set this, so you can't change it." }, { status: 403 });
      tenant.numberMode = cleanMode(body.mode);
      tenant.numberModeBy = "";
      await tenant.save();
      await applyRule(tenant);
      return NextResponse.json({ success: true });
    }
    if (!userId) return NextResponse.json({ error: "User ID is required" }, { status: 400 });

    const subUser: any = mongoose.isValidObjectId(userId) ? await User.findOne({ ...mine, _id: userId }) : null;
    if (!subUser) return NextResponse.json({ error: "User not found" }, { status: 404 });

    if (action === "limits") {
      const checked = checkLimits(body.limits, tenant.limits || {});
      if (checked.error) return NextResponse.json({ error: checked.error }, { status: 400 });
      subUser.limits = checked.limits;
      subUser.markModified("limits");
    } else if (action === "resetUsage") {
      const key = String(body.resource || "");
      if ((LIMIT_RESOURCES as readonly string[]).includes(key)) {
        subUser.set(`usage.${key}`, { count: 0, resetAt: null });
      }
    } else if (action === "sidebar") {
      const s = cleanSidebarLists(body.sidebar?.disabled, body.sidebar?.removed);
      subUser.tenantHiddenSidebarLinks = s.disabled;
      subUser.tenantRemovedSidebarLinks = s.removed;
      subUser.markModified("tenantHiddenSidebarLinks");
      subUser.markModified("tenantRemovedSidebarLinks");
    } else if (action === "rights") {
      if (!(await checkLimit(String(main._id), "teamRights")).allowed) return NextResponse.json({ error: "Your plan does not include rights for team members. Contact your admin to add it." }, { status: 403 });
      // Nobody can give a right they don't have themselves
      subUser.noRights = [...new Set([...cleanRights(body.noRights), ...missing(tenant)])];
      subUser.markModified("noRights");
    } else if (action === "status") {
      if (body.suspend) {
        subUser.accountStatus = "suspended";
        subUser.suspendedReason = String(body.suspendReason || "Suspended by your account owner").slice(0, 200);
      } else {
        subUser.accountStatus = "active";
        subUser.suspendedReason = null;
      }
    } else if (action === "plan") {
      // A sub-user's plan can't outlast the account owner's own plan
      const cap: Date | null = tenant.planExpiry ? new Date(tenant.planExpiry) : null;
      let expiry: Date | null;
      if (body.duration === "unlimited") expiry = null;
      else if (body.expiry) expiry = new Date(body.expiry);
      else expiry = parseDuration(body.duration);
      if (body.duration !== "unlimited" && (!expiry || isNaN(expiry.getTime()))) {
        return NextResponse.json({ error: "Choose a valid plan length or date" }, { status: 400 });
      }
      if (cap && (!expiry || expiry > cap)) expiry = cap;
      subUser.planExpiry = expiry;
      if (subUser.accountStatus === "expired" && (!expiry || expiry > new Date())) subUser.accountStatus = "active";
    } else if (action === "integrations") {
      // Can't show Integrations to a sub-user if the admin hid them for the owner
      subUser.hideIntegrations = tenant.hideIntegrations ? true : !!body.hideIntegrations;
    } else if (action === "reports") {
      const own: string[] = Array.isArray(tenant.hiddenReportActions) ? tenant.hiddenReportActions : [];
      const wanted: string[] = Array.isArray(body.hiddenReportActions) ? body.hiddenReportActions : [];
      subUser.hiddenReportActions = Array.from(new Set([...wanted.filter((k) => REPORT_ACTIONS.includes(k)), ...own]));
      subUser.markModified("hiddenReportActions");
    } else if (action === "userSlots") {
      const slots = Math.max(0, Math.floor(Number(body.slots) || 0));
      if (slots && !canGoDeeper(main, levelOf(subUser))) return NextResponse.json({ error: "This user can't add users. Your plan does not allow it." }, { status: 400 });
      subUser.userSlots = Math.min(slots, isMain ? tenant.maxSubUsers || 0 : tenant.userSlots || 0);
    } else if (action === "numberMode") {
      const byId = await User.find({ parentTenantId: tenantKey, _id: { $in: subUser.managerPath || [] } }).select("name numberMode managerPath").lean();
      const above = ruleOf([main, ...byId.sort((a: any, b: any) => (a.managerPath?.length || 0) - (b.managerPath?.length || 0))]);
      if (above.from || setFromPanel(subUser)) return NextResponse.json({ error: "This is set higher up, so you can't change it here." }, { status: 403 });
      subUser.numberMode = cleanMode(body.mode);
      subUser.numberModeBy = "";
    } else if (action === "numbers") {
      if (!Array.isArray(body.numbers)) return NextResponse.json({ error: "Choose the numbers to share" }, { status: 400 });
      if (body.numbers.length && (await teamRules(main, tenantKey))(subUser).mode === "own") return NextResponse.json({ error: "This user must use their own number, so you can't share one." }, { status: 400 });
      setShared(tenant, subUser, body.numbers.map(String));
    } else if (action === "credentials") {
      const name = String(body.name || "").trim();
      const password = String(body.password || "");
      if (name && name !== subUser.name) {
        if (await User.exists({ name, _id: { $ne: subUser._id } })) return NextResponse.json({ error: "That username is already taken" }, { status: 400 });
        subUser.name = name;
      }
      if (password) {
        const weak = passwordProblem(password);
        if (weak) return NextResponse.json({ error: weak }, { status: 400 });
        subUser.password = await hashPassword(password);
        subUser.passwordChange = { at: new Date(), by: tenant.name };
      }
    } else {
      return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }

    // Nobody has more than the user directly above them
    const manager: any = !subUser.managerId ? null : subUser.managerId === String(tenant._id) ? tenant : await User.findById(subUser.managerId);
    if (manager) capToManager(subUser, manager);
    await subUser.save();
    await capTeamOf(subUser);
    if (action === "numbers") await refreshShared(subUser._id);
    if (action === "numberMode") await applyRule(subUser);
    logActivity({ userId: String(subUser._id), type: "account_changed", status: "success", actorName: tenant.name, message: `Sub-user ${action} changed by ${tenant.name}` });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const ctx = await tenantContext();
    if (ctx.error) return ctx.error;
    const userId = new URL(req.url).searchParams.get("userId");
    if (!userId) return NextResponse.json({ error: "User ID is required" }, { status: 400 });
    const subUser: any = mongoose.isValidObjectId(userId) ? await User.findOne({ ...ctx.mine, _id: userId }).select("name") : null;
    if (!subUser) return NextResponse.json({ error: "User not found" }, { status: 404 });
    await removeAccount(String(subUser._id), { mode: "user", by: ctx.tenant.name, message: `Sub-user ${subUser.name} deleted by ${ctx.tenant.name}` });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
