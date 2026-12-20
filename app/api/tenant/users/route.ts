/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * A tenant manages ITS OWN sub-users here (the admin panel manages everyone).
 * A tenant can set each sub-user's usage limits and sidebar access, but never
 * beyond its own: a limited resource can't be given more (or unlimited), and
 * pages the admin turned off for the tenant stay off for its sub-users.
 */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import { LIMIT_RESOURCES, LIMIT_PERIODS, defaultLimits } from "@/lib/limitResources";
import { cleanSidebarLists, effectiveSidebar } from "@/lib/sidebar-access";
import { logActivity } from "@/lib/activity";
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

async function tenantContext() {
  const session: any = await getServerSession(authOptions);
  const u = session?.user;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  // While a tenant is viewing a sub-user's dashboard, this page belongs to the main account only
  if (!u.isTenant || !u.tenantId) return { error: NextResponse.json({ error: "Only the main account can manage users." }, { status: 403 }) };
  await connectDB();
  const tenant: any = await User.findById(u.id);
  if (!tenant) return { error: NextResponse.json({ error: "Account not found" }, { status: 404 }) };
  return { tenant, tenantKey: String(u.tenantId) };
}

const isUnlimited = (l: any) => !l || l.period === "unlimited" || Number(l.max) === -1;

/** Validate requested limits against the tenant's own. Returns the clean limits or an error message. */
function checkLimits(requested: any, tenantLimits: any): { limits?: Record<string, Limit>; error?: string } {
  const out: Record<string, Limit> = {};
  for (const key of LIMIT_RESOURCES) {
    const req = requested?.[key] || { max: -1, period: "unlimited" };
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

export async function GET() {
  try {
    const ctx = await tenantContext();
    if (ctx.error) return ctx.error;
    const { tenant, tenantKey } = ctx;

    const subUsers: any[] = await User.find({ parentTenantId: tenantKey })
      .select("name accountStatus suspendedReason limits usage whatsappNumbers whatsappPhoneNumberId tenantHiddenSidebarLinks tenantRemovedSidebarLinks hiddenSidebarLinks removedSidebarLinks planExpiry hideIntegrations hiddenReportActions createdAt")
      .sort({ createdAt: -1 })
      .lean();

    return NextResponse.json({
      success: true,
      users: subUsers.map((s) => ({
        _id: String(s._id),
        name: s.name,
        accountStatus: s.accountStatus || "active",
        suspendedReason: s.suspendedReason || null,
        limits: { ...defaultLimits(), ...(s.limits || {}) },
        usage: s.usage || {},
        numbers: (s.whatsappNumbers || []).length || (s.whatsappPhoneNumberId ? 1 : 0),
        // What this tenant set; the admin's own lists for the user are shown as locked
        sidebar: { disabled: s.tenantHiddenSidebarLinks || [], removed: s.tenantRemovedSidebarLinks || [] },
        adminSidebar: { disabled: s.hiddenSidebarLinks || [], removed: s.removedSidebarLinks || [] },
        planExpiry: s.planExpiry || null,
        hideIntegrations: !!s.hideIntegrations,
        hiddenReportActions: Array.isArray(s.hiddenReportActions) ? s.hiddenReportActions : [],
        createdAt: s.createdAt || null,
      })),
      maxSubUsers: tenant.maxSubUsers || 0,
      currentSubUsersCount: subUsers.length,
      tenantLimits: { ...defaultLimits(), ...(tenant.limits || {}) },
      // The tenant's own plan and permissions: sub-users can never get more than these
      tenantPlanExpiry: tenant.planExpiry || null,
      tenantHideIntegrations: !!tenant.hideIntegrations,
      tenantHiddenReportActions: Array.isArray(tenant.hiddenReportActions) ? tenant.hiddenReportActions : [],
      // Pages the admin turned off for the tenant itself (locked for every sub-user)
      tenantSidebar: (() => {
        const e = effectiveSidebar(tenant);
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
    const { tenant, tenantKey } = ctx;

    const body = await req.json().catch(() => ({}));
    const name = String(body?.name || "").trim();
    const password = String(body?.password || "");
    if (!name || !password) return NextResponse.json({ error: "Username and password are required" }, { status: 400 });
    const weak = passwordProblem(password);
    if (weak) return NextResponse.json({ error: weak }, { status: 400 });
    if (await User.exists({ name })) return NextResponse.json({ error: "That username is already taken" }, { status: 400 });

    const count = await User.countDocuments({ parentTenantId: tenantKey });
    if (count >= (tenant.maxSubUsers || 0)) {
      return NextResponse.json({ error: `Limit reached. You can create ${tenant.maxSubUsers || 0} users.` }, { status: 400 });
    }

    const checked = checkLimits(body?.limits, tenant.limits || {});
    if (checked.error) return NextResponse.json({ error: checked.error }, { status: 400 });
    const sidebar = cleanSidebarLists(body?.sidebar?.disabled, body?.sidebar?.removed);

    const created = await User.create({
      name,
      password: await hashPassword(password),
      parentTenantId: tenantKey,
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
    });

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
    const { tenant, tenantKey } = ctx;

    const body = await req.json().catch(() => ({}));
    const { userId, action } = body || {};
    if (!userId) return NextResponse.json({ error: "User ID is required" }, { status: 400 });

    const subUser: any = await User.findById(userId);
    if (!subUser || String(subUser.parentTenantId || "") !== tenantKey) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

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
      }
    } else {
      return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }

    await subUser.save();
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
    const subUser: any = await User.findById(userId).select("parentTenantId name");
    if (!subUser || String(subUser.parentTenantId || "") !== ctx.tenantKey) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    await logActivity({ userId: String(subUser._id), type: "user_deleted", status: "info", actorName: ctx.tenant.name, message: `Sub-user ${subUser.name} deleted by ${ctx.tenant.name}` });
    await User.findByIdAndDelete(userId);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
