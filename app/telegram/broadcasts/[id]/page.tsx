/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BarChart3, ArrowLeft, Users, CheckCircle2, XCircle, Ban, MessageCircle, MousePointerClick, Timer, Search, Loader2, RefreshCw, ExternalLink, Link2, Inbox, Percent,
  ChevronLeft, ChevronRight, Download, Pencil, Copy, PieChart,
} from "lucide-react";
import { api, card, btn, Spinner, useToast, fmtDateTime, EmptyState } from "@/components/meta/MetaUI";
import { TelegramShell, useTelegramStatus } from "@/components/telegram/TelegramUI";
import { TgFormatted, AttachmentIcon, fmtSize } from "@/components/telegram/RichComposer";

type Report = {
  broadcast: any;
  stats: { recipients: number; attempted: number; delivered: number; failed: number; blocked: number; replied: number; replyRate: number; taps: number; tappedPeople: number; avgReplySeconds: number };
  firstReplies: { chatId: string; name: string; username: string; text: string; kind: string; at: string; afterSeconds: number; more: number }[];
  totalReplies: number;
  counts: Record<string, number>;
  recipients: { chatId: string; name: string; username: string; status: "delivered" | "failed" | "blocked"; error: string; sentAt: string; replied: boolean; replyText: string; replyAt: string | null; tapped: string }[];
  page: number;
  pages: number;
};

const FILTERS = [
  { id: "all", label: "Everyone" },
  { id: "replied", label: "Replied" },
  { id: "tapped", label: "Tapped a button" },
  { id: "delivered", label: "Delivered" },
  { id: "blocked", label: "Blocked" },
  { id: "failed", label: "Failed" },
];

const STATUS_LABEL: Record<string, string> = { draft: "Draft", scheduled: "Scheduled", sending: "Sending", stopped: "Stopped", done: "Sent", failed: "Failed" };

function duration(s: number) {
  if (!s) return "—";
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.round(s / 60)} min`;
  if (s < 86400) return `${Math.round(s / 360) / 10} h`;
  return `${Math.round(s / 8640) / 10} days`;
}

const initials = (n: string) =>
  n
    .replace(/^@/, "")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("") || "?";

export default function BroadcastReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { status, loading } = useTelegramStatus();
  const [toastNode, toast] = useToast();
  const [r, setR] = useState<Report | null>(null);
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [replies, setReplies] = useState(5);
  const [refreshing, setRefreshing] = useState(false);
  const [copying, setCopying] = useState(false);
  const router = useRouter();

  const duplicate = async () => {
    setCopying(true);
    try {
      const res = await api(`/api/telegram/broadcasts/${id}`, { method: "POST", json: { action: "duplicate" } });
      router.push(`/telegram/broadcasts?edit=${res.broadcast.id}`);
    } catch (e: any) {
      toast(e.message, "error");
      setCopying(false);
    }
  };

  const load = useCallback(
    async (quiet = false) => {
      if (!quiet) setRefreshing(true);
      try {
        setR(await api(`/api/telegram/broadcasts/${id}/report?filter=${filter}&page=${page}&replies=${replies}${q ? `&q=${encodeURIComponent(q)}` : ""}`));
      } catch (e: any) {
        toast(e.message, "error");
      } finally {
        setRefreshing(false);
      }
    },
    [id, filter, page, replies, q, toast]
  );

  useEffect(() => {
    if (!status?.connected) return;
    const t = setTimeout(() => load(true), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [status?.connected, load, q]);

  // Live while sending
  const live = r?.broadcast?.status === "sending";
  useEffect(() => {
    if (!live) return;
    const iv = setInterval(() => load(true), 4000);
    return () => clearInterval(iv);
  }, [live, load]);

  const b = r?.broadcast;
  const s = r?.stats;
  const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 1000) / 10}%` : "0%");

  const exportCsv = () => {
    if (!r) return;
    const rows = [["Name", "Username", "Status", "Sent at", "Replied", "First reply", "Reply time", "Tapped button", "Error"]];
    for (const x of r.recipients) rows.push([x.name, x.username ? `@${x.username}` : "", x.status, new Date(x.sentAt).toLocaleString(), x.replied ? "Yes" : "No", x.replyText, x.replyAt ? new Date(x.replyAt).toLocaleString() : "", x.tapped, x.error]);
    const csv = rows.map((row) => row.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `telegram-broadcast-report-page-${r.page}.csv`;
    a.click();
  };

  return (
    <TelegramShell
      icon={BarChart3}
      title="Broadcast Report"
      description="How your Telegram broadcast did: who got it, who replied first, button taps and every recipient."
      status={status}
      loading={loading}
      wide
      actions={
        <div className="flex flex-wrap gap-2">
          <Link href="/telegram/broadcasts" className={btn.secondary}>
            <ArrowLeft className="h-4 w-4" /> All broadcasts
          </Link>
          <Link href="/telegram/broadcasts/reports" className={btn.secondary}>
            <PieChart className="h-4 w-4" /> All reports
          </Link>
          {r?.broadcast && (r.broadcast.sent > 0 || ["draft", "scheduled"].includes(r.broadcast.status)) && r.broadcast.status !== "sending" && (
            <Link href={`/telegram/broadcasts?edit=${id}`} className={btn.secondary} title="Change the text or buttons for everyone who got it">
              <Pencil className="h-4 w-4" /> Edit
            </Link>
          )}
          <button onClick={duplicate} disabled={copying} className={btn.secondary}>
            {copying ? <Spinner /> : <Copy className="h-4 w-4" />} Duplicate
          </button>
          <button onClick={() => load()} disabled={refreshing} className={btn.secondary}>
            {refreshing ? <Spinner /> : <RefreshCw className="h-4 w-4" />} Refresh
          </button>
        </div>
      }
    >
      {toastNode}
      {!r || !b || !s ? (
        <div className={`${card} flex justify-center py-20`}>
          <Spinner className="h-6 w-6 text-sky-600" />
        </div>
      ) : (
        <div className="space-y-6">
          {/* Summary */}
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${live ? "bg-amber-50 text-amber-700" : b.status === "done" ? "bg-emerald-50 text-emerald-700" : "bg-orange-50 text-orange-700"}`}>
              {live && <Loader2 className="h-3 w-3 animate-spin" />} {STATUS_LABEL[b.status] || b.status}
            </span>
            <span>
              {b.startedAt ? `Started ${fmtDateTime(b.startedAt)}` : `Created ${fmtDateTime(b.createdAt)}`}
              {b.finishedAt ? ` · finished ${fmtDateTime(b.finishedAt)}` : ""}
              {b.createdByName ? ` · by ${b.createdByName}` : ""}
            </span>
            {live && <span className="text-xs text-amber-700">Updating live…</span>}
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
            {[
              { icon: Users, label: "Recipients", value: s.recipients, hint: "People it was sent to", tone: "text-slate-900" },
              { icon: CheckCircle2, label: "Delivered", value: s.delivered, hint: pct(s.delivered, s.attempted), tone: "text-emerald-700" },
              { icon: MessageCircle, label: "Replied", value: s.replied, hint: `${s.replyRate}% of delivered`, tone: "text-sky-700" },
              { icon: MousePointerClick, label: "Button taps", value: s.taps, hint: `${s.tappedPeople} people`, tone: "text-violet-700" },
              { icon: Timer, label: "Avg. reply time", value: duration(s.avgReplySeconds), hint: "From getting it", tone: "text-slate-900" },
              { icon: Ban, label: "Blocked", value: s.blocked, hint: "Stopped your bot", tone: "text-slate-700" },
              { icon: XCircle, label: "Failed", value: s.failed, hint: "Not delivered", tone: "text-rose-700" },
            ].map((t) => (
              <div key={t.label} className={`${card} p-4`}>
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  <t.icon className="h-3.5 w-3.5" /> {t.label}
                </p>
                <p className={`mt-1 text-2xl font-bold ${t.tone}`}>{typeof t.value === "number" ? t.value.toLocaleString() : t.value}</p>
                <p className="text-[11px] text-slate-500">{t.hint}</p>
              </div>
            ))}
          </div>

          {/* Delivery bar */}
          {s.attempted > 0 && (
            <div className={`${card} p-4`}>
              <div className="flex h-3 overflow-hidden rounded-full bg-slate-100">
                <div className="bg-emerald-500" style={{ width: pct(s.delivered, s.attempted) }} title={`Delivered ${s.delivered}`} />
                <div className="bg-slate-400" style={{ width: pct(s.blocked, s.attempted) }} title={`Blocked ${s.blocked}`} />
                <div className="bg-rose-500" style={{ width: pct(s.failed, s.attempted) }} title={`Failed ${s.failed}`} />
              </div>
              <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Delivered {pct(s.delivered, s.attempted)}</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-slate-400" /> Blocked {pct(s.blocked, s.attempted)}</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Failed {pct(s.failed, s.attempted)}</span>
                {s.recipients > s.attempted && <span className="text-orange-700">{(s.recipients - s.attempted).toLocaleString()} not sent yet</span>}
              </div>
            </div>
          )}

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
            {/* First replies */}
            <div className={card}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">First replies</h3>
                  <p className="text-xs text-slate-500">The earliest people who wrote back, in the order they replied.</p>
                </div>
                <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-700">{r.totalReplies.toLocaleString()} replied</span>
              </div>
              {r.firstReplies.length === 0 ? (
                <EmptyState icon={MessageCircle} title="No replies yet" text={live ? "Replies will show up here as people write back." : "When people reply within 7 days of getting it, they show up here."} />
              ) : (
                <ol className="divide-y divide-slate-100">
                  {r.firstReplies.map((x, i) => (
                    <li key={x.chatId} className="flex gap-3 px-5 py-3.5">
                      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${i === 0 ? "bg-amber-400 text-white" : i < 3 ? "bg-sky-100 text-sky-700" : "bg-slate-100 text-slate-500"}`}>{i + 1}</span>
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-500 text-xs font-bold text-white">{initials(x.name)}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-900">
                            {x.name} {x.username && <span className="font-normal text-slate-400">@{x.username}</span>}
                          </p>
                          <span className="text-[11px] text-slate-400">
                            {fmtDateTime(x.at)} · after {duration(x.afterSeconds)}
                          </span>
                        </div>
                        <p className="mt-1 rounded-xl rounded-tl-sm bg-slate-50 px-3 py-2 text-sm text-slate-700">
                          {x.text || (x.kind !== "text" ? `(${x.kind})` : "")}
                          {x.more > 0 && <span className="ml-1 text-xs text-slate-400">+{x.more} more message{x.more > 1 ? "s" : ""}</span>}
                        </p>
                        <Link href={`/telegram?chat=${x.chatId}`} className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:underline">
                          <Inbox className="h-3 w-3" /> Open chat
                        </Link>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
              {r.totalReplies > r.firstReplies.length && (
                <div className="border-t border-slate-100 px-5 py-3 text-center">
                  <button onClick={() => setReplies((n) => Math.min(50, n + 10))} className={btn.ghost}>
                    Show more replies ({(r.totalReplies - r.firstReplies.length).toLocaleString()} more)
                  </button>
                </div>
              )}
            </div>

            {/* The message */}
            <div className="space-y-6">
              <div className={`${card} p-5`}>
                <h3 className="text-sm font-bold text-slate-900">The message</h3>
                {b.media && (
                  <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                    <AttachmentIcon kind={b.media.kind} className="h-3.5 w-3.5" /> {b.media.fileName} · {fmtSize(b.media.size)}
                  </p>
                )}
                {b.text && (
                  <p className="mt-2 text-sm text-slate-800">
                    <TgFormatted text={b.text} sample={false} />
                  </p>
                )}
                {b.buttons?.length > 0 && (
                  <div className="mt-4 space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Buttons</p>
                    {b.buttons.map((x: any, i: number) => {
                      const taps = b.clicks?.[i] || 0;
                      const max = Math.max(1, ...((b.clicks || []) as number[]));
                      return (
                        <div key={i} className="rounded-xl border border-slate-200 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex min-w-0 items-center gap-1.5 text-sm font-semibold text-slate-800">
                              {x.type === "url" ? <Link2 className="h-3.5 w-3.5 shrink-0 text-sky-600" /> : <MousePointerClick className="h-3.5 w-3.5 shrink-0 text-violet-600" />}
                              <span className="truncate">{x.label}</span>
                            </span>
                            {x.type === "reply" ? (
                              <span className="text-sm font-bold text-violet-700">{taps.toLocaleString()} taps</span>
                            ) : (
                              <a href={x.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-sky-600 hover:underline">
                                Open <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                          {x.type === "reply" ? (
                            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                              <div className="h-full rounded-full bg-violet-500" style={{ width: `${(taps / max) * 100}%` }} />
                            </div>
                          ) : (
                            <p className="mt-1 text-[11px] text-slate-400">Telegram doesn&apos;t tell bots when a link button is opened.</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              <div className={`${card} flex items-start gap-3 p-4 text-xs text-slate-500`}>
                <Percent className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <p>A reply counts when someone writes to your bot within 7 days of getting this broadcast. Button taps are counted separately.</p>
              </div>
            </div>
          </div>

          {/* Recipients */}
          <div className={card}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
              <h3 className="text-sm font-bold text-slate-900">Recipients</h3>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    value={q}
                    onChange={(e) => {
                      setQ(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search name or reply"
                    className="w-52 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-sky-300 focus:bg-white"
                  />
                </div>
                <button onClick={exportCsv} className={btn.ghost} title="Download this page as a CSV file">
                  <Download className="h-3.5 w-3.5" /> CSV
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1 border-b border-slate-100 px-5 py-2">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  onClick={() => {
                    setFilter(f.id);
                    setPage(1);
                  }}
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${filter === f.id ? "bg-slate-900 text-white" : "text-slate-500 hover:bg-slate-100"}`}
                >
                  {f.label} <span className="opacity-70">· {(r.counts[f.id] || 0).toLocaleString()}</span>
                </button>
              ))}
            </div>
            {r.recipients.length === 0 ? (
              <EmptyState icon={Users} title="Nobody here" text="Try another filter or search." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      <th className="px-5 py-2.5">Person</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Sent</th>
                      <th className="px-3 py-2.5">Reply</th>
                      <th className="px-3 py-2.5">Button</th>
                      <th className="px-5 py-2.5 text-right" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {r.recipients.map((x) => (
                      <tr key={x.chatId} className="align-top hover:bg-slate-50/60">
                        <td className="px-5 py-2.5">
                          <p className="font-semibold text-slate-800">{x.name}</p>
                          {x.username && <p className="text-xs text-slate-400">@{x.username}</p>}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${x.status === "delivered" ? "bg-emerald-50 text-emerald-700" : x.status === "blocked" ? "bg-slate-100 text-slate-600" : "bg-rose-50 text-rose-700"}`}
                            title={x.error || undefined}
                          >
                            {x.status === "delivered" ? "Delivered" : x.status === "blocked" ? "Blocked" : "Failed"}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-xs text-slate-500">{fmtDateTime(x.sentAt)}</td>
                        <td className="max-w-[320px] px-3 py-2.5">
                          {x.replied ? (
                            <>
                              <p className="line-clamp-2 text-xs text-slate-700">{x.replyText || "(media)"}</p>
                              <p className="text-[11px] text-slate-400">{x.replyAt ? fmtDateTime(x.replyAt) : ""}</p>
                            </>
                          ) : (
                            <span className="text-xs text-slate-300">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-xs">{x.tapped ? <span className="rounded-md bg-violet-50 px-2 py-0.5 font-semibold text-violet-700">{x.tapped}</span> : <span className="text-slate-300">—</span>}</td>
                        <td className="px-5 py-2.5 text-right">
                          <Link href={`/telegram?chat=${x.chatId}`} className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:underline">
                            <Inbox className="h-3 w-3" /> Chat
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {r.pages > 1 && (
              <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
                <span>
                  Page {r.page} of {r.pages}
                </span>
                <div className="flex gap-1">
                  <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className={btn.ghost}>
                    <ChevronLeft className="h-3.5 w-3.5" /> Previous
                  </button>
                  <button onClick={() => setPage((p) => Math.min(r.pages, p + 1))} disabled={page >= r.pages} className={btn.ghost}>
                    Next <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </TelegramShell>
  );
}
