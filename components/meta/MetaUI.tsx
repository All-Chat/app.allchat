/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { CheckCircle2, AlertCircle, X, Link2, Loader2, ShieldCheck, Sparkles } from "lucide-react";
import Sidebar from "@/components/Sidebar";
import PageHeader from "@/components/ui/PageHeader";
import PageLoader from "@/components/ui/PageLoader";
import { FacebookIcon, InstagramIcon } from "./BrandIcons";

// ------------------------------- Types ---------------------------------

export type Platform = "facebook" | "instagram";

export interface SocialAccount {
  id: string;
  platform: Platform;
  pageId: string;
  name: string;
  username?: string;
  picture?: string;
  category?: string;
  followers?: number;
  mediaCount?: number;
  webhookSubscribed?: boolean;
  enabled: boolean;
  status: string;
  lastError?: string | null;
  /** Connected with Instagram alone, without a Facebook Page */
  instagramOnly?: boolean;
}

export interface AdAccount {
  id: string;
  accountId: string;
  name: string;
  currency: string;
  status: number;
  timezone?: string;
  amountSpent?: string;
}

export interface MetaStatus {
  connected: boolean;
  /** A Facebook login is connected (ads and lead forms need it) */
  facebook: boolean;
  /** The login with Instagram alone is set up in AllChat's Meta app */
  instagramLogin: boolean;
  status: "CONNECTED" | "EXPIRED" | "DISCONNECTED" | null;
  isOwner: boolean;
  user: { name: string; picture: string; id: string } | null;
  tokenExpiresAt: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
  accounts: SocialAccount[];
  adAccounts: AdAccount[];
  defaultAdAccountId: string | null;
  permissions: { scope: string; label: string; area: string; granted: boolean }[];
  team: { publish: boolean; engage: boolean; manageAds: boolean; manageLeads: boolean };
  can: { publish: boolean; engage: boolean; manageAds: boolean; manageLeads: boolean; billing: boolean };
  isPlatformAdmin: boolean;
  grantedCount: number;
  /** Only sent to the AllChat platform admin. */
  setup: {
    redirectUri: string;
    webhookUrl: string;
    deauthorizeUrl: string;
    dataDeletionUrl: string;
    privacyUrl: string;
    publicBase: string;
    isLocalhost: boolean;
  } | null;
}

// ------------------------------- Helpers -------------------------------

/** fetch JSON; throws Error(message) on a non-2xx answer. */
export async function api<T = any>(url: string, opts: RequestInit & { json?: any } = {}): Promise<T> {
  const { json, ...rest } = opts;
  const res = await fetch(url, {
    ...rest,
    headers: json !== undefined ? { "Content-Type": "application/json", ...(rest.headers || {}) } : rest.headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data?.error || `Request failed (${res.status})`), { data, status: res.status });
  return data as T;
}

export const fmtNum = (n: number | null | undefined) => {
  const v = Number(n || 0);
  if (Math.abs(v) >= 1e7) return `${(v / 1e6).toFixed(1)}M`;
  if (Math.abs(v) >= 1e5) return `${(v / 1e3).toFixed(1)}K`;
  return v.toLocaleString("en-IN");
};

export const fmtMoney = (n: number | null | undefined, currency = "INR") => {
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 2 }).format(Number(n || 0));
  } catch {
    return `${currency} ${Number(n || 0).toFixed(2)}`;
  }
};

export const fmtPct = (n: number | null | undefined) => `${Number(n || 0).toFixed(2)}%`;

export function timeAgo(d: string | Date | null | undefined) {
  if (!d) return "";
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 0) return `in ${timeLeft(-s * 1000)}`;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function timeLeft(ms: number) {
  const h = Math.floor(ms / 3600000);
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`;
  if (h >= 1) return `${h}h ${Math.floor((ms % 3600000) / 60000)}m`;
  return `${Math.max(1, Math.floor(ms / 60000))}m`;
}

export const fmtDateTime = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "—";

export const accountLabel = (a: Pick<SocialAccount, "username" | "name">) => (a.username ? `@${a.username}` : a.name);

export const card = "rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04)]";
export const input =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-emerald-400 focus:outline-none focus:ring-4 focus:ring-emerald-500/10 disabled:bg-slate-50";
export const btn = {
  primary:
    "inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50",
  secondary:
    "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:border-emerald-200 hover:bg-emerald-50/50 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-50",
  ghost: "inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50",
  danger:
    "inline-flex items-center justify-center gap-2 rounded-xl border border-rose-200 bg-white px-4 py-2.5 text-sm font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50",
  fb: "inline-flex items-center justify-center gap-2 rounded-xl bg-[#1877F2] px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-500/20 hover:bg-[#166FE5] disabled:opacity-50",
};

// ------------------------------- Hooks ---------------------------------

export function useMetaStatus() {
  const [status, setStatus] = useState<MetaStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      setError(null);
      setStatus(await api<MetaStatus>("/api/meta/status"));
    } catch (e: any) {
      if (e.status === 401 && !e.data?.reconnect) window.location.href = "/";
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);
  return { status, loading, error, reload, setStatus };
}

/** The chosen account of one platform (the first one until somebody chooses). */
export function useAccount(status: MetaStatus | null, platform: Platform) {
  const [id, setId] = useState<string | null>(null);
  const accounts = (status?.accounts || []).filter((a) => a.enabled && a.platform === platform);
  return { accounts, acc: accounts.find((a) => a.id === id) || accounts[0] || null, setId };
}

export type ToastFn = (message: string, type?: "success" | "error") => void;

export function useToast(): [React.ReactNode, ToastFn] {
  const [t, setT] = useState<{ message: string; type: "success" | "error"; id: number } | null>(null);
  const show = useCallback<ToastFn>((message, type = "success") => {
    const id = Date.now();
    setT({ message, type, id });
    setTimeout(() => setT((cur) => (cur?.id === id ? null : cur)), type === "error" ? 6000 : 3500);
  }, []);
  const node = t ? (
    <div className="fixed bottom-6 right-6 z-[100] max-w-sm ac-animate-fade-up">
      <div
        className={`flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm shadow-xl ${
          t.type === "success" ? "border-emerald-200 bg-white text-emerald-800" : "border-rose-200 bg-white text-rose-700"
        }`}
      >
        {t.type === "success" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}
        <span className="flex-1">{t.message}</span>
        <button onClick={() => setT(null)} className="text-slate-400 hover:text-slate-600" aria-label="Close">
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  ) : null;
  return [node, show];
}

// ------------------------------- Bits ----------------------------------

export function PlatformIcon({ platform, className = "h-4 w-4" }: { platform: Platform; className?: string }) {
  return platform === "instagram" ? <InstagramIcon className={`${className} text-pink-600`} /> : <FacebookIcon className={`${className} text-[#1877F2]`} />;
}

export function PlatformBadge({ platform }: { platform: Platform }) {
  return platform === "instagram" ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-50 via-pink-50 to-violet-50 px-2 py-0.5 text-[11px] font-semibold text-pink-700 ring-1 ring-pink-100">
      <InstagramIcon className="h-3 w-3" /> Instagram
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-[#1877F2] ring-1 ring-blue-100">
      <FacebookIcon className="h-3 w-3" /> Facebook
    </span>
  );
}

export function AccountAvatar({ account, size = 40 }: { account: Pick<SocialAccount, "picture" | "name" | "platform">; size?: number }) {
  const ring = account.platform === "instagram" ? "bg-gradient-to-tr from-amber-400 via-pink-500 to-violet-600" : "bg-[#1877F2]";
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <div className={`h-full w-full rounded-full p-[2px] ${ring}`}>
        {account.picture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={account.picture} alt="" className="h-full w-full rounded-full border-2 border-white object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center rounded-full border-2 border-white bg-slate-100 text-xs font-bold text-slate-500">
            {(account.name || "?").slice(0, 1).toUpperCase()}
          </div>
        )}
      </div>
      <span className="absolute -bottom-0.5 -right-0.5 flex h-[18px] w-[18px] items-center justify-center rounded-full bg-white shadow ring-1 ring-slate-200">
        <PlatformIcon platform={account.platform} className="h-[11px] w-[11px]" />
      </span>
    </div>
  );
}

/** Pick one account (for comments, insights). */
export function AccountSelect({
  accounts,
  value,
  onChange,
}: {
  accounts: SocialAccount[];
  value: string | null;
  onChange: (id: string) => void;
}) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]">
      {accounts.map((a) => {
        const on = a.id === value;
        return (
          <button
            key={`${a.platform}-${a.id}`}
            onClick={() => onChange(a.id)}
            className={`flex shrink-0 items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition ${
              on ? "border-emerald-300 bg-emerald-50/70 ring-4 ring-emerald-500/10" : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <AccountAvatar account={a} size={30} />
            <span className="min-w-0">
              <span className="block max-w-[160px] truncate text-sm font-semibold text-slate-800">{accountLabel(a)}</span>
              <span className="block text-[11px] text-slate-500">{fmtNum(a.followers)} followers</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, text, action }: { icon: any; title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
        <Icon className="h-7 w-7" />
      </div>
      <p className="font-semibold text-slate-800">{title}</p>
      {text && <p className="mt-1 max-w-md text-sm text-slate-500">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Spinner({ className = "h-4 w-4" }: { className?: string }) {
  return <Loader2 className={`${className} animate-spin`} />;
}

export function Toggle({ on, onChange, disabled }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition disabled:opacity-50 ${on ? "bg-emerald-500" : "bg-slate-300"}`}
    >
      <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${on ? "translate-x-5" : "translate-x-0.5"}`} />
    </button>
  );
}

/** Shown in place of a page when Facebook isn't connected (or the needed permission is missing). */
export function ConnectPrompt({ status, need }: { status: MetaStatus | null; need?: "ads" | "leads" | "instagram" }) {
  const expired = status?.status === "EXPIRED";
  const needsFacebook = need === "ads" || need === "leads";
  const missing =
    !status?.facebook
      ? false
      : status?.connected && need === "ads"
      ? !status.permissions.some((p) => p.area === "Ads" && p.granted)
      : status?.connected && need === "leads"
        ? !status.permissions.some((p) => p.scope === "leads_retrieval" && p.granted)
        : false;
  return (
    <div className={`${card} relative overflow-hidden`}>
      <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-gradient-to-br from-blue-500/10 via-pink-500/10 to-amber-400/10 blur-2xl" />
      <div className="relative grid gap-8 p-8 md:grid-cols-[1.2fr_1fr] md:p-10">
        <div>
          <div className="mb-4 flex items-center gap-2">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1877F2] text-white">
              <FacebookIcon className="h-5 w-5" />
            </span>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-tr from-amber-400 via-pink-500 to-violet-600 text-white">
              <InstagramIcon className="h-5 w-5" />
            </span>
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            {expired ? "Your Facebook connection expired" : missing ? "One more permission needed" : needsFacebook ? "Connect Facebook" : "Connect Facebook & Instagram"}
          </h2>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-600">
            {expired
              ? "Facebook stopped accepting AllChat's access (password change, removed permission or 60 days passed). Reconnect to pick up where you left off — nothing in AllChat is lost."
              : missing
                ? `Your Facebook login didn't allow ${need === "ads" ? "ad account access" : "Lead Ads access"}. Reconnect and keep that permission switched on.`
                : "Log in with the Facebook account that manages your business Pages. Instagram professional accounts linked to those Pages are added automatically."}
          </p>
          {!needsFacebook && !expired && (status?.instagramLogin || status?.setup) && status.isOwner && (
            <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-600">
              No Facebook Page? Connect Instagram: posts, messages, comments and insights work without one. You need a Business or Creator account, and Meta asks you to choose your business portfolio.
            </p>
          )}
          {status && !status.isOwner ? (
            <p className="mt-5 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">Only the account owner can connect Facebook. Ask them to do it from Social Media → Connected Accounts.</p>
          ) : (
            <div className="mt-6 flex flex-wrap gap-3">
              <a href="/api/meta/auth/start" className={btn.fb}>
                <FacebookIcon className="h-4 w-4" /> {expired || missing ? "Reconnect with Facebook" : "Connect Facebook"}
              </a>
              {!needsFacebook && !expired && (status?.instagramLogin || status?.setup) && (
                <a href="/api/meta/auth/start?with=instagram" className={btn.secondary}>
                  <InstagramIcon className="h-4 w-4 text-pink-600" /> Connect Instagram
                </a>
              )}
            </div>
          )}
          <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> AllChat never sees your password. Access tokens are stored encrypted.
          </p>
        </div>
        <ul className="space-y-3 self-center text-sm">
          {[
            ["Publish posts, reels & stories", "to Pages and Instagram, now or scheduled"],
            ["One inbox for Messenger & Instagram DMs", "reply as your team, with the 24h window shown"],
            ["Reply to, hide and delete comments", "across every post"],
            ["Create and run Meta ad campaigns", "budgets, audiences, placements and results"],
            ["Lead Ads straight into your CRM", "every form submission lands in your Lead Pipeline"],
          ].map(([a, b]) => (
            <li key={a} className="flex gap-3">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
              <span>
                <span className="font-semibold text-slate-800">{a}</span>
                <span className="block text-slate-500">{b}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/**
 * Page shell for every Meta page: sidebar, header, sign-in check, and the
 * connect prompt when Facebook (or a needed permission) isn't there yet.
 */
export function MetaPage({
  icon,
  title,
  description,
  actions,
  children,
  status,
  loading,
  need,
  requireConnection = true,
  wide = false,
  ownerOnly = false,
  permission,
}: {
  icon: any;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  status: MetaStatus | null;
  loading: boolean;
  need?: "ads" | "leads" | "instagram";
  requireConnection?: boolean;
  wide?: boolean;
  /** Only the account owner may open this page (e.g. billing). */
  ownerOnly?: boolean;
  /** Team permission needed to make changes here; without it the page is view-only. */
  permission?: "publish" | "engage" | "manageAds" | "manageLeads";
}) {
  const { status: authStatus } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (authStatus === "unauthenticated") router.push("/");
  }, [authStatus, router]);

  if (authStatus === "loading" || loading) return <PageLoader />;

  // An expired login (60 days) only stops Ads: posting, inbox, comments and leads use Page tokens that don't expire.
  const expired = status?.status === "EXPIRED";
  const connected = !!status?.connected && (status.status === "CONNECTED" || (expired && need !== "ads"));
  const missing =
    connected && need === "ads"
      ? !status!.permissions.some((p) => p.area === "Ads" && p.granted)
      : connected && need === "leads"
        ? !status!.permissions.some((p) => p.scope === "leads_retrieval" && p.granted)
        : false;
  const blocked = requireConnection && (!connected || missing);

  return (
    <div className="min-h-screen bg-slate-50 text-gray-900">
      <Sidebar />
      <main className="md:ml-64 min-h-screen flex flex-col">
        <div className={`flex-1 ${wide ? "max-w-[1500px]" : "max-w-7xl"} w-full mx-auto px-4 sm:px-6 lg:p-10 space-y-6 py-6`}>
          <PageHeader icon={icon} title={title} description={description} actions={blocked ? undefined : actions} />
          {!blocked && expired && <ExpiredBanner isOwner={!!status?.isOwner} />}
          {!blocked && !ownerOnly && permission && status && !status.can?.[permission] && <ViewOnlyBanner what={PERM_WORDS[permission]} />}
          {blocked ? (
            <ConnectPrompt status={status} need={need} />
          ) : ownerOnly && status && !status.isOwner ? (
            <div className={card}>
              <EmptyState icon={ShieldCheck} title="Only the account owner can open this page" text="Ask the owner of this AllChat account if you need this information." />
            </div>
          ) : (
            children
          )}
        </div>
      </main>
    </div>
  );
}

const PERM_WORDS = {
  publish: "publish or change posts",
  engage: "reply to messages and comments",
  manageAds: "create or change ad campaigns",
  manageLeads: "change leads or lead settings",
};

export function ViewOnlyBanner({ what }: { what: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
      <ShieldCheck className="h-4 w-4 shrink-0 text-slate-500" />
      <span>
        <b>View only.</b> The account owner hasn&apos;t allowed team members to {what}. They can change this in Social Media → Connected Accounts → Team access.
      </span>
    </div>
  );
}

export function ExpiredBanner({ isOwner }: { isOwner: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
      <AlertCircle className="h-4 w-4 shrink-0" />
      <span className="flex-1">
        Your Facebook login has expired (it lasts 60 days). Posting, inbox, comments and leads keep working — only <b>Meta Ads</b> and <b>Refresh</b> need a
        reconnect.
      </span>
      {isOwner ? (
        <a href="/api/meta/auth/start" className="font-semibold underline">
          Reconnect now
        </a>
      ) : (
        <span className="text-xs">Ask the account owner to reconnect.</span>
      )}
    </div>
  );
}

export function NoAccounts({ platform }: { platform?: Platform }) {
  return (
    <div className={card}>
      <EmptyState
        icon={Link2}
        title={platform === "instagram" ? "No Instagram account connected" : "No Pages connected"}
        text={
          platform === "instagram"
            ? "Add your Instagram professional account in Connected Accounts."
            : "Your Facebook login didn't share any Pages. Reconnect and tick the Pages you want AllChat to manage."
        }
        action={
          <Link href="/social/accounts" className={btn.secondary}>
            Go to Connected Accounts
          </Link>
        }
      />
    </div>
  );
}
