/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  Link2, RefreshCw, Unplug, CheckCircle2, XCircle, AlertTriangle, Copy, ChevronDown, Webhook, Users, Image as ImageIcon,
  Megaphone, ShieldCheck, Clock, BookOpen, UsersRound,
} from "lucide-react";
import {
  MetaPage, useMetaStatus, useToast, api, card, btn, AccountAvatar, PlatformBadge, Toggle, fmtNum, timeAgo, Spinner, accountLabel,
  fmtMoney, SocialAccount, ConnectPrompt,
} from "@/components/meta/MetaUI";
import { FacebookIcon, InstagramIcon } from "@/components/meta/BrandIcons";

const AD_STATUS: Record<number, [string, string]> = {
  1: ["Active", "bg-emerald-50 text-emerald-700"],
  2: ["Disabled", "bg-rose-50 text-rose-700"],
  3: ["Unsettled", "bg-amber-50 text-amber-700"],
  7: ["Pending review", "bg-amber-50 text-amber-700"],
  9: ["In grace period", "bg-amber-50 text-amber-700"],
  101: ["Closed", "bg-slate-100 text-slate-600"],
};

function AccountsInner() {
  const { status, loading, reload } = useMetaStatus();
  const [toast, show] = useToast();
  const params = useSearchParams();
  const router = useRouter();
  const [syncing, setSyncing] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [now] = useState(() => Date.now());

  // Message after coming back from Facebook
  useEffect(() => {
    const err = params.get("error");
    const ig = params.get("instagram");
    const already = params.get("already");
    const at = (list: string) => list.split(",").map((n) => `@${n}`).join(", ");
    if (ig) show(`Connected ${at(ig)}.`);
    else if (already) show(`${at(already)} is already connected through Facebook.`);
    else if (params.get("connected")) show(`Connected! ${params.get("pages") || 0} Page(s) and ${params.get("ads") || 0} ad account(s) found.`);
    else if (err) show(err, "error");
    if (err || ig || already || params.get("connected")) router.replace("/social/accounts");
  }, [params, router, show]);

  const sync = async () => {
    setSyncing(true);
    try {
      const r = await api("/api/meta/status", { method: "POST" });
      show(r.pages === undefined ? "Refreshed." : `Refreshed: ${r.pages} Page(s), ${r.adAccounts} ad account(s).`);
      reload();
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setSyncing(false);
    }
  };

  const toggle = async (a: SocialAccount, enabled: boolean) => {
    try {
      await api("/api/meta/status", { method: "PATCH", json: { accountId: a.id, enabled } });
      reload();
      show(enabled ? `${accountLabel(a)} is on in AllChat.` : `${accountLabel(a)} is paused in AllChat.`);
    } catch (e: any) {
      show(e.message, "error");
    }
  };

  const removeAccount = async (a: SocialAccount) => {
    if (!window.confirm(`Disconnect ${accountLabel(a)}? Posting, messages and comments stop for this account, and its scheduled posts will fail. Messages already in AllChat stay.`)) return;
    try {
      await api(`/api/meta/status?accountId=${encodeURIComponent(a.id)}`, { method: "DELETE" });
      reload();
      show(`${accountLabel(a)} disconnected.`);
    } catch (e: any) {
      show(e.message, "error");
    }
  };

  const setDefaultAd = async (id: string) => {
    try {
      await api("/api/meta/status", { method: "PATCH", json: { defaultAdAccountId: id } });
      reload();
      show("Default ad account updated.");
    } catch (e: any) {
      show(e.message, "error");
    }
  };

  const setTeam = async (key: string, value: boolean) => {
    try {
      await api("/api/meta/status", { method: "PATCH", json: { team: { [key]: value } } });
      reload();
      show(value ? "Team members can now do this." : "Only you can do this now.");
    } catch (e: any) {
      show(e.message, "error");
    }
  };

  const disconnect = async () => {
    setDisconnecting(true);
    try {
      await api("/api/meta/status", { method: "DELETE" });
      show("Facebook & Instagram disconnected.");
      setConfirmOff(false);
      reload();
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setDisconnecting(false);
    }
  };

  const copy = (t: string) => {
    navigator.clipboard.writeText(t);
    show("Copied");
  };

  const pages = status?.accounts.filter((a) => a.platform === "facebook") || [];
  const igs = status?.accounts.filter((a) => a.platform === "instagram") || [];
  const granted = status?.grantedCount ?? status?.permissions.filter((p) => p.granted).length ?? 0;
  const missing = status?.permissions.filter((p) => !p.granted && p.area !== "Other") || [];
  const daysLeft = status?.tokenExpiresAt ? Math.ceil((new Date(status.tokenExpiresAt).getTime() - now) / 86400000) : null;

  return (
    <MetaPage
      icon={Link2}
      title="Connected Accounts"
      description="Your Facebook Pages, Instagram accounts and ad accounts in AllChat."
      status={status}
      loading={loading}
      requireConnection={false}
      actions={
        status?.connected ? (
          <>
            <button onClick={sync} disabled={syncing} className={btn.secondary}>
              {syncing ? <Spinner /> : <RefreshCw className="h-4 w-4" />} Refresh
            </button>
            {status.isOwner && (
              <a href="/api/meta/auth/start" className={btn.secondary}>
                <FacebookIcon className="h-4 w-4 text-[#1877F2]" /> {status.facebook ? "Add Pages / permissions" : "Connect Facebook"}
              </a>
            )}
            {status.isOwner && (status.instagramLogin || status.setup) && (
              <a href="/api/meta/auth/start?with=instagram" className={btn.secondary}>
                <InstagramIcon className="h-4 w-4 text-pink-600" /> Connect Instagram
              </a>
            )}
          </>
        ) : undefined
      }
    >
      {toast}
      {!status?.connected ? (
        <ConnectPrompt status={status} />
      ) : (
        <>
          {/* Login summary */}
          {status.facebook && (
          <div className={`${card} flex flex-col gap-4 p-5 sm:flex-row sm:items-center`}>
            <div className="flex flex-1 items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {status.user?.picture ? <img src={status.user.picture} alt="" className="h-12 w-12 rounded-full" /> : <div className="h-12 w-12 rounded-full bg-slate-100" />}
              <div>
                <p className="flex items-center gap-2 font-semibold text-slate-900">
                  {status.user?.name}{" "}
                  {status.status === "EXPIRED" ? (
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">Login expired</span>
                  ) : (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">Connected</span>
                  )}
                </p>
                <p className="text-xs text-slate-500">
                  Last refreshed {timeAgo(status.lastSyncedAt)} · {granted} permission{granted === 1 ? "" : "s"} granted
                  {missing.length > 0 && <span className="text-amber-600"> · {missing.length} missing</span>}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3 text-center sm:w-[360px]">
              <Stat icon={FacebookIcon} label="Pages" value={pages.length} tone="text-[#1877F2]" />
              <Stat icon={InstagramIcon} label="Instagram" value={igs.length} tone="text-pink-600" />
              <Stat icon={Megaphone} label="Ad accounts" value={status.adAccounts.length} tone="text-violet-600" />
            </div>
          </div>
          )}

          {status.status !== "EXPIRED" && daysLeft !== null && daysLeft <= 10 && (
            <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              <Clock className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="flex-1">
                Your Facebook login ends in <b>{Math.max(0, daysLeft)} day(s)</b>. Posting, inbox and leads keep working after that, but Meta Ads will need a reconnect. Renew now to get another 60 days.
              </span>
              <a href="/api/meta/auth/start" className="font-semibold underline">
                Renew now
              </a>
            </div>
          )}
          {status.setup?.isLocalhost && (
            <div className="flex items-start gap-3 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                AllChat is running on <b>{status.setup.publicBase}</b>. Meta can&apos;t reach localhost, so webhooks (DMs, leads) and photo/video uploads only work on your live
                domain.
              </span>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <AccountList title="Facebook Pages" icon={FacebookIcon} list={pages} empty={status.facebook ? "No Pages shared with AllChat." : "Not connected. Facebook is only needed for Pages, ads and lead forms."} onToggle={toggle} onRemove={removeAccount} isOwner={status.isOwner} />
            <AccountList
              title="Instagram accounts"
              icon={InstagramIcon}
              list={igs}
              empty={
                status.instagramLogin
                  ? "No Instagram accounts yet. Press Connect Instagram to add one, no Facebook Page needed."
                  : "No Instagram professional accounts found. Link one to a Facebook Page in the Instagram app, then press Refresh."
              }
              onToggle={toggle}
              onRemove={removeAccount}
              isOwner={status.isOwner}
            />
          </div>

          {status.facebook && (
          <>
          {/* Ad accounts */}
          <section className={card}>
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h3 className="flex items-center gap-2 font-semibold text-slate-900">
                <Megaphone className="h-4 w-4 text-violet-600" /> Ad accounts
              </h3>
              <Link href="/meta-ads" className="text-xs font-semibold text-emerald-700 hover:underline">
                Open Ad Campaigns →
              </Link>
            </div>
            {status.adAccounts.length === 0 ? (
              <p className="px-5 py-6 text-sm text-slate-500">No ad accounts. Make sure your Facebook user has access to an ad account in Business Manager and that ads permissions were allowed.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {status.adAccounts.map((a) => {
                  const [label, cls] = AD_STATUS[a.status] || ["Unknown", "bg-slate-100 text-slate-600"];
                  const isDef = status.defaultAdAccountId === a.id;
                  return (
                    <div key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-800">{a.name}</p>
                        <p className="text-xs text-slate-500">
                          ID {a.accountId} · {a.currency} · {a.timezone} · spent {fmtMoney(Number(a.amountSpent || 0) / 100, a.currency)} all time
                        </p>
                      </div>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${cls}`}>{label}</span>
                      {isDef ? (
                        <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">Default</span>
                      ) : (
                        <button onClick={() => setDefaultAd(a.id)} className={btn.ghost}>
                          Make default
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Permissions */}
          <section className={card}>
            <div className="border-b border-slate-100 px-5 py-4">
              <h3 className="flex items-center gap-2 font-semibold text-slate-900">
                <ShieldCheck className="h-4 w-4 text-emerald-600" /> Permissions
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">Missing ones? Click &quot;Add Pages / permissions&quot; and keep every switch on in the Facebook window.</p>
            </div>
            <div className="grid gap-x-6 gap-y-2 p-5 sm:grid-cols-2 lg:grid-cols-3">
              {status.permissions.map((p) => (
                <div key={p.scope} className="flex items-start gap-2 text-sm">
                  {p.granted ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />}
                  <span>
                    <span className={p.granted ? "text-slate-700" : "text-slate-500"}>{p.label}</span>
                    {status.isPlatformAdmin && <span className="block font-mono text-[10px] text-slate-400">{p.scope}</span>}
                  </span>
                </div>
              ))}
            </div>
          </section>
          </>
          )}
        </>
      )}

      {/* Setup details for the Meta app: AllChat platform admin only (customers never see this) */}
      {status?.setup && (
        <section className={card}>
          <button onClick={() => setShowSetup((v) => !v)} className="flex w-full items-center justify-between px-5 py-4 text-left">
            <span className="flex items-center gap-2 font-semibold text-slate-900">
              <Webhook className="h-4 w-4 text-slate-500" /> Meta app setup
              <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700">AllChat admin only</span>
            </span>
            <ChevronDown className={`h-4 w-4 text-slate-400 transition ${showSetup ? "rotate-180" : ""}`} />
          </button>
          {showSetup && (
            <div className="space-y-3 border-t border-slate-100 px-5 py-4 text-sm">
              <CopyRow label="Valid OAuth Redirect URI" value={status.setup.redirectUri} onCopy={copy} />
              <CopyRow label="Webhook callback URL (Page + Instagram objects)" value={status.setup.webhookUrl} onCopy={copy} />
              <CopyRow label="Deauthorize callback URL (Facebook Login for Business → Settings)" value={status.setup.deauthorizeUrl} onCopy={copy} />
              <CopyRow label="Data deletion request URL (App settings → Basic)" value={status.setup.dataDeletionUrl} onCopy={copy} />
              <CopyRow label="Privacy Policy URL (App settings → Basic)" value={status.setup.privacyUrl} onCopy={copy} />
              <p className="text-xs text-slate-500">
                Login with Instagram only: {status.instagramLogin ? "on" : <b className="text-amber-700">not set up yet</b>}. In Meta: Use cases → Manage messaging &amp; content on Instagram → API setup with Unified login. Put its configuration ID in{" "}
                <code className="rounded bg-slate-100 px-1">META_INSTAGRAM_CONFIG_ID</code> in .env.local.
              </p>
              <p className="text-xs text-slate-500">
                Verify token: the value of <code className="rounded bg-slate-100 px-1">META_SOCIAL_VERIFY_TOKEN</code> in .env.local. Subscribe the Page object to{" "}
                <i>messages, messaging_postbacks, message_echoes, feed, leadgen</i> and the Instagram object to <i>messages, comments</i>.
              </p>
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                <BookOpen className="h-3.5 w-3.5" /> Step-by-step guide: docs/META_SOCIAL_SETUP.md in the AllChat code.
              </p>
            </div>
          )}
        </section>
      )}

      {status?.connected && (
        <section className={card}>
          <div className="border-b border-slate-100 px-5 py-4">
            <h3 className="flex items-center gap-2 font-semibold text-slate-900">
              <UsersRound className="h-4 w-4 text-sky-600" /> Team access
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              What your team members (sub-users) may do. You, the owner, can always do everything. To hide whole pages from someone, use Team → Users → page access.
            </p>
          </div>
          <div className="divide-y divide-slate-100">
            {(
              [
                ["publish", "Publish and schedule posts", "Create, edit, publish and delete posts in Create Post and the Content Calendar."],
                ["engage", "Reply to messages and comments", "Answer Messenger and Instagram DMs, reply to, hide and delete comments."],
                ["manageAds", "Create and change ad campaigns", "Turn campaigns on or off, change budgets, create new campaigns. These spend money."],
                ["manageLeads", "Manage leads", "Add leads to the pipeline, download or remove leads, change lead sync settings."],
              ] as const
            ).map(([k, title, text]) => (
              <div key={k} className="flex items-center gap-4 px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-800">
                    {title}
                    {k === "manageAds" && <span className="ml-2 rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">Spends money</span>}
                  </p>
                  <p className="text-xs text-slate-500">{text}</p>
                </div>
                <Toggle on={!!status.team?.[k]} onChange={(v) => setTeam(k, v)} disabled={!status.isOwner} />
              </div>
            ))}
            <div className="flex items-center gap-4 bg-slate-50/60 px-5 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-800">Billing & Payments, connecting and disconnecting</p>
                <p className="text-xs text-slate-500">Always owner-only.</p>
              </div>
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
            </div>
          </div>
        </section>
      )}

      {status?.facebook && status.isOwner && (
        <section className="rounded-2xl border border-rose-100 bg-white p-5">
          {!confirmOff ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-slate-900">Disconnect Facebook & Instagram</p>
                <p className="text-sm text-slate-500">Stops publishing, inbox, ads and lead sync. Leads and messages already in AllChat stay.{igs.some((a) => a.instagramOnly) && " Instagram accounts you added without Facebook stay connected."}</p>
              </div>
              <button onClick={() => setConfirmOff(true)} className={btn.danger}>
                <Unplug className="h-4 w-4" /> Disconnect
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-semibold text-rose-700">Disconnect now? Scheduled posts will fail until you reconnect.</p>
              <div className="flex gap-2">
                <button onClick={() => setConfirmOff(false)} className={btn.secondary}>
                  Cancel
                </button>
                <button onClick={disconnect} disabled={disconnecting} className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700">
                  {disconnecting && <Spinner />} Yes, disconnect
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </MetaPage>
  );
}

function Stat({ icon: Icon, label, value, tone }: { icon: any; label: string; value: number; tone: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-2 py-2.5">
      <Icon className={`mx-auto h-4 w-4 ${tone}`} />
      <p className="mt-1 text-lg font-bold text-slate-900">{value}</p>
      <p className="text-[11px] text-slate-500">{label}</p>
    </div>
  );
}

function CopyRow({ label, value, onCopy }: { label: string; value: string; onCopy: (v: string) => void }) {
  return (
    <div>
      <p className="mb-1 text-xs font-semibold text-slate-500">{label}</p>
      <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">
        <code className="flex-1 truncate text-xs text-slate-700">{value}</code>
        <button onClick={() => onCopy(value)} className={btn.ghost}>
          <Copy className="h-3.5 w-3.5" /> Copy
        </button>
      </div>
    </div>
  );
}

function AccountList({
  title,
  icon: Icon,
  list,
  empty,
  onToggle,
  onRemove,
  isOwner,
}: {
  title: string;
  icon: any;
  list: SocialAccount[];
  empty: string;
  onToggle: (a: SocialAccount, v: boolean) => void;
  onRemove: (a: SocialAccount) => void;
  isOwner: boolean;
}) {
  return (
    <section className={card}>
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <h3 className="flex items-center gap-2 font-semibold text-slate-900">
          <Icon className="h-4 w-4" /> {title}
        </h3>
        <span className="text-xs text-slate-500">{list.length}</span>
      </div>
      {list.length === 0 ? (
        <p className="px-5 py-6 text-sm text-slate-500">{empty}</p>
      ) : (
        <div className="divide-y divide-slate-100">
          {list.map((a) => (
            <div key={a.id} className={`flex items-center gap-3 px-5 py-3.5 ${a.enabled ? "" : "opacity-60"}`}>
              <AccountAvatar account={a} size={42} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 truncate text-sm font-semibold text-slate-800">
                  {accountLabel(a)} <PlatformBadge platform={a.platform} />
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3 w-3" /> {fmtNum(a.followers)} followers
                  </span>
                  {a.platform === "instagram" ? (
                    <span className="inline-flex items-center gap-1">
                      <ImageIcon className="h-3 w-3" /> {fmtNum(a.mediaCount)} posts
                    </span>
                  ) : (
                    a.category && <span>{a.category}</span>
                  )}
                  <span className={`inline-flex items-center gap-1 ${a.webhookSubscribed ? "text-emerald-600" : "text-amber-600"}`}>
                    <Webhook className="h-3 w-3" /> {a.webhookSubscribed ? "Live updates on" : "Live updates off"}
                  </span>
                </p>
                {a.instagramOnly && a.status === "ERROR" && <p className="mt-0.5 text-xs text-rose-600">Stopped working. Press Connect Instagram to connect it again.</p>}
              </div>
              {isOwner && (
                <button onClick={() => onRemove(a)} className={btn.ghost} aria-label={`Disconnect ${accountLabel(a)}`}>
                  <Unplug className="h-3.5 w-3.5" /> Disconnect
                </button>
              )}
              <Toggle on={a.enabled} onChange={(v) => onToggle(a, v)} disabled={!isOwner} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default function AccountsPage() {
  return (
    <Suspense>
      <AccountsInner />
    </Suspense>
  );
}
