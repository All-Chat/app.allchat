/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  PieChart, ArrowLeft, RadioTower, Users, CheckCircle2, MessageCircle, MousePointerClick, Ban, XCircle, Trophy, Download, BarChart3, ArrowUpDown, RefreshCw, Pencil,
} from "lucide-react";
import { api, card, btn, Spinner, useToast, fmtDateTime, EmptyState } from "@/components/meta/MetaUI";
import { TelegramShell, useTelegramStatus } from "@/components/telegram/TelegramUI";
import { TgFormatted, AttachmentIcon } from "@/components/telegram/RichComposer";

type Row = {
  id: string;
  text: string;
  media: { kind: string; fileName: string } | null;
  buttons: number;
  status: string;
  startedAt: string;
  createdByName: string;
  recipients: number;
  delivered: number;
  blocked: number;
  failed: number;
  replied: number;
  replyRate: number;
  deliveryRate: number;
  taps: number;
  edited: boolean;
};
type Data = {
  totals: { broadcasts: number; recipients: number; delivered: number; deliveryRate: number; replied: number; replyRate: number; taps: number; blocked: number; failed: number };
  best: Row | null;
  rows: Row[];
};

const RANGES = [
  { id: "7", label: "7 days" },
  { id: "30", label: "30 days" },
  { id: "90", label: "90 days" },
  { id: "365", label: "1 year" },
  { id: "all", label: "All time" },
];
type SortKey = "startedAt" | "delivered" | "replied" | "replyRate" | "taps";
const STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  sending: { label: "Sending", cls: "bg-amber-50 text-amber-700" },
  stopped: { label: "Stopped", cls: "bg-orange-50 text-orange-700" },
  done: { label: "Sent", cls: "bg-emerald-50 text-emerald-700" },
  failed: { label: "Failed", cls: "bg-rose-50 text-rose-700" },
};

/** Column header; sortable when it has a key. */
function Th({ k, children, right = true, sort, onSort }: { k?: SortKey; children: React.ReactNode; right?: boolean; sort: { key: SortKey }; onSort: (k: SortKey) => void }) {
  return (
    <th className={`px-3 py-2.5 ${right ? "text-right" : "text-left"}`}>
      {k ? (
        <button onClick={() => onSort(k)} className={`inline-flex items-center gap-1 uppercase tracking-wide hover:text-slate-700 ${sort.key === k ? "text-slate-700" : ""}`}>
          {children} <ArrowUpDown className="h-3 w-3" />
        </button>
      ) : (
        children
      )}
    </th>
  );
}

export default function BroadcastReportsPage() {
  const { status, loading } = useTelegramStatus();
  const [toastNode, toast] = useToast();
  const [range, setRange] = useState("30");
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "startedAt", dir: -1 });

  const load = useCallback(async () => {
    setBusy(true);
    try {
      setData(await api(`/api/telegram/broadcasts/reports?days=${range}`));
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  }, [range, toast]);

  useEffect(() => {
    if (status?.connected) load();
  }, [status?.connected, load]);

  const rows = useMemo(() => {
    const list = [...(data?.rows || [])];
    list.sort((a, b) => {
      const x = sort.key === "startedAt" ? new Date(a.startedAt).getTime() : a[sort.key];
      const y = sort.key === "startedAt" ? new Date(b.startedAt).getTime() : b[sort.key];
      return (x - y) * sort.dir;
    });
    return list;
  }, [data, sort]);

  const sortBy = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: -1 }));

  const exportCsv = () => {
    if (!data) return;
    const head = ["Started", "Message", "File", "Buttons", "Status", "Recipients", "Delivered", "Delivery %", "Replied", "Reply %", "Button taps", "Blocked", "Failed", "By"];
    const lines = [head, ...rows.map((r) => [new Date(r.startedAt).toLocaleString(), r.text.replace(/\s+/g, " "), r.media?.fileName || "", r.buttons, STATUS_LABEL[r.status]?.label || r.status, r.recipients, r.delivered, r.deliveryRate, r.replied, r.replyRate, r.taps, r.blocked, r.failed, r.createdByName])];
    const csv = lines.map((l) => l.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `telegram-broadcasts-${range === "all" ? "all-time" : `${range}-days`}.csv`;
    a.click();
  };

  const t = data?.totals;
  return (
    <TelegramShell
      icon={PieChart}
      title="Broadcast Reports"
      description="All your Telegram broadcasts together: how many people got them, who replied and which ones worked best."
      status={status}
      loading={loading}
      wide
      actions={
        <div className="flex flex-wrap gap-2">
          <Link href="/telegram/broadcasts" className={btn.secondary}>
            <ArrowLeft className="h-4 w-4" /> Broadcasts
          </Link>
          <button onClick={exportCsv} disabled={!data?.rows.length} className={btn.secondary}>
            <Download className="h-4 w-4" /> CSV
          </button>
        </div>
      }
    >
      {toastNode}
      <div className={`${card} flex flex-wrap items-center gap-2 p-3`}>
        <span className="px-1 text-xs font-bold uppercase tracking-wider text-slate-400">Period</span>
        {RANGES.map((r) => (
          <button key={r.id} onClick={() => setRange(r.id)} className={`rounded-full px-3 py-1 text-xs font-semibold ${range === r.id ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
            {r.label}
          </button>
        ))}
        <button onClick={load} disabled={busy} className={`${btn.ghost} ml-auto`}>
          {busy ? <Spinner className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />} Refresh
        </button>
      </div>

      {!data || !t ? (
        <div className={`${card} flex justify-center py-20`}>
          <Spinner className="h-6 w-6 text-sky-600" />
        </div>
      ) : data.rows.length === 0 ? (
        <div className={card}>
          <EmptyState icon={RadioTower} title="No broadcasts in this period" text="Send a broadcast, or pick a longer period." action={<Link href="/telegram/broadcasts" className={btn.primary}>Go to broadcasts</Link>} />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
            {[
              { icon: RadioTower, label: "Broadcasts", value: t.broadcasts.toLocaleString(), hint: "Sent in this period", tone: "text-slate-900" },
              { icon: Users, label: "Recipients", value: t.recipients.toLocaleString(), hint: "Messages to send", tone: "text-slate-900" },
              { icon: CheckCircle2, label: "Delivered", value: t.delivered.toLocaleString(), hint: `${t.deliveryRate}% delivered`, tone: "text-emerald-700" },
              { icon: MessageCircle, label: "Replies", value: t.replied.toLocaleString(), hint: `${t.replyRate}% reply rate`, tone: "text-sky-700" },
              { icon: MousePointerClick, label: "Button taps", value: t.taps.toLocaleString(), hint: "Reply buttons tapped", tone: "text-violet-700" },
              { icon: Ban, label: "Blocked", value: t.blocked.toLocaleString(), hint: "Stopped your bot", tone: "text-slate-700" },
              { icon: XCircle, label: "Failed", value: t.failed.toLocaleString(), hint: "Not delivered", tone: "text-rose-700" },
            ].map((x) => (
              <div key={x.label} className={`${card} p-4`}>
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  <x.icon className="h-3.5 w-3.5" /> {x.label}
                </p>
                <p className={`mt-1 text-2xl font-bold ${x.tone}`}>{x.value}</p>
                <p className="text-[11px] text-slate-500">{x.hint}</p>
              </div>
            ))}
          </div>

          {data.best && (
            <Link href={`/telegram/broadcasts/${data.best.id}`} className={`${card} flex items-start gap-4 p-4 transition hover:border-amber-200 hover:bg-amber-50/30`}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-white">
                <Trophy className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold uppercase tracking-wide text-amber-700">Best broadcast · highest reply rate</p>
                <p className="mt-0.5 line-clamp-1 text-sm text-slate-800">{data.best.text ? <TgFormatted text={data.best.text} sample={false} /> : data.best.media?.fileName || "No text"}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {fmtDateTime(data.best.startedAt)} · {data.best.replyRate}% replied ({data.best.replied.toLocaleString()} of {data.best.delivered.toLocaleString()}) · {data.best.taps.toLocaleString()} taps
                </p>
              </div>
              <span className="hidden items-center gap-1 text-xs font-semibold text-sky-600 sm:inline-flex">
                <BarChart3 className="h-3.5 w-3.5" /> Open report
              </span>
            </Link>
          )}

          <div className={card}>
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
              <h3 className="text-sm font-bold text-slate-900">Every broadcast</h3>
              <span className="text-xs text-slate-400">Click a column to sort</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    <Th sort={sort} onSort={sortBy} k="startedAt" right={false}>
                      Date
                    </Th>
                    <Th sort={sort} onSort={sortBy} right={false}>Message</Th>
                    <Th sort={sort} onSort={sortBy}>Recipients</Th>
                    <Th sort={sort} onSort={sortBy} k="delivered">Delivered</Th>
                    <Th sort={sort} onSort={sortBy} k="replied">Replied</Th>
                    <Th sort={sort} onSort={sortBy} k="replyRate">Reply rate</Th>
                    <Th sort={sort} onSort={sortBy} k="taps">Taps</Th>
                    <Th sort={sort} onSort={sortBy}>Blocked / failed</Th>
                    <th className="px-5 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {rows.map((r) => (
                    <tr key={r.id} className="align-top hover:bg-slate-50/60">
                      <td className="whitespace-nowrap px-3 py-3 pl-5 text-xs text-slate-500">
                        {fmtDateTime(r.startedAt)}
                        <span className={`mt-1 block w-fit rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_LABEL[r.status]?.cls || "bg-slate-100 text-slate-600"}`}>{STATUS_LABEL[r.status]?.label || r.status}</span>
                      </td>
                      <td className="max-w-[360px] px-3 py-3">
                        <p className="line-clamp-2 text-slate-800">{r.text ? <TgFormatted text={r.text} sample={false} /> : <span className="italic text-slate-400">No text</span>}</p>
                        <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                          {r.media && (
                            <span className="inline-flex items-center gap-1">
                              <AttachmentIcon kind={r.media.kind} className="h-3 w-3" /> {r.media.fileName}
                            </span>
                          )}
                          {r.buttons > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <MousePointerClick className="h-3 w-3" /> {r.buttons} button{r.buttons > 1 ? "s" : ""}
                            </span>
                          )}
                          {r.edited && (
                            <span className="inline-flex items-center gap-1">
                              <Pencil className="h-3 w-3" /> edited
                            </span>
                          )}
                          {r.createdByName && <span>by {r.createdByName}</span>}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-700">{r.recipients.toLocaleString()}</td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        <span className="font-semibold text-emerald-700">{r.delivered.toLocaleString()}</span>
                        <span className="block text-[11px] text-slate-400">{r.deliveryRate}%</span>
                      </td>
                      <td className="px-3 py-3 text-right font-semibold tabular-nums text-sky-700">{r.replied.toLocaleString()}</td>
                      <td className="px-3 py-3 text-right">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${r.replyRate >= 10 ? "bg-emerald-50 text-emerald-700" : r.replyRate >= 3 ? "bg-sky-50 text-sky-700" : "bg-slate-100 text-slate-600"}`}>{r.replyRate}%</span>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-violet-700">{r.taps.toLocaleString()}</td>
                      <td className="px-3 py-3 text-right text-xs tabular-nums text-slate-500">
                        {r.blocked.toLocaleString()} / <span className={r.failed ? "text-rose-600" : ""}>{r.failed.toLocaleString()}</span>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <Link href={`/telegram/broadcasts/${r.id}`} className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100">
                          <BarChart3 className="h-3.5 w-3.5" /> Report
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <p className="text-center text-[11px] text-slate-400">A reply counts when someone writes to your bot within 7 days of getting a broadcast. Up to 200 broadcasts are shown per period.</p>
        </>
      )}
    </TelegramShell>
  );
}
