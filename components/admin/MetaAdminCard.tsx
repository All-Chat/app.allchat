/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Trash2, Copy, ChevronDown, AlertTriangle, CheckCircle2, Users } from "lucide-react";
import { FacebookIcon, InstagramIcon } from "@/components/meta/BrandIcons";

/** Admin panel → Integrations: one customer's Facebook / Instagram connection. Platform admin only. */
export default function MetaAdminCard({ userId }: { userId: string }) {
  const [data, setData] = useState<any | null>(null);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const r = await fetch(`/api/admin/meta?userId=${userId}`, { cache: "no-store" });
    if (r.status === 403) return setHidden(true);
    setData(await r.json().catch(() => null));
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  if (hidden) return null;

  const disconnect = async () => {
    setBusy(true);
    const r = await fetch(`/api/admin/meta?userId=${userId}`, { method: "DELETE" });
    setBusy(false);
    setConfirm(false);
    setMsg(r.ok ? "Disconnected." : "Could not disconnect.");
    load();
  };

  const c = data?.connection;
  const fmt = (d?: string) => (d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—");

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-bold text-gray-900">
          <FacebookIcon className="h-4 w-4 text-[#1877F2]" />
          <InstagramIcon className="h-4 w-4 text-pink-600" /> Facebook, Instagram &amp; Meta Ads
        </p>
        {data && (
          <span
            className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${
              !c ? "border-slate-200 bg-slate-50 text-slate-500" : c.status === "CONNECTED" ? "border-green-200 bg-green-50 text-green-700" : "border-amber-200 bg-amber-50 text-amber-700"
            }`}
          >
            {!c ? (data.accounts.length ? "Instagram only" : "Not connected") : c.status === "CONNECTED" ? "Connected" : c.status === "EXPIRED" ? "Login expired" : c.status}
          </span>
        )}
      </div>

      {!data ? (
        <Loader2 size={16} className="animate-spin text-slate-400" />
      ) : !c ? (
        <p className="text-xs text-slate-400">
          {data.accounts.length
            ? `Instagram connected without Facebook: ${data.accounts.map((a: any) => `@${a.username || a.name}`).join(", ")}`
            : "User has not connected Facebook or Instagram."}
        </p>
      ) : (
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-slate-600 sm:grid-cols-3">
            <Row k="Facebook user" v={c.fbUserName || "—"} />
            <Row k="Connected" v={fmt(c.connectedAt)} />
            <Row k="Last refreshed" v={fmt(c.lastSyncedAt)} />
            <Row k="Login expires" v={fmt(c.tokenExpiresAt)} />
            <Row k="Permissions" v={`${c.grantedCount} granted${c.missingPermissions.length ? `, ${c.missingPermissions.length} missing` : ""}`} />
            <Row k="WhatsApp to leads" v={c.whatsappToLeads ? "On" : "Off"} />
          </div>

          <div className="grid grid-cols-5 gap-2 text-center">
            {[
              ["Posts (30d)", data.stats.posts30],
              ["Scheduled", data.stats.scheduled],
              ["DM threads", data.stats.conversations],
              ["Leads", data.stats.leads],
              ["Leads (30d)", data.stats.leads30],
            ].map(([k, v]) => (
              <div key={k as string} className="rounded-lg bg-slate-50 px-1 py-2">
                <p className="text-sm font-bold text-slate-900">{v as number}</p>
                <p className="text-[10px] text-slate-500">{k}</p>
              </div>
            ))}
          </div>

          {data.accounts.length > 0 && (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-100">
              {data.accounts.map((a: any) => (
                <div key={a._id} className="flex items-center gap-2 px-3 py-1.5">
                  {a.platform === "instagram" ? <InstagramIcon className="h-3.5 w-3.5 text-pink-600" /> : <FacebookIcon className="h-3.5 w-3.5 text-[#1877F2]" />}
                  <span className="flex-1 truncate font-semibold text-slate-700">{a.username ? `@${a.username}` : a.name}</span>
                  <span className="text-slate-400">{(a.followers || 0).toLocaleString("en-IN")} followers</span>
                  {!a.enabled && <span className="rounded bg-slate-100 px-1.5 text-[10px] font-semibold text-slate-500" title={a.lastError || ""}>Off</span>}
                  {a.enabled && !a.webhookSubscribed && <span className="rounded bg-amber-50 px-1.5 text-[10px] font-semibold text-amber-700">No live updates</span>}
                </div>
              ))}
            </div>
          )}

          {c.adAccounts.length > 0 && <p className="text-slate-500">Ad accounts: {c.adAccounts.map((a: any) => `${a.name} (${a.currency})`).join(", ")}</p>}
          <p className="flex items-center gap-1.5 text-slate-500">
            <Users size={12} /> Team may: {["publish", "engage", "manageAds", "manageLeads"].filter((k) => c.team?.[k] ?? k !== "manageAds").join(", ") || "nothing"}
          </p>
          {c.missingPermissions.length > 0 && (
            <p className="flex items-start gap-1.5 text-amber-700">
              <AlertTriangle size={12} className="mt-0.5 shrink-0" /> Missing: <span className="font-mono">{c.missingPermissions.join(", ")}</span>
            </p>
          )}
          {c.lastError && <p className="text-rose-600">Last error: {c.lastError}</p>}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {!confirm ? (
              <button onClick={() => setConfirm(true)} className="flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 font-bold text-red-600 hover:bg-red-100">
                <Trash2 size={12} /> Disconnect
              </button>
            ) : (
              <span className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-1.5 text-red-700">
                Remove this user&apos;s Facebook access? Their leads, messages and posts stay.
                <button onClick={disconnect} disabled={busy} className="rounded bg-red-600 px-2 py-0.5 font-bold text-white">
                  {busy ? "…" : "Yes"}
                </button>
                <button onClick={() => setConfirm(false)} className="font-semibold">
                  No
                </button>
              </span>
            )}
            {msg && (
              <span className="flex items-center gap-1 text-green-700">
                <CheckCircle2 size={12} /> {msg}
              </span>
            )}
          </div>
        </div>
      )}

      {data?.setup && (
        <div className="mt-3 border-t border-slate-100 pt-2">
          <button onClick={() => setShowSetup((v) => !v)} className="flex w-full items-center justify-between text-xs font-semibold text-slate-500">
            Meta app setup links (same for every user)
            <ChevronDown size={14} className={showSetup ? "rotate-180" : ""} />
          </button>
          {showSetup && (
            <div className="mt-2 space-y-1.5">
              {[
                ["OAuth redirect URI", data.setup.redirectUri],
                ["Webhook (Page + Instagram)", data.setup.webhookUrl],
                ["Deauthorize callback", data.setup.deauthorizeUrl],
                ["Data deletion callback", data.setup.dataDeletionUrl],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center gap-2 rounded-lg bg-slate-50 px-2 py-1.5 text-[11px]">
                  <span className="w-40 shrink-0 text-slate-500">{k}</span>
                  <code className="flex-1 truncate text-slate-700">{v}</code>
                  <button onClick={() => navigator.clipboard.writeText(v)} className="text-slate-400 hover:text-slate-700" title="Copy">
                    <Copy size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wider text-slate-400">{k}</p>
      <p className="truncate font-semibold text-slate-700">{v}</p>
    </div>
  );
}
