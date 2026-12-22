/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { ExternalLink, KeyRound, Bot, MessageCircle, RadioTower, ShieldCheck } from "lucide-react";
import Sidebar from "@/components/Sidebar";
import PageHeader from "@/components/ui/PageHeader";
import PageLoader from "@/components/ui/PageLoader";
import { api, card, btn, input, Spinner } from "@/components/meta/MetaUI";

export type TgStatus = {
  connected: boolean;
  isOwner: boolean;
  httpsReady?: boolean;
  bot?: { username: string; firstName: string; tokenHint: string; welcomeMessage: string; connectedAt: string; link: string };
  stats?: { people: number; unread: number; blocked: number };
  health?: { ok: boolean; urlMatches: boolean; pending: number; lastError: string; lastErrorAt: string | null; tokenDead?: boolean };
};

export function TelegramIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M21.94 4.3a1.2 1.2 0 0 0-1.62-1.12L2.8 10.04c-1.05.42-1.03 1.9.03 2.28l4.35 1.56 1.66 5.33c.2.66 1.03.88 1.53.4l2.42-2.3 4.47 3.3c.62.46 1.5.12 1.66-.63L21.94 4.3zM9.66 14.1l-.4 3.3-1.18-3.8 9.7-6.12-8.12 6.62z" />
    </svg>
  );
}

export function useTelegramStatus() {
  const [status, setStatus] = useState<TgStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    try {
      setStatus(await api<TgStatus>("/api/telegram/bot"));
    } catch {
      setStatus(null);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);
  return { status, loading, reload };
}

/** Page frame for the Telegram pages: login check, sidebar, header, "connect first" screen. */
export function TelegramShell({
  icon,
  title,
  description,
  actions,
  status,
  loading,
  requireBot = true,
  children,
  wide = false,
}: {
  icon: any;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  status: TgStatus | null;
  loading: boolean;
  requireBot?: boolean;
  children: React.ReactNode;
  wide?: boolean;
}) {
  const { status: auth } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (auth === "unauthenticated") router.push("/");
  }, [auth, router]);
  if (auth !== "authenticated" || loading) return <PageLoader />;

  return (
    <div className="min-h-screen bg-slate-50 text-gray-900">
      <Sidebar />
      <main className="md:ml-64 min-h-screen flex flex-col">
        <div className={`flex-1 w-full mx-auto px-4 sm:px-6 lg:p-10 py-6 space-y-6 ${wide ? "max-w-[1500px]" : "max-w-7xl"}`}>
          <PageHeader icon={icon} title={title} description={description} actions={status?.connected ? actions : undefined} />
          {requireBot && !status?.connected ? <ConnectPrompt status={status} /> : children}
        </div>
      </main>
    </div>
  );
}

function ConnectPrompt({ status }: { status: TgStatus | null }) {
  return (
    <div className={`${card} relative overflow-hidden p-8 text-center md:p-12`}>
      <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-[#229ED9]/10 blur-2xl" />
      <div className="relative mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#229ED9] text-white shadow-lg shadow-sky-500/20">
        <TelegramIcon className="h-7 w-7" />
      </div>
      <h2 className="relative mt-4 text-xl font-bold text-slate-900">Connect your Telegram bot</h2>
      <p className="relative mx-auto mt-2 max-w-md text-sm text-slate-500">
        Customers message your bot on Telegram, and you answer them here. You can also send a broadcast to everyone who started your bot.
      </p>
      {status?.isOwner === false ? (
        <p className="relative mx-auto mt-5 max-w-md rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">Only the account owner can connect Telegram. Ask them to do it from Telegram → Bot Settings.</p>
      ) : (
        <Link href="/telegram/settings" className={`${btn.primary} relative mt-6`}>
          <TelegramIcon className="h-4 w-4" /> Connect Telegram
        </Link>
      )}
    </div>
  );
}

/** The token form + BotFather steps (Bot Settings page, when not connected). */
export function ConnectForm({ status, onDone, toast }: { status: TgStatus | null; onDone: () => void; toast: (m: string, t?: "success" | "error") => void }) {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const connect = async () => {
    setBusy(true);
    try {
      const r = await api("/api/telegram/bot", { method: "POST", json: { token } });
      toast(`Connected @${r.bot.username}. Messages to your bot now arrive in Telegram Inbox.`);
      setToken("");
      onDone();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const steps = [
    { icon: Bot, title: "Open @BotFather", text: (
      <>
        In Telegram, search for{" "}
        <a href="https://t.me/BotFather" target="_blank" rel="noreferrer" className="font-semibold text-sky-600 hover:underline">
          @BotFather
        </a>{" "}
        (the blue tick one) and press Start.
      </>
    ) },
    { icon: MessageCircle, title: "Send /newbot", text: "Choose a name (e.g. “Demo Bakery”) and a username that ends in “bot” (e.g. demobakery_bot)." },
    { icon: KeyRound, title: "Copy the token", text: "BotFather replies with a token like 123456789:AAE… Paste it below." },
  ];
  return (
    <div className={`${card} grid gap-8 p-6 md:grid-cols-[1fr_1.1fr] md:p-8`}>
      <div>
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#229ED9] text-white">
          <TelegramIcon className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-slate-900">Connect your Telegram bot</h2>
        <p className="mt-1 text-sm text-slate-500">It takes about 2 minutes. You make the bot yourself in Telegram, so it carries your business name.</p>
        <ol className="mt-5 space-y-4">
          {steps.map((s, i) => (
            <li key={s.title} className="flex gap-3">
              <span className="flex h-7 w-7 flex-none items-center justify-center rounded-lg bg-sky-50 text-xs font-bold text-sky-700">{i + 1}</span>
              <div>
                <p className="text-sm font-semibold text-slate-800">{s.title}</p>
                <p className="text-xs leading-relaxed text-slate-500">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
      <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-5">
        {status?.isOwner === false ? (
          <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">Only the account owner can connect Telegram.</p>
        ) : (
          <>
            <label className="block text-xs font-semibold text-slate-600">Bot token</label>
            <input
              className={`${input} mt-1.5 font-mono`}
              value={token}
              onChange={(e) => setToken(e.target.value.trim())}
              placeholder="123456789:AAE-your-bot-token"
              autoComplete="off"
              spellCheck={false}
            />
            <button onClick={connect} disabled={busy || token.length < 20} className={`${btn.primary} mt-3 w-full`}>
              {busy ? <Spinner /> : <TelegramIcon className="h-4 w-4" />} Connect bot
            </button>
            <p className="mt-3 flex items-start gap-1.5 text-xs text-slate-500">
              <ShieldCheck className="mt-px h-3.5 w-3.5 flex-none text-emerald-600" /> The token is stored encrypted and is never shown again. Anyone with it can control your bot, so don&apos;t share it.
            </p>
            {status?.httpsReady === false && (
              <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                This AllChat install isn&apos;t on a public https address, so Telegram can&apos;t deliver messages here. It works on your live site (e.g. https://app.allchat.in).
              </p>
            )}
          </>
        )}
        <div className="mt-5 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl bg-white p-3 ring-1 ring-slate-100">
            <MessageCircle className="h-4 w-4 text-sky-600" />
            <p className="mt-1.5 font-semibold text-slate-700">Telegram Inbox</p>
            <p className="text-slate-500">Read and reply to every chat.</p>
          </div>
          <div className="rounded-xl bg-white p-3 ring-1 ring-slate-100">
            <RadioTower className="h-4 w-4 text-sky-600" />
            <p className="mt-1.5 font-semibold text-slate-700">Broadcasts</p>
            <p className="text-slate-500">Message everyone at once.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function BotLink({ link, username }: { link: string; username: string }) {
  return (
    <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-sky-600 hover:underline">
      @{username} <ExternalLink className="h-3 w-3" />
    </a>
  );
}
