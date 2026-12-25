/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

// E-commerce → Online Stores: connect Shopify / WooCommerce and choose which WhatsApp messages they send.

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import {
  ShoppingBag, Plus, X, Eye, EyeOff, Loader2, CheckCircle2, AlertTriangle, RefreshCw, Trash2, Settings2, Send, ExternalLink, Power,
} from "lucide-react";
import Sidebar from "@/components/Sidebar";
import CountrySelect, { useCountries } from "@/components/CountryCode";
import { fullNumber } from "@/lib/phone";
import MessageContactButton from "@/components/MessageContactButton";
import PageHeader from "@/components/ui/PageHeader";
import PageLoader from "@/components/ui/PageLoader";

type Platform = "shopify" | "woocommerce";

const PLATFORM: Record<Platform, { name: string; mark: string; color: string }> = {
  shopify: { name: "Shopify", mark: "S", color: "#5E8E3E" },
  woocommerce: { name: "WooCommerce", mark: "Woo", color: "#7F54B3" },
};

const input =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm outline-none transition-all focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500";
const btnPrimary = "inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50";
const btnSecondary = "inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50";
const card = "rounded-2xl border border-slate-200 bg-white shadow-sm";

async function api<T = any>(url: string, opts: RequestInit & { json?: any } = {}): Promise<T> {
  const { json, ...rest } = opts;
  const res = await fetch(url, {
    ...rest,
    headers: json !== undefined ? { "Content-Type": "application/json" } : rest.headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return data as T;
}

const money = (n: number, c: string) => {
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: c || "INR", maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${c} ${n}`;
  }
};

export default function OnlineStoresPage() {
  const { status } = useSession();
  const router = useRouter();
  const [data, setData] = useState<any | null>(null);
  const [error, setError] = useState("");
  const [connecting, setConnecting] = useState<Platform | null>(null);
  const [open, setOpen] = useState<{ id: string; tab: "settings" | "activity" } | null>(null);
  const [toast, setToast] = useState<{ text: string; ok: boolean } | null>(null);

  const show = useCallback((text: string, ok = true) => {
    setToast({ text, ok });
    setTimeout(() => setToast(null), ok ? 3500 : 7000);
  }, []);

  const load = useCallback(async () => {
    try {
      setData(await api("/api/stores"));
    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    if (status === "unauthenticated") router.push("/");
    if (status === "authenticated") load();
  }, [status, router, load]);

  if (status === "loading") return <PageLoader />;

  return (
    <div className="min-h-screen bg-slate-50 text-gray-900">
      <Sidebar />
      <main className="md:ml-64">
        <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:p-10">
          <PageHeader
            icon={ShoppingBag}
            title="Online Stores"
            description="Connect Shopify or WooCommerce to send order confirmations, COD checks, shipping updates and cart reminders on WhatsApp."
          />
          {toast && (
            <div className={`fixed bottom-5 right-5 z-[100] max-w-md rounded-xl px-4 py-3 text-sm font-semibold shadow-lg ${toast.ok ? "bg-emerald-600 text-white" : "bg-red-600 text-white"}`}>
              {toast.text}
            </div>
          )}
          {error && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
          {!data ? (
            !error && (
              <div className="flex justify-center py-20">
                <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
              </div>
            )
          ) : (
            <>
              {!data.webhookReady && (
                <div className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Stores can only be connected on the live site (it needs a public https address for store events).
                </div>
              )}

              {/* Connect buttons */}
              <div className="grid gap-4 sm:grid-cols-2">
                {(["shopify", "woocommerce"] as Platform[]).map((p) => (
                  <div key={p} className={`${card} flex items-center gap-4 p-5`}>
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl text-sm font-bold text-white" style={{ background: PLATFORM[p].color }}>
                      {PLATFORM[p].mark}
                    </div>
                    <div className="flex-1">
                      <p className="font-bold text-slate-900">{PLATFORM[p].name}</p>
                      <p className="text-xs text-slate-500">{data.stores.filter((s: any) => s.platform === p).length} connected</p>
                    </div>
                    {(data.blocked || []).includes(p) ? (
                      <span className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-400" title="Ask your admin to turn this on">
                        Not available on your plan
                      </span>
                    ) : (
                      data.isOwner && (
                        <button onClick={() => setConnecting(p)} disabled={!data.webhookReady} className={btnPrimary}>
                          <Plus className="h-4 w-4" /> Connect
                        </button>
                      )
                    )}
                  </div>
                ))}
              </div>

              {/* Connected stores */}
              {data.stores.map((s: any) => (
                <StoreCard
                  key={s._id}
                  store={s}
                  data={data}
                  open={open && open.id === s._id ? open.tab : null}
                  setOpen={(tab) => setOpen(tab ? { id: s._id, tab } : null)}
                  reload={load}
                  show={show}
                />
              ))}
              {!data.stores.length && (
                <div className={`${card} p-10 text-center text-sm text-slate-500`}>No stores connected yet. Connect Shopify or WooCommerce above.</div>
              )}
            </>
          )}
        </div>
      </main>
      {connecting && (
        <ConnectModal
          platform={connecting}
          onClose={() => setConnecting(null)}
          onDone={async (warning) => {
            setConnecting(null);
            show(warning ? `Connected, but: ${warning}` : "Store connected. Now choose which messages to send.", !warning);
            await load();
          }}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ connect */

function ConnectModal({ platform, onClose, onDone }: { platform: Platform; onClose: () => void; onDone: (warning: string) => void }) {
  const [f, setF] = useState<Record<string, string>>({});
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }));

  const submit = async () => {
    setBusy(true);
    setErr("");
    try {
      const r = await api("/api/stores", { method: "POST", json: { platform, ...f } });
      onDone(r.warning || "");
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const fields =
    platform === "shopify"
      ? [
          { k: "storeUrl", label: "Store address", ph: "mystore.myshopify.com" },
          { k: "clientId", label: "Client ID", ph: "From your app's Settings in the Dev Dashboard" },
          { k: "clientSecret", label: "Client Secret", ph: "shpss_…", secret: true },
        ]
      : [
          { k: "storeUrl", label: "Store address", ph: "https://mystore.com" },
          { k: "consumerKey", label: "Consumer key", ph: "ck_…" },
          { k: "consumerSecret", label: "Consumer secret", ph: "cs_…", secret: true },
        ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={onClose}>
      <div className={`${card} max-h-[92vh] w-full max-w-xl overflow-y-auto`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-slate-100 p-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl text-sm font-bold text-white" style={{ background: PLATFORM[platform].color }}>
            {PLATFORM[platform].mark}
          </div>
          <h3 className="flex-1 text-base font-bold text-slate-900">Connect {PLATFORM[platform].name}</h3>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="space-y-4 p-5">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-[13px] leading-relaxed text-slate-600">
            <p className="mb-2 font-bold text-slate-800">How to get these</p>
            {platform === "shopify" ? (
              <ol className="list-decimal space-y-1 pl-4">
                <li>
                  Open the{" "}
                  <a href="https://dev.shopify.com/dashboard" target="_blank" rel="noopener noreferrer" className="font-semibold text-emerald-700 hover:underline">
                    Shopify Dev Dashboard <ExternalLink className="inline h-3 w-3" />
                  </a>{" "}
                  (sign in with the store owner&apos;s account) and click <b>Create app</b>.
                </li>
                <li>
                  In the app&apos;s version, set <b>Access scopes</b>: <code>read_orders, write_orders, read_customers, read_fulfillments, read_checkouts</code>. Under <b>Protected customer data</b>, ask for name, email and phone. Release the version.
                </li>
                <li>
                  <b>Install</b> the app on your store (Home → Install app).
                </li>
                <li>
                  On the app&apos;s <b>Settings</b> page, copy the <b>Client ID</b> and <b>Secret</b> into the boxes below.
                </li>
              </ol>
            ) : (
              <ol className="list-decimal space-y-1 pl-4">
                <li>
                  In WordPress, go to <b>WooCommerce → Settings → Advanced → REST API</b> and click <b>Add key</b>.
                </li>
                <li>
                  Description: “AllChat”. User: an admin. Permissions: <b>Read/Write</b>. Click <b>Generate API key</b>.
                </li>
                <li>Copy the Consumer key and Consumer secret into the boxes below (they&apos;re shown once).</li>
                <li>Your store must use https.</li>
              </ol>
            )}
          </div>
          {fields.map((x) => (
            <div key={x.k}>
              <label className="mb-1.5 block text-xs font-bold text-slate-600">{x.label}</label>
              <div className="relative">
                <input
                  type={x.secret && !show ? "password" : "text"}
                  autoComplete="off"
                  value={f[x.k] || ""}
                  onChange={(e) => set(x.k, e.target.value)}
                  placeholder={x.ph}
                  className={`${input} ${x.k !== "storeUrl" ? "font-mono" : ""} ${x.secret ? "pr-10" : ""}`}
                />
                {x.secret && (
                  <button type="button" onClick={() => setShow(!show)} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400">
                    {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                )}
              </div>
            </div>
          ))}
          <p className="text-[11px] text-slate-400">Keys are checked, stored encrypted and never shown again. AllChat then adds its order webhooks to your store automatically.</p>
          {err && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{err}</div>}
          <button onClick={submit} disabled={busy} className={`${btnPrimary} w-full`}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} {busy ? "Checking and connecting…" : "Connect store"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ store card */

function StoreCard({ store, data, open, setOpen, reload, show }: { store: any; data: any; open: "settings" | "activity" | null; setOpen: (t: "settings" | "activity" | null) => void; reload: () => Promise<void>; show: (t: string, ok?: boolean) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const p = PLATFORM[store.platform as Platform];
  const on = Object.values(store.events || {}).filter((e: any) => e?.enabled).length;

  const act = async (what: "toggle" | "reconnect" | "delete") => {
    if (what === "delete" && !confirm(`Disconnect ${store.storeName}? AllChat's webhooks are removed from the store, and its order history here is deleted.`)) return;
    setBusy(what);
    try {
      if (what === "toggle") await api(`/api/stores/${store._id}`, { method: "PATCH", json: { enabled: !store.enabled } });
      if (what === "reconnect") {
        const r = await api(`/api/stores/${store._id}`, { method: "POST", json: { action: "reconnect" } });
        show(r.warning ? `Reconnected, but: ${r.warning}` : "Reconnected", !r.warning);
      }
      if (what === "delete") await api(`/api/stores/${store._id}`, { method: "DELETE" });
      await reload();
    } catch (e: any) {
      show(e.message, false);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={card}>
      <div className="flex flex-wrap items-center gap-4 p-5">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl text-sm font-bold text-white" style={{ background: p.color }}>
          {p.mark}
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 font-bold text-slate-900">
            {store.storeName}
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${!store.enabled ? "bg-slate-100 text-slate-500" : store.status === "ACTIVE" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
              {!store.enabled ? "Off" : store.status === "ACTIVE" ? "Connected" : "Needs attention"}
            </span>
          </p>
          <p className="truncate text-xs text-slate-500">
            {store.storeUrl} · {on} message{on === 1 ? "" : "s"} on · {store.stats?.orders || 0} orders · {store.stats?.messages || 0} WhatsApp sent · {store.stats?.cartsRecovered || 0} carts recovered
          </p>
          {store.lastError && <p className="mt-1 text-xs text-amber-700">{store.lastError}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setOpen(open === "settings" ? null : "settings")} className={btnSecondary}>
            <Settings2 className="h-3.5 w-3.5" /> Messages
          </button>
          <button onClick={() => setOpen(open === "activity" ? null : "activity")} className={btnSecondary}>
            Orders & carts
          </button>
          {data.isOwner && (
            <>
              <button onClick={() => act("toggle")} disabled={!!busy} className={btnSecondary} title={store.enabled ? "Turn off" : "Turn on"}>
                <Power className="h-3.5 w-3.5" /> {store.enabled ? "Turn off" : "Turn on"}
              </button>
              <button onClick={() => act("reconnect")} disabled={!!busy} className={btnSecondary} title="Re-check keys and webhooks">
                {busy === "reconnect" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              </button>
              <button onClick={() => act("delete")} disabled={!!busy} className={`${btnSecondary} hover:text-red-600`} title="Disconnect">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
      {open === "settings" && <StoreSettings store={store} data={data} reload={reload} show={show} />}
      {open === "activity" && <StoreActivity store={store} />}
    </div>
  );
}

/* ------------------------------------------------------------------ settings */

function StoreSettings({ store, data, reload, show }: { store: any; data: any; reload: () => Promise<void>; show: (t: string, ok?: boolean) => void }) {
  const [events, setEvents] = useState<Record<string, any>>(() => JSON.parse(JSON.stringify(store.events || {})));
  const [delay, setDelay] = useState(String(store.cartDelayMinutes || 60));
  const [cc, setCc] = useState(store.defaultCountryCode || "91");
  const { countries } = useCountries();
  const [saving, setSaving] = useState(false);
  const [testPhone, setTestPhone] = useState("");
  const [testing, setTesting] = useState<string | null>(null);
  const templates: any[] = data.templates;
  const list = data.events.filter((e: any) => e.platforms.includes(store.platform));

  const upd = (id: string, patch: any) => setEvents((x) => ({ ...x, [id]: { ...(x[id] || {}), ...patch } }));
  const pickTemplate = (id: string, value: string) => {
    const [name, language] = value.split("|");
    const t = templates.find((x) => x.name === name && x.language === language);
    const defaults = ["first_name", "order_number", "total", "items", "store_name"];
    upd(id, {
      templateName: name || "",
      templateLanguage: language || "",
      variables: t ? Array.from({ length: t.variables }, (_, i) => events[id]?.variables?.[i] || defaults[i] || "order_number") : [],
      urlButton: t?.urlButtonDynamic ? events[id]?.urlButton || (id === "cart_recovery" ? "checkout_url" : id === "shipped" ? "tracking_url" : "order_status_url") : "",
    });
  };

  const save = async () => {
    setSaving(true);
    try {
      await api(`/api/stores/${store._id}`, { method: "PATCH", json: { events, cartDelayMinutes: Number(delay), defaultCountryCode: cc } });
      show("Saved");
      await reload();
    } catch (e: any) {
      show(e.message, false);
    } finally {
      setSaving(false);
    }
  };

  const test = async (event: string) => {
    if (!testPhone.trim()) return show("Enter your WhatsApp number at the top first.", false);
    setTesting(event);
    try {
      await api(`/api/stores/${store._id}`, { method: "PATCH", json: { events } });
      const r = await api(`/api/stores/${store._id}/test`, { method: "POST", json: { event, phone: `+${fullNumber(testPhone, cc)}` } });
      show(`Test sent with “${r.template}”.`);
    } catch (e: any) {
      show(e.message, false);
    } finally {
      setTesting(null);
    }
  };

  return (
    <div className="space-y-4 border-t border-slate-100 p-5">
      {!templates.length && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          You have no approved WhatsApp templates yet. Create them under Templates (Utility category works best for order updates), then come back.
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label className="mb-1 block text-xs font-bold text-slate-600">Send a test to (your WhatsApp)</label>
          <input value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="Your number" className={input} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-bold text-slate-600">Country of numbers without a code</label>
          <CountrySelect value={cc} onChange={setCc} countries={countries} className={input} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-bold text-slate-600">Cart reminder after (minutes)</label>
          <input type="number" min={15} max={1440} value={delay} onChange={(e) => setDelay(e.target.value)} className={input} />
        </div>
      </div>

      {list.map((ev: any) => {
        const e = events[ev.id] || {};
        const t = templates.find((x) => x.name === e.templateName && (!e.templateLanguage || x.language === e.templateLanguage));
        const codProblem = ev.id === "cod_verification" && t && t.quickReplies < 2;
        return (
          <div key={ev.id} className={`rounded-xl border p-4 ${e.enabled ? "border-emerald-200 bg-emerald-50/30" : "border-slate-200"}`}>
            <div className="flex items-start gap-3">
              <button
                type="button"
                role="switch"
                aria-checked={!!e.enabled}
                onClick={() => upd(ev.id, { enabled: !e.enabled })}
                className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors ${e.enabled ? "bg-emerald-500" : "bg-slate-300"}`}
              >
                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${e.enabled ? "left-[22px]" : "left-0.5"}`} />
              </button>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-800">{ev.label}</p>
                <p className="text-xs text-slate-500">{ev.hint}</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <select value={e.templateName ? `${e.templateName}|${e.templateLanguage || t?.language || ""}` : ""} onChange={(x) => pickTemplate(ev.id, x.target.value)} className={input}>
                    <option value="">Choose a template…</option>
                    {templates.map((x) => (
                      <option key={`${x.name}|${x.language}`} value={`${x.name}|${x.language}`} disabled={!x.usable}>
                        {x.name} ({x.language}){!x.usable ? " — has a media header, can't be used" : ""}
                      </option>
                    ))}
                  </select>
                  <button onClick={() => test(ev.id)} disabled={!e.templateName || !!testing} className={btnSecondary}>
                    {testing === ev.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} Send test
                  </button>
                </div>
                {t && (
                  <div className="mt-3 space-y-2">
                    <p className="whitespace-pre-wrap rounded-lg bg-white p-2.5 text-xs text-slate-600 ring-1 ring-slate-100">{t.body}</p>
                    {Array.from({ length: t.variables }, (_, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <span className="w-12 shrink-0 font-mono text-xs text-slate-500">{`{{${i + 1}}}`}</span>
                        <select
                          value={e.variables?.[i] || ""}
                          onChange={(x) => {
                            const v = [...(e.variables || [])];
                            v[i] = x.target.value;
                            upd(ev.id, { variables: v });
                          }}
                          className={`${input} py-1.5`}
                        >
                          {data.variables.map((v: any) => (
                            <option key={v.id} value={v.id}>
                              {v.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                    {t.urlButtonDynamic && (
                      <div className="flex items-center gap-2">
                        <span className="w-12 shrink-0 text-xs text-slate-500">Link button</span>
                        <select value={e.urlButton || ""} onChange={(x) => upd(ev.id, { urlButton: x.target.value })} className={`${input} py-1.5`}>
                          <option value="">(nothing)</option>
                          {data.variables.filter((v: any) => /url/.test(v.id)).map((v: any) => (
                            <option key={v.id} value={v.id}>
                              {v.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    {codProblem && <p className="text-xs font-semibold text-red-600">This template needs two quick-reply buttons (Confirm, then Cancel).</p>}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}
      <div className="flex items-center gap-3">
        <button onClick={save} disabled={saving} className={btnPrimary}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save messages
        </button>
        <p className="text-xs text-slate-500">Each message is charged from your wallet like any template message. Customers who opted out are skipped.</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ activity */

function StoreActivity({ store }: { store: any }) {
  const [d, setD] = useState<any | null>(null);
  useEffect(() => {
    api(`/api/stores/${store._id}`).then(setD).catch(() => setD({ orders: [], carts: [] }));
  }, [store._id]);
  if (!d)
    return (
      <div className="flex justify-center border-t border-slate-100 p-8">
        <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
      </div>
    );
  const label: Record<string, string> = {
    order_confirmation: "Confirmation",
    cod_verification: "COD check",
    payment_received: "Payment",
    shipped: "Shipped",
    delivered: "Delivered",
    order_cancelled: "Cancelled",
  };
  return (
    <div className="space-y-5 border-t border-slate-100 p-5">
      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Recent orders</p>
        {!d.orders.length ? (
          <p className="text-sm text-slate-400">No orders yet. New orders appear here as they come in.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Order</th>
                  <th className="py-2 pr-3">Customer</th>
                  <th className="py-2 pr-3">Total</th>
                  <th className="py-2 pr-3">COD</th>
                  <th className="py-2">WhatsApp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {d.orders.map((o: any) => (
                  <tr key={o._id}>
                    <td className="py-2 pr-3 font-semibold text-slate-800">
                      {o.orderNumber}
                      <p className="text-[11px] font-normal text-slate-400">{new Date(o.placedAt).toLocaleString()}</p>
                    </td>
                    <td className="py-2 pr-3 text-slate-600">
                      {o.customerName || "—"}
                      <p className="text-[11px] text-slate-400">{o.phone ? `+${o.phone}` : "no phone"}</p>
                      <MessageContactButton phone={o.phone} className="mt-1 !py-1" />
                    </td>
                    <td className="py-2 pr-3 text-slate-600">{money(o.total, o.currency)}</td>
                    <td className="py-2 pr-3 text-xs">
                      {o.isCod ? (
                        <span className={o.cod?.status === "confirmed" ? "font-semibold text-emerald-700" : o.cod?.status === "cancelled" ? "font-semibold text-red-600" : "text-slate-500"}>
                          {o.cod?.status === "confirmed" ? "Confirmed" : o.cod?.status === "cancelled" ? "Cancel asked" : o.cod?.status === "asked" ? "Waiting" : "COD"}
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="py-2">
                      <div className="flex flex-wrap gap-1">
                        {(o.messages || []).map((m: any) => (
                          <span key={m.event} title={m.error || ""} className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${m.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-600"}`}>
                            {label[m.event] || m.event}
                            {!m.ok && " ✕"}
                          </span>
                        ))}
                        {!o.messages?.length && <span className="text-xs text-slate-300">none</span>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">{store.platform === "shopify" ? "Abandoned checkouts" : "Unpaid orders"}</p>
        {!d.carts.length ? (
          <p className="text-sm text-slate-400">Nothing yet.</p>
        ) : (
          <div className="space-y-1.5">
            {d.carts.map((c: any) => (
              <div key={c._id} className="flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                <span className="font-semibold text-slate-700">{c.customerName || `+${c.phone}`}</span>
                <MessageContactButton phone={c.phone} className="!py-1" />
                <span className="text-slate-500">{money(c.total, c.currency)}</span>
                <span className="text-xs text-slate-400">{new Date(c.createdAt).toLocaleString()}</span>
                <span
                  className={`ml-auto rounded-full px-2 py-0.5 text-[10px] font-bold capitalize ${
                    c.status === "recovered" ? "bg-emerald-50 text-emerald-700" : c.status === "failed" ? "bg-red-50 text-red-600" : c.status === "reminded" ? "bg-sky-50 text-sky-700" : "bg-slate-100 text-slate-500"
                  }`}
                  title={c.error || ""}
                >
                  {c.status === "open" ? `reminder at ${new Date(c.remindAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : c.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
