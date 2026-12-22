/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { mediaSrc } from "@/components/meta/mediaSrc";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  CalendarRange, ChevronLeft, ChevronRight, PenSquare, List, CalendarDays, X, ExternalLink, RotateCcw, Trash2, Send, Pencil, Undo2,
  CheckCircle2, XCircle, Clock, Loader2, FileText, Film, Clapperboard, CircleDashed, LayoutGrid, Copy, Rocket, Heart, MessageCircle, Share2, RefreshCw,
  AlertTriangle, Layers,
} from "lucide-react";
import { MetaPage, useMetaStatus, useToast, api, card, btn, PlatformIcon, fmtDateTime, Spinner, EmptyState, fmtNum } from "@/components/meta/MetaUI";
import PostPreview, { type PreviewKind } from "@/components/meta/PostPreview";

const STATUS: Record<string, { label: string; cls: string; dot: string }> = {
  draft: { label: "Draft", cls: "bg-slate-100 text-slate-600", dot: "bg-slate-400" },
  scheduled: { label: "Scheduled", cls: "bg-sky-50 text-sky-700", dot: "bg-sky-500" },
  publishing: { label: "Publishing", cls: "bg-amber-50 text-amber-700", dot: "bg-amber-500" },
  published: { label: "Published", cls: "bg-emerald-50 text-emerald-700", dot: "bg-emerald-500" },
  partial: { label: "Partly published", cls: "bg-orange-50 text-orange-700", dot: "bg-orange-500" },
  failed: { label: "Failed", cls: "bg-rose-50 text-rose-700", dot: "bg-rose-500" },
  live: { label: "On Meta", cls: "bg-violet-50 text-violet-700", dot: "bg-violet-500" },
};
const TYPE_LABEL: Record<string, string> = { all: "All types", feed: "Posts", reel: "Reels", video: "Videos", story: "Stories" };
/** Posts on one page of the list view. */
const PER_PAGE = 10;
const LIVE_KEY = "allchat:calendar-show-live";

/** Same post on Meta? FB ids look like "<page>_<post>", IG ids are plain. */
const sameRemote = (a: string, b: string) => !!a && !!b && (a === b || a.endsWith(`_${b}`) || b.endsWith(`_${a}`) || a.split("_").pop() === b.split("_").pop());

/** A post that is already on Facebook / Instagram (from /api/meta/library), shaped like an AllChat post. */
function fromLibrary(it: any) {
  return {
    _id: `meta:${it.platform}:${it.id}`,
    source: "meta",
    status: "live",
    postType: it.kind,
    carousel: it.carousel,
    caption: it.text,
    media: it.media,
    image: it.image,
    stats: { likes: it.likes, comments: it.comments, shares: it.shares },
    accountName: it.accountName,
    accountPicture: it.accountPicture,
    permalink: it.permalink,
    remoteId: it.id,
    publishedAt: it.createdAt,
    targets: [{ accountId: it.accountId, platform: it.platform, name: it.platform === "instagram" ? `@${it.accountName}` : it.accountName, status: "published", remoteId: it.id, permalink: it.permalink }],
  };
}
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
  const [showLive, setShowLive] = useState(true);
  const [library, setLibrary] = useState<any[]>([]);
  const [libLoading, setLibLoading] = useState(false);
  const [libErrors, setLibErrors] = useState<string[]>([]);
  const [channels, setChannels] = useState<string[]>([]); // empty = all
  const [type, setType] = useState("all");
  const [paging, setPaging] = useState({ key: "", page: 1 });
  const listTop = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      if (localStorage.getItem(LIVE_KEY) === "0") setShowLive(false);
    } catch {
      /* ignore */
    }
  }, []);
  const toggleLive = () => {
    setShowLive((v) => {
      try {
        localStorage.setItem(LIVE_KEY, v ? "0" : "1");
      } catch {
        /* ignore */
      }
      return !v;
    });
  };
  const accounts = useMemo(() => (status?.accounts || []).filter((a) => a.enabled), [status]);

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

  // Posts, reels, videos and stories already on Facebook / Instagram
  const loadLibrary = useCallback(
    async (refresh = false) => {
      if (!showLive) return;
      setLibLoading(true);
      try {
        const q = new URLSearchParams();
        if (view === "month") {
          q.set("since", range.start.toISOString());
          q.set("until", range.end.toISOString());
        }
        if (refresh) q.set("refresh", "1");
        const r = await api(`/api/meta/library?${q}`);
        setLibrary(r.items || []);
        setLibErrors(r.errors || []);
      } catch (e: any) {
        setLibErrors([e.message]);
      } finally {
        setLibLoading(false);
      }
    },
    [showLive, view, range]
  );
  useEffect(() => {
    if (status?.connected) loadLibrary();
  }, [status, loadLibrary]);

  // Keep refreshing while something is being published
  useEffect(() => {
    const live = posts.some((p) => p.status === "publishing" || (p.status === "scheduled" && new Date(p.scheduledAt).getTime() - Date.now() < 3 * 60 * 1000));
    if (!live) return;
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [posts, load]);

  // AllChat posts + what's already on Meta (without showing the same post twice)
  const merged = useMemo(() => {
    const remoteIds: string[] = posts.flatMap((p) => p.targets.map((t: any) => t.remoteId).filter(Boolean));
    const imgByRemote = new Map<string, string>();
    const extra = showLive
      ? library.filter((it) => {
          const dup = remoteIds.find((r) => sameRemote(r, it.id));
          if (dup) {
            if (it.image) imgByRemote.set(dup, it.image);
            return false;
          }
          return true;
        })
      : [];
    const own = posts.map((p) => {
      const img = p.targets.map((t: any) => imgByRemote.get(t.remoteId)).find(Boolean);
      return img ? { ...p, image: img } : p;
    });
    return [...own, ...extra.map(fromLibrary)];
  }, [posts, library, showLive]);

  const visible = merged.filter(
    (p) =>
      (filter === "all" || p.status === filter || (filter === "published" && p.status === "partial")) &&
      (type === "all" || p.postType === type) &&
      (!channels.length || p.targets.some((t: any) => channels.includes(t.accountId)))
  );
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
    for (const p of merged) c[p.status] = (c[p.status] || 0) + 1;
    return c;
  }, [merged]);

  // List view: newest first, 10 at a time. Changing a filter goes back to page 1.
  const pageKey = [filter, type, showLive, ...channels].join("|");
  const pages = Math.max(1, Math.ceil(visible.length / PER_PAGE));
  if (paging.key !== pageKey) setPaging({ key: pageKey, page: 1 });
  const page = Math.min(paging.key === pageKey ? paging.page : 1, pages);
  const firstRow = (page - 1) * PER_PAGE;
  const rows = view === "list" ? [...visible].sort((a, b) => postDate(b).getTime() - postDate(a).getTime()).slice(firstRow, firstRow + PER_PAGE) : [];
  const goTo = (n: number) => {
    setPaging({ key: pageKey, page: n });
    listTop.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  const act = async (p: any, action: string) => {
    setActing(action);
    try {
      if (action.startsWith("delete:")) {
        const from = action.slice(7);
        const r = await api(`/api/meta/posts/${p._id}?from=${from}`, { method: "DELETE" });
        const where = from === "both" ? "Facebook and Instagram" : from === "facebook" ? "Facebook" : from === "instagram" ? "Instagram" : "";
        const msg = r.notes?.length
          ? r.notes.join(" ")
          : from === "allchat"
            ? "Removed from AllChat. It is still live on your accounts."
            : r.removed
              ? `Deleted from ${where} and removed from AllChat.`
              : `Deleted from ${where}. It is still in AllChat because it is live on your other account.`;
        show(msg, r.notes?.length ? "error" : "success");
        if (r.removed || !r.post) setOpen(null);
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
            {["all", "scheduled", "published", ...(showLive ? ["live"] : []), "draft", "failed"].map((s) => (
              <button
                key={s}
                onClick={() => setFilter(s)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${filter === s ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
              >
                {s === "all" ? "All" : STATUS[s].label} {s !== "all" && counts[s] ? <span className="opacity-70">· {counts[s]}</span> : null}
              </button>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-2">
          <button
            onClick={toggleLive}
            title="Show posts, reels, videos and stories that are already on your Facebook Pages and Instagram"
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${showLive ? "border-violet-200 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}
          >
            <span className={`relative h-4 w-7 rounded-full transition ${showLive ? "bg-violet-500" : "bg-slate-300"}`}>
              <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${showLive ? "left-3.5" : "left-0.5"}`} />
            </span>
            Show old posts from Meta
          </button>
          <div className="flex rounded-xl bg-slate-100 p-1">
            <button onClick={() => setView("month")} className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${view === "month" ? "bg-white shadow" : "text-slate-500"}`}>
              <CalendarDays className="h-3.5 w-3.5" /> Month
            </button>
            <button onClick={() => setView("list")} className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${view === "list" ? "bg-white shadow" : "text-slate-500"}`}>
              <List className="h-3.5 w-3.5" /> List
            </button>
          </div>
          </div>
        </div>

        {/* Channels + type */}
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Channels</span>
          <button
            onClick={() => setChannels([])}
            className={`rounded-full px-3 py-1 text-xs font-semibold ${!channels.length ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
          >
            All
          </button>
          {accounts.map((a) => {
            const on = channels.includes(a.id);
            return (
              <button
                key={a.id}
                onClick={() => setChannels((c) => (c.includes(a.id) ? c.filter((x) => x !== a.id) : [...c, a.id]))}
                className={`inline-flex items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-3 text-xs font-semibold ring-1 transition ${on ? "bg-emerald-50 text-emerald-800 ring-emerald-300" : "bg-white text-slate-600 ring-slate-200 hover:ring-slate-300"}`}
              >
                <span className="relative">
                  {a.picture ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={a.picture} alt="" className="h-6 w-6 rounded-full object-cover" />
                  ) : (
                    <span className="block h-6 w-6 rounded-full bg-slate-200" />
                  )}
                  <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-white p-px">
                    <PlatformIcon platform={a.platform} className="h-2.5 w-2.5" />
                  </span>
                </span>
                <span className="max-w-[140px] truncate">{a.platform === "instagram" && a.username ? `@${a.username}` : a.name}</span>
              </button>
            );
          })}
          <span className="mx-1 hidden h-5 w-px bg-slate-200 sm:block" />
          <div className="flex flex-wrap gap-1">
            {Object.keys(TYPE_LABEL).map((t) => (
              <button
                key={t}
                onClick={() => setType(t)}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold ${type === t ? "bg-slate-900 text-white" : "text-slate-500 hover:bg-slate-100"}`}
              >
                {TYPE_LABEL[t]}
              </button>
            ))}
          </div>
          {showLive && (
            <button onClick={() => loadLibrary(true)} disabled={libLoading} className={`${btn.ghost} ml-auto`} title="Load the latest from Facebook and Instagram">
              {libLoading ? <Spinner className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />} {libLoading ? "Loading from Meta…" : "Refresh from Meta"}
            </button>
          )}
        </div>
        {showLive && libErrors.length > 0 && (
          <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" /> Couldn&apos;t load some old posts: {libErrors.join(" · ")}
          </p>
        )}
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
          <EmptyState
            icon={FileText}
            title={merged.length ? "Nothing matches these filters" : "No posts yet"}
            text={merged.length ? "Try another channel, type or status." : showLive ? (libLoading ? "Loading your posts from Facebook and Instagram…" : "Posts you create, and posts already on your accounts, appear here.") : "Posts you create appear here."}
            action={<Link href="/social/publish" className={btn.primary}>Create a post</Link>}
          />
        </div>
      ) : (
        <div ref={listTop} className={`${card} mb-20 scroll-mt-20 divide-y divide-slate-100`}>
          {rows.map((p) => (
            <button key={p._id} onClick={() => setOpen(p)} className="flex w-full items-center gap-4 px-5 py-3 text-left hover:bg-slate-50">
              <Thumb p={p} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-slate-800">{p.caption || <span className="italic text-slate-400">{p.postType === "story" ? "Story" : "No caption"}</span>}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  {p.targets.map((t: any) => (
                    <PlatformIcon key={t.accountId} platform={t.platform} className="h-3.5 w-3.5" />
                  ))}
                  {p.source === "meta" && <span className="font-medium text-slate-600">{p.targets[0]?.name}</span>}
                  <span className="rounded bg-slate-100 px-1.5 py-px text-[10px] font-semibold uppercase text-slate-500">{p.carousel ? "Carousel" : TYPE_LABEL[p.postType]?.replace(/s$/, "") || p.postType}</span>
                  <span>{fmtDateTime(postDate(p))}</span>
                  {p.createdByName && <span>· by {p.createdByName}</span>}
                  {p.stats && (
                    <span className="inline-flex items-center gap-2 text-slate-400">
                      <span className="inline-flex items-center gap-0.5"><Heart className="h-3 w-3" /> {fmtNum(p.stats.likes)}</span>
                      <span className="inline-flex items-center gap-0.5"><MessageCircle className="h-3 w-3" /> {fmtNum(p.stats.comments)}</span>
                      {p.stats.shares ? <span className="inline-flex items-center gap-0.5"><Share2 className="h-3 w-3" /> {fmtNum(p.stats.shares)}</span> : null}
                    </span>
                  )}
                </p>
              </div>
              <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${STATUS[p.status].cls}`}>{STATUS[p.status].label}</span>
            </button>
          ))}
          {pages > 1 && (
            <nav aria-label="Pages" className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3 px-5 py-3 text-xs text-slate-500">
              <span>
                Showing <b className="text-slate-700">{firstRow + 1}–{firstRow + rows.length}</b> of <b className="text-slate-700">{visible.length}</b> posts
              </span>
              <div className="flex items-center gap-2">
                <button disabled={page <= 1} onClick={() => goTo(page - 1)} className={`${btn.ghost} border border-slate-200 disabled:cursor-not-allowed disabled:opacity-40`}>
                  <ChevronLeft className="h-4 w-4" /> Previous
                </button>
                <span className="whitespace-nowrap font-semibold text-slate-700">Page {page} of {pages}</span>
                <button disabled={page >= pages} onClick={() => goTo(page + 1)} className={`${btn.ghost} border border-slate-200 disabled:cursor-not-allowed disabled:opacity-40`}>
                  Next <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </nav>
          )}
        </div>
      )}

      {open &&
        (open.source === "meta" ? (
          <LiveDrawer
            p={open}
            onClose={() => setOpen(null)}
            accounts={status?.accounts || []}
            canDelete={status?.can?.publish !== false}
            onDeleted={(msg) => {
              setLibrary((l) => l.filter((it) => !(it.id === open.remoteId && it.accountId === open.targets[0].accountId)));
              setOpen(null);
              show(msg);
              load();
            }}
            onError={(msg) => show(msg, "error")}
          />
        ) : (
          <Drawer p={open} onClose={() => setOpen(null)} act={act} acting={acting} accounts={status?.accounts || []} />
        ))}
    </MetaPage>
  );
}

/** Best picture for a post: its first photo, its video (first frame), or Meta's own thumbnail. */
function thumbOf(p: any): { src: string; video: boolean; fallback: string } {
  const m = p.media?.[0];
  const metaImg = p.image || m?.thumb || "";
  if (!m) return { src: metaImg, video: false, fallback: "" };
  if (m.type === "image") return { src: mediaSrc(m.url), video: false, fallback: metaImg };
  if (m.thumb || p.image) return { src: mediaSrc(m.thumb || p.image), video: false, fallback: "" };
  return { src: mediaSrc(m.url), video: true, fallback: metaImg };
}

function MediaThumb({ p, className, iconClass = "h-4 w-4" }: { p: any; className: string; iconClass?: string }) {
  const t = thumbOf(p);
  const [src, setSrc] = useState(t.src);
  const [video, setVideo] = useState(t.video);
  const [dead, setDead] = useState(!t.src);
  useEffect(() => {
    setSrc(t.src);
    setVideo(t.video);
    setDead(!t.src);
  }, [t.src, t.video]);
  const fail = () => {
    if (t.fallback && src !== t.fallback) {
      setSrc(t.fallback);
      setVideo(false);
    } else setDead(true);
  };
  const Icon = TYPE_ICON[p.postType] || FileText;
  return (
    <span className={`relative block shrink-0 overflow-hidden bg-slate-100 ${className}`}>
      {dead ? (
        <span className="flex h-full w-full items-center justify-center text-slate-400">
          <Icon className={iconClass} />
        </span>
      ) : video ? (
        <video src={`${src}#t=0.5`} className="h-full w-full object-cover" muted playsInline preload="metadata" onError={fail} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" onError={fail} />
      )}
      {(p.postType === "reel" || p.postType === "video") && !dead && (
        <span className="absolute bottom-0.5 right-0.5 rounded bg-black/55 p-px text-white">
          <Clapperboard className="h-2.5 w-2.5" />
        </span>
      )}
      {p.carousel && !dead && (
        <span className="absolute right-0.5 top-0.5 rounded bg-black/55 p-px text-white">
          <Layers className="h-2.5 w-2.5" />
        </span>
      )}
    </span>
  );
}

function PostChip({ p, onClick }: { p: any; onClick: () => void }) {
  const s = STATUS[p.status];
  return (
    <button onClick={onClick} className={`flex w-full items-center gap-1.5 rounded-md p-0.5 pr-1.5 text-left text-[11px] font-medium transition hover:brightness-95 ${s.cls}`}>
      <MediaThumb p={p} className="h-7 w-7 rounded" iconClass="h-3 w-3" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1">
          {p.targets.slice(0, 2).map((t: any, i: number) => (
            <PlatformIcon key={i} platform={t.platform} className="h-2.5 w-2.5 shrink-0" />
          ))}
          <span className="shrink-0 tabular-nums opacity-80">{postDate(p).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</span>
        </span>
        <span className="block truncate">{p.caption || TYPE_LABEL[p.postType]?.replace(/s$/, "") || p.postType}</span>
      </span>
    </button>
  );
}

function Thumb({ p }: { p: any }) {
  return <MediaThumb p={p} className="h-14 w-14 rounded-lg" iconClass="h-5 w-5" />;
}

/** Realistic preview with a Facebook / Instagram switch (for posts going to both). */
function PreviewTabs({ p, accounts }: { p: any; accounts: any[] }) {
  const platforms: ("facebook" | "instagram")[] = Array.from(new Set<"facebook" | "instagram">(p.targets.map((t: any) => t.platform)));
  const [pf, setPf] = useState<"facebook" | "instagram">(platforms[0] || "facebook");
  const target = p.targets.find((t: any) => t.platform === pf) || p.targets[0];
  const acc = accounts.find((a) => a.id === target?.accountId);
  const caption = p.captions?.[pf] || p.caption || "";
  return (
    <div>
      {platforms.length > 1 && (
        <div className="mb-3 flex rounded-xl bg-slate-100 p-1">
          {platforms.map((x) => (
            <button key={x} onClick={() => setPf(x)} className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold ${pf === x ? "bg-white text-slate-900 shadow" : "text-slate-500"}`}>
              <PlatformIcon platform={x} className="h-3.5 w-3.5" /> {x === "facebook" ? "Facebook" : "Instagram"}
            </button>
          ))}
        </div>
      )}
      <PostPreview
        platform={pf}
        kind={(p.postType || "feed") as PreviewKind}
        name={acc?.name || p.accountName || target?.name?.replace(/^@/, "") || "Your account"}
        username={acc?.username || (pf === "instagram" ? p.accountName : undefined)}
        picture={acc?.picture || p.accountPicture}
        caption={caption}
        media={(p.media || []).map((m: any) => ({ url: m.url, type: m.type, thumb: m.thumb || (m.type === "video" ? p.image : undefined) }))}
        link={p.link}
        stats={p.stats}
        when={p.status === "live" || p.publishedAt ? new Date(postDate(p)).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "Just now"}
      />
    </div>
  );
}

/** A post that's already on Facebook / Instagram (not made in AllChat). */
function LiveDrawer({
  p,
  onClose,
  accounts,
  canDelete,
  onDeleted,
  onError,
}: {
  p: any;
  onClose: () => void;
  accounts: any[];
  canDelete: boolean;
  onDeleted: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const t = p.targets[0];
  const where = t.platform === "instagram" ? "Instagram" : "Facebook";
  const acc = accounts.find((a) => a.id === t.accountId);
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const what = p.postType === "reel" ? "reel" : p.postType === "story" ? "story" : p.postType === "video" ? "video" : "post";
  const deletable = canDelete && !String(p.remoteId).startsWith("story_");
  const remove = async () => {
    setDeleting(true);
    try {
      await api(`/api/meta/library?accountId=${encodeURIComponent(t.accountId)}&id=${encodeURIComponent(p.remoteId)}`, { method: "DELETE" });
      onDeleted(`Deleted the ${what} from ${where}.`);
    } catch (e: any) {
      onError(e.message);
      setDeleting(false);
    }
  };
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30 backdrop-blur-[2px]" onClick={onClose}>
      <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${STATUS.live.cls}`}>
              <PlatformIcon platform={t.platform} className="h-3 w-3" /> Live on {where}
            </span>
            <p className="mt-1 text-xs text-slate-500">
              {t.name} · {fmtDateTime(postDate(p))} · posted outside AllChat
            </p>
          </div>
          <button onClick={onClose} className={btn.ghost} aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          <PreviewTabs p={p} accounts={accounts} />
          {p.postType !== "story" && (
            <div className="grid grid-cols-3 gap-2">
              {[
                { icon: Heart, label: t.platform === "instagram" ? "Likes" : "Reactions", v: p.stats?.likes },
                { icon: MessageCircle, label: "Comments", v: p.stats?.comments },
                { icon: Share2, label: "Shares", v: t.platform === "instagram" ? null : p.stats?.shares },
              ].map((s) => (
                <div key={s.label} className="rounded-xl bg-slate-50 p-3 text-center">
                  <s.icon className="mx-auto h-4 w-4 text-slate-400" />
                  <p className="mt-1 text-lg font-bold text-slate-900">{s.v === null ? "—" : fmtNum(s.v)}</p>
                  <p className="text-[11px] text-slate-500">{s.label}</p>
                </div>
              ))}
            </div>
          )}
          {p.postType === "story" && <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-500">Stories disappear after 24 hours, so they only show here while they are live.</p>}
        </div>
        <div className="flex flex-wrap gap-2 border-t border-slate-100 p-4">
          {p.permalink && (
            <a href={p.permalink} target="_blank" rel="noreferrer" className={btn.secondary}>
              <ExternalLink className="h-4 w-4" /> View on {where}
            </a>
          )}
          {p.postType !== "story" && (
            <Link href={`/meta-ads/create?boost=${encodeURIComponent(p.remoteId)}&platform=${t.platform}&page=${encodeURIComponent(acc?.pageId || t.accountId)}`} className={btn.secondary}>
              <Rocket className="h-4 w-4" /> Boost
            </Link>
          )}
          {p.caption && (
            <Link href={`/social/publish?caption=${encodeURIComponent(p.caption.slice(0, 1500))}`} className={btn.secondary} title="Start a new post with this caption">
              <Copy className="h-4 w-4" /> Reuse caption
            </Link>
          )}
          {deletable &&
            (!confirm ? (
              <button onClick={() => setConfirm(true)} className="inline-flex w-full items-center gap-1.5 pt-1 text-xs font-semibold text-rose-600 hover:underline">
                <Trash2 className="h-3.5 w-3.5" /> Delete from {where}
              </button>
            ) : (
              <div className="w-full rounded-xl bg-rose-50 p-3 text-xs text-rose-700">
                <p className="font-semibold">
                  Delete this {what} from {t.name} on {where}?
                </p>
                <p className="mt-0.5 text-[11px] text-rose-600/80">It disappears from {where} for everyone, with its likes and comments. This can&apos;t be undone.</p>
                <div className="mt-2 flex gap-2">
                  <button onClick={() => setConfirm(false)} disabled={deleting} className={btn.ghost}>
                    Cancel
                  </button>
                  <button onClick={remove} disabled={deleting} className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700">
                    {deleting ? <Spinner className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" />} Yes, delete
                  </button>
                </div>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}

function Drawer({ p, onClose, act, acting, accounts }: { p: any; onClose: () => void; act: (p: any, a: string) => void; acting: string | null; accounts: any[] }) {
  const [confirm, setConfirm] = useState(false);
  const editable = p.status === "draft" || p.status === "scheduled" || p.status === "failed";
  const liveFb = p.targets.some((t: any) => t.remoteId && t.platform === "facebook");
  const liveIg = p.targets.some((t: any) => t.remoteId && t.platform === "instagram");
  const hasRemote = liveFb || liveIg;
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
          <PreviewTabs p={p} accounts={accounts} />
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
                    {t.status === "deleted" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500" title={t.deletedAt ? `Deleted ${new Date(t.deletedAt).toLocaleString()}` : undefined}>
                        <Trash2 className="h-3 w-3" /> Deleted
                      </span>
                    ) : t.status === "published" ? (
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
              <p className="font-semibold">{hasRemote ? "Where do you want to delete it from?" : "Delete this post?"}</p>
              {hasRemote && (
                <p className="mb-2 mt-0.5 text-[11px] text-rose-600/80">
                  &ldquo;AllChat only&rdquo; keeps it live on your accounts. Deleting from {liveFb && liveIg ? "Facebook or Instagram" : liveFb ? "Facebook" : "Instagram"} can&apos;t be undone.
                </p>
              )}
              <div className={`grid gap-2 ${hasRemote ? "grid-cols-2" : "mt-2 flex flex-wrap"}`}>
                <button onClick={() => act(p, "delete:allchat")} disabled={!!acting} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-white px-2.5 py-2 font-semibold ring-1 ring-rose-200 hover:bg-rose-100/60">
                  {acting === "delete:allchat" ? <Spinner /> : <Trash2 className="h-3.5 w-3.5" />} {hasRemote ? "From AllChat only" : "Delete"}
                </button>
                {liveFb && (
                  <button onClick={() => act(p, "delete:facebook")} disabled={!!acting} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-white px-2.5 py-2 font-semibold ring-1 ring-rose-200 hover:bg-rose-100/60">
                    {acting === "delete:facebook" ? <Spinner /> : <PlatformIcon platform="facebook" />} From Facebook
                  </button>
                )}
                {liveIg && (
                  <button onClick={() => act(p, "delete:instagram")} disabled={!!acting} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-white px-2.5 py-2 font-semibold ring-1 ring-rose-200 hover:bg-rose-100/60">
                    {acting === "delete:instagram" ? <Spinner /> : <PlatformIcon platform="instagram" />} From Instagram
                  </button>
                )}
                {liveFb && liveIg && (
                  <button onClick={() => act(p, "delete:both")} disabled={!!acting} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-2.5 py-2 font-semibold text-white hover:bg-rose-700">
                    {acting === "delete:both" ? <Spinner /> : <Trash2 className="h-3.5 w-3.5" />} From both
                  </button>
                )}
              </div>
              <button onClick={() => setConfirm(false)} className="mt-2 text-[11px] font-semibold text-rose-500 hover:underline">
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
