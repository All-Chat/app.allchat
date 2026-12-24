/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

/** The list of users in the admin and reseller panels: who, how much money, and one button. */
import { useEffect, useMemo, useRef, useState } from "react";
import { Ban, ChevronRight, ExternalLink, Loader2, MoreVertical, Play, Search, Trash2, Users } from "lucide-react";
import { isPlatformAdmin } from "@/lib/platform-admin";

const STEP = 25;
export const STATUS: Record<string, { label: string; dot: string; chip: string }> = {
  active: { label: "Active", dot: "bg-emerald-500", chip: "bg-emerald-50 text-emerald-700" },
  expired: { label: "Plan ended", dot: "bg-amber-500", chip: "bg-amber-50 text-amber-700" },
  suspended: { label: "Suspended", dot: "bg-red-500", chip: "bg-red-50 text-red-700" },
};
export const statusOf = (u: any) => STATUS[u.accountStatus] || STATUS.active;
const day = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** One line that says what kind of account this is */
export function kindOf(u: any, mains: Map<string, string>) {
  if (isPlatformAdmin(u.name)) return "Your own account";
  if (u.parentTenantId) return `Sub-user of ${mains.get(String(u.parentTenantId)) || "a main account"}`;
  const parts = [u.isReseller ? `Reseller · ${u.resellerCustomers || 0} customer${u.resellerCustomers === 1 ? "" : "s"}` : u.resellerName ? `Customer of ${u.resellerName}` : ""];
  if (u.isTenant && u.subUsersList?.length) parts.push(`${u.subUsersList.length} sub-user${u.subUsersList.length === 1 ? "" : "s"}`);
  parts.push(u.planExpiry ? `${u.planName || "Plan"} ${new Date(u.planExpiry) < new Date() ? "ended" : "until"} ${day(u.planExpiry)}` : u.planDuration ? `${u.planName || "Plan"} without end` : "No plan");
  return parts.filter(Boolean).join(" · ");
}
export const mainNames = (users: any[]) => new Map<string, string>(users.filter((u) => u.isTenant && u.tenantId).map((u) => [String(u.tenantId), u.name]));

export function Avatar({ user, big }: { user: any; big?: boolean }) {
  const tone = user.accountStatus === "suspended" ? "from-red-400 to-red-500" : user.accountStatus === "expired" ? "from-amber-400 to-orange-500" : "from-emerald-400 to-teal-600";
  return <span className={`flex shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br font-bold text-white ${tone} ${big ? "h-14 w-14 text-xl" : "h-11 w-11 text-base"}`}>{user.name?.charAt(0).toUpperCase()}</span>;
}

type Props = {
  users: any[];
  loading: boolean;
  money: (n: number) => string;
  busy: (id: string, action: string) => boolean;
  onManage: (u: any) => void;
  onOpen: (u: any) => void;
  onSuspend: (u: any) => void;
  onReactivate: (u: any) => void;
  onDelete: (u: any) => void;
};

function Menu({ user, p }: { user: any; p: Props }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", away);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", away);
    };
  }, [open]);
  const item = "flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium";
  const act = (job: (u: any) => void) => () => {
    setOpen(false);
    job(user);
  };
  const working = ["open", "suspend", "reactivate", "delete"].some((a) => p.busy(user._id, a));
  return (
    <div className="relative" ref={box}>
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`More for ${user.name}`} className="rounded-xl p-2.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">{working ? <Loader2 size={18} className="animate-spin" /> : <MoreVertical size={18} />}</button>
      {open && (
        <div className="absolute right-0 top-full z-20 mt-1 w-52 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
          <button onClick={act(p.onOpen)} className={`${item} text-slate-700 hover:bg-slate-50`}><ExternalLink size={16} /> Open their dashboard</button>
          {!isPlatformAdmin(user.name) && (
            <>
              {user.accountStatus === "active" ? <button onClick={act(p.onSuspend)} className={`${item} text-amber-700 hover:bg-amber-50`}><Ban size={16} /> Suspend</button> : <button onClick={act(p.onReactivate)} className={`${item} text-emerald-700 hover:bg-emerald-50`}><Play size={16} /> Make active again</button>}
              <button onClick={act(p.onDelete)} className={`${item} text-red-600 hover:bg-red-50`}><Trash2 size={16} /> Delete</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default function UserList(p: Props) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [shown, setShown] = useState(STEP);
  const mains = useMemo(() => mainNames(p.users), [p.users]);
  const count = (s: string) => (s === "all" ? p.users.length : p.users.filter((u) => u.accountStatus === s).length);
  const q = search.trim().toLowerCase();
  const list = p.users.filter((u) => (status === "all" || u.accountStatus === status) && (!q || [u.name, u.whatsappPhoneNumberId, u.wabaId, u.kyc?.businessName, u.resellerName].some((x) => String(x || "").toLowerCase().includes(q))));

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => { setSearch(e.target.value); setShown(STEP); }} placeholder="Search by name or number ID" aria-label="Search users" className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-11 pr-4 text-sm outline-none focus:border-emerald-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20" />
        </div>
        <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
          {[["all", "All"], ...Object.entries(STATUS).map(([id, s]) => [id, s.label])].map(([id, label]) => (
            <button key={id} onClick={() => { setStatus(id); setShown(STEP); }} aria-pressed={status === id} className={`shrink-0 rounded-xl px-3.5 py-2.5 text-sm font-semibold ${status === id ? "bg-slate-900 text-white" : "bg-slate-50 text-slate-600 hover:bg-slate-100"}`}>
              {label} <span className={status === id ? "text-slate-300" : "text-slate-400"}>{count(id)}</span>
            </button>
          ))}
        </div>
      </div>

      {p.loading && !p.users.length ? (
        <div className="flex justify-center py-20"><Loader2 className="h-7 w-7 animate-spin text-emerald-600" /></div>
      ) : !list.length ? (
        <div className="py-16 text-center"><Users className="mx-auto mb-2 h-10 w-10 text-slate-200" /><p className="text-sm font-medium text-slate-500">{p.users.length ? "Nobody matches your search." : "No users yet."}</p></div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {list.slice(0, shown).map((u) => {
            const s = statusOf(u);
            return (
              <li key={u._id} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50/70">
                <button onClick={() => p.onManage(u)} aria-label={`Manage ${u.name}`} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <Avatar user={u} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <b className="truncate text-[15px] text-slate-900">{u.name}</b>
                      {u.accountStatus !== "active" && <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${s.chip}`}>{s.label}</span>}
                    </span>
                    <span className="block truncate text-[13px] text-slate-500">{kindOf(u, mains)}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <b className={`block text-[15px] tabular-nums ${(u.balance || 0) <= 0 ? "text-red-600" : "text-slate-900"}`}>{p.money(u.balance || 0)}</b>
                    <span className="block text-xs text-slate-400">{u.parentTenantId ? "shared balance" : "balance"}</span>
                  </span>
                  <span className="hidden shrink-0 items-center gap-1 rounded-xl bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-700 sm:flex">Manage <ChevronRight size={15} /></span>
                </button>
                <Menu user={u} p={p} />
              </li>
            );
          })}
        </ul>
      )}
      {list.length > shown && <button onClick={() => setShown(shown + STEP)} className="w-full border-t border-slate-100 py-3.5 text-sm font-semibold text-emerald-700 hover:bg-slate-50">Show more ({list.length - shown} left)</button>}
    </section>
  );
}
