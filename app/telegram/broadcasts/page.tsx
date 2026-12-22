/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useState } from "react";
import { RadioTower, Send, Users, CheckCircle2, XCircle, Ban, Loader2, Megaphone } from "lucide-react";
import { api, card, btn, input, Spinner, useToast, fmtDateTime, EmptyState } from "@/components/meta/MetaUI";
import { TelegramShell, useTelegramStatus, TelegramIcon } from "@/components/telegram/TelegramUI";

type Broadcast = { id: string; text: string; status: "sending" | "done" | "failed"; total: number; sent: number; failed: number; blocked: number; createdByName: string; createdAt: string; finishedAt: string | null };

export default function TelegramBroadcastsPage() {
  const { status, loading } = useTelegramStatus();
  const [toastNode, toast] = useToast();
  const [list, setList] = useState<Broadcast[] | null>(null);
  const [reach, setReach] = useState(0);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api("/api/telegram/broadcasts");
      setList(r.broadcasts);
      setReach(r.reach);
    } catch {
      setList((l) => l || []);
    }
  }, []);

  const busy = !!list?.some((b) => b.status === "sending");
  useEffect(() => {
    if (!status?.connected) return;
    load();
    const iv = setInterval(load, busy ? 2500 : 15000);
    return () => clearInterval(iv);
  }, [status?.connected, load, busy]);

  const send = async () => {
    setSending(true);
    try {
      await api("/api/telegram/broadcasts", { method: "POST", json: { text } });
      toast(`Sending to ${reach.toLocaleString()} ${reach === 1 ? "person" : "people"}…`);
      setText("");
      setConfirm(false);
      load();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setSending(false);
    }
  };

  return (
    <TelegramShell
      icon={RadioTower}
      title="Telegram Broadcasts"
      description="Send one message to everyone who has started your Telegram bot: offers, news or reminders."
      status={status}
      loading={loading}
    >
      {toastNode}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          {/* Composer */}
          <div className={`${card} p-5`}>
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-slate-900">New broadcast</h3>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700">
                <Users className="h-3.5 w-3.5" /> Reaches {reach.toLocaleString()} {reach === 1 ? "person" : "people"}
              </span>
            </div>
            <textarea
              className={`${input} mt-3 min-h-[150px] resize-y`}
              value={text}
              maxLength={4096}
              onChange={(e) => {
                setText(e.target.value);
                setConfirm(false);
              }}
              placeholder={"🎉 Weekend offer! 20% off all cakes this Saturday and Sunday.\nReply to this message to order."}
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
              <span className="text-[11px] text-slate-400">{text.length}/4096 · Only people who started your bot (and haven&apos;t blocked it) get it.</span>
              {!confirm ? (
                <button onClick={() => setConfirm(true)} disabled={!text.trim() || !reach || busy} className={btn.primary}>
                  <Send className="h-4 w-4" /> Send broadcast
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-600">Send to {reach.toLocaleString()} now?</span>
                  <button onClick={() => setConfirm(false)} className={btn.ghost}>
                    Cancel
                  </button>
                  <button onClick={send} disabled={sending} className={btn.primary}>
                    {sending ? <Spinner /> : <Send className="h-4 w-4" />} Yes, send
                  </button>
                </div>
              )}
            </div>
            {busy && <p className="mt-2 text-xs text-amber-700">A broadcast is sending right now. You can send the next one when it finishes.</p>}
            {!reach && list !== null && <p className="mt-2 text-xs text-slate-500">Nobody has started your bot yet. Share your bot link from Bot Settings.</p>}
          </div>

          {/* History */}
          <div className={card}>
            <div className="border-b border-slate-100 px-5 py-3">
              <h3 className="text-sm font-bold text-slate-900">Sent broadcasts</h3>
            </div>
            {list === null ? (
              <div className="flex justify-center py-10 text-slate-400">
                <Spinner />
              </div>
            ) : list.length === 0 ? (
              <EmptyState icon={Megaphone} title="No broadcasts yet" text="Your sent broadcasts and their delivery numbers show up here." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {list.map((b) => {
                  const done = b.sent + b.failed + b.blocked;
                  const pct = b.total ? Math.round((done / b.total) * 100) : 0;
                  return (
                    <li key={b.id} className="px-5 py-4">
                      <div className="flex items-start justify-between gap-3">
                        <p className="line-clamp-2 whitespace-pre-wrap text-sm text-slate-800">{b.text}</p>
                        {b.status === "sending" ? (
                          <span className="inline-flex flex-none items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                            <Loader2 className="h-3 w-3 animate-spin" /> Sending {pct}%
                          </span>
                        ) : b.status === "done" ? (
                          <span className="flex-none rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">Done</span>
                        ) : (
                          <span className="flex-none rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">Stopped</span>
                        )}
                      </div>
                      {b.status === "sending" && (
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full rounded-full bg-sky-500 transition-all" style={{ width: `${pct}%` }} />
                        </div>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" /> {b.sent.toLocaleString()} delivered
                        </span>
                        {b.blocked > 0 && (
                          <span className="inline-flex items-center gap-1" title="These people stopped or blocked your bot">
                            <Ban className="h-3.5 w-3.5" /> {b.blocked.toLocaleString()} blocked
                          </span>
                        )}
                        {b.failed > 0 && (
                          <span className="inline-flex items-center gap-1 text-rose-600">
                            <XCircle className="h-3.5 w-3.5" /> {b.failed.toLocaleString()} failed
                          </span>
                        )}
                        <span>
                          of {b.total.toLocaleString()} · {fmtDateTime(b.createdAt)}
                          {b.createdByName ? ` · by ${b.createdByName}` : ""}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Phone preview */}
        <div className={`${card} h-fit p-5`}>
          <h3 className="text-sm font-bold text-slate-900">Preview</h3>
          <p className="text-xs text-slate-500">How it looks in Telegram.</p>
          <div className="mx-auto mt-4 w-full max-w-[300px] overflow-hidden rounded-[1.75rem] border-[6px] border-slate-800 bg-[#cfe3f2]">
            <div className="flex items-center gap-2 bg-white px-3 py-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#229ED9] text-white">
                <TelegramIcon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">{status?.bot?.firstName || "Your bot"}</p>
                <p className="text-[11px] text-slate-400">bot</p>
              </div>
            </div>
            <div className="min-h-[260px] p-3">
              {text.trim() ? (
                <div className="max-w-[90%] rounded-2xl rounded-tl-md bg-white px-3 py-2 text-sm text-slate-900 shadow-sm">
                  <p className="whitespace-pre-wrap break-words">{text}</p>
                  <p className="mt-0.5 text-right text-[10px] text-slate-400">{new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</p>
                </div>
              ) : (
                <p className="pt-20 text-center text-xs text-slate-500">Start typing to see your message here.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </TelegramShell>
  );
}
