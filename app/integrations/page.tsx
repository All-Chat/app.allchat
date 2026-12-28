"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Blocks, Search, CheckCircle2, ArrowRight, BellRing, Check, Sparkles, PlugZap, AlertCircle } from "lucide-react";
import Sidebar from "@/components/Sidebar";
import PageHeader, { headerBtn } from "@/components/ui/PageHeader";
import PageLoader from "@/components/ui/PageLoader";
import { CATEGORIES, INTEGRATIONS as ALL_INTEGRATIONS, type CategoryId, type Integration, type StatusKey } from "@/components/integrations/catalog";
import SetupPanel from "@/components/integrations/SetupPanel";
import MeetingSetupPanel, { MEETING_APP_IDS, meetingAppConnected, type MeetingConnectionInfo } from "@/components/integrations/MeetingSetupPanel";
import { useBrand } from "@/components/BrandProvider";
import { rebrandDeep } from "@/lib/brand";

type Filter = "all" | "connected" | "native" | "soon";

const REQUESTS_KEY = "allchat:integration-requests";

export default function IntegrationsPage() {
  const brand = useBrand();
  const { status } = useSession();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState<Record<StatusKey, boolean>>({
    whatsapp: false,
    googleSheets: false,
    razorpay: false,
    metaCatalog: false,
    facebook: false,
    instagram: false,
    metaAds: false,
    metaLeads: false,
    webWidget: false,
    telegram: false,
  });
  const [integrationsHidden, setIntegrationsHidden] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryId | "all">("all");
  const [filter, setFilter] = useState<Filter>("all");
  const [requested, setRequested] = useState<string[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [appConnected, setAppConnected] = useState<Record<string, boolean>>({});
  // The REST API is hidden until the server says this account has it
  const [blockedApps, setBlockedApps] = useState<string[]>(["rest-api"]);
  const hasApi = !blockedApps.includes("rest-api");
  // Catalogue text with "AllChat" swapped for the white label name
  const INTEGRATIONS = useMemo(() => rebrandDeep(ALL_INTEGRATIONS.filter((i) => hasApi || i.id !== "rest-api"), brand), [brand, hasApi]);
  const [activeKeys, setActiveKeys] = useState(0);
  const [setup, setSetup] = useState<Integration | null>(null);
  const [meetingConns, setMeetingConns] = useState<Record<string, MeetingConnectionInfo>>({});

  const loadMeetingConnections = useCallback(() => {
    fetch("/api/meeting-integrations", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d?.success) return;
        const map: Record<string, MeetingConnectionInfo> = {};
        for (const c of d.connections || []) map[c.provider] = c;
        setMeetingConns(map);
      })
      .catch(() => {});
  }, []);

  const loadAppConnections = useCallback(() => {
    fetch("/api/integrations")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d?.success) return;
        const map: Record<string, boolean> = {};
        for (const c of d.connections || []) map[c.appId] = !!c.enabled;
        setAppConnected(map);
        setActiveKeys(d.activeApiKeys || 0);
        setBlockedApps(Array.isArray(d.blockedApps) ? d.blockedApps : []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (status === "unauthenticated") router.push("/");
  }, [status, router]);

  // Back from "Sign in with Google" (Google Calendar / Meet): show the result and reopen the panel.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get("google");
    if (!result) return;
    const ok = result === "connected";
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToast(ok ? "Google account connected." : params.get("message") || "Google sign-in failed.");
    setTimeout(() => setToast(null), 5000);
    const feature = params.get("feature");
    const cardId = feature === "contacts" ? "google-contacts" : feature === "drive" ? "google-drive" : "google-calendar";
    const card = ALL_INTEGRATIONS.find((i) => i.id === cardId);
    if (card) setSetup(card);
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(REQUESTS_KEY) || "[]");
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (Array.isArray(saved)) setRequested(saved);
    } catch {
      /* ignore bad local data */
    }
  }, []);

  useEffect(() => {
    if (status !== "authenticated") return;
    let alive = true;

    const getJson = (url: string) =>
      fetch(url)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);

    loadAppConnections();
    loadMeetingConnections();
    Promise.all([getJson("/api/settings"), getJson("/api/ecommerce/orders/settings"), getJson("/api/ecommerce/catalogues"), getJson("/api/meta/status"), getJson("/api/web-widget"), getJson("/api/telegram/bot")]).then(
      ([settings, commerce, catalogues, meta, widgets, telegram]) => {
        if (!alive) return;
        const s = settings?.settings || {};
        const c = commerce?.settings || {};
        const list: { metaCatalogId?: string }[] = Array.isArray(catalogues?.catalogues) ? catalogues.catalogues : [];
        setIntegrationsHidden(!!s.hideIntegrations);
        setConnected({
          whatsapp: !!s.hasRealToken || (Array.isArray(s.whatsappNumbers) && s.whatsappNumbers.length > 0),
          googleSheets: !!s.googleSheetId && !s.hideIntegrations,
          razorpay: !!c.razorpayKeyId && !!c.hasRazorpaySecret,
          metaCatalog: list.some((x) => !!x.metaCatalogId),
          webWidget: (widgets?.items || []).some((w: { enabled?: boolean }) => w.enabled),
          telegram: !!telegram?.connected,
          // Facebook / Instagram (Social Media → Connected Accounts)
          ...(() => {
            const on = !!meta?.connected;
            const accs: { platform: string; enabled: boolean }[] = meta?.accounts || [];
            const granted = (scope: string) => !!(meta?.permissions || []).find((p: { scope: string; granted: boolean }) => p.scope === scope && p.granted);
            return {
              facebook: on && accs.some((a) => a.platform === "facebook" && a.enabled),
              instagram: on && accs.some((a) => a.platform === "instagram" && a.enabled),
              metaAds: on && (meta?.adAccounts || []).length > 0 && (granted("ads_management") || granted("ads_read")),
              metaLeads: on && granted("leads_retrieval") && accs.some((a) => a.platform === "facebook" && a.enabled),
            };
          })(),
        });
        setLoading(false);
      }
    );

    return () => {
      alive = false;
    };
  }, [status, loadAppConnections, loadMeetingConnections]);

  const isConnected = useCallback(
    (i: Integration) => {
      if (i.statusKey) return connected[i.statusKey];
      if (i.id === "rest-api") return activeKeys > 0;
      if (MEETING_APP_IDS.includes(i.id)) return meetingAppConnected(i.id, meetingConns);
      return !!appConnected[i.id];
    },
    [connected, activeKeys, appConnected, meetingConns]
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return INTEGRATIONS.filter((i) => {
      if (category !== "all" && i.category !== category) return false;
      if (filter === "connected" && !isConnected(i)) return false;
      if (filter === "native" && i.kind !== "native") return false;
      if (filter === "soon" && i.kind !== "soon") return false;
      if (!q) return true;
      return (
        i.name.toLowerCase().includes(q) ||
        i.description.toLowerCase().includes(q) ||
        i.powers.some((p) => p.toLowerCase().includes(q))
      );
    });
  }, [INTEGRATIONS, query, category, filter, isConnected]);

  const counts = useMemo(
    () => ({
      total: INTEGRATIONS.length,
      connected: INTEGRATIONS.filter(isConnected).length,
      native: INTEGRATIONS.filter((i) => i.kind === "native").length,
      soon: INTEGRATIONS.filter((i) => i.kind === "soon").length,
    }),
    [INTEGRATIONS, isConnected]
  );

  const popular = useMemo(() => INTEGRATIONS.filter((i) => i.popular), [INTEGRATIONS]);

  const toggleRequest = (i: Integration) => {
    const already = requested.includes(i.id);
    const next = already ? requested.filter((x) => x !== i.id) : [...requested, i.id];
    setRequested(next);
    localStorage.setItem(REQUESTS_KEY, JSON.stringify(next));
    setToast(already ? `Removed your request for ${i.name}` : `Thanks! We'll let you know when ${i.name} is ready.`);
    setTimeout(() => setToast(null), 3000);
  };

  if (status === "loading" || loading) return <PageLoader />;

  const searching = query.trim() !== "" || category !== "all" || filter !== "all";

  return (
    <div className="min-h-screen bg-slate-50 text-gray-900">
      {toast && (
        <div className="fixed top-6 right-6 z-[100] flex items-center gap-3 rounded-2xl border border-emerald-200 bg-white px-5 py-3.5 text-sm font-medium text-emerald-700 shadow-lg ac-animate-fade-up">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100">
            <Check size={14} />
          </span>
          {toast}
        </div>
      )}

      <Sidebar />

      {setup &&
        (MEETING_APP_IDS.includes(setup.id) ? (
          <MeetingSetupPanel item={setup} onClose={() => setSetup(null)} onChanged={loadMeetingConnections} />
        ) : (
          <SetupPanel item={setup} hasApi={hasApi} onClose={() => setSetup(null)} onChanged={loadAppConnections} />
        ))}

      <main className="md:ml-64 min-h-screen flex flex-col">
        <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:p-10 space-y-6 sm:space-y-8 py-6">
          <PageHeader
            icon={Blocks}
            title="Integrations"
            description={`Connect ${brand.name} with the apps you already use for chat, sales, payments and automation.`}
            actions={
              <Link href="/settings" className={headerBtn.secondary}>
                <PlugZap size={16} /> Connection settings
              </Link>
            }
          >
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="All apps" value={counts.total} onClick={() => setFilter("all")} active={filter === "all"} />
              <Stat label="Connected" value={counts.connected} onClick={() => setFilter("connected")} active={filter === "connected"} tone="emerald" />
              <Stat label="Available now" value={counts.native} onClick={() => setFilter("native")} active={filter === "native"} tone="sky" />
              <Stat label="Coming soon" value={counts.soon} onClick={() => setFilter("soon")} active={filter === "soon"} tone="amber" />
            </div>
          </PageHeader>

          {integrationsHidden && (
            <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-800">
              <AlertCircle size={18} className="mt-0.5 shrink-0" />
              <p>Some integrations, such as Google Sheets, have been turned off for your account by your administrator.</p>
            </div>
          )}

          {/* Search + category filters */}
          <div className="space-y-4">
            <div className="relative">
              <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search apps, e.g. Shopify, HubSpot, payments, leads…"
                className="w-full rounded-2xl border border-slate-200 bg-white py-3 pl-11 pr-4 text-sm shadow-sm outline-none focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/10"
              />
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              <Chip active={category === "all"} onClick={() => setCategory("all")}>
                All categories
              </Chip>
              {CATEGORIES.map((c) => (
                <Chip key={c.id} active={category === c.id} onClick={() => setCategory(c.id)}>
                  {c.name}
                </Chip>
              ))}
            </div>
          </div>

          {/* Popular row on the default view */}
          {!searching && (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <Sparkles size={16} className="text-emerald-600" />
                <h2 className="text-base font-bold text-slate-900">Popular with {brand.name} businesses</h2>
              </div>
              <Grid>
                {popular.map((i) => (
                  <Card key={i.id} item={i} connected={isConnected(i)} requested={requested.includes(i.id)} onRequest={toggleRequest} onSetup={setSetup} blocked={blockedApps.includes(i.id)} />
                ))}
              </Grid>
            </section>
          )}

          {/* Grouped catalogue */}
          {visible.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
              <p className="font-semibold text-slate-700">No apps match your search.</p>
              <p className="mt-1 text-sm text-slate-500">Try another name, or clear the filters.</p>
              <button
                onClick={() => {
                  setQuery("");
                  setCategory("all");
                  setFilter("all");
                }}
                className={`${headerBtn.secondary} mt-4`}
              >
                Clear filters
              </button>
            </div>
          ) : (
            CATEGORIES.map((c) => {
              const items = visible.filter((i) => i.category === c.id);
              if (!items.length) return null;
              return (
                <section key={c.id} className="space-y-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      {c.name} <span className="ml-1 text-xs font-semibold text-slate-400">{items.length}</span>
                    </h2>
                    <p className="text-sm text-slate-500">{c.blurb}</p>
                  </div>
                  <Grid>
                    {items.map((i) => (
                      <Card key={i.id} item={i} connected={isConnected(i)} requested={requested.includes(i.id)} onRequest={toggleRequest} onSetup={setSetup} blocked={blockedApps.includes(i.id)} />
                    ))}
                  </Grid>
                </section>
              );
            })
          )}

          <div className="rounded-2xl border border-slate-200 bg-white px-6 py-5 text-sm text-slate-600">
            Don&apos;t see the app you need? Tap <strong>Notify me</strong> on any upcoming app, or contact support and tell us what
            you&apos;d like to connect.
          </div>
        </div>
      </main>
    </div>
  );
}

function Grid({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{children}</div>;
}

function Stat({
  label,
  value,
  onClick,
  active,
  tone = "slate",
}: {
  label: string;
  value: number;
  onClick: () => void;
  active: boolean;
  tone?: "slate" | "emerald" | "sky" | "amber";
}) {
  const toneText = { slate: "text-slate-900", emerald: "text-emerald-600", sky: "text-sky-600", amber: "text-amber-600" }[tone];
  return (
    <button
      onClick={onClick}
      className={`rounded-xl border px-4 py-3 text-left transition-colors ${
        active ? "border-emerald-300 bg-emerald-50/60" : "border-slate-200 bg-white hover:border-slate-300"
      }`}
    >
      <p className={`text-2xl font-bold ${toneText}`}>{value}</p>
      <p className="text-xs font-semibold text-slate-500">{label}</p>
    </button>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
        active ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-emerald-200 hover:text-emerald-700"
      }`}
    >
      {children}
    </button>
  );
}

function Card({
  item,
  connected,
  requested,
  onRequest,
  onSetup,
  blocked = false,
}: {
  item: Integration;
  blocked?: boolean;
  connected: boolean;
  requested: boolean;
  onRequest: (i: Integration) => void;
  onSetup: (i: Integration) => void;
}) {
  return (
    <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-all hover:border-slate-300 hover:shadow-md">
      <div className="flex items-start gap-3">
        <div
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[13px] font-bold text-white shadow-sm"
          style={{ backgroundColor: item.color }}
          aria-hidden
        >
          {item.mark}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-slate-900">{item.name}</h3>
            <Badge item={item} connected={connected} />
          </div>
          <p className="mt-1 text-[13px] leading-relaxed text-slate-500">{item.description}</p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {item.powers.map((p) => (
          <span key={p} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
            {p}
          </span>
        ))}
      </div>

      <div className="mt-auto pt-4">
        {blocked && item.kind === "native" ? (
          <div className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-400" title="Ask your admin to turn this on">
            Not available on your plan
          </div>
        ) : item.kind === "native" && item.href ? (
          <Link
            href={item.href}
            className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
              connected
                ? "border border-slate-200 bg-white text-slate-700 hover:border-emerald-200 hover:text-emerald-700"
                : "bg-emerald-600 text-white hover:bg-emerald-700"
            }`}
          >
            {connected ? "Manage" : item.statusKey ? "Connect" : "Open"} <ArrowRight size={15} />
          </Link>
        ) : item.kind === "native" ? (
          <button
            onClick={() => onSetup(item)}
            className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
              connected
                ? "border border-slate-200 bg-white text-slate-700 hover:border-emerald-200 hover:text-emerald-700"
                : "bg-emerald-600 text-white hover:bg-emerald-700"
            }`}
          >
            {connected ? "Manage" : "Connect"} <ArrowRight size={15} />
          </button>
        ) : (
          <button
            onClick={() => onRequest(item)}
            className={`inline-flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors ${
              requested
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-slate-200 bg-white text-slate-700 hover:border-emerald-200 hover:text-emerald-700"
            }`}
          >
            {requested ? (
              <>
                <Check size={15} /> We&apos;ll notify you
              </>
            ) : (
              <>
                <BellRing size={15} /> Notify me
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}

function Badge({ item, connected }: { item: Integration; connected: boolean }) {
  if (connected)
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700 ring-1 ring-emerald-200">
        <CheckCircle2 size={11} /> Connected
      </span>
    );
  if (item.kind === "native")
    return (
      <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-700 ring-1 ring-sky-200">
        Available
      </span>
    );
  return (
    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700 ring-1 ring-amber-200">
      Coming soon
    </span>
  );
}
