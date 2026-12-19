/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

/**
 * Users (tenant): create and manage YOUR OWN sub-users: account, usage limits and
 * sidebar access. Limits can't go above your own, and pages the admin turned off
 * for you stay off for your users.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { toast, ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import {
  Users, UserPlus, Loader2, X, Search, Eye, EyeOff, KeyRound, Gauge, LayoutGrid, User as UserIcon,
  Trash2, Ban, Play, ArrowLeftRight, Wand2, Copy, RotateCcw, Phone, Infinity as InfinityIcon, Check,
} from "lucide-react";
import Sidebar from "@/components/Sidebar";
import PageHeader from "@/components/ui/PageHeader";
import PageLoader from "@/components/ui/PageLoader";
import SidebarAccessEditor, { type SidebarLists } from "@/components/access/SidebarAccessEditor";
import { LIMIT_RESOURCE_DEFS } from "@/lib/limitResources";

type Limit = { max: number; period: string };
type SubUser = {
  _id: string;
  name: string;
  password?: string;
  accountStatus: string;
  suspendedReason?: string | null;
  limits: Record<string, Limit>;
  usage: Record<string, { count: number; resetAt?: string | null }>;
  numbers: number;
  sidebar: SidebarLists;
  adminSidebar: SidebarLists;
  createdAt?: string | null;
};
type Tab = "account" | "limits" | "sidebar";

const PERIODS = [
  { value: "day", label: "per day" },
  { value: "month", label: "per month" },
  { value: "year", label: "per year" },
  { value: "total", label: "in total" },
  { value: "unlimited", label: "Unlimited" },
];
const GROUPS = Array.from(new Set(LIMIT_RESOURCE_DEFS.map((d) => d.group)));
const isUnlimited = (l?: Limit) => !l || l.period === "unlimited" || l.max === -1;
const periodLabel = (p: string) => PERIODS.find((x) => x.value === p)?.label || p;

const inputCls = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20";
const btn = "inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors disabled:opacity-50";

function makePassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const arr = new Uint32Array(10);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join("");
}

/** Default limits for a new user: the same as yours. */
function sameAsMine(mine: Record<string, Limit>) {
  return Object.fromEntries(LIMIT_RESOURCE_DEFS.map((d) => [d.key, mine[d.key] ? { ...mine[d.key] } : { max: -1, period: "unlimited" }]));
}

export default function TenantUsersPage() {
  const { data: session, status, update: updateSession } = useSession();
  const isTenant = (session?.user as any)?.isTenant === true;

  const [users, setUsers] = useState<SubUser[]>([]);
  const [maxUsers, setMaxUsers] = useState(0);
  const [myLimits, setMyLimits] = useState<Record<string, Limit>>({});
  const [mySidebar, setMySidebar] = useState<SidebarLists>({ disabled: [], removed: [] });
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [managing, setManaging] = useState<SubUser | null>(null);
  const [switching, setSwitching] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await fetch("/api/tenant/users", { cache: "no-store" }).then((r) => r.json());
      if (!d.success) throw new Error(d.error || "Couldn't load users");
      setUsers(d.users || []);
      setMaxUsers(d.maxSubUsers || 0);
      setMyLimits(d.tenantLimits || {});
      setMySidebar(d.tenantSidebar || { disabled: [], removed: [] });
      return d.users as SubUser[];
    } catch (e: any) {
      toast.error(e.message);
      return [];
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (status === "authenticated" && isTenant) load();
    else if (status !== "loading") setLoading(false);
  }, [status, isTenant, load]);

  const filtered = useMemo(() => users.filter((u) => !q.trim() || u.name.toLowerCase().includes(q.trim().toLowerCase())), [users, q]);

  const openDashboard = async (u: SubUser) => {
    setSwitching(u._id);
    try {
      const next: any = await updateSession({ switchTo: u._id });
      if (String(next?.user?.id || "") !== u._id) throw new Error("Couldn't open that dashboard");
      window.location.assign("/dashboard");
    } catch (e: any) {
      toast.error(e.message);
      setSwitching(null);
    }
  };

  if (status === "loading" || loading) return <PageLoader />;

  if (!isTenant) {
    return (
      <div className="min-h-screen bg-slate-50">
        <Sidebar />
        <main className="md:ml-64 p-6 lg:p-10">
          <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <Users className="mx-auto mb-3 text-slate-300" size={32} />
            <p className="font-semibold text-slate-900">Only the main account can manage users.</p>
            <p className="mt-1 text-sm text-slate-500">If you&apos;re viewing a sub-user&apos;s dashboard, go back to your main account first.</p>
          </div>
        </main>
      </div>
    );
  }

  const atMax = users.length >= maxUsers;

  return (
    <div className="min-h-screen bg-slate-50 text-gray-900">
      <ToastContainer position="top-right" autoClose={3000} />
      <Sidebar />
      <main className="md:ml-64 min-h-screen">
        <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:p-10">
          <PageHeader
            icon={Users}
            title="Users"
            description="Create users for your team and choose what each one can open and how much they can use."
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-xl border px-3 py-2 text-xs font-bold ${atMax ? "border-red-200 bg-red-50 text-red-700" : "border-slate-200 bg-white text-slate-600"}`}>
                  {users.length}/{maxUsers} users
                </span>
                <button onClick={() => setCreating(true)} disabled={atMax} title={atMax ? "Ask the admin for more user slots" : undefined} className={`${btn} bg-emerald-500 text-white hover:bg-emerald-600`}>
                  <UserPlus size={16} /> Add user
                </button>
              </div>
            }
          />

          {users.length > 0 && (
            <div className="relative max-w-sm">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search users…" className={`${inputCls} pl-9`} />
            </div>
          )}

          {users.length === 0 ? (
            <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white py-16 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-500"><Users size={24} /></div>
              <p className="text-lg font-bold text-slate-900">No users yet</p>
              <p className="mt-1 max-w-sm text-sm text-slate-500">
                {maxUsers > 0 ? `You can add up to ${maxUsers} users. Each gets their own login, limits and sidebar.` : "Your plan doesn't include extra users yet. Ask the admin to add user slots."}
              </p>
              {maxUsers > 0 && (
                <button onClick={() => setCreating(true)} className={`${btn} mt-5 bg-emerald-500 text-white hover:bg-emerald-600`}><UserPlus size={16} /> Add your first user</button>
              )}
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {filtered.map((u) => {
                const limited = Object.values(u.limits || {}).filter((l) => !isUnlimited(l)).length;
                const restricted = u.sidebar.disabled.length + u.sidebar.removed.length;
                const suspended = u.accountStatus === "suspended";
                return (
                  <div key={u._id} className={`rounded-2xl border bg-white p-4 shadow-sm ${suspended ? "border-red-200" : "border-slate-200"}`}>
                    <div className="flex items-start gap-3">
                      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${suspended ? "bg-red-100 text-red-600" : "bg-sky-100 text-sky-700"}`}>
                        {u.name.slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate font-bold text-slate-900">{u.name}</p>
                          <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase ${suspended ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"}`}>{suspended ? "Suspended" : "Active"}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
                          <span className="flex items-center gap-1"><Phone size={11} /> {u.numbers} number{u.numbers === 1 ? "" : "s"}</span>
                          <span className="flex items-center gap-1"><Gauge size={11} /> {limited ? `${limited} limits set` : "No limits"}</span>
                          <span className="flex items-center gap-1"><LayoutGrid size={11} /> {restricted ? `${restricted} links off` : "Full sidebar"}</span>
                        </div>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button onClick={() => setManaging(u)} className={`${btn} !py-1.5 border border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}>Manage</button>
                      <button
                        onClick={() => openDashboard(u)}
                        disabled={suspended || !!switching}
                        title={suspended ? "Reactivate the user first" : "Open this user's dashboard without logging in"}
                        className={`${btn} !py-1.5 border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100`}
                      >
                        {switching === u._id ? <Loader2 size={14} className="animate-spin" /> : <ArrowLeftRight size={14} />} Open dashboard
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {creating && (
        <UserDialog
          mode="create"
          myLimits={myLimits}
          mySidebar={mySidebar}
          onClose={() => setCreating(false)}
          onDone={async () => {
            setCreating(false);
            await load();
          }}
        />
      )}
      {managing && (
        <UserDialog
          mode="manage"
          user={managing}
          myLimits={myLimits}
          mySidebar={mySidebar}
          onClose={() => setManaging(null)}
          onDone={async (close) => {
            const list = await load();
            if (close) setManaging(null);
            else setManaging(list.find((x) => x._id === managing._id) || null);
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function UserDialog({
  mode,
  user,
  myLimits,
  mySidebar,
  onClose,
  onDone,
}: {
  mode: "create" | "manage";
  user?: SubUser;
  myLimits: Record<string, Limit>;
  mySidebar: SidebarLists;
  onClose: () => void;
  onDone: (close?: boolean) => void | Promise<void>;
}) {
  const isNew = mode === "create";
  const [tab, setTab] = useState<Tab>("account");
  const [name, setName] = useState(user?.name || "");
  const [password, setPassword] = useState(isNew ? makePassword() : "");
  const [showPass, setShowPass] = useState(isNew);
  const [showCurrent, setShowCurrent] = useState(false);
  const [limits, setLimits] = useState<Record<string, Limit>>(() =>
    isNew ? sameAsMine(myLimits) : Object.fromEntries(LIMIT_RESOURCE_DEFS.map((d) => [d.key, user!.limits?.[d.key] || { max: -1, period: "unlimited" }]))
  );
  const [sidebar, setSidebar] = useState<SidebarLists>(user?.sidebar || { disabled: [], removed: [] });
  const [saving, setSaving] = useState<string | null>(null);

  // Locked for this user: what the admin turned off for you, plus what the admin set on this user
  const locked: SidebarLists = {
    disabled: [...mySidebar.disabled, ...(user?.adminSidebar.disabled || [])],
    removed: [...mySidebar.removed, ...(user?.adminSidebar.removed || [])],
  };

  const put = async (action: string, body: any, okMsg: string, close = false) => {
    setSaving(action);
    try {
      const d = await fetch("/api/tenant/users", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: user!._id, action, ...body }) }).then((r) => r.json());
      if (!d.success) throw new Error(d.error || "Save failed");
      toast.success(okMsg);
      await onDone(close);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(null);
    }
  };

  const create = async () => {
    setSaving("create");
    try {
      const d = await fetch("/api/tenant/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, password, limits, sidebar }) }).then((r) => r.json());
      if (!d.success) throw new Error(d.error || "Couldn't create the user");
      toast.success(`User "${name}" created`);
      await onDone(true);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(null);
    }
  };

  const remove = async () => {
    if (!user || !confirm(`Delete "${user.name}"? They won't be able to log in again. This can't be undone.`)) return;
    setSaving("delete");
    try {
      const d = await fetch(`/api/tenant/users?userId=${user._id}`, { method: "DELETE" }).then((r) => r.json());
      if (!d.success) throw new Error(d.error || "Delete failed");
      toast.success("User deleted");
      await onDone(true);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(null);
    }
  };

  const copy = (text: string) => navigator.clipboard?.writeText(text).then(() => toast.success("Copied"));

  const tabs: { id: Tab; label: string; icon: any }[] = [
    { id: "account", label: "Account", icon: UserIcon },
    { id: "limits", label: "Limits", icon: Gauge },
    { id: "sidebar", label: "Sidebar", icon: LayoutGrid },
  ];

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">{isNew ? "Add user" : `Manage ${user!.name}`}</h2>
            <p className="text-xs text-slate-500">{isNew ? "Set their login, then their limits and sidebar." : "Changes apply the next time they open a page."}</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-label="Close"><X size={18} /></button>
        </div>

        <div className="flex gap-1 border-b border-slate-100 px-5 pt-2">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-semibold ${tab === t.id ? "border-emerald-500 text-emerald-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}
            >
              <t.icon size={14} /> {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {tab === "account" && (
            <div className="space-y-4">
              <label className="block text-xs font-semibold text-slate-600">
                Username (used to log in)
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. rahul.sales" className={`${inputCls} mt-1`} />
              </label>

              {!isNew && user?.password && (
                <div className="text-xs font-semibold text-slate-600">
                  Current password
                  <div className="mt-1 flex gap-2">
                    <input readOnly value={showCurrent ? user.password : "••••••••"} className={`${inputCls} bg-slate-50 font-mono`} />
                    <button type="button" onClick={() => setShowCurrent((v) => !v)} className={`${btn} border border-slate-200`} aria-label="Show password">{showCurrent ? <EyeOff size={15} /> : <Eye size={15} />}</button>
                    <button type="button" onClick={() => copy(user.password!)} className={`${btn} border border-slate-200`} aria-label="Copy password"><Copy size={15} /></button>
                  </div>
                </div>
              )}

              <div className="text-xs font-semibold text-slate-600">
                {isNew ? "Password" : "New password (leave empty to keep it)"}
                <div className="mt-1 flex gap-2">
                  <input type={showPass ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" className={`${inputCls} font-mono`} />
                  <button type="button" onClick={() => setShowPass((v) => !v)} className={`${btn} border border-slate-200`} aria-label="Show password">{showPass ? <EyeOff size={15} /> : <Eye size={15} />}</button>
                  <button type="button" onClick={() => { setPassword(makePassword()); setShowPass(true); }} title="Generate a password" className={`${btn} border border-slate-200`}><Wand2 size={15} /></button>
                  {password && <button type="button" onClick={() => copy(password)} className={`${btn} border border-slate-200`} aria-label="Copy password"><Copy size={15} /></button>}
                </div>
              </div>

              {!isNew && (
                <>
                  <div className="flex justify-end">
                    <button
                      onClick={() => put("credentials", { name, password }, "Login details saved")}
                      disabled={!!saving || (!password && name.trim() === user!.name)}
                      className={`${btn} bg-emerald-500 text-white hover:bg-emerald-600`}
                    >
                      {saving === "credentials" ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />} Save login details
                    </button>
                  </div>
                  <div className="space-y-2 rounded-xl border border-slate-200 p-4">
                    <p className="text-sm font-semibold text-slate-900">Account</p>
                    {user!.accountStatus === "suspended" ? (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-red-600">Suspended{user!.suspendedReason ? `: ${user!.suspendedReason}` : ""}. They can&apos;t log in.</p>
                        <button onClick={() => put("status", { suspend: false }, "User reactivated")} disabled={!!saving} className={`${btn} !py-1.5 border border-emerald-200 bg-emerald-50 text-emerald-700`}><Play size={14} /> Reactivate</button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-slate-500">Suspending stops them from logging in. Their data stays.</p>
                        <button
                          onClick={() => {
                            const reason = prompt("Reason (optional, shown to them)") ?? null;
                            if (reason !== null) put("status", { suspend: true, suspendReason: reason }, "User suspended");
                          }}
                          disabled={!!saving}
                          className={`${btn} !py-1.5 border border-amber-200 bg-amber-50 text-amber-700`}
                        >
                          <Ban size={14} /> Suspend
                        </button>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                      <p className="text-xs text-slate-500">Deleting removes their login for good.</p>
                      <button onClick={remove} disabled={!!saving} className={`${btn} !py-1.5 border border-red-200 bg-red-50 text-red-600`}><Trash2 size={14} /> Delete user</button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {tab === "limits" && (
            <LimitsEditor
              limits={limits}
              onChange={setLimits}
              myLimits={myLimits}
              usage={user?.usage}
              onResetUsage={user ? (key) => put("resetUsage", { resource: key }, "Usage reset") : undefined}
            />
          )}

          {tab === "sidebar" && (
            <div className="space-y-3">
              <p className="text-xs text-slate-500">
                <b>Show</b> = normal, <b>Disable</b> = greyed out with a lock, <b>Hide</b> = gone from their sidebar. Pages switched off
                for your own account are locked here (<span className="font-semibold">Set by admin</span>) and stay off for your users.
              </p>
              <SidebarAccessEditor value={sidebar} onChange={setSidebar} locked={locked} maxHeight="max-h-[50vh]" />
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-3">
          <button onClick={onClose} className={`${btn} border border-slate-200 text-slate-700`}>{isNew ? "Cancel" : "Close"}</button>
          {isNew ? (
            <button onClick={create} disabled={!!saving || !name.trim() || password.length < 6} className={`${btn} bg-emerald-500 text-white hover:bg-emerald-600`}>
              {saving === "create" ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />} Create user
            </button>
          ) : tab === "limits" ? (
            <button onClick={() => put("limits", { limits }, "Limits saved")} disabled={!!saving} className={`${btn} bg-emerald-500 text-white hover:bg-emerald-600`}>
              {saving === "limits" ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save limits
            </button>
          ) : tab === "sidebar" ? (
            <button onClick={() => put("sidebar", { sidebar }, "Sidebar saved")} disabled={!!saving} className={`${btn} bg-emerald-500 text-white hover:bg-emerald-600`}>
              {saving === "sidebar" ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save sidebar
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function LimitsEditor({
  limits,
  onChange,
  myLimits,
  usage,
  onResetUsage,
}: {
  limits: Record<string, Limit>;
  onChange: (l: Record<string, Limit>) => void;
  myLimits: Record<string, Limit>;
  usage?: SubUser["usage"];
  onResetUsage?: (key: string) => void;
}) {
  const set = (key: string, patch: Partial<Limit>) => {
    const cur = limits[key] || { max: -1, period: "unlimited" };
    const next = { ...cur, ...patch };
    if (next.period === "unlimited") next.max = -1;
    else if (next.max < 0) next.max = 0;
    onChange({ ...limits, [key]: next });
  };
  const canBeUnlimited = (key: string) => isUnlimited(myLimits[key]);
  const allUnlimitedAllowed = LIMIT_RESOURCE_DEFS.every((d) => canBeUnlimited(d.key));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-xs text-slate-500">You can&apos;t give a user more than your own limit for anything you&apos;re limited on.</p>
        <button type="button" onClick={() => onChange(sameAsMine(myLimits))} className={`${btn} !py-1.5 border border-slate-200 text-xs text-slate-700`}><Copy size={12} /> Same as mine</button>
        {allUnlimitedAllowed && (
          <button
            type="button"
            onClick={() => onChange(Object.fromEntries(LIMIT_RESOURCE_DEFS.map((d) => [d.key, { max: -1, period: "unlimited" }])))}
            className={`${btn} !py-1.5 border border-slate-200 text-xs text-slate-700`}
          >
            <InfinityIcon size={12} /> All unlimited
          </button>
        )}
      </div>

      {GROUPS.map((group) => (
        <div key={group} className="rounded-xl border border-slate-200">
          <p className="border-b border-slate-100 bg-slate-50 px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">{group}</p>
          <div className="divide-y divide-slate-100">
            {LIMIT_RESOURCE_DEFS.filter((d) => d.group === group).map((d) => {
              const l = limits[d.key] || { max: -1, period: "unlimited" };
              const mine = myLimits[d.key];
              const capped = !isUnlimited(mine);
              const over = capped && (isUnlimited(l) || l.max > mine.max);
              const used = usage?.[d.key]?.count || 0;
              return (
                <div key={d.key} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                  <div className="min-w-[150px] flex-1">
                    <p className="text-sm font-medium text-slate-800">{d.label}</p>
                    <p className="text-[11px] text-slate-400">
                      {capped ? `Your limit: ${mine.max} ${periodLabel(mine.period)}` : "You're unlimited"}
                      {usage ? ` · Used ${used}` : ""}
                      {usage && used > 0 && onResetUsage && (
                        <button type="button" onClick={() => onResetUsage(d.key)} className="ml-1 inline-flex items-center gap-0.5 text-slate-500 underline hover:text-slate-800">
                          <RotateCcw size={9} /> reset
                        </button>
                      )}
                    </p>
                  </div>
                  <input
                    type="number"
                    min={0}
                    disabled={l.period === "unlimited"}
                    value={l.period === "unlimited" ? "" : l.max}
                    placeholder="∞"
                    onChange={(e) => set(d.key, { max: Math.max(0, Number(e.target.value) || 0) })}
                    className={`w-24 rounded-lg border px-2 py-1.5 text-sm disabled:bg-slate-50 ${over ? "border-red-300 bg-red-50" : "border-slate-200"}`}
                    aria-label={`${d.label} limit`}
                  />
                  <select
                    value={l.period}
                    onChange={(e) => set(d.key, { period: e.target.value, max: e.target.value === "unlimited" ? -1 : l.max < 0 ? (capped ? mine.max : 10) : l.max })}
                    className={`rounded-lg border px-2 py-1.5 text-sm ${over ? "border-red-300" : "border-slate-200"}`}
                    aria-label={`${d.label} period`}
                  >
                    {PERIODS.filter((p) => p.value !== "unlimited" || !capped).map((p) => (
                      <option key={p.value} value={p.value}>{p.label}</option>
                    ))}
                  </select>
                  {over && <p className="w-full text-[11px] text-red-600">More than your own limit of {mine.max}.</p>}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
