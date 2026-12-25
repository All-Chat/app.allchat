/* eslint-disable @next/next/no-img-element */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Globe,
  Palette,
  Image as ImageIcon,
  Mail,
  Bot,
  Save,
  Loader2,
  Check,
  Copy,
  RefreshCw,
  ShieldCheck,
  ShieldAlert,
  Clock,
  CircleDashed,
  Users,
  Sparkles,
  ExternalLink,
  Info,
  Lock,
  MessagesSquare,
  Megaphone,
  LayoutDashboard,
  Upload,
  Wand2,
  KeyRound,
} from "lucide-react";
import { toast } from "react-toastify";
import { MetaAppForm, OneClickSetup, type AppInfo, type Links } from "@/components/admin/OwnMetaApp";
import PasswordInput from "@/components/ui/PasswordInput";

type WL = {
  enabled: boolean;
  appName: string;
  logoUrl: string;
  faviconUrl: string;
  primaryColor: string;
  supportEmail: string;
  loginTagline: string;
  hideChatbot: boolean;
  brandUrl: string;
};

const EMPTY: WL = {
  enabled: false,
  appName: "",
  logoUrl: "",
  faviconUrl: "",
  primaryColor: "#10b981",
  supportEmail: "",
  loginTagline: "",
  hideChatbot: false,
  brandUrl: "",
};

const SWATCHES = ["#10b981", "#0ea5e9", "#6366f1", "#8b5cf6", "#ec4899", "#ef4444", "#f97316", "#eab308", "#14b8a6", "#0f172a"];

const fromServer = (w: any): WL => ({
  enabled: !!w?.enabled,
  appName: w?.appName || "",
  logoUrl: w?.logoUrl || "",
  faviconUrl: w?.faviconUrl || "",
  primaryColor: /^#[0-9a-f]{6}$/i.test(w?.primaryColor || "") ? w.primaryColor : "#10b981",
  supportEmail: w?.supportEmail || "",
  loginTagline: w?.loginTagline || "",
  hideChatbot: w?.hideChatbot === true,
  brandUrl: w?.brandUrl || "",
});

const cleanDomain = (v: string) =>
  v.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").split(/[/?#\s]/)[0].replace(/^www\./, "");

export default function WhiteLabelTab({ userId, onClose }: { userId: string; onClose: () => void }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [form, setForm] = useState<WL>(EMPTY);
  const [saved, setSaved] = useState<WL>(EMPTY);
  const [ssl, setSsl] = useState<{ status: string; message: string; at: string | null }>({ status: "none", message: "", at: null });
  const [info, setInfo] = useState<any>(null);
  const [dnsTargets, setDnsTargets] = useState<{ ip: string | null; cname: string | null }>({ ip: null, cname: null });
  const [dnsCheck, setDnsCheck] = useState<any>(null);
  // The client's own Google Cloud app for Google Sheets (optional)
  const [gInfo, setGInfo] = useState<{ clientId: string; secretSet: boolean }>({ clientId: "", secretSet: false });
  const [gClientId, setGClientId] = useState("");
  const [gSecret, setGSecret] = useState("");
  const [gSaving, setGSaving] = useState(false);
  const [metaInfo, setMetaInfo] = useState<AppInfo>({ appId: "", configId: "", socialConfigId: "", secretSet: false });
  const [links, setLinks] = useState<Links | null>(null);
  const [logoColors, setLogoColors] = useState<string[]>([]);
  const [paletteNote, setPaletteNote] = useState("");

  const apply = useCallback((d: any) => {
    const wl = fromServer(d.whiteLabel);
    setForm(wl);
    setSaved(wl);
    setSsl({ status: d.whiteLabel?.sslStatus || "none", message: d.whiteLabel?.sslMessage || "", at: d.whiteLabel?.sslUpdatedAt || null });
    setInfo(d.user);
    setDnsTargets(d.dns || { ip: null, cname: null });
    if (d.whiteLabel?.meta) setMetaInfo(d.whiteLabel.meta);
    if (d.links) setLinks(d.links);
    const g = d.whiteLabel?.google || {};
    setGInfo({ clientId: g.clientId || "", secretSet: !!g.secretSet });
    setGClientId(g.clientId || "");
    setGSecret("");
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/whitelabel?userId=${encodeURIComponent(userId)}`, { cache: "no-store" });
      const d = await res.json();
      if (!d.success) throw new Error(d.message);
      apply(d);
    } catch (e: any) {
      toast.error(e?.message || "Couldn't load white label settings");
    } finally {
      setLoading(false);
    }
  }, [userId, apply]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    load();
  }, [load]);

  // While SSL is being set up, refresh the status every 10 seconds
  useEffect(() => {
    if (ssl.status !== "pending") return;
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [ssl.status, load]);

  // Read the main colors out of the logo whenever it changes
  useEffect(() => {
    let alive = true;
    const src = form.logoUrl || form.faviconUrl;
    if (!src) {
      Promise.resolve().then(() => alive && (setLogoColors([]), setPaletteNote("")));
      return () => {
        alive = false;
      };
    }
    extractPalette(src)
      .then((cols) => {
        if (!alive) return;
        setLogoColors(cols);
        setPaletteNote(cols.length ? "" : "No strong colors found in the logo.");
      })
      .catch(() => {
        if (!alive) return;
        setLogoColors([]);
        setPaletteNote("Couldn't read colors from this link. Upload the file instead to get its colors.");
      });
    return () => {
      alive = false;
    };
  }, [form.logoUrl, form.faviconUrl]);

  /** After an upload, also switch the theme to the logo's main color. */
  const onLogoUploaded = async (url: string) => {
    set("logoUrl", url);
    try {
      const cols = await extractPalette(url);
      if (cols[0]) {
        set("primaryColor", cols[0]);
        toast.info("Theme color taken from the logo. You can change it below.");
      }
    } catch {}
  };

  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(saved), [form, saved]);
  const set = <K extends keyof WL>(k: K, v: WL[K]) => setForm((f) => ({ ...f, [k]: v }));

  const post = async (body: any) => {
    const res = await fetch("/api/admin/whitelabel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, ...body }),
    });
    return res.json();
  };

  const save = async () => {
    setSaving(true);
    try {
      const d = await post({ whiteLabel: form });
      if (!d.success) throw new Error(d.message);
      apply(d);
      if (d.dnsCheck) setDnsCheck(d.dnsCheck);
      toast.success(d.message || "Saved");
    } catch (e: any) {
      toast.error(e?.message || "Couldn't save");
    } finally {
      setSaving(false);
    }
  };

  const checkDns = async (domain: string, quiet = false) => {
    if (!looksLikeDomain(domain)) return;
    setChecking(true);
    try {
      const d = await post({ action: "checkDns", domain });
      if (!d.success) throw new Error(d.message);
      setDnsCheck(d.dnsCheck);
      if (d.sslStarted) {
        apply(d);
        toast.success("DNS is ready. SSL setup started automatically.");
      }
    } catch (e: any) {
      if (!quiet) toast.error(e?.message || "DNS check failed");
    } finally {
      setChecking(false);
    }
  };

  // Check DNS automatically when the tab opens and shortly after the domain is typed
  const typedDomain = form.brandUrl;
  useEffect(() => {
    if (!looksLikeDomain(typedDomain)) return;
    const t = setTimeout(() => checkDns(typedDomain, true), 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-run only when the domain changes
  }, [typedDomain]);

  // While the saved domain isn't pointing here yet, re-check every 30 seconds (SSL then starts by itself)
  const waitingForDns =
    !!saved.enabled && !!saved.brandUrl && dnsCheck?.domain === saved.brandUrl && !dnsCheck?.ok && ssl.status !== "active";
  useEffect(() => {
    if (!waitingForDns) return;
    const t = setInterval(() => checkDns(saved.brandUrl, true), 30_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- interval only depends on the waiting state
  }, [waitingForDns, saved.brandUrl]);

  const retrySsl = async () => {
    setRetrying(true);
    try {
      const d = await post({ action: "provision" });
      if (d.user) apply(d);
      if (!d.success) throw new Error(d.message);
      toast.success(d.message);
    } catch (e: any) {
      toast.error(e?.message || "Couldn't start SSL setup");
    } finally {
      setRetrying(false);
    }
  };

  const saveGoogle = async (clear = false) => {
    setGSaving(true);
    try {
      const d = await post(clear ? { action: "google", clear: true } : { action: "google", clientId: gClientId, clientSecret: gSecret });
      if (!d.success) throw new Error(d.message);
      apply(d);
      toast.success(d.message);
    } catch (e: any) {
      toast.error(e?.message || "Couldn't save");
    } finally {
      setGSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-sm text-slate-400">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading white label settings…
      </div>
    );
  }

  const color = form.primaryColor;
  const name = form.appName || "Your Brand";
  const domain = form.brandUrl;
  const showDomain = looksLikeDomain(domain);
  const domainUnsaved = domain !== saved.brandUrl;
  // Only show a check result that belongs to the domain in the box
  const check = dnsCheck?.domain === domain ? dnsCheck : null;
  const dnsState: "ok" | "bad" | "wait" | "idle" = checking && !check
    ? "wait"
    : !check
      ? "idle"
      : check.state === "ok"
        ? "ok"
        : check.state === "propagating"
          ? "wait"
          : "bad";

  return (
    <div className="space-y-5">
      {/* ===== Hero / master switch ===== */}
      <div
        className="relative overflow-hidden rounded-2xl border p-5 sm:p-6 transition-colors"
        style={{
          borderColor: form.enabled ? `${color}55` : "#e2e8f0",
          background: form.enabled ? `linear-gradient(135deg, ${color}14, #ffffff 60%)` : "#ffffff",
        }}
      >
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full blur-3xl" style={{ background: `${color}22` }} />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-lg" style={{ background: color, boxShadow: `0 8px 20px -6px ${color}` }}>
              <Sparkles className="h-5 w-5" />
            </span>
            <div>
              <p className="text-base font-bold text-slate-900">White Label</p>
              <p className="mt-0.5 text-xs text-slate-500 max-w-md">
                Run the dashboard under this client&apos;s own name, logo, color and domain. Their team and their customers never see AllChat.
              </p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <Pill tone={form.enabled ? "green" : "slate"}>{form.enabled ? "Active" : "Off"}</Pill>
                {info?.isTenant ? (
                  <Pill tone="indigo">
                    <Users className="h-3 w-3" /> Tenant · {info.subUsers} sub-user{info.subUsers === 1 ? "" : "s"} get this brand
                  </Pill>
                ) : (
                  <Pill tone="amber">
                    <Info className="h-3 w-3" /> Not a tenant: only this account gets the brand
                  </Pill>
                )}
                {info?.parentTenant && <Pill tone="slate">Sub-user of {info.parentTenant}</Pill>}
              </div>
            </div>
          </div>
          <Toggle on={form.enabled} color={color} onChange={(v) => set("enabled", v)} label="Enable white label" />
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
        {/* ===== Form ===== */}
        <div className="space-y-5">
          <Card icon={Palette} title="Brand identity" subtitle="How the dashboard looks for this client.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Brand name" hint='Shown as "{name} CRM" in the sidebar and tab title.'>
                <input className={inputCls} value={form.appName} maxLength={60} onChange={(e) => set("appName", e.target.value)} placeholder="The Real Leads" />
              </Field>
              <Field label="Login tagline" hint="Optional line under “Welcome back”.">
                <input className={inputCls} value={form.loginTagline} maxLength={140} onChange={(e) => set("loginTagline", e.target.value)} placeholder={`Sign in to your ${name} dashboard.`} />
              </Field>
            </div>

            <div className="mt-4">
              <label className={labelCls}>Brand color</label>
              {(logoColors.length > 0 || paletteNote) && (
                <div className="mb-3 rounded-xl border border-slate-200 bg-gradient-to-r from-slate-50 to-white p-3">
                  <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
                    <Wand2 className="h-3.5 w-3.5" /> Colors from the logo
                  </p>
                  {logoColors.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {logoColors.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => set("primaryColor", s)}
                          className={`flex items-center gap-2 rounded-lg border bg-white py-1 pl-1 pr-2.5 text-[11px] font-mono font-semibold uppercase transition-all hover:shadow ${
                            color.toLowerCase() === s ? "border-slate-900 ring-2 ring-slate-900/10" : "border-slate-200"
                          }`}
                        >
                          <span className="h-6 w-6 rounded-md" style={{ background: s }} />
                          {s}
                          {color.toLowerCase() === s && <Check className="h-3 w-3" />}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-400">{paletteNote}</p>
                  )}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {SWATCHES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => set("primaryColor", s)}
                    className="relative h-8 w-8 rounded-full border-2 transition-transform hover:scale-110"
                    style={{ background: s, borderColor: color.toLowerCase() === s ? "#0f172a" : "white", boxShadow: "0 0 0 1px #e2e8f0" }}
                    aria-label={`Use ${s}`}
                  >
                    {color.toLowerCase() === s && <Check className="absolute inset-0 m-auto h-4 w-4 text-white" />}
                  </button>
                ))}
                <div className="ml-1 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 py-1 pl-1 pr-3" title="Pick any color">
                  <input type="color" value={color} onChange={(e) => set("primaryColor", e.target.value)} className="h-7 w-9 cursor-pointer rounded-lg border-0 bg-transparent p-0" />
                  <input
                    value={color}
                    onChange={(e) => set("primaryColor", e.target.value.startsWith("#") ? e.target.value.slice(0, 7) : `#${e.target.value.slice(0, 6)}`)}
                    className="w-20 bg-transparent font-mono text-xs font-semibold uppercase text-slate-700 outline-none"
                  />
                </div>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-400">Pick a logo color, a preset, or any color with the picker. The whole dashboard uses this color.</p>
            </div>
          </Card>

          <Card icon={ImageIcon} title="Logo & icon" subtitle="Upload an image (PNG, JPG, WEBP, SVG, max 2 MB) or paste an https link.">
            <div className="grid gap-4 sm:grid-cols-2">
              <ImageField label="Logo" hint="Wide logo for the top bar and login page." value={form.logoUrl} onChange={(v) => set("logoUrl", v)} onUploaded={onLogoUploaded} wide />
              <ImageField label="Favicon / square icon" hint="Browser tab icon. Uses the logo if empty." value={form.faviconUrl} onChange={(v) => set("faviconUrl", v)} />
            </div>
          </Card>

          <Card icon={Mail} title="Support" subtitle="Who this client's users contact for help.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Support email" hint="Shown on the login page help text.">
                <input type="email" className={inputCls} value={form.supportEmail} onChange={(e) => set("supportEmail", e.target.value)} placeholder="support@therealleads.in" />
              </Field>
              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                <div className="flex items-start gap-2.5">
                  <Bot className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <div>
                    <p className="text-[13px] font-semibold text-slate-800">Hide helper chatbot</p>
                    <p className="text-[11px] text-slate-400">When shown, it says “Alex from {name}”.</p>
                  </div>
                </div>
                <Toggle on={form.hideChatbot} color={color} onChange={(v) => set("hideChatbot", v)} label="Hide helper bot" small />
              </div>
            </div>
          </Card>

          {/* ===== Domain ===== */}
          <Card icon={Globe} title="Custom domain" subtitle="The website this client's team opens to use the dashboard.">
            <Field label="Domain" hint="A subdomain like app.theirbrand.com is easiest. No http:// or www.">
              <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 focus-within:border-slate-400 focus-within:bg-white">
                <span className="pl-3 pr-1 text-sm text-slate-400">https://</span>
                <input
                  className="w-full bg-transparent py-2.5 pr-3 text-sm font-medium text-slate-900 outline-none"
                  value={form.brandUrl}
                  onChange={(e) => set("brandUrl", cleanDomain(e.target.value))}
                  placeholder="app.therealleads.in"
                />
              </div>
            </Field>

            {showDomain && (
              <div className="mt-4 space-y-4">
                {/* Status row */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <StatusBox
                    title={check?.state === "propagating" ? "DNS (almost ready)" : "DNS"}
                    state={dnsState}
                    text={check ? check.message : checking ? "Checking with Google, Cloudflare and Quad9…" : "Not checked yet"}
                    action={
                      <button onClick={() => checkDns(domain)} disabled={checking} className={smallBtn}>
                        {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Check
                      </button>
                    }
                    footer={
                      check ? (
                        <div className="mt-2 space-y-1.5">
                          <div className="flex flex-wrap gap-1">
                            {check.resolvers.map((r: any) => {
                              const good = !!check.expectedIp && r.ips.includes(check.expectedIp);
                              return (
                                <span
                                  key={r.name}
                                  title={r.ips.join(", ") || "no record"}
                                  className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
                                    good ? "border-emerald-200 bg-white text-emerald-700" : "border-slate-200 bg-white text-slate-500"
                                  }`}
                                >
                                  {good ? <Check className="h-2.5 w-2.5" /> : <CircleDashed className="h-2.5 w-2.5" />}
                                  {r.name}: {r.ips[0] || "none"}
                                </span>
                              );
                            })}
                          </div>
                          {check.warning && <p className="text-[11px] font-semibold text-amber-700">⚠ {check.warning}</p>}
                          <p className="text-[10px] text-slate-400">
                            Checked {new Date(check.checkedAt).toLocaleTimeString()}
                            {waitingForDns ? " · re-checking every 30s" : ""}
                          </p>
                        </div>
                      ) : null
                    }
                  />
                  <StatusBox
                    title="SSL certificate"
                    state={
                      domainUnsaved
                        ? "idle"
                        : ssl.status === "active"
                          ? "ok"
                          : ssl.status === "failed"
                            ? "bad"
                            : ssl.status === "pending" || ssl.status === "waiting"
                              ? "wait"
                              : "idle"
                    }
                    text={
                      domainUnsaved
                        ? "Save to set up SSL for this domain."
                        : ssl.status === "active"
                          ? "Secure. https is working."
                          : ssl.status === "pending"
                            ? "Setting up… checks again every 10s."
                            : ssl.status === "waiting"
                              ? "Waiting for DNS. Starts by itself when DNS is ready."
                              : ssl.status === "failed"
                                ? ssl.message || "Setup failed."
                                : form.enabled
                                  ? "Starts after you save, once DNS works."
                                  : "Turn on white label and save to start."
                    }
                    action={
                      !domainUnsaved && saved.enabled && ssl.status !== "pending" && ssl.status !== "waiting" ? (
                        <button onClick={retrySsl} disabled={retrying} className={smallBtn}>
                          {retrying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                          {ssl.status === "active" ? "Renew" : "Retry"}
                        </button>
                      ) : null
                    }
                  />
                </div>

                {/* DNS instructions */}
                <div className="rounded-xl border border-slate-200 bg-white">
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
                    <p className="text-xs font-bold text-slate-700">Ask the client to add this DNS record</p>
                    {ssl.status === "active" && !domainUnsaved && (
                      <a href={`https://${saved.brandUrl}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900">
                        Open site <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="text-[10px] uppercase tracking-wider text-slate-400">
                        <tr>
                          <th className="px-4 py-2 font-bold">Type</th>
                          <th className="px-4 py-2 font-bold">Name / Host</th>
                          <th className="px-4 py-2 font-bold">Value / Points to</th>
                        </tr>
                      </thead>
                      <tbody className="font-mono text-slate-700">
                        {dnsTargets.cname && isSubdomain(domain) && (
                          <tr className="border-t border-slate-100">
                            <td className="px-4 py-2.5 font-bold">CNAME</td>
                            <td className="px-4 py-2.5"><CopyText value={hostLabel(domain)} /></td>
                            <td className="px-4 py-2.5"><CopyText value={dnsTargets.cname} /></td>
                          </tr>
                        )}
                        <tr className="border-t border-slate-100">
                          <td className="px-4 py-2.5 font-bold">A</td>
                          <td className="px-4 py-2.5"><CopyText value={hostLabel(domain)} /></td>
                          <td className="px-4 py-2.5">
                            {dnsTargets.ip ? <CopyText value={dnsTargets.ip} /> : <span className="font-sans text-amber-600">Set WHITELABEL_SERVER_IP in .env</span>}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <p className="border-t border-slate-100 px-4 py-2.5 text-[11px] text-slate-400">
                    {dnsTargets.cname && isSubdomain(domain) ? "Use either the CNAME or the A record, not both. " : ""}
                    Add it at the company where the domain&apos;s DNS is managed. New records usually work in 5–30 minutes. Once DNS works, SSL is set up automatically.
                  </p>
                </div>
              </div>
            )}
          </Card>

          {/* ===== Client's own Meta app (optional) ===== */}
          <Card icon={KeyRound} title="Their own Meta app (optional)" subtitle="Used for WhatsApp, Facebook, Instagram, Ads and Leads. If you add nothing, they use the AllChat app.">
            <MetaAppForm info={metaInfo} post={post} apply={apply} />
          </Card>

          {/* ===== Google Sheets: client's own Google app (optional) ===== */}
          <Card icon={KeyRound} title="Google Sheets under their brand (optional)" subtitle="Without this, connecting Google Sheets on their domain shows AllChat on Google's screen.">
            <div className="space-y-3">
              <div className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${gInfo.clientId && gInfo.secretSet ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-slate-50 text-slate-600"}`}>
                {gInfo.clientId && gInfo.secretSet ? <ShieldCheck className="h-4 w-4" /> : <Info className="h-4 w-4" />}
                {gInfo.clientId && gInfo.secretSet ? "Using their own Google app: Google shows their name." : "Using AllChat's Google app (default)."}
              </div>
              {!(gInfo.clientId && gInfo.secretSet) && saved.brandUrl && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  <p className="font-bold">Using AllChat&apos;s Google app? Add these redirect URIs to AllChat&apos;s Google Cloud app once</p>
                  <p className="mt-0.5">console.cloud.google.com → APIs &amp; Services → Credentials → AllChat&apos;s OAuth client → Authorized redirect URIs:</p>
                  <div className="mt-1.5 space-y-1.5"><CopyText value={`https://${saved.brandUrl}/api/google-sheets/callback`} /><CopyText value={`https://${saved.brandUrl}/api/google-business/callback`} /></div>
                </div>
              )}
              <details className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600">
                <summary className="cursor-pointer font-bold text-slate-800">How the client sets up their Google app</summary>
                <ol className="mt-2 list-decimal space-y-1 pl-5">
                  <li>In <b>console.cloud.google.com</b> (their own Google account), create a project and enable the <b>Google Sheets API</b> and <b>Google Drive API</b>.</li>
                  <li><b>OAuth consent screen:</b> app name = their brand, External, In production, scope only <code>.../auth/drive.file</code>. Add their homepage, privacy and terms links.</li>
                  <li><b>Credentials → Create OAuth client ID → Web application</b>, with:</li>
                </ol>
                <div className="mt-2 space-y-1.5 pl-5">
                  <p>Authorized JavaScript origin:</p>
                  <CopyText value={saved.brandUrl ? `https://${saved.brandUrl}` : "https://(save the domain first)"} />
                  <p className="pt-1">Authorized redirect URIs:</p>
                  <CopyText value={saved.brandUrl ? `https://${saved.brandUrl}/api/google-sheets/callback` : "https://(save the domain first)/api/google-sheets/callback"} />
                  <CopyText value={saved.brandUrl ? `https://${saved.brandUrl}/api/google-business/callback` : "https://(save the domain first)/api/google-business/callback"} />
                  <p>The second one is for Google Business. For that, Google must also approve the client&apos;s own project for the Business Profile APIs.</p>
                </div>
                <p className="mt-2 pl-5">4. Paste the Client ID and Client Secret below.</p>
              </details>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Client ID">
                  <input className={inputCls} value={gClientId} onChange={(e) => setGClientId(e.target.value.trim())} placeholder="1234-abc.apps.googleusercontent.com" />
                </Field>
                <Field label="Client Secret">
                  <PasswordInput className={inputCls} value={gSecret} onChange={(e) => setGSecret(e.target.value)} placeholder={gInfo.secretSet ? "•••••••• saved (paste to replace)" : "GOCSPX-…"} autoComplete="off" />
                </Field>
              </div>
              <p className="text-[11px] text-slate-400">Changing or removing it means users who connected with the old app must connect Google Sheets again.</p>
              <div className="flex flex-wrap justify-end gap-2">
                {gInfo.clientId && (
                  <button type="button" onClick={() => { if (confirm("Remove their Google app? Google Sheets on this domain will use AllChat's app again.")) saveGoogle(true); }} disabled={gSaving} className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-bold text-red-700 disabled:opacity-50">
                    Remove
                  </button>
                )}
                <button type="button" onClick={() => saveGoogle(false)} disabled={gSaving || !gClientId || (!gSecret && !gInfo.secretSet) || !saved.brandUrl} className="flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2 text-xs font-bold text-white disabled:opacity-50">
                  {gSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Save Google app
                </button>
              </div>
              {!saved.brandUrl && <p className="text-[11px] font-semibold text-amber-700">Save a custom domain first: Google needs it for the redirect address.</p>}
            </div>
          </Card>

          {links && (
            <Card icon={ShieldCheck} title="Set up the Meta and Google addresses" subtitle="So login and messages work for this client.">
              <OneClickSetup links={links} own={!!metaInfo.appId && metaInfo.secretSet} domain={saved.brandUrl} post={post} />
            </Card>
          )}
        </div>

        {/* ===== Live preview ===== */}
        <div className="xl:sticky xl:top-4 h-fit space-y-3">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-slate-400">
            <LayoutDashboard className="h-3 w-3" /> Live preview
          </p>
          <Preview form={form} />
        </div>
      </div>

      {/* ===== Save bar ===== */}
      <div className="sticky bottom-3 z-10 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white/90 p-3 shadow-lg backdrop-blur sm:flex-row sm:items-center sm:justify-between">
        <p className="px-1 text-xs text-slate-500">
          {dirty ? (
            <span className="flex items-center gap-1.5 font-semibold text-amber-600">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> Unsaved changes
            </span>
          ) : (
            <span className="flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 text-emerald-500" /> All changes saved. Users see them on their next page load.
            </span>
          )}
        </p>
        <div className="flex gap-2">
          <button onClick={onClose} className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-medium hover:bg-slate-50">
            Close
          </button>
          <button
            onClick={save}
            disabled={saving || !dirty}
            className="flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-bold text-white shadow-md transition-all hover:brightness-110 disabled:opacity-50"
            style={{ background: `linear-gradient(135deg, ${color}, ${color}cc)` }}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save White Label
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Pieces                                                             */
/* ------------------------------------------------------------------ */

const inputCls =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-all placeholder:text-slate-400 focus:border-slate-400 focus:bg-white";
const labelCls = "mb-1.5 block text-[11px] font-bold uppercase tracking-widest text-slate-500";
const smallBtn =
  "flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50";

function looksLikeDomain(d: string) {
  return /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(d || "");
}
function isSubdomain(d: string) {
  return d.split(".").length > 2;
}
/** DNS "name" field: "@" for the root domain, else the part before the root (approximate for .co.in style domains). */
function hostLabel(d: string) {
  const parts = d.split(".");
  const twoPartTld = /^(co|com|net|org|gov|ac|edu)\.[a-z]{2}$/.test(parts.slice(-2).join("."));
  const rootLen = twoPartTld ? 3 : 2;
  return parts.length > rootLen ? parts.slice(0, parts.length - rootLen).join(".") : "@";
}

function Card({ icon: Icon, title, subtitle, children }: { icon: any; title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-start gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
          <Icon className="h-4 w-4" />
        </span>
        <div>
          <p className="text-sm font-bold text-slate-900">{title}</p>
          <p className="text-xs text-slate-400">{subtitle}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className={labelCls}>{label}</label>
      {children}
      {hint && <p className="mt-1 text-[11px] text-slate-400">{hint}</p>}
    </div>
  );
}

function ImageField({
  label,
  hint,
  value,
  onChange,
  onUploaded,
  wide,
}: {
  label: string;
  hint: string;
  value: string;
  onChange: (v: string) => void;
  onUploaded?: (url: string) => void;
  wide?: boolean;
}) {
  const [brokenUrl, setBrokenUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const broken = !!value && brokenUrl === value;

  const upload = async (file?: File | null) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) return toast.error("Image is larger than 2 MB");
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/admin/whitelabel/upload", { method: "POST", body: fd });
      const d = await res.json();
      if (!d.success) throw new Error(d.message);
      if (onUploaded) onUploaded(d.url);
      else onChange(d.url);
      toast.success(`${label} uploaded`);
    } catch (e: any) {
      toast.error(e?.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <label className={labelCls}>{label}</label>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          upload(e.dataTransfer.files?.[0]);
        }}
        className={`rounded-xl border-2 border-dashed p-3 transition-colors ${dragging ? "border-slate-500 bg-slate-50" : "border-slate-200"}`}
      >
        <div className="flex items-center gap-3">
          <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-[repeating-conic-gradient(#f1f5f9_0_25%,#fff_0_50%)] bg-[length:12px_12px] ${wide ? "h-14 w-24" : "h-14 w-14"}`}>
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
            ) : value && !broken ? (
              <img src={value} alt="" onError={() => setBrokenUrl(value)} className="h-full w-full object-contain p-1.5" />
            ) : broken ? (
              <ShieldAlert className="h-4 w-4 text-red-400" />
            ) : (
              <ImageIcon className="h-4 w-4 text-slate-300" />
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex gap-1.5">
              <label className={`flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-700 ${uploading ? "pointer-events-none opacity-60" : ""}`}>
                <Upload className="h-3.5 w-3.5" /> {value ? "Replace" : "Upload"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml,image/x-icon,.ico"
                  className="hidden"
                  onChange={(e) => {
                    upload(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              {value && (
                <button type="button" onClick={() => onChange("")} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-500 hover:bg-slate-50">
                  Remove
                </button>
              )}
            </div>
            <input
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700 outline-none focus:border-slate-400 focus:bg-white"
              value={value}
              onChange={(e) => onChange(e.target.value.trim())}
              placeholder="…or paste https://…/logo.png"
            />
          </div>
        </div>
        <p className="mt-2 text-[10px] text-slate-400">Drag and drop an image here</p>
      </div>
      <p className={`mt-1 text-[11px] ${broken ? "text-red-500" : "text-slate-400"}`}>{broken ? "This image didn't load. Check the link." : hint}</p>
    </div>
  );
}

/**
 * Finds the main colors in an image: draws it small on a canvas, groups similar pixels,
 * skips near-white / near-black / grey, and returns up to 5 distinct hex colors (most used first).
 * Fails for links on other sites that block reading (CORS); uploaded files always work.
 */
function extractPalette(src: string): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    if (/^https?:/i.test(src) && !src.startsWith(window.location.origin)) img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return resolve([]);
        ctx.drawImage(img, 0, 0, size, size);
        const px = ctx.getImageData(0, 0, size, size).data;
        const buckets = new Map<string, { r: number; g: number; b: number; n: number }>();
        for (let i = 0; i < px.length; i += 4) {
          const [r, g, b, a] = [px[i], px[i + 1], px[i + 2], px[i + 3]];
          if (a < 160) continue;
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const sat = max === 0 ? 0 : (max - min) / max;
          if (max > 240 && sat < 0.12) continue; // white
          if (max < 35) continue; // black
          if (sat < 0.18) continue; // grey
          const key = `${r >> 4}-${g >> 4}-${b >> 4}`;
          const e = buckets.get(key) || { r: 0, g: 0, b: 0, n: 0 };
          e.r += r;
          e.g += g;
          e.b += b;
          e.n++;
          buckets.set(key, e);
        }
        const sorted = [...buckets.values()].sort((x, y) => y.n - x.n).map((e) => [e.r / e.n, e.g / e.n, e.b / e.n]);
        const picked: number[][] = [];
        for (const c of sorted) {
          if (picked.every((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) > 60)) picked.push(c);
          if (picked.length === 5) break;
        }
        const hex = (n: number) => Math.round(n).toString(16).padStart(2, "0");
        resolve(picked.map(([r, g, b]) => `#${hex(r)}${hex(g)}${hex(b)}`));
      } catch (e) {
        reject(e);
      }
    };
    img.onerror = () => reject(new Error("load failed"));
    img.src = src;
  });
}

function Toggle({ on, onChange, color, label, small }: { on: boolean; onChange: (v: boolean) => void; color: string; label: string; small?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative inline-flex shrink-0 items-center rounded-full transition-colors ${small ? "h-5 w-9" : "h-7 w-12"}`}
      style={{ background: on ? color : "#e2e8f0" }}
    >
      <span
        className={`inline-block transform rounded-full bg-white shadow transition-transform ${small ? "h-3.5 w-3.5" : "h-5 w-5"} ${
          on ? (small ? "translate-x-[18px]" : "translate-x-6") : "translate-x-1"
        }`}
      />
    </button>
  );
}

function Pill({ tone, children }: { tone: "green" | "slate" | "indigo" | "amber"; children: React.ReactNode }) {
  const map = {
    green: "bg-emerald-50 text-emerald-700 border-emerald-200",
    slate: "bg-slate-50 text-slate-600 border-slate-200",
    indigo: "bg-indigo-50 text-indigo-700 border-indigo-200",
    amber: "bg-amber-50 text-amber-700 border-amber-200",
  };
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${map[tone]}`}>{children}</span>;
}

function StatusBox({
  title,
  state,
  text,
  action,
  footer,
}: {
  title: string;
  state: "ok" | "bad" | "wait" | "idle";
  text: string;
  action?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const look = {
    ok: { box: "border-emerald-200 bg-emerald-50/60", icon: <ShieldCheck className="h-4 w-4 text-emerald-600" />, label: "text-emerald-700" },
    bad: { box: "border-red-200 bg-red-50/60", icon: <ShieldAlert className="h-4 w-4 text-red-500" />, label: "text-red-700" },
    wait: { box: "border-amber-200 bg-amber-50/60", icon: <Clock className="h-4 w-4 animate-pulse text-amber-500" />, label: "text-amber-700" },
    idle: { box: "border-slate-200 bg-slate-50/60", icon: <CircleDashed className="h-4 w-4 text-slate-400" />, label: "text-slate-600" },
  }[state];
  return (
    <div className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 ${look.box}`}>
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="mt-0.5">{look.icon}</span>
        <div className="min-w-0">
          <p className={`text-xs font-bold ${look.label}`}>{title}</p>
          <p className="mt-0.5 break-words text-[11px] text-slate-500">{text}</p>
          {footer}
        </div>
      </div>
      {action}
    </div>
  );
}

function CopyText({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(value);
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
      className="group inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-1 hover:bg-slate-200"
      title="Copy"
    >
      {value}
      {done ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3 text-slate-400 group-hover:text-slate-600" />}
    </button>
  );
}

/** Small mock of the client's login page and sidebar in their colors. */
function Preview({ form }: { form: WL }) {
  const c = form.primaryColor;
  const name = form.appName || "Your Brand";
  const icon = form.faviconUrl || form.logoUrl;
  return (
    <div className="space-y-3">
      {/* Browser + login */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
          <span className="flex gap-1">
            <i className="h-2 w-2 rounded-full bg-red-300" />
            <i className="h-2 w-2 rounded-full bg-amber-300" />
            <i className="h-2 w-2 rounded-full bg-emerald-300" />
          </span>
          <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md bg-white px-2 py-1 text-[10px] text-slate-500 border border-slate-200">
            <Lock className="h-2.5 w-2.5 text-emerald-600" />
            <span className="truncate">{form.brandUrl || "app.yourbrand.com"}</span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 border-b border-slate-100 px-3 py-1.5">
          {icon ? <img src={icon} alt="" className="h-3.5 w-3.5 rounded-sm object-contain" /> : <span className="h-3.5 w-3.5 rounded-sm" style={{ background: c }} />}
          <span className="truncate text-[10px] font-medium text-slate-600">{name} CRM</span>
        </div>
        <div className="grid grid-cols-[1fr_1.1fr]">
          <div className="relative overflow-hidden p-3 text-white" style={{ background: `color-mix(in oklab, ${c} 24%, black)` }}>
            <div className="absolute -left-6 -top-6 h-20 w-20 rounded-full blur-2xl" style={{ background: `${c}66` }} />
            <p className="relative text-[9px] font-bold uppercase tracking-wider opacity-70">WhatsApp CRM</p>
            <p className="relative mt-1 text-[11px] font-bold leading-tight">
              Every conversation, <span style={{ color: c }}>in one place.</span>
            </p>
            <div className="relative mt-3 space-y-1.5">
              {[Megaphone, MessagesSquare].map((I, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  <span className="flex h-4 w-4 items-center justify-center rounded bg-white/10">
                    <I className="h-2.5 w-2.5" style={{ color: c }} />
                  </span>
                  <span className="h-1.5 w-12 rounded bg-white/20" />
                </div>
              ))}
            </div>
          </div>
          <div className="p-3">
            {form.logoUrl ? (
              <img src={form.logoUrl} alt="" className="mb-2 h-6 max-w-[110px] object-contain" />
            ) : (
              <span className="mb-2 flex h-6 w-6 items-center justify-center rounded-lg text-white" style={{ background: c }}>
                <MessagesSquare className="h-3 w-3" />
              </span>
            )}
            <p className="text-[11px] font-bold text-slate-900">Welcome back</p>
            <p className="truncate text-[8px] text-slate-400">{form.loginTagline || `Sign in to your ${name} dashboard.`}</p>
            <div className="mt-2 space-y-1.5">
              <div className="h-4 rounded border border-slate-200 bg-slate-50" />
              <div className="h-4 rounded border border-slate-200 bg-slate-50" />
              <div className="flex h-4 items-center justify-center rounded text-[8px] font-bold text-white" style={{ background: c }}>
                Sign in
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Sidebar */}
      <div className="flex overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="w-[46%] border-r border-slate-100 p-3">
          <div className="mb-3 flex items-center gap-1.5">
            {icon ? (
              <img src={icon} alt="" className="h-5 w-5 rounded object-contain" />
            ) : (
              <span className="h-5 w-5 rounded" style={{ background: `linear-gradient(135deg, ${c}, color-mix(in oklab, ${c} 70%, black))` }} />
            )}
            <span className="truncate text-[10px] font-bold text-slate-900">{name} CRM</span>
          </div>
          {["Dashboard", "Live Chat", "Campaigns", "Contacts"].map((l, i) => (
            <div
              key={l}
              className="mb-1 rounded-md px-2 py-1 text-[9px] font-semibold"
              style={i === 1 ? { background: `color-mix(in oklab, ${c} 12%, white)`, color: `color-mix(in oklab, ${c} 65%, black)` } : { color: "#64748b" }}
            >
              {l}
            </div>
          ))}
        </div>
        <div className="flex-1 space-y-2 p-3">
          <div className="h-2 w-16 rounded bg-slate-200" />
          <div className="grid grid-cols-2 gap-1.5">
            <div className="h-9 rounded-lg border border-slate-100 p-1.5">
              <div className="h-1.5 w-6 rounded bg-slate-200" />
              <div className="mt-1.5 h-2 w-8 rounded" style={{ background: c }} />
            </div>
            <div className="h-9 rounded-lg border border-slate-100 p-1.5">
              <div className="h-1.5 w-6 rounded bg-slate-200" />
              <div className="mt-1.5 h-2 w-5 rounded bg-slate-300" />
            </div>
          </div>
          <div className="flex h-5 items-center justify-center rounded-md text-[8px] font-bold text-white" style={{ background: c }}>
            + New campaign
          </div>
        </div>
      </div>
      {!form.enabled && <p className="text-center text-[11px] text-slate-400">White label is off, so users still see AllChat.</p>}
    </div>
  );
}
