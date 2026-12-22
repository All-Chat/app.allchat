/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { mediaSrc } from "@/components/meta/mediaSrc";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  PenSquare, ImagePlus, Film, Clapperboard, CircleDashed, LayoutGrid, Send, CalendarClock, Save, X, Check, Link as LinkIcon,
  MessageCircle, Hash, AlertTriangle, Heart, Bookmark, MoreHorizontal, ThumbsUp, Share2, Globe, Upload, Info, Layers, Users, Type, Trash2,
} from "lucide-react";
import {
  MetaPage, useMetaStatus, useToast, api, card, btn, input, AccountAvatar, accountLabel, Spinner, NoAccounts, SocialAccount,
} from "@/components/meta/MetaUI";
import { FacebookIcon, InstagramIcon } from "@/components/meta/BrandIcons";
import MediaCheck, { useMediaInfo } from "@/components/meta/MediaCheck";

type PostType = "feed" | "reel" | "story" | "video";
type Media = { url: string; type: "image" | "video"; name?: string };

const TYPES: { id: PostType; label: string; icon: any; hint: string; fb: boolean; ig: boolean }[] = [
  { id: "feed", label: "Post", icon: LayoutGrid, hint: "Text, a photo, or up to 10 photos (a carousel on Instagram).", fb: true, ig: true },
  { id: "reel", label: "Reel", icon: Clapperboard, hint: "A vertical video (9:16), 3 s – 15 min. Shown in Reels and the feed.", fb: true, ig: true },
  { id: "story", label: "Story", icon: CircleDashed, hint: "One photo or video, visible for 24 hours. Captions aren't shown on stories.", fb: true, ig: true },
  { id: "video", label: "Video", icon: Film, hint: "A regular video post. On Instagram, videos are published as Reels.", fb: true, ig: true },
];

const IG_MAX = 2200;
const FB_MAX = 63206;
const countTags = (t: string) => (t.match(/(^|\s)#[\p{L}\p{N}_]+/gu) || []).length;
const tagsIn = (t: string) => Array.from(new Set((t.match(/#[\p{L}\p{N}_]+/gu) || []).map((x) => x.toLowerCase())));
const SETS_KEY = "allchat:hashtag-sets";
type Network = "both" | "facebook" | "instagram";
type HashSet = { name: string; tags: string };

function toLocalInput(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function Composer() {
  const { status, loading } = useMetaStatus();
  const [toast, show] = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const editId = params.get("edit");
  const duplicateId = params.get("duplicate");
  const presetDate = params.get("date");

  const [network, setNetwork] = useState<Network>("both");
  const [customize, setCustomize] = useState(false);
  const [fbCaption, setFbCaption] = useState("");
  const [igCaption, setIgCaption] = useState("");
  const [altText, setAltText] = useState("");
  const [collabs, setCollabs] = useState("");
  const [shareToFeed, setShareToFeed] = useState(true);
  const [coverUrl, setCoverUrl] = useState("");
  const [coverMode, setCoverMode] = useState<"auto" | "frame" | "image">("auto");
  const [thumbSec, setThumbSec] = useState(0);
  const [coverUploading, setCoverUploading] = useState(false);
  const [linkCard, setLinkCard] = useState<{ url: string; site: string; title: string; description: string; image: string } | null>(null);
  const [linkLoading, setLinkLoading] = useState(false);
  const [bestHours, setBestHours] = useState<{ utcHour: number; followers: number }[]>([]);
  const [sets, setSets] = useState<HashSet[]>([]);
  const [showSets, setShowSets] = useState(false);
  const [newSetName, setNewSetName] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [postType, setPostType] = useState<PostType>("feed");
  const [caption, setCaption] = useState("");
  const [link, setLink] = useState("");
  const [firstComment, setFirstComment] = useState("");
  const [showFirst, setShowFirst] = useState(false);
  const [media, setMedia] = useState<Media[]>([]);
  const [mode, setMode] = useState<"publish" | "schedule" | "draft">("publish");
  const [when, setWhen] = useState(() => toLocalInput(new Date(Date.now() + 60 * 60 * 1000)));
  const [uploading, setUploading] = useState<{ name: string; pct: number } | null>(null);
  const [urlBox, setUrlBox] = useState("");
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<"facebook" | "instagram">("facebook");
  const [drag, setDrag] = useState(false);
  const [loadedEdit, setLoadedEdit] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const accounts = useMemo(() => (status?.accounts || []).filter((a) => a.enabled), [status]);
  const fbAccounts = accounts.filter((a) => a.platform === "facebook");
  const igAccounts = accounts.filter((a) => a.platform === "instagram");
  const chosen = accounts.filter((a) => selected.includes(a.id));
  const hasIG = chosen.some((a) => a.platform === "instagram");
  const hasFB = chosen.some((a) => a.platform === "facebook");
  const both = hasFB && hasIG;
  const split = customize && both;
  const fbText = split ? fbCaption : caption;
  const igText = split ? igCaption : caption;

  // Saved hashtag sets live in this browser
  useEffect(() => {
    try {
      const s = localStorage.getItem(SETS_KEY);
      if (s) setSets(JSON.parse(s));
    } catch {
      /* ignore */
    }
  }, []);
  const saveSets = (list: HashSet[]) => {
    setSets(list);
    localStorage.setItem(SETS_KEY, JSON.stringify(list));
  };

  const pickNetwork = (n: Network) => {
    setNetwork(n);
    if (n !== "both") setSelected((cur) => cur.filter((id) => accounts.find((a) => a.id === id)?.platform === n));
  };
  const toggleGroup = (list: SocialAccount[]) => {
    const ids = list.map((a) => a.id);
    const allOn = ids.every((id) => selected.includes(id));
    setSelected((cur) => (allOn ? cur.filter((id) => !ids.includes(id)) : Array.from(new Set([...cur, ...ids]))));
  };
  const turnOnCustomize = (on: boolean) => {
    setCustomize(on);
    if (on) {
      setFbCaption((c) => c || caption);
      setIgCaption((c) => c || caption);
    } else setCaption((c) => c || fbCaption || igCaption);
  };
  const insertTags = (tags: string) => {
    const add = (c: string) => (c ? `${c.replace(/\s+$/, "")}\n\n${tags}` : tags);
    if (split) setIgCaption(add);
    else setCaption(add);
    setShowSets(false);
  };

  useEffect(() => {
    if (presetDate) {
      const d = new Date(`${presetDate}T10:00`);
      if (!isNaN(d.getTime()) && d.getTime() > Date.now()) {
        setMode("schedule");
        setWhen(toLocalInput(d));
      }
    }
  }, [presetDate]);

  useEffect(() => {
    if (hasIG && !hasFB) setPreview("instagram");
    else if (hasFB && !hasIG) setPreview("facebook");
  }, [hasIG, hasFB]);

  // Edit an existing draft / scheduled post, or start from a copy of any post
  useEffect(() => {
    const sourceId = editId || duplicateId;
    if (!sourceId || loadedEdit || !status?.connected) return;
    setLoadedEdit(true);
    api(`/api/meta/posts/${sourceId}`)
      .then(({ post }) => {
        setSelected(post.targets.map((t: any) => t.accountId));
        setPostType(post.postType);
        setCaption(post.caption || "");
        if (post.captions?.facebook || post.captions?.instagram) {
          setCustomize(true);
          setFbCaption(post.captions.facebook || post.caption || "");
          setIgCaption(post.captions.instagram || post.caption || "");
        }
        setAltText(post.igOptions?.altText || "");
        setCollabs((post.igOptions?.collaborators || []).join(", "));
        setShareToFeed(post.igOptions?.shareToFeed !== false);
        if (post.igOptions?.coverUrl) {
          setCoverMode("image");
          setCoverUrl(post.igOptions.coverUrl);
        } else if (post.igOptions?.thumbOffset) {
          setCoverMode("frame");
          setThumbSec(Math.round(post.igOptions.thumbOffset / 1000));
        }
        setLink(post.link || "");
        setFirstComment(post.firstComment || "");
        setShowFirst(!!post.firstComment);
        setMedia(post.media || []);
        if (duplicateId) {
          setMode("publish");
          show("Copied — change anything you like, then publish or schedule.");
        } else if (post.scheduledAt && post.status === "scheduled") {
          setMode("schedule");
          setWhen(toLocalInput(new Date(post.scheduledAt)));
        } else setMode("draft");
      })
      .catch((e) => show(e.message, "error"));
  }, [editId, duplicateId, loadedEdit, status, show]);

  // ---- Media ----
  const upload = (file: File) =>
    new Promise<Media>((resolve, reject) => {
      const fd = new FormData();
      fd.append("file", file);
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/meta/media");
      xhr.upload.onprogress = (e) => e.lengthComputable && setUploading({ name: file.name, pct: Math.round((e.loaded / e.total) * 100) });
      xhr.onload = () => {
        const d = JSON.parse(xhr.responseText || "{}");
        if (xhr.status >= 200 && xhr.status < 300) resolve({ url: d.url, type: d.kind, name: file.name });
        else reject(new Error(d.error || "Upload failed"));
      };
      xhr.onerror = () => reject(new Error("Upload failed — check your connection."));
      xhr.send(fd);
    });

  const addFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    for (const f of list) {
      if (media.length >= 10) {
        show("You can add up to 10 files.", "error");
        break;
      }
      setUploading({ name: f.name, pct: 0 });
      try {
        const m = await upload(f);
        setMedia((cur) => [...cur, m].slice(0, 10));
      } catch (e: any) {
        show(`${f.name}: ${e.message}`, "error");
      }
    }
    setUploading(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  const addUrl = () => {
    const u = urlBox.trim();
    if (!/^https:\/\//.test(u)) return show("Paste a public https:// link to a photo or video.", "error");
    const type = /\.(mp4|mov)(\?|$)/i.test(u) ? "video" : "image";
    setMedia((cur) => [...cur, { url: u, type: type as Media["type"], name: u.split("/").pop() }].slice(0, 10));
    setUrlBox("");
  };

  const move = (i: number, d: -1 | 1) =>
    setMedia((cur) => {
      const n = [...cur];
      const j = i + d;
      if (j < 0 || j >= n.length) return cur;
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });

  // Facebook link card, a moment after the link is typed
  useEffect(() => {
    if (!/^https?:\/\/[^\s]+\.[^\s]+/.test(link)) {
      setLinkCard(null);
      return;
    }
    setLinkLoading(true);
    const t = setTimeout(() => {
      api(`/api/meta/link-preview?url=${encodeURIComponent(link.trim())}`)
        .then(setLinkCard)
        .catch(() => setLinkCard(null))
        .finally(() => setLinkLoading(false));
    }, 700);
    return () => clearTimeout(t);
  }, [link]);

  // Best times from the first chosen Instagram account
  const firstIg = chosen.find((a) => a.platform === "instagram")?.id;
  useEffect(() => {
    if (!firstIg) return setBestHours([]);
    api(`/api/meta/best-times?accountId=${firstIg}`)
      .then((r) => setBestHours(r.hours || []))
      .catch(() => setBestHours([]));
  }, [firstIg]);
  const bestLocal = useMemo(() => {
    const off = -new Date().getTimezoneOffset() / 60;
    return [...bestHours]
      .sort((a, b) => b.followers - a.followers)
      .slice(0, 3)
      .map((h) => Math.round((h.utcHour + off + 24) % 24))
      .sort((a, b) => a - b);
  }, [bestHours]);

  // ---- Checks shown live ----
  const issues: string[] = [];
  const warnings: string[] = [];
  if (!chosen.length) issues.push("Choose where to post.");
  if (hasIG && !media.length) issues.push("Instagram needs a photo or video.");
  if (hasIG && igText.length > IG_MAX) issues.push(`Instagram caption is ${igText.length - IG_MAX} characters too long.`);
  if (hasIG && countTags(igText) > 30) issues.push("Instagram allows at most 30 hashtags.");
  if (hasFB && fbText.length > FB_MAX) issues.push("Facebook post text is too long.");
  if (split && postType !== "story" && !fbCaption.trim() && !media.length && !link) issues.push("Write the Facebook caption.");
  const collabList = collabs.split(/[\s,]+/).map((c) => c.replace(/^@/, "").trim()).filter(Boolean);
  if (hasIG && collabList.length > 3) issues.push("Instagram allows up to 3 collaborators.");
  if (hasIG && collabList.length && media.length > 1 && postType === "feed") warnings.push("Collaborators are added to the whole carousel.");
  if ((postType === "reel" || postType === "video") && !media.some((m) => m.type === "video")) issues.push("Add a video.");
  if (postType === "story" && media.length !== 1) issues.push("A story takes exactly one photo or video.");
  if (postType === "feed" && !media.length && !fbText.trim() && !igText.trim() && !link) issues.push("Write something or add media.");
  if (postType === "feed" && media.some((m) => m.type === "video") && media.length > 1) warnings.push("Mixing videos into a multi-photo post works on Instagram only; Facebook will post the first video.");
  if (postType === "story" && (fbText || igText)) warnings.push("Story captions aren't shown by Meta — put text on the image instead.");
  if (link && hasIG) warnings.push("Links in Instagram captions aren't clickable. The link is only used on Facebook.");
  if (mode === "schedule" && new Date(when).getTime() < now + 60000) issues.push("Pick a time at least a minute from now.");
  const blocked = mode !== "draft" && issues.length > 0;

  const submit = async () => {
    setSaving(true);
    try {
      const payload = {
        accountIds: selected,
        postType,
        caption: split ? fbCaption || igCaption : caption,
        captions: split ? { facebook: fbCaption, instagram: igCaption } : { facebook: "", instagram: "" },
        igOptions: {
          altText: altText.trim(),
          collaborators: collabList.slice(0, 3),
          shareToFeed,
          coverUrl: coverMode === "image" ? coverUrl : "",
          thumbOffset: coverMode === "frame" ? thumbSec * 1000 : 0,
        },
        link: postType === "feed" ? link : "",
        firstComment: showFirst ? firstComment : "",
        media,
        action: mode,
        scheduledAt: mode === "schedule" ? new Date(when).toISOString() : undefined,
      };
      if (editId) {
        await api(`/api/meta/posts/${editId}`, { method: "PATCH", json: { ...payload, action: mode === "draft" ? undefined : mode } });
        if (mode === "draft") await api(`/api/meta/posts/${editId}`, { method: "PATCH", json: { action: "unschedule" } }).catch(() => {});
      } else await api("/api/meta/posts", { method: "POST", json: payload });
      show(mode === "publish" ? "Publishing now… you'll see it in the Content Calendar." : mode === "schedule" ? "Scheduled!" : "Draft saved.");
      setTimeout(() => router.push("/social/calendar"), 900);
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const typeInfo = TYPES.find((t) => t.id === postType)!;
  const previewAcc = chosen.find((a) => a.platform === preview) || accounts.find((a) => a.platform === preview);

  return (
    <MetaPage
      icon={PenSquare}
      title={editId ? "Edit Post" : "Create Post"}
      description="Write once, publish to your Facebook Pages and Instagram accounts — now or later."
      status={status}
      loading={loading}
      wide
      permission="publish"
      actions={
        <Link href="/social/calendar" className={btn.secondary}>
          <CalendarClock className="h-4 w-4" /> Content Calendar
        </Link>
      }
    >
      {toast}
      {accounts.length === 0 ? (
        <NoAccounts />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className="space-y-5">
            {/* Where */}
            <section className={`${card} p-5`}>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-semibold text-slate-900">Post to</h3>
                <div className="flex rounded-xl bg-slate-100 p-1">
                  {(
                    [
                      ["both", "Facebook + Instagram", null],
                      ["facebook", "Facebook only", FacebookIcon],
                      ["instagram", "Instagram only", InstagramIcon],
                    ] as [Network, string, any][]
                  ).map(([v, l, I]) => (
                    <button
                      key={v}
                      onClick={() => pickNetwork(v)}
                      className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${network === v ? "bg-white text-slate-900 shadow" : "text-slate-500 hover:text-slate-700"}`}
                    >
                      {I ? (
                        <I className={`h-3.5 w-3.5 ${v === "facebook" ? "text-[#1877F2]" : "text-pink-600"}`} />
                      ) : (
                        <span className="flex -space-x-1">
                          <FacebookIcon className="h-3.5 w-3.5 text-[#1877F2]" />
                          <InstagramIcon className="h-3.5 w-3.5 text-pink-600" />
                        </span>
                      )}
                      {l}
                    </button>
                  ))}
                </div>
              </div>

              <div className={`grid gap-4 ${network === "both" ? "lg:grid-cols-2" : ""}`}>
                {(
                  [
                    ["facebook", "Facebook Pages", fbAccounts, FacebookIcon],
                    ["instagram", "Instagram accounts", igAccounts, InstagramIcon],
                  ] as [Network, string, SocialAccount[], any][]
                )
                  .filter(([p]) => network === "both" || network === p)
                  .map(([p, title, list, I]) => {
                    const on = list.filter((a) => selected.includes(a.id)).length;
                    return (
                      <div key={p} className="rounded-2xl border border-slate-100 bg-slate-50/60 p-3">
                        <div className="mb-2 flex items-center justify-between">
                          <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-700">
                            <I className={`h-4 w-4 ${p === "facebook" ? "text-[#1877F2]" : "text-pink-600"}`} /> {title}
                            <span className="text-xs font-normal text-slate-400">
                              {on}/{list.length}
                            </span>
                          </p>
                          {list.length > 1 && (
                            <button className={btn.ghost} onClick={() => toggleGroup(list)}>
                              {on === list.length ? "Clear" : "Select all"}
                            </button>
                          )}
                        </div>
                        {list.length === 0 ? (
                          <p className="px-1 py-2 text-xs text-slate-500">
                            {p === "instagram" ? "No Instagram account linked to your Pages yet." : "No Facebook Pages connected."}{" "}
                            <Link href="/social/accounts" className="font-semibold text-emerald-700 hover:underline">
                              Connected Accounts
                            </Link>
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            {list.map((a) => {
                              const isOn = selected.includes(a.id);
                              return (
                                <button
                                  key={`${a.platform}-${a.id}`}
                                  onClick={() => setSelected((cur) => (isOn ? cur.filter((x) => x !== a.id) : [...cur, a.id]))}
                                  className={`relative flex items-center gap-2.5 rounded-xl border py-2 pl-2 pr-3.5 transition ${
                                    isOn ? "border-emerald-400 bg-white ring-4 ring-emerald-500/10" : "border-slate-200 bg-white hover:border-slate-300"
                                  }`}
                                >
                                  <AccountAvatar account={a} size={30} />
                                  <span className="max-w-[160px] truncate text-sm font-semibold text-slate-800">{accountLabel(a)}</span>
                                  {isOn && (
                                    <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white shadow">
                                      <Check className="h-3 w-3" />
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>

              {chosen.length > 0 && (
                <p className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                  <Layers className="h-3.5 w-3.5 text-emerald-600" /> This creates
                  {hasFB && (
                    <b className="text-slate-800">
                      {chosen.filter((a) => a.platform === "facebook").length} Facebook {TYPES.find((t) => t.id === postType)!.label.toLowerCase()}
                      {chosen.filter((a) => a.platform === "facebook").length > 1 ? "s" : ""}
                    </b>
                  )}
                  {both && "and"}
                  {hasIG && (
                    <b className="text-slate-800">
                      {chosen.filter((a) => a.platform === "instagram").length} Instagram {postType === "video" ? "reel" : TYPES.find((t) => t.id === postType)!.label.toLowerCase()}
                      {chosen.filter((a) => a.platform === "instagram").length > 1 ? "s" : ""}
                    </b>
                  )}
                  at the same time.
                </p>
              )}
            </section>

            {/* What */}
            <section className={`${card} p-5`}>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {TYPES.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setPostType(t.id)}
                    className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                      postType === t.id ? "border-emerald-400 bg-emerald-600 text-white shadow-md shadow-emerald-600/20" : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <t.icon className="h-4 w-4" /> {t.label}
                  </button>
                ))}
              </div>
              <p className="mt-3 flex items-start gap-1.5 text-xs text-slate-500">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {typeInfo.hint}
              </p>

              {/* Caption */}
              <div className="mt-5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <label className="text-sm font-semibold text-slate-700">{postType === "story" ? "Note (not shown on stories)" : "Caption"}</label>
                  <div className="flex flex-wrap items-center gap-2">
                    {both && postType !== "story" && (
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200">
                        <input type="checkbox" checked={customize} onChange={(e) => turnOnCustomize(e.target.checked)} className="h-3.5 w-3.5 accent-emerald-600" />
                        Different caption for Facebook &amp; Instagram
                      </label>
                    )}
                    <div className="relative">
                      <button onClick={() => setShowSets((v) => !v)} className={`${btn.ghost} ring-1 ring-slate-200`}>
                        <Hash className="h-3.5 w-3.5" /> Hashtag sets
                      </button>
                      {showSets && (
                        <div className="absolute right-0 z-20 mt-1 w-80 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
                          {sets.length === 0 ? (
                            <p className="text-xs text-slate-500">No saved sets yet. Write hashtags in your caption, then save them here to reuse later.</p>
                          ) : (
                            <div className="max-h-52 space-y-1 overflow-y-auto">
                              {sets.map((h, i) => (
                                <div key={h.name + i} className="group flex items-start gap-2 rounded-lg p-1.5 hover:bg-slate-50">
                                  <button onClick={() => insertTags(h.tags)} className="min-w-0 flex-1 text-left">
                                    <p className="text-xs font-semibold text-slate-800">{h.name}</p>
                                    <p className="truncate text-[11px] text-sky-600">{h.tags}</p>
                                  </button>
                                  <button onClick={() => saveSets(sets.filter((_, j) => j !== i))} className="hidden text-slate-400 hover:text-rose-500 group-hover:block" title="Delete set">
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                          {tagsIn(split ? igCaption : caption).length > 0 && (
                            <div className="mt-2 flex gap-1.5 border-t border-slate-100 pt-2">
                              <input value={newSetName} onChange={(e) => setNewSetName(e.target.value)} placeholder="Name, e.g. Diwali sale" className={`${input} py-1.5 text-xs`} />
                              <button
                                onClick={() => {
                                  const tags = tagsIn(split ? igCaption : caption).join(" ");
                                  saveSets([...sets, { name: newSetName.trim() || `Set ${sets.length + 1}`, tags }]);
                                  setNewSetName("");
                                  show(`Saved ${tags.split(" ").length} hashtags.`);
                                }}
                                className={`${btn.ghost} bg-emerald-50 text-emerald-700`}
                              >
                                Save {tagsIn(split ? igCaption : caption).length} tags
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {split ? (
                  <div className="grid gap-3 lg:grid-cols-2">
                    <CaptionBox platform="facebook" value={fbCaption} onChange={setFbCaption} />
                    <CaptionBox platform="instagram" value={igCaption} onChange={setIgCaption} />
                  </div>
                ) : (
                  <CaptionBox platform={hasIG && !hasFB ? "instagram" : hasFB && !hasIG ? "facebook" : "both"} value={caption} onChange={setCaption} />
                )}
              </div>

              {postType === "feed" && hasFB && (
                <div className="mt-4">
                  <label className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-slate-700">
                    <LinkIcon className="h-3.5 w-3.5" /> Link <span className="font-normal text-slate-400">(Facebook only, optional)</span>
                  </label>
                  <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://yourwebsite.com/offer" className={input} />
                  {linkLoading && <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-400"><Spinner className="h-3 w-3" /> Reading the link…</p>}
                  {!linkLoading && linkCard && !media.length && (
                    <p className="mt-1.5 text-[11px] text-slate-500">Facebook will show this link as a card{linkCard.title ? `: “${linkCard.title}”` : ""}. Add a photo instead if you want a bigger post.</p>
                  )}
                </div>
              )}

              {postType !== "story" && (
                <div className="mt-4">
                  {!showFirst ? (
                    <button onClick={() => setShowFirst(true)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:underline">
                      <MessageCircle className="h-4 w-4" /> Add a first comment
                    </button>
                  ) : (
                    <>
                      <label className="mb-1.5 flex items-center justify-between text-sm font-semibold text-slate-700">
                        <span className="flex items-center gap-1.5">
                          <MessageCircle className="h-3.5 w-3.5" /> First comment
                        </span>
                        <button onClick={() => (setShowFirst(false), setFirstComment(""))} className="text-xs font-normal text-slate-400 hover:text-slate-600">
                          Remove
                        </button>
                      </label>
                      <textarea
                        value={firstComment}
                        onChange={(e) => setFirstComment(e.target.value)}
                        rows={2}
                        placeholder="Posted as a comment right after publishing — great for hashtags or links."
                        className={input}
                      />
                    </>
                  )}
                </div>
              )}
            </section>

            {/* Instagram options */}
            {hasIG && postType !== "story" && (
              <section className={`${card} p-5`}>
                <h3 className="mb-3 flex items-center gap-2 font-semibold text-slate-900">
                  <InstagramIcon className="h-4 w-4 text-pink-600" /> Instagram options
                </h3>
                <div className="grid gap-4 md:grid-cols-2">
                  {media.some((m) => m.type === "image") && postType === "feed" && (
                    <div>
                      <label className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-slate-700">
                        <Type className="h-3.5 w-3.5" /> Alt text <span className="font-normal text-slate-400">(for people using screen readers)</span>
                      </label>
                      <input value={altText} onChange={(e) => setAltText(e.target.value)} maxLength={1000} placeholder="e.g. Red kurta on a hanger with gold embroidery" className={input} />
                    </div>
                  )}
                  {(postType === "feed" || postType === "reel" || postType === "video") && (
                    <div>
                      <label className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-slate-700">
                        <Users className="h-3.5 w-3.5" /> Collaborators <span className="font-normal text-slate-400">(up to 3, optional)</span>
                      </label>
                      <input value={collabs} onChange={(e) => setCollabs(e.target.value)} placeholder="@partnerbrand, @creator" className={input} />
                      <p className="mt-1 text-[11px] text-slate-500">They get an invite; once accepted the post shows on their profile too.</p>
                    </div>
                  )}
                  {(postType === "reel" || postType === "video") && media.some((m) => m.type === "video") && (
                    <ReelCover
                      videoUrl={media.find((m) => m.type === "video")!.url}
                      mode={coverMode}
                      setMode={setCoverMode}
                      sec={thumbSec}
                      setSec={setThumbSec}
                      coverUrl={coverUrl}
                      uploading={coverUploading}
                      onUpload={async (f) => {
                        setCoverUploading(true);
                        try {
                          const fd = new FormData();
                          fd.append("file", f);
                          const r = await api("/api/meta/media", { method: "POST", body: fd });
                          if (r.kind !== "image") throw new Error("Choose a JPG or PNG image for the cover.");
                          setCoverUrl(r.url);
                        } catch (e: any) {
                          show(e.message, "error");
                        } finally {
                          setCoverUploading(false);
                        }
                      }}
                    />
                  )}
                  {(postType === "reel" || postType === "video") && (
                    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3 text-sm md:col-span-2">
                      <span>
                        <span className="font-semibold text-slate-800">Also show the reel on the main feed</span>
                        <span className="block text-xs text-slate-500">Off = it only appears in the Reels tab.</span>
                      </span>
                      <input type="checkbox" checked={shareToFeed} onChange={(e) => setShareToFeed(e.target.checked)} className="h-4 w-4 accent-emerald-600" />
                    </label>
                  )}
                </div>
              </section>
            )}

            {/* Media */}
            <section className={`${card} p-5`}>
              <h3 className="mb-3 font-semibold text-slate-900">
                Photos & videos <span className="text-sm font-normal text-slate-400">({media.length}/10)</span>
              </h3>
              <div
                onDragOver={(e) => (e.preventDefault(), setDrag(true))}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDrag(false);
                  if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
                }}
                onClick={() => !uploading && fileRef.current?.click()}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${
                  drag ? "border-emerald-400 bg-emerald-50" : "border-slate-200 hover:border-emerald-300 hover:bg-slate-50"
                }`}
              >
                {uploading ? (
                  <>
                    <Spinner className="h-6 w-6 text-emerald-600" />
                    <p className="mt-2 text-sm font-semibold text-slate-700">Uploading {uploading.name}…</p>
                    <div className="mt-2 h-1.5 w-56 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full bg-emerald-500 transition-all" style={{ width: `${uploading.pct}%` }} />
                    </div>
                  </>
                ) : (
                  <>
                    <ImagePlus className="h-7 w-7 text-slate-400" />
                    <p className="mt-2 text-sm font-semibold text-slate-700">Drop files here or click to upload</p>
                    <p className="mt-0.5 text-xs text-slate-500">JPG / PNG / WEBP up to 8 MB · MP4 / MOV up to 300 MB</p>
                  </>
                )}
                <input
                  ref={fileRef}
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime"
                  className="hidden"
                  onChange={(e) => e.target.files && addFiles(e.target.files)}
                />
              </div>
              <div className="mt-3 flex gap-2">
                <input value={urlBox} onChange={(e) => setUrlBox(e.target.value)} placeholder="…or paste a public https:// link to a photo or video" className={input} />
                <button onClick={addUrl} className={btn.secondary}>
                  <Upload className="h-4 w-4" /> Add
                </button>
              </div>
              {media.length > 0 && (
                <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-5">
                  {media.map((m, i) => (
                    <div key={m.url + i} className="group relative aspect-square overflow-hidden rounded-xl bg-slate-100 ring-1 ring-slate-200">
                      {m.type === "image" ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={mediaSrc(m.url)} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <video src={mediaSrc(m.url)} className="h-full w-full object-cover" muted />
                      )}
                      <span className="absolute left-1.5 top-1.5 rounded-md bg-black/60 px-1.5 text-[10px] font-bold text-white">{i + 1}</span>
                      <span className="absolute bottom-7 left-1.5">
                        <MediaCheck url={m.url} kind={m.type} use={postType === "story" ? "story" : postType === "reel" || (postType === "video" && hasIG) ? "reel" : hasIG ? "feed" : "ad"} compact />
                      </span>
                      {m.type === "video" && <Film className="absolute bottom-1.5 left-1.5 h-4 w-4 text-white drop-shadow" />}
                      <div className="absolute inset-x-0 bottom-0 flex justify-end gap-1 bg-gradient-to-t from-black/60 to-transparent p-1.5 opacity-0 transition group-hover:opacity-100">
                        <button onClick={() => move(i, -1)} className="rounded bg-white/90 px-1.5 text-xs font-bold" title="Move left">
                          ‹
                        </button>
                        <button onClick={() => move(i, 1)} className="rounded bg-white/90 px-1.5 text-xs font-bold" title="Move right">
                          ›
                        </button>
                      </div>
                      <button
                        onClick={() => setMedia((cur) => cur.filter((_, j) => j !== i))}
                        className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-white/90 text-slate-700 shadow hover:bg-white"
                        title="Remove"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* When */}
            <section className={`${card} p-5`}>
              <h3 className="mb-3 font-semibold text-slate-900">When</h3>
              <div className="grid gap-2 sm:grid-cols-3">
                {[
                  { id: "publish", label: "Publish now", icon: Send },
                  { id: "schedule", label: "Schedule", icon: CalendarClock },
                  { id: "draft", label: "Save as draft", icon: Save },
                ].map((o) => (
                  <button
                    key={o.id}
                    onClick={() => setMode(o.id as any)}
                    className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition ${
                      mode === o.id ? "border-emerald-400 bg-emerald-50 text-emerald-800 ring-4 ring-emerald-500/10" : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <o.icon className="h-4 w-4" /> {o.label}
                  </button>
                ))}
              </div>
              {mode === "schedule" && (
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <input type="datetime-local" value={when} min={toLocalInput(new Date())} onChange={(e) => setWhen(e.target.value)} className={`${input} max-w-xs`} />
                  <span className="text-xs text-slate-500">Your time zone: {Intl.DateTimeFormat().resolvedOptions().timeZone}</span>
                  {bestLocal.length > 0 && (
                    <div className="flex w-full flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-emerald-700">⭐ Best times (your Instagram followers are online):</span>
                      {bestLocal.map((h) => (
                        <button
                          key={h}
                          type="button"
                          className="rounded-lg bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100"
                          onClick={() => {
                            const x = new Date();
                            x.setMinutes(0, 0, 0);
                            x.setHours(h);
                            if (x.getTime() < Date.now() + 10 * 60000) x.setDate(x.getDate() + 1);
                            setWhen(toLocalInput(x));
                          }}
                        >
                          {new Date(2000, 0, 1, h).toLocaleTimeString("en-IN", { hour: "numeric" })}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="flex gap-1.5">
                    {[
                      ["Tomorrow 10am", 1, 10],
                      ["Tomorrow 7pm", 1, 19],
                      ["In 3 days", 3, 11],
                    ].map(([l, d, h]) => (
                      <button
                        key={l as string}
                        className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
                        onClick={() => {
                          const x = new Date();
                          x.setDate(x.getDate() + (d as number));
                          x.setHours(h as number, 0, 0, 0);
                          setWhen(toLocalInput(x));
                        }}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(issues.length > 0 || warnings.length > 0) && (
                <ul className="mt-4 space-y-1.5">
                  {issues.map((i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-rose-600">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {i}
                    </li>
                  ))}
                  {warnings.map((i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-amber-700">
                      <Info className="mt-0.5 h-4 w-4 shrink-0" /> {i}
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
                <button onClick={submit} disabled={saving || !!uploading || blocked} className={btn.primary}>
                  {saving ? <Spinner /> : mode === "publish" ? <Send className="h-4 w-4" /> : mode === "schedule" ? <CalendarClock className="h-4 w-4" /> : <Save className="h-4 w-4" />}
                  {mode === "publish"
                    ? `Publish to ${chosen.length || ""} account${chosen.length === 1 ? "" : "s"}`
                    : mode === "schedule"
                      ? `Schedule for ${new Date(when).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`
                      : "Save draft"}
                </button>
              </div>
            </section>
          </div>

          {/* Preview */}
          <aside className="xl:sticky xl:top-6 xl:self-start">
            <div className={`${card} p-4`}>
              <div className="mb-3 flex rounded-xl bg-slate-100 p-1">
                {(["facebook", "instagram"] as const).map((p) => (
                  <button
                    key={p}
                    onClick={() => setPreview(p)}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                      preview === p ? "bg-white text-slate-900 shadow" : "text-slate-500"
                    }`}
                  >
                    {p === "facebook" ? <FacebookIcon className="h-3.5 w-3.5 text-[#1877F2]" /> : <InstagramIcon className="h-3.5 w-3.5 text-pink-600" />}
                    {p === "facebook" ? "Facebook" : "Instagram"}
                  </button>
                ))}
              </div>
              <Preview platform={preview} account={previewAcc} type={postType} caption={preview === "instagram" ? igText : fbText} media={media} link={link} linkCard={linkCard} />
              <p className="mt-3 text-center text-[11px] text-slate-400">Preview is approximate — Meta decides the final look.</p>
            </div>
          </aside>
        </div>
      )}
    </MetaPage>
  );
}

/** Reel cover: let Instagram choose, pick a moment of the video, or upload an image. */
function ReelCover({
  videoUrl,
  mode,
  setMode,
  sec,
  setSec,
  coverUrl,
  uploading,
  onUpload,
}: {
  videoUrl: string;
  mode: "auto" | "frame" | "image";
  setMode: (m: "auto" | "frame" | "image") => void;
  sec: number;
  setSec: (n: number) => void;
  coverUrl: string;
  uploading: boolean;
  onUpload: (f: File) => void;
}) {
  const info = useMediaInfo(videoUrl, "video");
  const max = Math.max(0, Math.floor(info?.duration || 0));
  return (
    <div className="rounded-xl bg-slate-50 p-4 md:col-span-2">
      <p className="mb-2 text-sm font-semibold text-slate-800">Reel cover (Instagram)</p>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {(
          [
            ["auto", "Let Instagram choose"],
            ["frame", "Pick a moment"],
            ["image", "Upload an image"],
          ] as const
        ).map(([v, l]) => (
          <button key={v} type="button" onClick={() => setMode(v)} className={`rounded-full px-3 py-1 text-xs font-semibold ${mode === v ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>
            {l}
          </button>
        ))}
      </div>
      {mode === "frame" && (
        <div className="flex flex-wrap items-center gap-4">
          <video key={`${videoUrl}#${sec}`} src={`${mediaSrc(videoUrl)}#t=${sec}`} muted preload="metadata" className="h-28 w-auto rounded-lg bg-black" />
          <div className="min-w-[200px] flex-1">
            <input type="range" min={0} max={max} value={Math.min(sec, max)} onChange={(e) => setSec(Number(e.target.value))} className="w-full accent-emerald-600" />
            <p className="text-xs text-slate-500">
              Cover from {sec}s{max ? ` of ${max}s` : ""}
            </p>
          </div>
        </div>
      )}
      {mode === "image" && (
        <div className="flex items-center gap-3">
          {coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={mediaSrc(coverUrl)} alt="" className="h-28 w-[63px] rounded-lg object-cover" />
          ) : (
            <span className="flex h-28 w-[63px] items-center justify-center rounded-lg border-2 border-dashed border-slate-300 text-slate-400">
              <ImagePlus className="h-5 w-5" />
            </span>
          )}
          <label className={`${btn.secondary} cursor-pointer`}>
            {uploading ? <Spinner /> : <Upload className="h-4 w-4" />} {coverUrl ? "Change image" : "Upload image"}
            <input type="file" accept="image/jpeg,image/png" className="hidden" onChange={(e) => e.target.files?.[0] && onUpload(e.target.files[0])} />
          </label>
          <p className="text-[11px] text-slate-500">9:16, 1080×1920 works best.</p>
        </div>
      )}
    </div>
  );
}

const EMOJIS = ["✨", "🔥", "🎉", "📣", "💬", "👉", "✅", "❤️", "🛍️", "📍", "⏰", "🎁"];

function CaptionBox({ platform, value, onChange }: { platform: "facebook" | "instagram" | "both"; value: string; onChange: (v: string) => void }) {
  const ig = platform !== "facebook";
  const tags = countTags(value);
  const over = ig && value.length > IG_MAX;
  return (
    <div>
      {platform !== "both" && (
        <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
          {platform === "facebook" ? <FacebookIcon className="h-3.5 w-3.5 text-[#1877F2]" /> : <InstagramIcon className="h-3.5 w-3.5 text-pink-600" />}
          {platform === "facebook" ? "Facebook caption" : "Instagram caption"}
        </p>
      )}
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={platform === "both" ? 7 : 8}
        placeholder={platform === "instagram" ? "Caption for Instagram… #hashtags work best here" : "What do you want to share? Use #hashtags and @mentions."}
        className={`${input} resize-y leading-relaxed ${over ? "border-rose-300" : ""}`}
      />
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-0.5">
          {EMOJIS.map((e) => (
            <button key={e} type="button" onClick={() => onChange(value + e)} className="rounded-lg px-1 py-0.5 text-base hover:bg-slate-100" title="Insert emoji">
              {e}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-500">
          {ig && (
            <span className={`inline-flex items-center gap-1 ${tags > 30 ? "font-semibold text-rose-600" : ""}`}>
              <Hash className="h-3 w-3" /> {tags}/30
            </span>
          )}
          <span className={over ? "font-semibold text-rose-600" : ""}>
            {value.length.toLocaleString()}
            {ig ? ` / ${IG_MAX.toLocaleString()}` : ""}
          </span>
        </div>
      </div>
      {ig && value.length > 125 && <p className="mt-1 text-[11px] text-slate-400">Instagram shows the first ~125 characters before “more”.</p>}
    </div>
  );
}

function Preview({
  platform,
  account,
  type,
  caption,
  media,
  link,
  linkCard,
}: {
  platform: "facebook" | "instagram";
  account?: SocialAccount;
  type: PostType;
  caption: string;
  media: Media[];
  link: string;
  linkCard?: { site: string; title: string; description: string; image: string } | null;
}) {
  const first = media[0];
  const name = account ? (platform === "instagram" ? account.username || account.name : account.name) : platform === "instagram" ? "your_account" : "Your Page";
  const pic = account?.picture;
  const visual = (cls = "") =>
    first ? (
      first.type === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={mediaSrc(first.url)} alt="" className={`w-full object-cover ${cls}`} />
      ) : (
        <video src={mediaSrc(first.url)} className={`w-full object-cover ${cls}`} muted autoPlay loop playsInline />
      )
    ) : (
      <div className={`flex w-full items-center justify-center bg-slate-100 text-slate-300 ${cls}`}>
        <ImagePlus className="h-10 w-10" />
      </div>
    );

  if (type === "story" || type === "reel") {
    return (
      <div className="relative mx-auto aspect-[9/16] w-[250px] overflow-hidden rounded-[28px] bg-black shadow-xl ring-4 ring-slate-900">
        {visual("h-full")}
        <div className="absolute inset-x-0 top-0 bg-gradient-to-b from-black/60 to-transparent p-3">
          {type === "story" && <div className="mb-2 h-0.5 rounded bg-white/70" />}
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {pic ? <img src={pic} alt="" className="h-7 w-7 rounded-full ring-2 ring-white" /> : <div className="h-7 w-7 rounded-full bg-white/40" />}
            <span className="text-xs font-semibold text-white">{name}</span>
            <span className="text-[10px] text-white/70">now</span>
          </div>
        </div>
        {type === "reel" && caption && (
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-3 pt-10">
            <p className="line-clamp-3 text-xs text-white">{caption}</p>
          </div>
        )}
      </div>
    );
  }

  if (platform === "instagram") {
    return (
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center gap-2 px-3 py-2.5">
          <div className="rounded-full bg-gradient-to-tr from-amber-400 via-pink-500 to-violet-600 p-[1.5px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {pic ? <img src={pic} alt="" className="h-7 w-7 rounded-full border-2 border-white" /> : <div className="h-7 w-7 rounded-full border-2 border-white bg-slate-200" />}
          </div>
          <span className="flex-1 text-xs font-semibold">{name}</span>
          <MoreHorizontal className="h-4 w-4 text-slate-500" />
        </div>
        <div className="relative">
          {visual("aspect-square")}
          {media.length > 1 && <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-white">1/{media.length}</span>}
        </div>
        {media.length > 1 && (
          <div className="flex justify-center gap-1 pt-2">
            {media.map((_, i) => (
              <span key={i} className={`h-1.5 w-1.5 rounded-full ${i === 0 ? "bg-sky-500" : "bg-slate-300"}`} />
            ))}
          </div>
        )}
        <div className="flex items-center gap-3 px-3 py-2">
          <Heart className="h-5 w-5" />
          <MessageCircle className="h-5 w-5" />
          <Send className="h-5 w-5" />
          <Bookmark className="ml-auto h-5 w-5" />
        </div>
        <p className="whitespace-pre-wrap break-words px-3 pb-3 text-xs leading-relaxed">
          <b>{name}</b> {caption.length > 125 ? <>{caption.slice(0, 125)}… <span className="text-slate-400">more</span></> : caption}
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center gap-2 px-3 py-2.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {pic ? <img src={pic} alt="" className="h-9 w-9 rounded-full" /> : <div className="h-9 w-9 rounded-full bg-slate-200" />}
        <div className="flex-1">
          <p className="text-xs font-semibold">{name}</p>
          <p className="flex items-center gap-1 text-[10px] text-slate-500">
            Just now · <Globe className="h-2.5 w-2.5" />
          </p>
        </div>
        <MoreHorizontal className="h-4 w-4 text-slate-500" />
      </div>
      {caption && <p className="whitespace-pre-wrap break-words px-3 pb-2 text-[13px] leading-snug">{caption.length > 300 ? `${caption.slice(0, 300)}… See more` : caption}</p>}
      {media.length > 1 ? (
        <div className="grid grid-cols-2 gap-0.5">
          {media.slice(0, 4).map((m, i) => (
            <div key={i} className="relative aspect-square bg-slate-100">
              {m.type === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={mediaSrc(m.url)} alt="" className="h-full w-full object-cover" />
              ) : (
                <video src={mediaSrc(m.url)} className="h-full w-full object-cover" muted />
              )}
              {i === 3 && media.length > 4 && <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-xl font-bold text-white">+{media.length - 4}</div>}
            </div>
          ))}
        </div>
      ) : first ? (
        visual("max-h-[380px]")
      ) : link ? (
        <div className="overflow-hidden border-y border-slate-200 bg-slate-50">
          {linkCard?.image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={linkCard.image} alt="" className="aspect-[1.91/1] w-full object-cover" />
          )}
          <div className="px-3 py-2">
            <p className="truncate text-[10px] uppercase text-slate-500">{linkCard?.site || link.replace(/^https?:\/\//, "").split("/")[0]}</p>
            <p className="line-clamp-2 text-xs font-semibold text-slate-800">{linkCard?.title || "Link preview"}</p>
            {linkCard?.description && <p className="line-clamp-1 text-[11px] text-slate-500">{linkCard.description}</p>}
          </div>
        </div>
      ) : null}
      <div className="mx-3 flex justify-around border-t border-slate-100 py-1.5 text-xs font-semibold text-slate-500">
        <span className="flex items-center gap-1">
          <ThumbsUp className="h-4 w-4" /> Like
        </span>
        <span className="flex items-center gap-1">
          <MessageCircle className="h-4 w-4" /> Comment
        </span>
        <span className="flex items-center gap-1">
          <Share2 className="h-4 w-4" /> Share
        </span>
      </div>
    </div>
  );
}

export default function PublishPage() {
  return (
    <Suspense>
      <Composer />
    </Suspense>
  );
}
