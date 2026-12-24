/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

/** White Label tab: the client's own Meta app (optional), and putting our addresses into the Meta and Google apps. */
import { useState } from "react";
import { CheckCircle2, Copy, ExternalLink, Info, Loader2, Save, ShieldCheck, XCircle, Zap } from "lucide-react";
import { toast } from "react-toastify";
import PasswordInput from "@/components/ui/PasswordInput";

export type AppInfo = { appId: string; configId: string; socialConfigId: string; secretSet: boolean };
export type Links = { metaAppId: string; metaPage: string; metaRedirects: string[]; googleOwn: boolean; googlePage: string; googleRedirect: string };
type Post = (body: any) => Promise<any>;

const inputCls = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20";
const labelCls = "mb-1 block text-xs font-bold text-slate-600";

export function MetaAppForm({ info, post, apply }: { info: AppInfo; post: Post; apply: (d: any) => void }) {
  const [appId, setAppId] = useState(info.appId);
  const [secret, setSecret] = useState("");
  const [configId, setConfigId] = useState(info.configId);
  const [social, setSocial] = useState(info.socialConfigId);
  const [busy, setBusy] = useState(false);
  const own = !!info.appId && info.secretSet;

  const save = async (clear = false) => {
    setBusy(true);
    try {
      const d = await post({ action: "meta", ...(clear ? { clear: true } : { appId, appSecret: secret, configId, socialConfigId: social }) });
      if (!d.success) throw new Error(d.message);
      apply(d);
      setSecret("");
      if (clear) {
        setAppId("");
        setConfigId("");
        setSocial("");
      }
      toast.success(d.message);
    } catch (e) {
      toast.error((e as Error).message || "Couldn't save");
    } finally {
      setBusy(false);
    }
  };
  const digits = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => set(e.target.value.replace(/\D/g, ""));

  return (
    <div className="space-y-3">
      <div className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${own ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-slate-50 text-slate-600"}`}>
        {own ? <ShieldCheck className="h-4 w-4 shrink-0" /> : <Info className="h-4 w-4 shrink-0" />}
        {own ? "This client uses their own Meta app." : "This client uses the AllChat Meta app. Leave the boxes empty to keep it so."}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="meta-app-id" className={labelCls}>App ID</label>
          <input id="meta-app-id" inputMode="numeric" className={inputCls} value={appId} onChange={digits(setAppId)} placeholder="Only numbers" autoComplete="off" />
        </div>
        <div>
          <label htmlFor="meta-app-secret" className={labelCls}>App Secret</label>
          <PasswordInput id="meta-app-secret" className={inputCls} value={secret} onChange={(e) => setSecret(e.target.value.trim())} placeholder={info.secretSet ? "•••••••• saved (paste to replace)" : "32 letters and numbers"} autoComplete="off" />
        </div>
        <div>
          <label htmlFor="meta-config-id" className={labelCls}>WhatsApp Configuration ID</label>
          <input id="meta-config-id" inputMode="numeric" className={inputCls} value={configId} onChange={digits(setConfigId)} placeholder="For Connect with Meta" autoComplete="off" />
        </div>
        <div>
          <label htmlFor="meta-social-id" className={labelCls}>Facebook Login Configuration ID (optional)</label>
          <input id="meta-social-id" inputMode="numeric" className={inputCls} value={social} onChange={digits(setSocial)} placeholder="For Pages, Instagram, Ads and Leads" autoComplete="off" />
        </div>
      </div>
      <p className="text-[11px] text-slate-500">
        In developers.facebook.com, App ID and App Secret are in <b>App settings → Basic</b>, and the Configuration IDs in <b>Facebook Login for Business → Configurations</b>. Their app needs Meta&apos;s approval before other businesses can connect with it. Numbers and Pages that are already connected keep working with the old app until they connect again.
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        {info.appId && (
          <button type="button" disabled={busy} onClick={() => { if (confirm("Remove their Meta app? New connections will use the AllChat app. Facebook Pages connected with their app must connect again.")) save(true); }} className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-bold text-red-700 disabled:opacity-50">
            Remove
          </button>
        )}
        <button type="button" disabled={busy || !appId || !configId || (!secret && !(info.secretSet && appId === info.appId))} onClick={() => save()} className="flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2 text-xs font-bold text-white disabled:opacity-50">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Check and save
        </button>
      </div>
    </div>
  );
}

type Result = { items: { name: string; ok: boolean; message: string }[]; google: boolean | null };

export function OneClickSetup({ links, own, domain, post }: { links: Links; own: boolean; domain: string; post: Post }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");

  const run = async (replace = false): Promise<void> => {
    setBusy(true);
    setError("");
    try {
      const d = await post({ action: "connect", replace });
      if (!d.success) throw new Error(d.message);
      setResult({ items: d.items, google: d.google });
      if (d.replaces?.length && !replace && confirm(`Their Meta app already sends these somewhere else:\n\n${d.replaces.join("\n")}\n\nSend them to AllChat instead? The other tool will stop getting them.`)) return await run(true);
    } catch (e) {
      setError((e as Error).message || "Setup failed");
    } finally {
      setBusy(false);
    }
  };
  const copyOpen = async (text: string, url: string) => {
    window.open(url, "_blank", "noopener");
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied. Paste it on the page that opened, then save there.");
    } catch {
      toast.info("Copy the address from the box, then paste it on the page that opened.");
    }
  };

  if (!own && !domain) return <p className="text-xs font-semibold text-amber-700">Save a custom domain or their own Meta app first.</p>;
  const btn = "inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50";
  return (
    <div className="space-y-4">
      <div>
        <button type="button" onClick={() => run()} disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />} Set up in one click
        </button>
        <p className="mt-1.5 text-xs text-slate-500">{own ? "Adds the message webhooks and the domains to the client's Meta app." : `Adds ${domain} to the domains of the AllChat Meta app.`} Then it checks the Google address.</p>
      </div>
      {error && <p role="alert" className="text-sm font-medium text-red-600">{error}</p>}
      {result && (
        <ul className="space-y-1.5 text-sm">
          {result.items.map((i) => (
            <li key={i.name} className="flex items-start gap-2">
              {i.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-label="Done" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-label="Failed" />}
              <span className="min-w-0 break-words"><b>{i.name}:</b> {i.message}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-3 border-t border-slate-100 pt-4">
        <div>
          <p className="text-sm font-bold text-slate-900">Login addresses: paste these once</p>
          <p className="text-xs text-slate-500">Meta and Google only let you add these on their own website. The button copies the address and opens the right page.</p>
        </div>
        {links.metaRedirects.map((uri) => (
          <div key={uri} className="rounded-xl border border-slate-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-700">Meta: Valid OAuth Redirect URIs</p>
              <button type="button" className={btn} onClick={() => copyOpen(uri, links.metaPage)}><Copy className="h-3.5 w-3.5" /> Copy and open Meta <ExternalLink className="h-3 w-3" /></button>
            </div>
            <p className="mt-1 break-all font-mono text-[11px] text-slate-500">{uri}</p>
          </div>
        ))}
        {domain && <p className="text-xs text-slate-500">On the same Meta page, turn on <b>Login with the JavaScript SDK</b> and add <b className="break-all">https://{domain}</b> to its allowed domains. Connect with Meta needs it.</p>}
        {links.googleRedirect && (
          <div className="rounded-xl border border-slate-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-700">Google ({links.googleOwn ? "their app" : "AllChat app"}): Authorized redirect URIs</p>
              <button type="button" className={btn} onClick={() => copyOpen(links.googleRedirect, links.googlePage)}><Copy className="h-3.5 w-3.5" /> Copy and open Google <ExternalLink className="h-3 w-3" /></button>
            </div>
            <p className="mt-1 break-all font-mono text-[11px] text-slate-500">{links.googleRedirect}</p>
            {result && (
              <p className={`mt-1.5 text-xs font-semibold ${result.google ? "text-emerald-700" : result.google === false ? "text-red-600" : "text-slate-500"}`}>
                {result.google ? "Google already has this address." : result.google === false ? "Not added yet. After you save it at Google, wait a few minutes and click Set up again to check." : "Could not check this at Google."}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
