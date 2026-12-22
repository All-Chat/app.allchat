/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { mediaSrc } from "@/components/meta/mediaSrc";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CalendarRange, ChevronLeft, ChevronRight, PenSquare, List, CalendarDays, X, ExternalLink, RotateCcw, Trash2, Send, Pencil, Undo2,
  CheckCircle2, XCircle, Clock, Loader2, FileText, Film, Clapperboard, CircleDashed, LayoutGrid, Copy, Rocket,
} from "lucide-react";
import { MetaPage, useMetaStatus, useToast, api, card, btn, PlatformIcon, fmtDateTime, Spinner, EmptyState } from "@/components/meta/MetaUI";

const STATUS: Record<string, { label: string; cls: string; dot: string }> = {
  draft: { label: "Draft", cls: "bg-slate-100 text-slate-600", dot: "bg-slate-400" },
  scheduled: { label: "Scheduled", cls: "bg-sky-50 text-sky-700", dot: "bg-sky-500" },
  publishing: { label: "Publishing", cls: "bg-amber-50 text-amber-700", dot: "bg-amber-500" },
  published: { label: "Published", cls: "bg-emerald-50 text-emerald-700", dot: "bg-emerald-500" },
  partial: { label: "Partly published", cls: "bg-orange-50 text-orange-700", dot: "bg-orange-500" },
  failed: { label: "Failed", cls: "bg-rose-50 text-rose-700", dot: "bg-rose-500" },
};
const TYPE_ICON: Record<string, any> = { feed: LayoutGrid, reel: Clapperboard, story: CircleDashed, video: Film };
const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const postDate = (p: any) => new Date(p.publishedAt || p.scheduledAt || p.createdAt);

export default function CalendarPage() {
  const { status, loading } = useMetaStatus();
  const [toast, show] = useToast();
  const [view, setView] = useState<"month" | "list">("month");
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [posts, setPosts] = useState<any[]>([]);
  const [busy, setBusy] = useState(true);
  const [filter, setFilter] = useState<string>("all");
  const [open, setOpen] = useState<any | null>(null);
  const [acting, setActing] = useState<string | null>(null);

  const range = useMemo(() => {
    const start = new Date(cursor);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    const end = new Date(start);
    end.setDate(end.getDate() + 41);
    end.setHours(23, 59, 59);
    return { start, end };
  }, [cursor]);

  const load = useCallback(async () => {
    try {
      const q = view === "month" ? `?from=${range.start.toISOString()}&to=${range.end.toISOString()}` : "?limit=200";
      const r = await api(`/api/meta/posts${q}`);
      setPosts(r.posts);
      setOpen((o: any) => (o ? r.posts.find((p: any) => p._id === o._id) || null : null));
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setBusy(false);
    }
  }, [view, range, show]);

  useEffect(() => {
    if (status?.connected) load();
  }, [status, load]);

  // Keep refreshing while something is being published
  useEffect(() => {
    const live = posts.some((p) => p.status === "publishing" || (p.status === "scheduled" && new Date(p.scheduledAt).getTime() - Date.now() < 3 * 60 * 1000));
    if (!live) return;
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [posts, load]);

  const visible = posts.filter((p) => filter === "all" || p.status === filter);
  const byDay = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const p of visible) {
      const k = dayKey(postDate(p));
      m.set(k, [...(m.get(k) || []), p]);
    }
    for (const arr of m.values()) arr.sort((a, b) => postDate(a).getTime() - postDate(b).getTime());
    return m;
  }, [visible]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const p of posts) c[p.status] = (c[p.status] || 0) + 1;
    return c;
  }, [posts]);

  const act = async (p: any, action: string) => {
    setActing(action);
    try {
      if (action === "delete" || action === "delete-remote") {
        const r = await api(`/api/meta/posts/${p._id}${action === "delete-remote" ? "?remote=1" : ""}`, { method: "DELETE" });
        show(r.notes?.length ? r.notes.join(" ") : "Post deleted.", r.notes?.length ? "error" : "success");
        setOpen(null);
      } else {
        await api(`/api/meta/posts/${p._id}`, { method: "PATCH", json: { action } });
        show(action === "retry" ? "Retrying…" : action === "publish" ? "Publishing now…" : "Moved back to drafts.");
      }
      load();
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setActing(null);
    }
  };

  const days = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(range.start);
    d.setDate(d.getDate() + i);
    return d;
  });
  const today = dayKey(new Date());

  return (
    <MetaPage
      icon={CalendarRange}
      title="Content Calendar"
      description="Everything you've scheduled, published or saved as a draft."
      status={status}
      loading={loading}
      wide
      permission="publish"
      actions={
        <Link href="/social/publish" className={btn.primary}>
          <PenSquare className="h-4 w-4" /> Create Post
        </Link>
      }
    >
      {toast}
      <div className={`${card} p-4`}>
        <div className="flex flex-wrap items-center gap-3">
          {view === "month" && (
            <div className="flex items-center gap-1">
              <button onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))} className={btn.ghost} aria-label="Previous month">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <h3 className="min-w-[150px] text-center font-semibold text-slate-900">{cursor.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</h3>
              <button onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))} className={btn.ghost} aria-label="Next month">
                <ChevronRight className="h-4 w-4" />
              </button>
              <button onClick={() => setCursor(new Date(new Date().getFullYear(), new Date().getMonth(), 1))} className={`${btn.ghost} border border-slate-200`}>
                Today
              </button>
            </div>
          )}
          <div className="flex flex-wrap gap-1.5">
            {["all", "scheduled", "published", "draft", "failed"].map((s) => (
              <button
                key={s}
                onClick={() => setFilter(s)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${filter === s ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
              >
                {s === "all" ? "All" : STATUS[s].label} {s !== "all" && counts[s] ? <span className="opacity-70">· {counts[s]}</span> : null}
              </button>
            ))}
          </div>
          <div className="ml-auto flex rounded-xl bg-slate-100 p-1">
            <button onClick={() => setView("month")} className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${view === "month" ? "bg-white shadow" : "text-slate-500"}`}>
              <CalendarDays className="h-3.5 w-3.5" /> Month
            </button>
            <button onClick={() => setView("list")} className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${view === "list" ? "bg-white shadow" : "text-slate-500"}`}>
              <List className="h-3.5 w-3.5" /> List
            </button>
          </div>
        </div>
      </div>

      {busy ? (
        <div className={`${card} flex justify-center py-20`}>
          <Spinner className="h-6 w-6 text-emerald-600" />
        </div>
      ) : view === "month" ? (
        <div className={`${card} overflow-hidden`}>
          <div className="grid grid-cols-7 border-b border-slate-100 bg-slate-50 text-center text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {WEEK.map((w) => (
              <div key={w} className="py-2">
                {w}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {days.map((d) => {
              const k = dayKey(d);
              const list = byDay.get(k) || [];
              const other = d.getMonth() !== cursor.getMonth();
              const past = k < today;
              return (
                <div key={k} className={`group min-h-[118px] border-b border-r border-slate-100 p-1.5 ${other ? "bg-slate-50/60" : ""}`}>
                  <div className="mb-1 flex items-center justify-between">
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                        k === today ? "bg-emerald-600 text-white" : other ? "text-slate-300" : "text-slate-600"
                      }`}
                    >
                      {d.getDate()}
                    </span>
                    {!past && (
                      <Link
                        href={`/social/publish?date=${k}`}
                        className="hidden rounded-md px-1 text-xs font-bold text-emerald-600 hover:bg-emerald-50 group-hover:block"
                        title="Schedule a post on this day"
                      >
                        +
                      </Link>
                    )}
                  </div>
                  <div className="space-y-1">
                    {list.slice(0, 3).map((p) => (
                      <PostChip key={p._id} p={p} onClick={() => setOpen(p)} />
                    ))}
                    {list.length > 3 && (
                      <button onClick={() => setOpen(list[3])} className="w-full rounded px-1 text-left text-[10px] font-semibold text-slate-500 hover:bg-slate-100">
                        +{list.length - 3} more
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : visible.length === 0 ? (
        <div className={card}>
          <EmptyState icon={FileText} title="No posts yet" text="Posts you create appear here." action={<Link href="/social/publish" className={btn.primary}>Create your first post</Link>} />
        </div>
      ) : (
        <div className={`${card} divide-y divide-slate-100`}>
          {visible.map((p) => (
            <button key={p._id} onClick={() => setOpen(p)} className="flex w-full items-center gap-4 px-5 py-3 text-left hover:bg-slate-50">
              <Thumb p={p} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-slate-800">{p.caption || <span className="italic text-slate-400">No caption</span>}</p>
                <p className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                  {p.targets.map((t: any) => (
                    <PlatformIcon key={t.accountId} platform={t.platform} className="h-3.5 w-3.5" />
                  ))}
                  <span>{fmtDateTime(postDate(p))}</span>
                  {p.createdByName && <span>· by {p.createdByName}</span>}
                </p>
              </div>
              <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${STATUS[p.status].cls}`}>{STATUS[p.status].label}</span>
            </button>
          ))}
        </div>
      )}

      {open && <Drawer p={open} onClose={() => setOpen(null)} act={act} acting={acting} accounts={status?.accounts || []} />}
    </MetaPage>
  );
}

function PostChip({ p, onClick }: { p: any; onClick: () => void }) {
  const s = STATUS[p.status];
  const Icon = TYPE_ICON[p.postType] || LayoutGrid;
  return (
    <button onClick={onClick} className={`flex w-full items-center gap-1 rounded-md px-1.5 py-1 text-left text-[11px] font-medium transition hover:brightness-95 ${s.cls}`}>
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${s.dot}`} />
      <span className="shrink-0 tabular-nums">{postDate(p).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</span>
      <Icon className="h-3 w-3 shrink-0 opacity-70" />
      <span className="truncate">{p.caption || p.postType}</span>
    </button>
  );
}

function Thumb({ p }: { p: any }) {
  const m = p.media?.[0];
  return (
    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-slate-100">
      {m?.type === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={mediaSrc(m.url)} alt="" className="h-full w-full object-cover" />
      ) : m?.type === "video" ? (
        <video src={mediaSrc(m.url)} className="h-full w-full object-cover" muted />
      ) : (
        <FileText className="m-3.5 h-5 w-5 text-slate-400" />
      )}
    </div>
  );
}

function Drawer({ p, onClose, act, acting, accounts }: { p: any; onClose: () => void; act: (p: any, a: string) => void; acting: string | null; accounts: any[] }) {
  const [confirm, setConfirm] = useState(false);
  const editable = p.status === "draft" || p.status === "scheduled" || p.status === "failed";
  const hasRemote = p.targets.some((t: any) => t.remoteId);
  const actBtn = (a: string, I: any, label: string, cls = btn.secondary) => (
    <button onClick={() => act(p, a)} disabled={!!acting} className={cls}>
      {acting === a ? <Spinner /> : <I className="h-4 w-4" />} {label}
    </button>
  );
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30 backdrop-blur-[2px]" onClick={onClose}>
      <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${STATUS[p.status].cls}`}>{STATUS[p.status].label}</span>
            <p className="mt-1 text-xs text-slate-500">
              {p.status === "scheduled" ? "Goes out" : p.publishedAt ? "Published" : "Created"} {fmtDateTime(postDate(p))}
              {p.createdByName ? ` · by ${p.createdByName}` : ""}
            </p>
          </div>
          <button onClick={onClose} className={btn.ghost} aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {p.media?.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {p.media.map((m: any, i: number) => (
                <div key={i} className="aspect-square overflow-hidden rounded-lg bg-slate-100">
                  {m.type === "image" ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={mediaSrc(m.url)} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <video src={mediaSrc(m.url)} className="h-full w-full object-cover" muted controls />
                  )}
                </div>
              ))}
            </div>
          )}
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-400">{p.postType === "feed" ? "Post" : p.postType}</p>
            <p className="whitespace-pre-wrap text-sm text-slate-800">{p.caption || <span className="italic text-slate-400">No caption</span>}</p>
            {(p.captions?.facebook || p.captions?.instagram) && (
              <div className="mt-2 space-y-1.5">
                {(["facebook", "instagram"] as const)
                  .filter((k) => p.captions?.[k])
                  .map((k) => (
                    <p key={k} className="flex items-start gap-1.5 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                      <PlatformIcon platform={k} className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span className="line-clamp-3 whitespace-pre-wrap">{p.captions[k]}</span>
                    </p>
                  ))}
              </div>
            )}
            {p.igOptions?.collaborators?.length > 0 && <p className="mt-2 text-xs text-slate-500">🤝 Collaborators: {p.igOptions.collaborators.map((c: string) => `@${c}`).join(", ")}</p>}
            {p.link && <p className="mt-2 truncate text-xs text-sky-600">{p.link}</p>}
            {p.firstComment && <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">💬 First comment: {p.firstComment}</p>}
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Accounts</p>
            <div className="space-y-2">
              {p.targets.map((t: any) => (
                <div key={t.accountId} className="rounded-xl border border-slate-200 px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <PlatformIcon platform={t.platform} />
                    <span className="flex-1 truncate text-sm font-semibold text-slate-800">{t.name}</span>
                    {t.status === "published" ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    ) : t.status === "failed" ? (
                      <XCircle className="h-4 w-4 text-rose-500" />
                    ) : p.status === "publishing" ? (
                      <Loader2 className="h-4 w-4 animate-spin text-amber-500" />
                    ) : (
                      <Clock className="h-4 w-4 text-slate-400" />
                    )}
                  </div>
                  {t.error && <p className="mt-1.5 text-xs text-rose-600">{t.error}</p>}
                  <div className="mt-1.5 flex flex-wrap items-center gap-3">
                    {t.permalink && (
                      <a href={t.permalink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline">
                        View on {t.platform === "instagram" ? "Instagram" : "Facebook"} <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {t.status === "published" && t.remoteId && p.postType !== "story" && (t.platform === "instagram" || String(t.remoteId).includes("_")) && (
                      <Link
                        href={`/meta-ads/create?boost=${encodeURIComponent(t.remoteId)}&platform=${t.platform}&page=${encodeURIComponent(accounts.find((a) => a.id === t.accountId)?.pageId || t.accountId)}`}
                        className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700 hover:bg-violet-100"
                        title="Show this post to more people as an ad"
                      >
                        <Rocket className="h-3 w-3" /> Boost post
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="space-y-2 border-t border-slate-100 p-4">
          <div className="flex flex-wrap gap-2">
            {editable && (
              <Link href={`/social/publish?edit=${p._id}`} className={btn.secondary}>
                <Pencil className="h-4 w-4" /> Edit
              </Link>
            )}
            {(p.status === "draft" || p.status === "scheduled") && actBtn("publish", Send, "Publish now", btn.primary)}
            <Link href={`/social/publish?duplicate=${p._id}`} className={btn.secondary} title="Start a new post from this one">
              <Copy className="h-4 w-4" /> Duplicate
            </Link>
            {p.status === "scheduled" && actBtn("unschedule", Undo2, "Unschedule")}
            {(p.status === "failed" || p.status === "partial") && actBtn("retry", RotateCcw, "Retry failed", btn.primary)}
          </div>
          {!confirm ? (
            <button onClick={() => setConfirm(true)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 hover:underline">
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </button>
          ) : (
            <div className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">
              <p className="mb-2 font-semibold">{hasRemote ? "Delete only from AllChat, or from Facebook too?" : "Delete this post?"}</p>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => setConfirm(false)} className={btn.ghost}>
                  Cancel
                </button>
                <button onClick={() => act(p, "delete")} className="rounded-lg bg-white px-2.5 py-1.5 font-semibold ring-1 ring-rose-200">
                  {hasRemote ? "From AllChat only" : "Delete"}
                </button>
                {hasRemote && (
                  <button onClick={() => act(p, "delete-remote")} className="rounded-lg bg-rose-600 px-2.5 py-1.5 font-semibold text-white">
                    Also from Facebook
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
