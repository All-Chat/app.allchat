/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { Settings2, CheckCircle2, AlertTriangle, Copy, Check, Download, RefreshCw, Unplug, Users, MailWarning, UserX, Inbox, RadioTower, Save } from "lucide-react";
import { api, card, btn, input, Spinner, useToast, fmtDateTime } from "@/components/meta/MetaUI";
import { TelegramShell, useTelegramStatus, ConnectForm, TelegramIcon, BotLink } from "@/components/telegram/TelegramUI";

export default function TelegramSettingsPage() {
  const { status, loading, reload } = useTelegramStatus();
  const [toastNode, toast] = useToast();
  const [welcome, setWelcome] = useState("");
  const [saving, setSaving] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [changing, setChanging] = useState(false);
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);

  const bot = status?.bot;
  useEffect(() => setWelcome(bot?.welcomeMessage || ""), [bot?.welcomeMessage]);
  useEffect(() => {
    if (!bot?.link) return setQr("");
    QRCode.toDataURL(bot.link, { width: 600, margin: 2 }).then(setQr).catch(() => setQr(""));
  }, [bot?.link]);

  const saveWelcome = async () => {
    setSaving(true);
    try {
      await api("/api/telegram/bot", { method: "PATCH", json: { welcomeMessage: welcome } });
      toast("Welcome message saved.");
      reload();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const fix = async () => {
    setFixing(true);
    try {
      await api("/api/telegram/bot", { method: "PATCH", json: { resync: true } });
      toast("Connection refreshed.");
      reload();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setFixing(false);
    }
  };

  const disconnect = async () => {
    if (!window.confirm(`Disconnect @${bot?.username}? New Telegram messages stop arriving in AllChat. Your chat history stays, and comes back if you connect this bot again.`)) return;
    try {
      await api("/api/telegram/bot", { method: "DELETE" });
      toast("Telegram disconnected.");
      reload();
    } catch (e: any) {
      toast(e.message, "error");
    }
  };

  const h = status?.health;

  return (
    <TelegramShell
      icon={Settings2}
      title="Telegram Bot Settings"
      description="Connect the Telegram bot your customers message, set an automatic welcome, and share your bot link."
      status={status}
      loading={loading}
      requireBot={false}
    >
      {toastNode}
      {!status?.connected || changing ? (
        <>
          {changing && (
            <button onClick={() => setChanging(false)} className={btn.ghost}>
              ← Keep @{bot?.username}
            </button>
          )}
          <ConnectForm
            status={status}
            toast={toast}
            onDone={() => {
              setChanging(false);
              reload();
            }}
          />
        </>
      ) : (
        bot && (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="space-y-6">
              {/* Bot card */}
              <div className={`${card} p-5`}>
                <div className="flex flex-wrap items-center gap-4">
                  <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#229ED9] text-white shadow-lg shadow-sky-500/20">
                    <TelegramIcon className="h-7 w-7" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-lg font-bold text-slate-900">{bot.firstName}</p>
                    <p className="text-sm">
                      <BotLink link={bot.link} username={bot.username} />
                      <span className="ml-2 text-xs text-slate-400">Token ••••{bot.tokenHint} · connected {fmtDateTime(bot.connectedAt)}</span>
                    </p>
                  </div>
                  {h?.ok ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Receiving messages
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">
                      <AlertTriangle className="h-3.5 w-3.5" /> Needs attention
                    </span>
                  )}
                </div>

                {h && !h.ok && (
                  <div className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
                    {h.tokenDead ? (
                      <p>Telegram no longer accepts this bot token (it was revoked in @BotFather). Connect again with the new token.</p>
                    ) : !h.urlMatches ? (
                      <p>Telegram is not sending this bot&apos;s messages to AllChat (another app may have taken over the bot).</p>
                    ) : (
                      <p>
                        Telegram had trouble delivering messages{h.lastErrorAt ? ` (${fmtDateTime(h.lastErrorAt)})` : ""}: {h.lastError || "unknown error"}.
                        {h.pending ? ` ${h.pending} message${h.pending > 1 ? "s are" : " is"} waiting.` : ""}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-2">
                      {h.tokenDead ? (
                        <button onClick={() => setChanging(true)} className={btn.secondary}>
                          Enter new token
                        </button>
                      ) : (
                        <button onClick={fix} disabled={fixing || !status.isOwner} className={btn.secondary}>
                          {fixing ? <Spinner /> : <RefreshCw className="h-4 w-4" />} Fix connection
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="mt-5 grid grid-cols-3 gap-3">
                  {[
                    { icon: Users, label: "People", value: status.stats?.people || 0, hint: "Started your bot" },
                    { icon: MailWarning, label: "Unread", value: status.stats?.unread || 0, hint: "Waiting for a reply" },
                    { icon: UserX, label: "Stopped", value: status.stats?.blocked || 0, hint: "Blocked the bot" },
                  ].map((s) => (
                    <div key={s.label} className="rounded-xl bg-slate-50 p-3">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                        <s.icon className="h-3.5 w-3.5" /> {s.label}
                      </p>
                      <p className="mt-1 text-2xl font-bold text-slate-900">{s.value.toLocaleString()}</p>
                      <p className="text-[11px] text-slate-400">{s.hint}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link href="/telegram" className={btn.primary}>
                    <Inbox className="h-4 w-4" /> Open Telegram Inbox
                  </Link>
                  <Link href="/telegram/broadcasts" className={btn.secondary}>
                    <RadioTower className="h-4 w-4" /> Send a broadcast
                  </Link>
                </div>
              </div>

              {/* Welcome message */}
              <div className={`${card} p-5`}>
                <h3 className="text-sm font-bold text-slate-900">Automatic welcome message</h3>
                <p className="mt-0.5 text-xs text-slate-500">Sent right away when someone presses Start in your bot. Leave it empty to send nothing.</p>
                <textarea
                  className={`${input} mt-3 min-h-[110px] resize-y`}
                  value={welcome}
                  maxLength={2000}
                  disabled={!status.isOwner}
                  onChange={(e) => setWelcome(e.target.value)}
                  placeholder={`Hi! 👋 Thanks for messaging ${bot.firstName}. Tell us how we can help and we'll reply soon.`}
                />
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">{welcome.length}/2000</span>
                  <button onClick={saveWelcome} disabled={saving || !status.isOwner || welcome === (bot.welcomeMessage || "")} className={btn.primary}>
                    {saving ? <Spinner /> : <Save className="h-4 w-4" />} Save
                  </button>
                </div>
              </div>

              {status.isOwner && (
                <div className={`${card} flex flex-wrap items-center justify-between gap-3 p-5`}>
                  <div>
                    <p className="text-sm font-bold text-slate-800">Change or disconnect</p>
                    <p className="text-xs text-slate-500">Use a different bot, or stop Telegram messages coming into AllChat.</p>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => setChanging(true)} className={btn.secondary}>
                      Use another bot
                    </button>
                    <button onClick={disconnect} className={btn.danger}>
                      <Unplug className="h-4 w-4" /> Disconnect
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Share */}
            <div className={`${card} h-fit p-5 text-center`}>
              <h3 className="text-sm font-bold text-slate-900">Share your bot</h3>
              <p className="mt-0.5 text-xs text-slate-500">Put the link or QR code on your website, menus and posts so customers can message you on Telegram.</p>
              {qr && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={qr} alt="Telegram bot QR code" className="mx-auto mt-4 h-44 w-44 rounded-xl border border-slate-200 p-1" />
              )}
              <div className="mt-4 flex items-center gap-2 rounded-xl bg-slate-50 py-1.5 pl-3 pr-1.5 text-left">
                <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-600">{bot.link}</span>
                <button
                  onClick={() =>
                    navigator.clipboard?.writeText(bot.link).then(() => {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1600);
                    })
                  }
                  className={btn.ghost}
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />} {copied ? "Copied" : "Copy"}
                </button>
              </div>
              {qr && (
                <a href={qr} download={`telegram-${bot.username}.png`} className={`${btn.secondary} mt-2 w-full`}>
                  <Download className="h-4 w-4" /> Download QR
                </a>
              )}
            </div>
          </div>
        )
      )}
    </TelegramShell>
  );
}
