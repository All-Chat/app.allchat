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

type Limit = { max: number; period: string };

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
      .select("name password accountStatus suspendedReason limits usage whatsappNumbers whatsappPhoneNumberId tenantHiddenSidebarLinks tenantRemovedSidebarLinks hiddenSidebarLinks removedSidebarLinks createdAt")
      .sort({ createdAt: -1 })
      .lean();

    return NextResponse.json({
      success: true,
      users: subUsers.map((s) => ({
        _id: String(s._id),
        name: s.name,
        password: s.password,
        accountStatus: s.accountStatus || "active",
        suspendedReason: s.suspendedReason || null,
        limits: { ...defaultLimits(), ...(s.limits || {}) },
        usage: s.usage || {},
        numbers: (s.whatsappNumbers || []).length || (s.whatsappPhoneNumberId ? 1 : 0),
        // What this tenant set; the admin's own lists for the user are shown as locked
        sidebar: { disabled: s.tenantHiddenSidebarLinks || [], removed: s.tenantRemovedSidebarLinks || [] },
        adminSidebar: { disabled: s.hiddenSidebarLinks || [], removed: s.removedSidebarLinks || [] },
        createdAt: s.createdAt || null,
      })),
      maxSubUsers: tenant.maxSubUsers || 0,
      currentSubUsersCount: subUsers.length,
      tenantLimits: { ...defaultLimits(), ...(tenant.limits || {}) },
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
    if (password.length < 6) return NextResponse.json({ error: "Password must be at least 6 characters" }, { status: 400 });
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
      password,
      parentTenantId: tenantKey,
      isTenant: false,
      accountStatus: "active",
      balance: 0,
      limits: checked.limits,
      tenantHiddenSidebarLinks: sidebar.disabled,
      tenantRemovedSidebarLinks: sidebar.removed,
    });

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
    } else if (action === "credentials") {
      const name = String(body.name || "").trim();
      const password = String(body.password || "");
      if (name && name !== subUser.name) {
        if (await User.exists({ name, _id: { $ne: subUser._id } })) return NextResponse.json({ error: "That username is already taken" }, { status: 400 });
        subUser.name = name;
      }
      if (password) {
        if (password.length < 6) return NextResponse.json({ error: "Password must be at least 6 characters" }, { status: 400 });
        subUser.password = password;
      }
    } else {
      return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }

    await subUser.save();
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
    const subUser: any = await User.findById(userId).select("parentTenantId");
    if (!subUser || String(subUser.parentTenantId || "") !== ctx.tenantKey) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    await User.findByIdAndDelete(userId);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
