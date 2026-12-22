/* eslint-disable react-hooks/set-state-in-effect */
"use client";

/**
 * Realistic Facebook / Instagram post previews inside a phone frame:
 * feed posts (single photo, carousel, video, link, text), reels and stories.
 * Used by the publisher, the content calendar and imported posts.
 */
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ImagePlus, Play, X } from "lucide-react";
import { mediaSrc } from "./mediaSrc";

export type PreviewMedia = { url: string; type: "image" | "video"; thumb?: string };
export type PreviewKind = "feed" | "reel" | "story" | "video";

export interface PostPreviewProps {
  platform: "facebook" | "instagram";
  kind: PreviewKind;
  name: string;
  username?: string;
  picture?: string;
  caption: string;
  media: PreviewMedia[];
  link?: string;
  linkCard?: { site: string; title: string; description: string; image: string } | null;
  /** Real numbers for posts that are already live. */
  stats?: { likes?: number; comments?: number; shares?: number };
  /** e.g. "Just now", or a date for old posts. */
  when?: string;
  /** Show inside a phone frame with status bar and app bars (default true). */
  frame?: boolean;
}

/* ------------------------------ Icons (outline, app-like) ------------------------------ */

const I = {
  heart: (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.9">
      <path d="M12 20.5s-7.5-4.4-9.3-9.2C1.5 8 3.6 4.5 7.2 4.5c2 0 3.5 1.1 4.8 2.9 1.3-1.8 2.8-2.9 4.8-2.9 3.6 0 5.7 3.5 4.5 6.8-1.8 4.8-9.3 9.2-9.3 9.2z" strokeLinejoin="round" />
    </svg>
  ),
  comment: (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.9">
      <path d="M20.7 16.8A9 9 0 1 0 17 20.4L21 21.5z" strokeLinejoin="round" />
    </svg>
  ),
  share: (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.9">
      <path d="M22 3 9.2 10.4M22 3l-7 18-4.3-8.4L2 9.6z" strokeLinejoin="round" />
    </svg>
  ),
  save: (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.9">
      <path d="M19 21l-7-5-7 5V4.5A1.5 1.5 0 0 1 6.5 3h11A1.5 1.5 0 0 1 19 4.5z" strokeLinejoin="round" />
    </svg>
  ),
  more: (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor">
      <circle cx="5" cy="12" r="1.6" />
      <circle cx="12" cy="12" r="1.6" />
      <circle cx="19" cy="12" r="1.6" />
    </svg>
  ),
  globe: (
    <svg viewBox="0 0 16 16" className="h-3 w-3" fill="currentColor">
      <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zm4.9 6.2h-2.1a11 11 0 0 0-.9-4 5.6 5.6 0 0 1 3 4zM8 2.5c.6.8 1.2 2.4 1.4 4.7H6.6C6.8 4.9 7.4 3.3 8 2.5zM6.1 3.2a11 11 0 0 0-.9 4H3.1a5.6 5.6 0 0 1 3-4zM3.1 8.8h2.1c.1 1.5.4 2.9.9 4a5.6 5.6 0 0 1-3-4zM8 13.5c-.6-.8-1.2-2.4-1.4-4.7h2.8c-.2 2.3-.8 3.9-1.4 4.7zm1.9-.7c.5-1.1.8-2.5.9-4h2.1a5.6 5.6 0 0 1-3 4z" />
    </svg>
  ),
  like: (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M7 10v11H3.5A1.5 1.5 0 0 1 2 19.5v-8A1.5 1.5 0 0 1 3.5 10zm0 0 4.2-7.3c.4-.7 1.3-.9 2-.5 1.1.7 1.6 2 1.3 3.3L14 9h5.6a2 2 0 0 1 2 2.4l-1.6 8A2 2 0 0 1 18 21H7" strokeLinejoin="round" />
    </svg>
  ),
  fbComment: (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M12 3c5 0 9 3.6 9 8s-4 8-9 8c-1.1 0-2.2-.2-3.2-.5L4 20l1.2-3.6C3.8 15 3 13.1 3 11c0-4.4 4-8 9-8z" strokeLinejoin="round" />
    </svg>
  ),
  fbShare: (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M14 5l7 7-7 7v-4c-5 0-8.5 1.5-11 5 1-5 4-10 11-11z" strokeLinejoin="round" />
    </svg>
  ),
};

const fmt = (n?: number) => {
  const v = Number(n || 0);
  if (v >= 1e6) return `${(v / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
  if (v >= 1e4) return `${Math.round(v / 1e3)}K`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(1).replace(/\.0$/, "")}K`;
  return v.toLocaleString("en-IN");
};

/** Caption with #hashtags, @mentions and links coloured like the apps do. */
function RichText({ text, color }: { text: string; color: string }) {
  const parts = text.split(/(#[\p{L}\p{N}_]+|@[\w.]+|https?:\/\/\S+)/u);
  return (
    <>
      {parts.map((p, i) =>
        /^(#|@|https?:\/\/)/.test(p) ? (
          <span key={i} className={color}>
            {p}
          </span>
        ) : (
          <span key={i}>{p}</span>
        )
      )}
    </>
  );
}

function Avatar({ src, size, ring }: { src?: string; size: number; ring?: boolean }) {
  const img = src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className="rounded-full object-cover" style={{ width: size, height: size }} />
  ) : (
    <div className="rounded-full bg-gradient-to-br from-slate-200 to-slate-300" style={{ width: size, height: size }} />
  );
  if (!ring) return img;
  return <div className="rounded-full bg-gradient-to-tr from-[#feda75] via-[#d62976] to-[#4f5bd5] p-[2px]"><div className="rounded-full bg-white p-[1.5px]">{img}</div></div>;
}

/** One photo or video, with a placeholder if it can't load. */
function Visual({ m, className, autoPlay = true, controls = false }: { m?: PreviewMedia; className: string; autoPlay?: boolean; controls?: boolean }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [m?.url]);
  if (!m || broken)
    return (
      <div className={`flex items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-400 ${className}`}>
        {m?.type === "video" ? <Play className="h-10 w-10" /> : <ImagePlus className="h-10 w-10" />}
      </div>
    );
  if (m.type === "video")
    return (
      <video
        src={mediaSrc(m.url)}
        poster={m.thumb ? mediaSrc(m.thumb) : undefined}
        className={`bg-black object-cover ${className}`}
        muted
        loop
        playsInline
        autoPlay={autoPlay}
        controls={controls}
        preload="metadata"
        onError={() => (m.thumb ? null : setBroken(true))}
      />
    );
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={mediaSrc(m.url)} alt="" className={`object-cover ${className}`} onError={() => setBroken(true)} />;
}

/** Swipeable carousel (arrows + dots) like Instagram / Facebook. */
function Carousel({ media, aspect, dots }: { media: PreviewMedia[]; aspect: string; dots: "ig" | "fb" }) {
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [media.length]);
  const n = media.length;
  return (
    <div>
      <div className={`group relative w-full overflow-hidden bg-slate-100 ${aspect}`}>
        <div className="flex h-full transition-transform duration-300" style={{ transform: `translateX(-${i * 100}%)` }}>
          {media.map((m, k) => (
            <div key={k} className="h-full w-full shrink-0">
              <Visual m={m} className="h-full w-full" autoPlay={k === i} />
            </div>
          ))}
        </div>
        {n > 1 && (
          <>
            <span className="absolute right-2.5 top-2.5 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">
              {i + 1}/{n}
            </span>
            {i > 0 && (
              <button type="button" onClick={() => setI(i - 1)} className="absolute left-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-slate-700 shadow" aria-label="Previous">
                <ChevronLeft className="h-4 w-4" />
              </button>
            )}
            {i < n - 1 && (
              <button type="button" onClick={() => setI(i + 1)} className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-slate-700 shadow" aria-label="Next">
                <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </>
        )}
      </div>
      {n > 1 && dots === "ig" && (
        <div className="flex justify-center gap-1 pt-2.5">
          {media.slice(0, 10).map((_, k) => (
            <span key={k} className={`h-1.5 w-1.5 rounded-full transition ${k === i ? "bg-[#0095f6]" : "bg-slate-300"}`} />
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ Phone frame ------------------------------ */

function Phone({ children, dark, frame }: { children: React.ReactNode; dark?: boolean; frame: boolean }) {
  if (!frame) return <div className={`overflow-hidden rounded-2xl border border-slate-200 ${dark ? "bg-black" : "bg-white"}`}>{children}</div>;
  return (
    <div className="mx-auto w-[330px] max-w-full shrink-0 rounded-[2.6rem] bg-slate-900 p-[9px] shadow-2xl shadow-slate-900/30 ring-1 ring-slate-700">
      <div className={`relative flex h-[640px] flex-col overflow-hidden rounded-[2.1rem] ${dark ? "bg-black text-white" : "bg-white text-slate-900"}`}>
        <div className={`relative z-20 flex h-8 shrink-0 items-center justify-between px-6 text-[11px] font-semibold ${dark ? "text-white" : "text-slate-900"}`}>
          <span>9:41</span>
          <span className="absolute left-1/2 top-1.5 h-5 w-24 -translate-x-1/2 rounded-full bg-slate-900" />
          <span className="flex items-center gap-1">
            <svg viewBox="0 0 18 12" className="h-2.5 w-4" fill="currentColor"><rect x="0" y="8" width="3" height="4" rx="1" /><rect x="5" y="5" width="3" height="7" rx="1" /><rect x="10" y="2" width="3" height="10" rx="1" /><rect x="15" y="0" width="3" height="12" rx="1" /></svg>
            <svg viewBox="0 0 26 12" className="h-2.5 w-5" fill="none" stroke="currentColor"><rect x="0.5" y="0.5" width="22" height="11" rx="3" /><rect x="2.5" y="2.5" width="16" height="7" rx="1.5" fill="currentColor" /></svg>
          </span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto" style={{ scrollbarWidth: "none" }}>{children}</div>
      </div>
    </div>
  );
}

/* ------------------------------ Instagram ------------------------------ */

function IgFeed(p: PostPreviewProps & { frame: boolean }) {
  const user = p.username || p.name || "your_account";
  const [more, setMore] = useState(false);
  const long = p.caption.length > 125;
  return (
    <>
      {p.frame && (
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2">
          <span className="font-['Grand_Hotel',cursive] text-[22px] font-semibold italic tracking-tight">Instagram</span>
          <span className="flex gap-4">{I.heart}{I.share}</span>
        </div>
      )}
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <Avatar src={p.picture} size={30} ring />
        <span className="flex-1 truncate text-[13px] font-semibold">{user}</span>
        {I.more}
      </div>
      {p.media.length ? (
        <Carousel media={p.media} aspect={p.media.length > 1 ? "aspect-square" : "aspect-[4/5]"} dots="ig" />
      ) : (
        <div className="flex aspect-square items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-400">
          <ImagePlus className="h-10 w-10" />
        </div>
      )}
      <div className="flex items-center gap-4 px-3 pb-1 pt-2.5">
        {I.heart}
        {I.comment}
        {I.share}
        <span className="ml-auto">{I.save}</span>
      </div>
      <div className="space-y-1 px-3 pb-4 text-[13px] leading-[18px]">
        {p.stats?.likes ? <p className="font-semibold">{fmt(p.stats.likes)} likes</p> : <p className="font-semibold">Be the first to like this</p>}
        {p.caption && (
          <p className="whitespace-pre-wrap break-words">
            <span className="font-semibold">{user}</span>{" "}
            <RichText text={long && !more ? p.caption.slice(0, 125).trimEnd() : p.caption} color="text-[#00376b]" />
            {long && !more && (
              <button type="button" onClick={() => setMore(true)} className="text-slate-500">
                … more
              </button>
            )}
          </p>
        )}
        {p.stats?.comments ? <p className="text-slate-500">View all {fmt(p.stats.comments)} comments</p> : null}
        <p className="text-[10px] uppercase tracking-wide text-slate-400">{p.when || "Just now"}</p>
      </div>
    </>
  );
}

function FullScreen(p: PostPreviewProps & { frame: boolean }) {
  const ig = p.platform === "instagram";
  const user = ig ? p.username || p.name || "your_account" : p.name || "Your Page";
  const story = p.kind === "story";
  return (
    <div className={`relative ${p.frame ? "h-full" : "aspect-[9/16]"} w-full bg-black text-white`}>
      <Visual m={p.media[0]} className="absolute inset-0 h-full w-full" />
      <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/60 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-black/75 to-transparent" />

      {story ? (
        <div className="absolute inset-x-0 top-0 p-3">
          <div className="flex gap-1">
            {(p.media.length > 1 ? p.media : [p.media[0]]).map((_, k) => (
              <span key={k} className="h-[2.5px] flex-1 overflow-hidden rounded-full bg-white/40">
                <span className={`block h-full bg-white ${k === 0 ? "w-2/3" : "w-0"}`} />
              </span>
            ))}
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            <Avatar src={p.picture} size={30} />
            <span className="text-[13px] font-semibold">{user}</span>
            <span className="text-[12px] text-white/70">{p.when && p.when !== "Just now" ? p.when : "1m"}</span>
            <span className="ml-auto flex items-center gap-3">
              {I.more}
              <X className="h-6 w-6" />
            </span>
          </div>
        </div>
      ) : (
        <div className="absolute inset-x-0 top-0 flex items-center justify-between px-4 py-3">
          <span className="text-lg font-bold">{ig ? "Reels" : "Reels"}</span>
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="6" width="18" height="14" rx="3" /><circle cx="12" cy="13" r="3.5" /><path d="M8 6l1.5-2.5h5L16 6" /></svg>
        </div>
      )}

      {story ? (
        <div className="absolute inset-x-0 bottom-0 flex items-center gap-3 p-3">
          <span className="flex-1 rounded-full border border-white/70 px-4 py-2.5 text-[13px] text-white/90">{ig ? "Send message" : "Reply…"}</span>
          {I.heart}
          {I.share}
        </div>
      ) : (
        <>
          <div className="absolute bottom-24 right-3 flex flex-col items-center gap-4 text-[11px] font-semibold">
            <span className="flex flex-col items-center gap-0.5">{ig ? I.heart : I.like}{fmt(p.stats?.likes) === "0" ? (ig ? "Like" : "Like") : fmt(p.stats?.likes)}</span>
            <span className="flex flex-col items-center gap-0.5">{I.comment}{p.stats?.comments ? fmt(p.stats.comments) : "0"}</span>
            <span className="flex flex-col items-center gap-0.5">{ig ? I.share : I.fbShare}{p.stats?.shares ? fmt(p.stats.shares) : ig ? "" : "Share"}</span>
            {I.more}
          </div>
          <div className="absolute inset-x-0 bottom-0 space-y-2 p-3 pr-16">
            <div className="flex items-center gap-2">
              <Avatar src={p.picture} size={30} />
              <span className="truncate text-[13px] font-semibold">{user}</span>
              <span className="rounded-lg border border-white/70 px-2.5 py-0.5 text-[12px] font-semibold">Follow</span>
            </div>
            {p.caption && (
              <p className="line-clamp-2 whitespace-pre-wrap break-words text-[13px] leading-snug">
                <RichText text={p.caption} color="font-semibold text-white" />
              </p>
            )}
            <p className="flex items-center gap-1.5 text-[12px] text-white/85">♫ <span className="truncate">{user} · Original audio</span></p>
          </div>
        </>
      )}
    </div>
  );
}

/* ------------------------------ Facebook ------------------------------ */

function FbFeed(p: PostPreviewProps & { frame: boolean }) {
  const [more, setMore] = useState(false);
  const long = p.caption.length > 250;
  const likes = p.stats?.likes || 0;
  return (
    <div className={p.frame ? "bg-[#f0f2f5] pb-3" : ""}>
      {p.frame && (
        <div className="flex items-center justify-between bg-white px-3 py-2">
          <span className="text-[26px] font-extrabold tracking-tight text-[#0866ff]" style={{ fontFamily: "Helvetica, Arial, sans-serif" }}>
            facebook
          </span>
          <span className="flex gap-2">
            {["+", "⌕", "✉"].map((c) => (
              <span key={c} className="flex h-8 w-8 items-center justify-center rounded-full bg-[#e4e6eb] text-sm font-bold text-slate-800">
                {c}
              </span>
            ))}
          </span>
        </div>
      )}
      <div className={`bg-white ${p.frame ? "mt-2" : ""}`}>
        <div className="flex items-center gap-2 px-3 pb-2 pt-3">
          <Avatar src={p.picture} size={40} />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[14px] font-semibold text-[#050505]">{p.name || "Your Page"}</p>
            <p className="flex items-center gap-1 text-[12px] text-[#65676b]">
              {p.when || "Just now"} · {I.globe}
            </p>
          </div>
          <span className="text-[#65676b]">{I.more}</span>
          <X className="h-5 w-5 text-[#65676b]" />
        </div>
        {p.caption && (
          <p className="whitespace-pre-wrap break-words px-3 pb-2.5 text-[14px] leading-[19px] text-[#050505]">
            <RichText text={long && !more ? p.caption.slice(0, 250).trimEnd() : p.caption} color="text-[#0064d1]" />
            {long && !more && (
              <button type="button" onClick={() => setMore(true)} className="font-semibold text-[#65676b]">
                … See more
              </button>
            )}
          </p>
        )}
        {p.media.length > 1 ? (
          <div className={`grid gap-0.5 ${p.media.length === 2 ? "grid-cols-2" : "grid-cols-2"}`}>
            {p.media.slice(0, 4).map((m, i) => (
              <div key={i} className={`relative bg-slate-100 ${p.media.length === 3 && i === 0 ? "col-span-2 aspect-[2/1]" : "aspect-square"}`}>
                <Visual m={m} className="h-full w-full" autoPlay={false} />
                {i === 3 && p.media.length > 4 && <div className="absolute inset-0 flex items-center justify-center bg-black/45 text-2xl font-bold text-white">+{p.media.length - 4}</div>}
              </div>
            ))}
          </div>
        ) : p.media[0] ? (
          <div className="relative">
            <Visual m={p.media[0]} className="max-h-[420px] w-full" />
            {p.media[0].type === "video" && p.kind === "video" && (
              <span className="absolute bottom-2 left-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white">▶ Video</span>
            )}
          </div>
        ) : p.link ? (
          <div className="bg-[#f0f2f5]">
            {p.linkCard?.image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.linkCard.image} alt="" className="aspect-[1.91/1] w-full object-cover" />
            )}
            <div className="px-3 py-2.5">
              <p className="truncate text-[12px] uppercase text-[#65676b]">{p.linkCard?.site || p.link.replace(/^https?:\/\//, "").split("/")[0]}</p>
              <p className="line-clamp-2 text-[15px] font-semibold leading-tight text-[#050505]">{p.linkCard?.title || "Link preview"}</p>
              {p.linkCard?.description && <p className="line-clamp-1 text-[13px] text-[#65676b]">{p.linkCard.description}</p>}
            </div>
          </div>
        ) : null}
        <div className="flex items-center justify-between px-3 py-2 text-[13px] text-[#65676b]">
          <span className="flex items-center gap-1">
            <span className="flex -space-x-1">
              <span className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-[#0866ff] text-[10px] ring-2 ring-white">👍</span>
              <span className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-[#f33e58] text-[10px] ring-2 ring-white">❤</span>
            </span>
            {likes ? fmt(likes) : ""}
          </span>
          <span>
            {p.stats?.comments ? `${fmt(p.stats.comments)} comments` : ""}
            {p.stats?.comments && p.stats?.shares ? " · " : ""}
            {p.stats?.shares ? `${fmt(p.stats.shares)} shares` : ""}
          </span>
        </div>
        <div className="mx-3 flex justify-around border-t border-[#ced0d4] py-1 text-[13px] font-semibold text-[#65676b]">
          <span className="flex items-center gap-1.5 rounded-md px-3 py-1.5">{I.like} Like</span>
          <span className="flex items-center gap-1.5 rounded-md px-3 py-1.5">{I.fbComment} Comment</span>
          <span className="flex items-center gap-1.5 rounded-md px-3 py-1.5">{I.fbShare} Share</span>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ Entry ------------------------------ */

export default function PostPreview(props: PostPreviewProps) {
  const frame = props.frame !== false;
  const full = props.kind === "reel" || props.kind === "story" || (props.platform === "instagram" && props.kind === "video");
  const p = { ...props, frame };
  return (
    <Phone frame={frame} dark={full}>
      {full ? <FullScreen {...p} /> : props.platform === "instagram" ? <IgFeed {...p} /> : <FbFeed {...p} />}
    </Phone>
  );
}
