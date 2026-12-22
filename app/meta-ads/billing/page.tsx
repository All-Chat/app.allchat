/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CreditCard, Plus, ExternalLink, RefreshCw, AlertTriangle, ShieldCheck, Wallet, Receipt, Gauge, History, Copy, Pencil, X, Check, RotateCcw,
  Trash2, Info, Building2, Landmark, BadgeCheck,
} from "lucide-react";
import { MetaPage, useMetaStatus, useToast, api, card, btn, input, Spinner, EmptyState, fmtMoney, timeAgo } from "@/components/meta/MetaUI";

/** Colours + short name for the card tile, read from Meta's display text ("Visa *1234"). */
function brandOf(display: string, type: number) {
  const d = (display || "").toLowerCase();
  if (d.includes("visa")) return { name: "VISA", bg: "from-[#1a1f71] to-[#2b3a9e]" };
  if (d.includes("master")) return { name: "Mastercard", bg: "from-[#1c1c1c] to-[#3a3a3a]" };
  if (d.includes("amex") || d.includes("american express")) return { name: "AMEX", bg: "from-[#016fd0] to-[#2a8ce6]" };
  if (d.includes("rupay")) return { name: "RuPay", bg: "from-[#0a5c36] to-[#f37021]" };
  if (d.includes("upi")) return { name: "UPI", bg: "from-[#097939] to-[#ed752e]" };
  if (d.includes("paypal") || type === 12 || type === 13) return { name: "PayPal", bg: "from-[#003087] to-[#009cde]" };
  if (d.includes("discover")) return { name: "Discover", bg: "from-[#f76f20] to-[#ff9a4d]" };
  if (type === 20 || type === 3 || type === 15) return { name: "Prepaid", bg: "from-emerald-600 to-teal-500" };
  if (type === 4 || type === 6) return { name: "Invoice", bg: "from-slate-700 to-slate-500" };
  return { name: "Card", bg: "from-violet-600 to-indigo-500" };
}
const last4 = (display: string) => (display.match(/(\d{4})\s*$/) || [])[1] || "";

export default function BillingPage() {
  const { status, loading } = useMetaStatus();
  const [toast, show] = useToast();
  const [data, setData] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [editCap, setEditCap] = useState<{ id: string; value: string } | null>(null);
  const [confirm, setConfirm] = useState<{ acc: any; action: "set" | "remove" | "reset"; amount?: number } | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    setErr(null);
    try {
      setData(await api("/api/meta/ads/billing"));
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (status?.connected) load();
  }, [status, load]);

  // Back from Meta's billing tab: refresh so a newly added card shows up
  useEffect(() => {
    const onFocus = () => data && !document.hidden && load();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [data, load]);

  const applyCap = async () => {
    if (!confirm) return;
    setSaving(true);
    try {
      await api("/api/meta/ads/billing", { method: "PATCH", json: { act: confirm.acc.id, action: confirm.action, amount: confirm.amount } });
      show(confirm.action === "set" ? "Spending limit saved." : confirm.action === "remove" ? "Spending limit removed." : "Spending limit counter reset to zero.");
      setConfirm(null);
      setEditCap(null);
      load();
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const copy = (t: string) => {
    navigator.clipboard.writeText(t);
    show("Ad account ID copied");
  };

  const accounts: any[] = data?.accounts || [];
  const needsAttention = accounts.filter((a) => !a.error && (!a.current || a.status === 3 || a.status === 2 || a.status === 9 || (a.capUsedPct ?? 0) >= 90));

  return (
    <MetaPage
      icon={CreditCard}
      title="Billing & Payments"
      description="Payment methods, spending and limits for your Meta ad accounts."
      status={status}
      loading={loading}
      need="ads"
      ownerOnly
      actions={
        <button onClick={load} disabled={busy} className={btn.secondary}>
          {busy ? <Spinner /> : <RefreshCw className="h-4 w-4" />} Refresh
        </button>
      }
    >
      {toast}
      <div className="flex items-start gap-3 rounded-2xl border border-sky-100 bg-sky-50/70 px-4 py-3 text-sm text-sky-900">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
        <span>
          Cards are added and paid <b>on Meta&apos;s secure billing page</b> — AllChat never sees or stores card numbers. Click <b>Add payment method</b>, finish on Meta, then come back:
          this page refreshes by itself.
        </span>
      </div>

      {err ? (
        <p className={`${card} flex items-center gap-2 p-6 text-sm text-rose-600`}>
          <AlertTriangle className="h-4 w-4" /> {err}
        </p>
      ) : !data ? (
        <div className={`${card} flex justify-center py-20`}>
          <Spinner className="h-6 w-6 text-emerald-600" />
        </div>
      ) : accounts.length === 0 ? (
        <div className={card}>
          <EmptyState icon={Landmark} title="No ad accounts" text="Your Facebook login doesn't have an ad account. Create one in Meta Business Settings, then press Refresh in Connected Accounts." />
        </div>
      ) : (
        <>
          {needsAttention.length > 0 && (
            <div className="space-y-2">
              {needsAttention.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span className="flex-1">
                    <b>{a.name}:</b>{" "}
                    {!a.current
                      ? "no payment method — ads can't run until you add one."
                      : a.status === 3
                        ? `a payment is due${a.balance ? ` (${fmtMoney(a.balance, a.currency)})` : ""}. Ads are paused until it's paid.`
                        : a.status === 2
                          ? `account disabled${a.disableReason ? ` — ${a.disableReason}` : ""}.`
                          : a.status === 9
                            ? "in grace period — update the payment method soon."
                            : `${a.capUsedPct}% of the spending limit used. Ads stop when it reaches 100%.`}
                  </span>
                  <a href={a.links.paymentSettings} target="_blank" rel="noreferrer" className="font-semibold underline">
                    Fix on Meta
                  </a>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-6">
            {accounts.map((a) =>
              a.error ? (
                <section key={a.id} className={`${card} p-5`}>
                  <p className="font-semibold text-slate-900">{a.name}</p>
                  <p className="mt-1 flex items-center gap-2 text-sm text-rose-600">
                    <AlertTriangle className="h-4 w-4" /> {a.error}
                  </p>
                  <a href={a.links.paymentSettings} target="_blank" rel="noreferrer" className={`${btn.secondary} mt-3`}>
                    Open billing on Meta <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </section>
              ) : (
                <section key={a.id} className={card}>
                  {/* Header */}
                  <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-4">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
                        {a.name}
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            a.status === 1 ? "bg-emerald-50 text-emerald-700" : a.status === 2 || a.status === 3 ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {a.statusLabel}
                        </span>
                        {a.prepaid && <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">Prepaid</span>}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
                        <button onClick={() => copy(a.accountId)} className="inline-flex items-center gap-1 hover:text-emerald-700" title="Copy ad account ID">
                          ID {a.accountId} <Copy className="h-3 w-3" />
                        </button>
                        <span>{a.currency}</span>
                        <span>{a.timezone}</span>
                        {a.business && (
                          <span className="inline-flex items-center gap-1">
                            <Building2 className="h-3 w-3" /> {a.business}
                          </span>
                        )}
                      </p>
                    </div>
                    <a href={a.links.paymentActivity} target="_blank" rel="noreferrer" className={btn.secondary}>
                      <Receipt className="h-4 w-4" /> Invoices & receipts
                    </a>
                    <a href={a.links.paymentSettings} target="_blank" rel="noreferrer" className={btn.primary}>
                      <Plus className="h-4 w-4" /> Add payment method
                    </a>
                  </div>

                  <div className="grid gap-6 p-5 lg:grid-cols-[320px_minmax(0,1fr)]">
                    {/* Current method */}
                    <div>
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Current payment method</p>
                      {a.current ? (
                        <CardTile display={a.current.display} type={a.current.type} label={a.current.typeLabel} />
                      ) : (
                        <a
                          href={a.links.paymentSettings}
                          target="_blank"
                          rel="noreferrer"
                          className="flex aspect-[1.6] w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 text-slate-500 hover:border-emerald-400 hover:text-emerald-700"
                        >
                          <Plus className="h-6 w-6" />
                          <span className="text-sm font-semibold">Add a payment method</span>
                        </a>
                      )}
                      <a href={a.links.paymentSettings} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline">
                        Change or remove on Meta <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    <div className="space-y-5">
                      {/* Numbers */}
                      <div className="grid gap-3 sm:grid-cols-3">
                        <Box icon={Wallet} label="Spent (all time)" value={fmtMoney(a.amountSpent, a.currency)} />
                        <Box
                          icon={Receipt}
                          label={a.prepaid ? "Prepaid balance" : "Amount due"}
                          value={fmtMoney(a.balance, a.currency)}
                          tone={!a.prepaid && a.balance > 0 && a.status === 3 ? "text-rose-600" : undefined}
                          hint={a.prepaid ? "Funds left to spend" : "Charged at your next billing date or threshold"}
                        />
                        <Box icon={BadgeCheck} label="Minimum daily budget" value={a.minDailyBudget ? fmtMoney(a.minDailyBudget, a.currency) : "—"} hint="Lowest daily budget Meta accepts" />
                      </div>

                      {/* Spending limit */}
                      <div className="rounded-2xl border border-slate-200 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                            <Gauge className="h-4 w-4 text-violet-600" /> Account spending limit
                          </p>
                          {data.canManage && editCap?.id !== a.id && (
                            <div className="flex gap-1">
                              <button onClick={() => setEditCap({ id: a.id, value: a.spendCap ? String(Math.ceil(a.spendCap)) : "" })} className={btn.ghost}>
                                <Pencil className="h-3.5 w-3.5" /> {a.spendCap ? "Change" : "Set a limit"}
                              </button>
                              {a.spendCap && (
                                <>
                                  <button onClick={() => setConfirm({ acc: a, action: "reset" })} className={btn.ghost} title="Start counting from zero again">
                                    <RotateCcw className="h-3.5 w-3.5" /> Reset
                                  </button>
                                  <button onClick={() => setConfirm({ acc: a, action: "remove" })} className={`${btn.ghost} hover:text-rose-600`}>
                                    <Trash2 className="h-3.5 w-3.5" /> Remove
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                        {editCap?.id === a.id ? (
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <span className="text-sm text-slate-500">{a.currency}</span>
                            <input
                              autoFocus
                              type="number"
                              min={1}
                              value={editCap?.value || ""}
                              onChange={(e) => setEditCap({ id: a.id, value: e.target.value })}
                              className={`${input} w-44`}
                              placeholder="e.g. 50000"
                            />
                            <button
                              onClick={() => setConfirm({ acc: a, action: "set", amount: Number(editCap?.value) })}
                              disabled={!(Number(editCap?.value) > 0)}
                              className={btn.primary}
                            >
                              <Check className="h-4 w-4" /> Save
                            </button>
                            <button onClick={() => setEditCap(null)} className={btn.ghost}>
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ) : a.spendCap ? (
                          <>
                            <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className={`h-full rounded-full ${a.capUsedPct >= 90 ? "bg-rose-500" : a.capUsedPct >= 70 ? "bg-amber-500" : "bg-emerald-500"}`}
                                style={{ width: `${Math.max(2, a.capUsedPct)}%` }}
                              />
                            </div>
                            <p className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-slate-600">
                              <span>
                                <b>{fmtMoney(a.amountSpent, a.currency)}</b> of {fmtMoney(a.spendCap, a.currency)} used ({a.capUsedPct}%)
                              </span>
                              <span>{fmtMoney(a.capRemaining, a.currency)} left</span>
                            </p>
                          </>
                        ) : (
                          <p className="mt-2 text-xs text-slate-500">No limit. Set one to stop all ads automatically once this account has spent a certain amount — a good safety net.</p>
                        )}
                      </div>

                      {/* History */}
                      <div>
                        <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                          <History className="h-3.5 w-3.5" /> Payment methods used ({a.methods.length})
                        </p>
                        {a.methods.length === 0 ? (
                          <p className="text-xs text-slate-500">None yet.</p>
                        ) : (
                          <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200">
                            {a.methods.map((m: any, i: number) => {
                              const b = brandOf(m.display, m.type);
                              return (
                                <div key={i} className="flex items-center gap-3 px-4 py-2.5">
                                  <span className={`flex h-8 w-12 shrink-0 items-center justify-center rounded-md bg-gradient-to-br ${b.bg} text-[9px] font-bold text-white`}>{b.name}</span>
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-semibold text-slate-800">{m.display}</p>
                                    <p className="text-[11px] text-slate-500">
                                      {m.typeLabel} · first seen {new Date(m.firstSeenAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                                      {!m.current && ` · last used ${timeAgo(m.lastSeenAt)}`}
                                    </p>
                                  </div>
                                  {m.current ? (
                                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">In use</span>
                                  ) : (
                                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">Previous</span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                        <p className="mt-1.5 flex items-start gap-1 text-[11px] text-slate-400">
                          <Info className="mt-0.5 h-3 w-3 shrink-0" /> Meta only shares the method in use, so AllChat records each one it sees from now on. Backup cards are listed on Meta&apos;s billing page.
                        </p>
                      </div>
                    </div>
                  </div>
                </section>
              )
            )}
          </div>
          <p className="text-center text-xs text-slate-400">Last checked {timeAgo(data.checkedAt)}</p>
        </>
      )}

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm" onClick={() => setConfirm(null)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-50 text-violet-600">
              <Gauge className="h-6 w-6" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">
              {confirm.action === "set" ? "Save spending limit?" : confirm.action === "remove" ? "Remove spending limit?" : "Reset the limit counter?"}
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              {confirm.action === "set" ? (
                <>
                  <b>{confirm.acc.name}</b> will stop running all ads once it has spent <b>{fmtMoney(confirm.amount, confirm.acc.currency)}</b>. You can raise or remove it any time.
                </>
              ) : confirm.action === "remove" ? (
                <>
                  <b>{confirm.acc.name}</b> will have no overall limit — ads keep running within each campaign&apos;s own budget.
                </>
              ) : (
                <>
                  The amount counted toward the limit on <b>{confirm.acc.name}</b> goes back to zero, so ads can spend up to the full {fmtMoney(confirm.acc.spendCap, confirm.acc.currency)}{" "}
                  again.
                </>
              )}
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button onClick={() => setConfirm(null)} className={btn.secondary}>
                Cancel
              </button>
              <button onClick={applyCap} disabled={saving} className={confirm.action === "remove" ? btn.danger : btn.primary}>
                {saving ? <Spinner /> : <Check className="h-4 w-4" />} Yes, {confirm.action === "set" ? "save" : confirm.action}
              </button>
            </div>
          </div>
        </div>
      )}
    </MetaPage>
  );
}

function CardTile({ display, type, label }: { display: string; type: number; label: string }) {
  const b = brandOf(display, type);
  const four = last4(display);
  return (
    <div className={`relative aspect-[1.6] w-full overflow-hidden rounded-2xl bg-gradient-to-br ${b.bg} p-5 text-white shadow-lg`}>
      <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10" />
      <div className="pointer-events-none absolute -bottom-16 -left-8 h-44 w-44 rounded-full bg-white/5" />
      <div className="relative flex h-full flex-col justify-between">
        <div className="flex items-start justify-between">
          <span className="h-7 w-10 rounded-md bg-gradient-to-br from-amber-200 to-amber-400 opacity-90" />
          <span className="text-sm font-black tracking-wider">{b.name}</span>
        </div>
        <div>
          <p className="font-mono text-lg tracking-[0.2em]">{four ? `•••• •••• •••• ${four}` : display}</p>
          <p className="mt-1 text-[11px] uppercase tracking-wider text-white/70">{label}</p>
        </div>
      </div>
    </div>
  );
}

function Box({ icon: Icon, label, value, hint, tone }: { icon: any; label: string; value: string; hint?: string; tone?: string }) {
  return (
    <div className="rounded-2xl bg-slate-50 p-4">
      <p className="flex items-center gap-1.5 text-xs text-slate-500">
        <Icon className="h-3.5 w-3.5" /> {label}
      </p>
      <p className={`mt-1 text-lg font-bold ${tone || "text-slate-900"}`}>{value}</p>
      {hint && <p className="text-[11px] text-slate-400">{hint}</p>}
    </div>
  );
}
