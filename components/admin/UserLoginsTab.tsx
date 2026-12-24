"use client";

/** Admin Panel → Manage → Logins: every login of this user with device and time, and logging them out. AllChat admin only. */
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, HelpCircle, Laptop, Loader2, LogIn, LogOut, Smartphone, Tablet } from "lucide-react";

import { toast } from "react-toastify";

type Login = { id: string; at: string; ok: boolean; reason: string; device: string; browser: string; system: string; kind: "phone" | "tablet" | "computer" | "unknown"; ip: string; site: string };
type Answer = { key: string; logins: Login[]; totalLogins: number; pages: number; loggedOutAt?: string | null; error?: string };
const ICON = { phone: Smartphone, tablet: Tablet, computer: Laptop, unknown: HelpCircle };

export default function UserLoginsTab({ userId, userName }: { userId: string; userName: string }) {
  const [page, setPage] = useState(1);
  const [failed, setFailed] = useState(false);
  const [data, setData] = useState<Answer | null>(null);
  const [ending, setEnding] = useState(false);
  const key = `userId=${userId}&page=${page}${failed ? "&failed=1" : ""}`;

  useEffect(() => {
    let stop = false;
    fetch(`/api/admin/user-logins?${key}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!d.success) throw new Error(d.message || "Could not load the logins.");
        if (!stop) setData({ key, logins: d.logins, totalLogins: d.totalLogins, pages: d.pages, loggedOutAt: d.loggedOutAt });
      })
      .catch((e) => !stop && setData({ key, logins: [], totalLogins: 0, pages: 1, error: e.message }));
    return () => {
      stop = true;
    };
  }, [key]);

  const logOut = async () => {
    if (!window.confirm(`Log ${userName} out on every device now? They can log in again with their password.`)) return;
    setEnding(true);
    try {
      const d = await fetch("/api/admin/user-logins", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId }) }).then((r) => r.json());
      if (!d.success) throw new Error(d.message || "Could not log the user out.");
      setData((x) => (x ? { ...x, loggedOutAt: d.loggedOutAt } : x));
      toast.success(`${userName} is logged out on all devices.`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setEnding(false);
    }
  };

  const loading = data?.key !== key;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-sm font-bold text-gray-900"><LogIn size={16} /> Logins{data && !data.error ? ` (${data.totalLogins.toLocaleString("en-IN")})` : ""}</p>
          <p className="mt-0.5 text-xs text-slate-500">Every login in the last 12 months. People stay logged in until they have not used AllChat for 30 days, so opening it again is not always a new login.</p>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={failed} onChange={(e) => { setFailed(e.target.checked); setPage(1); }} className="h-4 w-4 accent-emerald-600" /> Also show failed tries
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="min-w-0 flex-1 basis-56">
          <p className="text-sm font-semibold text-slate-900">Log out on all devices</p>
          <p className="text-xs text-slate-500">
            {data?.loggedOutAt ? `Last done ${new Date(data.loggedOutAt).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}. ` : ""}
            They can log in again. To keep them out, suspend the account too.
          </p>
        </div>
        <button onClick={logOut} disabled={ending} className="flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50">
          {ending ? <Loader2 size={16} className="animate-spin" /> : <LogOut size={16} />} Force log out
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="flex h-40 items-center justify-center"><Loader2 className="animate-spin text-slate-400" /></div>
        ) : data.error ? (
          <p className="p-6 text-sm text-red-600">{data.error}</p>
        ) : data.logins.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">No logins in the last 12 months.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.logins.map((l) => {
              const Icon = ICON[l.kind];
              return (
                <li key={l.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${l.ok ? "bg-slate-100 text-slate-600" : "bg-red-50 text-red-500"}`}><Icon size={18} /></span>
                  <div className="min-w-0 flex-1 basis-44">
                    <p className="text-sm font-semibold text-slate-900">{l.device || "Device not saved (older login)"}</p>
                    <p className="break-all text-xs text-slate-500">{[l.browser, l.system, l.ip && `IP ${l.ip}`, l.site].filter(Boolean).join(" · ")}</p>
                    {!l.ok && <p className="text-xs font-medium text-red-600">Failed: {l.reason}</p>}
                  </div>
                  <time dateTime={l.at} className="text-sm tabular-nums text-slate-700">
                    {new Date(l.at).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" })}
                  </time>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {data && data.pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm text-slate-600">
          <button onClick={() => setPage((p) => p - 1)} disabled={loading || page <= 1} aria-label="Newer logins" className="rounded-lg border border-slate-200 bg-white p-2 hover:bg-slate-50 disabled:opacity-40"><ChevronLeft size={16} /></button>
          Page {page} of {data.pages}
          <button onClick={() => setPage((p) => p + 1)} disabled={loading || page >= data.pages} aria-label="Older logins" className="rounded-lg border border-slate-200 bg-white p-2 hover:bg-slate-50 disabled:opacity-40"><ChevronRight size={16} /></button>
        </div>
      )}
    </div>
  );
}
