/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { mediaSrc } from "@/components/meta/mediaSrc";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MessageSquareMore, Search, Send, ImagePlus, CheckCheck, AlertCircle, Clock, Lock, Zap, Plus, X, CheckCircle2, RotateCcw, ArrowLeft,
  ExternalLink, Inbox, Trash2, MailOpen, Bot,
} from "lucide-react";
import { MetaPage, useMetaStatus, useToast, api, card, btn, input, PlatformIcon, timeAgo, timeLeft, Spinner, EmptyState, NoAccounts } from "@/components/meta/MetaUI";
import { FacebookIcon, InstagramIcon } from "@/components/meta/BrandIcons";

const QR_KEY = "allchat:social-quick-replies";
const DEFAULT_QR = ["Hi! Thanks for reaching out 😊 How can we help?", "Could you share your phone number so our team can call you?", "Our timings are 10 AM – 7 PM, Monday to Saturday."];

function Avatar({ c, size = 40 }: { c: any; size?: number }) {
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      {c.participantPic ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={c.participantPic} alt="" className="h-full w-full rounded-full object-cover" />
      ) : (
        <div className="flex h-full w-full items-center justify-center rounded-full bg-gradient-to-br from-slate-200 to-slate-300 text-sm font-bold text-slate-600">
          {(c.participantName || "?").slice(0, 1).toUpperCase()}
        </div>
      )}
      <span className="absolute -bottom-0.5 -right-0.5 flex h-[18px] w-[18px] items-center justify-center rounded-full bg-white shadow ring-1 ring-slate-200">
        <PlatformIcon platform={c.platform} className="h-[11px] w-[11px]" />
      </span>
    </div>
  );
}

export default function SocialInboxPage() {
  const { status, loading } = useMetaStatus();
  const [toast, show] = useToast();
  const [convs, setConvs] = useState<any[]>([]);
  const [unreadTotal, setUnreadTotal] = useState(0);
  const [listBusy, setListBusy] = useState(true);
  const [platform, setPlatform] = useState<"" | "facebook" | "instagram">("");
  const [tab, setTab] = useState<"all" | "unread" | "open" | "done">("all");
  const [q, setQ] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [thread, setThread] = useState<{ conversation: any; messages: any[]; aiActive?: boolean } | null>(null);
  const [threadBusy, setThreadBusy] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [quick, setQuick] = useState<string[]>(DEFAULT_QR);
  const [showQuick, setShowQuick] = useState(false);
  const [newQuick, setNewQuick] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const s = localStorage.getItem(QR_KEY);
      if (s) setQuick(JSON.parse(s));
    } catch {
      /* ignore */
    }
  }, []);
  const saveQuick = (list: string[]) => {
    setQuick(list);
    localStorage.setItem(QR_KEY, JSON.stringify(list));
  };

  const loadList = useCallback(async () => {
    const p = new URLSearchParams();
    if (platform) p.set("platform", platform);
    if (tab !== "all") p.set("status", tab);
    if (q.trim()) p.set("q", q.trim());
    try {
      const r = await api(`/api/meta/inbox?${p}`);
      setConvs(r.conversations);
      setUnreadTotal(r.unreadTotal);
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setListBusy(false);
    }
  }, [platform, tab, q, show]);

  const loadThread = useCallback(
    async (id: string, quiet = false) => {
      if (!quiet) setThreadBusy(true);
      try {
        const r = await api(`/api/meta/inbox/${id}`);
        setThread((cur) => {
          const grew = !cur || cur.conversation.id !== id || r.messages.length !== cur.messages.length;
          if (grew) setTimeout(() => endRef.current?.scrollIntoView({ behavior: quiet ? "smooth" : "auto" }), 30);
          return r;
        });
      } catch (e: any) {
        show(e.message, "error");
      } finally {
        setThreadBusy(false);
      }
    },
    [show]
  );

  useEffect(() => {
    if (!status?.connected) return;
    const t = setTimeout(loadList, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [status, loadList, q]);

  // New messages arrive by webhook: refresh every few seconds
  useEffect(() => {
    if (!status?.connected) return;
    const t = setInterval(() => {
      if (document.hidden) return;
      loadList();
      if (activeId) loadThread(activeId, true);
    }, 8000);
    return () => clearInterval(t);
  }, [status, loadList, loadThread, activeId]);

  const open = (id: string) => {
    setActiveId(id);
    setText("");
    loadThread(id);
    setConvs((cs) => cs.map((c) => (c.id === id ? { ...c, unread: 0 } : c)));
  };

  const send = async (body: { text?: string; imageUrl?: string }) => {
    if (!activeId) return;
    setSending(true);
    try {
      await api(`/api/meta/inbox/${activeId}`, { method: "POST", json: body });
      setText("");
      await loadThread(activeId, true);
      loadList();
    } catch (e: any) {
      show(e.message, "error");
      loadThread(activeId, true);
    } finally {
      setSending(false);
    }
  };

  const sendImage = async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    try {
      setSending(true);
      const r = await api("/api/meta/media", { method: "POST", body: fd });
      if (r.kind !== "image") throw new Error("Only photos can be sent here.");
      await send({ imageUrl: r.url });
    } catch (e: any) {
      show(e.message, "error");
      setSending(false);
    }
  };

  const setConvStatus = async (s: "open" | "done") => {
    if (!activeId) return;
    await api(`/api/meta/inbox/${activeId}`, { method: "PATCH", json: { status: s } }).catch((e) => show(e.message, "error"));
    show(s === "done" ? "Marked as done." : "Reopened.");
    loadList();
    loadThread(activeId, true);
  };
  const toggleAi = async () => {
    if (!activeId || !conv) return;
    const aiPaused = !conv.aiPaused;
    try {
      await api(`/api/meta/inbox/${activeId}`, { method: "PATCH", json: { aiPaused } });
      show(aiPaused ? "AI stopped for this chat. You can take over." : "AI will reply in this chat again.");
    } catch (e: any) {
      show(e.message, "error");
    }
    loadThread(activeId, true);
  };
  const markUnread = async () => {
    if (!activeId) return;
    await api(`/api/meta/inbox/${activeId}`, { method: "PATCH", json: { markUnread: true } }).catch(() => {});
    setActiveId(null);
    setThread(null);
    loadList();
  };

  const conv = thread?.conversation;
  const win = conv?.window;
  const grouped = useMemo(() => {
    const out: { day: string; items: any[] }[] = [];
    for (const m of thread?.messages || []) {
      const day = new Date(m.timestamp).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
      if (!out.length || out[out.length - 1].day !== day) out.push({ day, items: [] });
      out[out.length - 1].items.push(m);
    }
    return out;
  }, [thread]);

  const hasAccounts = (status?.accounts || []).length > 0;

  return (
    <MetaPage
      icon={MessageSquareMore}
      title="Social Inbox"
      description="Messenger and Instagram Direct messages from all your accounts, in one place."
      status={status}
      loading={loading}
      wide
      permission="engage"
      actions={
        unreadTotal > 0 ? (
          <span className="inline-flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700">
            <Inbox className="h-4 w-4" /> {unreadTotal} unread
          </span>
        ) : undefined
      }
    >
      {toast}
      {!hasAccounts ? (
        <NoAccounts />
      ) : (
        <div className={`${card} grid h-[calc(100vh-260px)] min-h-[560px] overflow-hidden md:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)_280px]`}>
          {/* List */}
          <div className={`flex min-h-0 flex-col border-r border-slate-100 ${activeId ? "hidden md:flex" : "flex"}`}>
            <div className="space-y-2.5 border-b border-slate-100 p-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or message" className={`${input} pl-9`} />
              </div>
              <div className="flex gap-1">
                {[
                  ["", "All", null],
                  ["facebook", "Messenger", FacebookIcon],
                  ["instagram", "Instagram", InstagramIcon],
                ].map(([v, l, I]: any) => (
                  <button
                    key={v}
                    onClick={() => setPlatform(v)}
                    className={`flex flex-1 items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-semibold ${platform === v ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"}`}
                  >
                    {I && <I className="h-3 w-3" />} {l}
                  </button>
                ))}
              </div>
              <div className="flex gap-3 px-1 text-xs font-semibold">
                {(["all", "unread", "open", "done"] as const).map((t) => (
                  <button key={t} onClick={() => setTab(t)} className={`border-b-2 pb-1 capitalize ${tab === t ? "border-emerald-500 text-emerald-700" : "border-transparent text-slate-500"}`}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {listBusy ? (
                <div className="flex justify-center py-10">
                  <Spinner className="h-5 w-5 text-emerald-600" />
                </div>
              ) : convs.length === 0 ? (
                <EmptyState icon={MessageSquareMore} title="No conversations" text="New Messenger and Instagram messages show up here as soon as people write to you." />
              ) : (
                convs.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => open(c.id)}
                    className={`flex w-full gap-3 border-b border-slate-50 px-3 py-3 text-left transition ${activeId === c.id ? "bg-emerald-50/70" : "hover:bg-slate-50"}`}
                  >
                    <Avatar c={c} size={42} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className={`truncate text-sm ${c.unread ? "font-bold text-slate-900" : "font-semibold text-slate-700"}`}>{c.participantName}</span>
                        <span className="shrink-0 text-[10px] text-slate-400">{timeAgo(c.lastMessageAt)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`flex-1 truncate text-xs ${c.unread ? "font-semibold text-slate-700" : "text-slate-500"}`}>
                          {c.lastDirection === "out" && <span className="text-slate-400">You: </span>}
                          {c.lastMessage}
                        </span>
                        {c.unread > 0 && <span className="rounded-full bg-emerald-600 px-1.5 text-[10px] font-bold text-white">{c.unread}</span>}
                      </div>
                      <p className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                        <span className="truncate">to {c.accountName}</span>
                        {c.status === "done" && <span className="rounded bg-slate-100 px-1 text-slate-500">Done</span>}
                        {!c.window?.canSend && <Lock className="h-2.5 w-2.5" />}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Thread */}
          <div className={`min-h-0 flex-col ${activeId ? "flex" : "hidden md:flex"}`}>
            {!activeId ? (
              <div className="flex flex-1 items-center justify-center">
                <EmptyState icon={MessageSquareMore} title="Pick a conversation" text="Choose a chat on the left to read and reply." />
              </div>
            ) : threadBusy && !thread ? (
              <div className="flex flex-1 items-center justify-center">
                <Spinner className="h-6 w-6 text-emerald-600" />
              </div>
            ) : conv ? (
              <>
                <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
                  <button onClick={() => (setActiveId(null), setThread(null))} className={`${btn.ghost} md:hidden`} aria-label="Back">
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <Avatar c={conv} size={38} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-900">{conv.participantName}</p>
                    <p className="text-xs text-slate-500">{conv.platform === "instagram" ? `Instagram${conv.participantUsername ? ` · @${conv.participantUsername}` : ""}` : "Messenger"}</p>
                  </div>
                  {(thread?.aiActive || conv.aiPaused) && (
                    <button onClick={toggleAi} title={conv.aiPaused ? "The AI is paused in this chat" : "Stop the AI in this chat only"} className={btn.secondary}>
                      <Bot className="h-4 w-4" /> {conv.aiPaused ? "Resume AI" : "Pause AI"}
                    </button>
                  )}
                  <button onClick={markUnread} className={btn.ghost} title="Mark unread">
                    <MailOpen className="h-4 w-4" />
                  </button>
                  {conv.status === "done" ? (
                    <button onClick={() => setConvStatus("open")} className={btn.secondary}>
                      <RotateCcw className="h-4 w-4" /> Reopen
                    </button>
                  ) : (
                    <button onClick={() => setConvStatus("done")} className={btn.secondary}>
                      <CheckCircle2 className="h-4 w-4" /> Done
                    </button>
                  )}
                </div>

                <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-[radial-gradient(circle_at_1px_1px,rgb(226_232_240)_1px,transparent_0)] bg-[length:22px_22px] px-4 py-4">
                  {grouped.map((g) => (
                    <div key={g.day} className="space-y-1.5">
                      <div className="my-2 text-center">
                        <span className="rounded-full bg-white px-3 py-0.5 text-[10px] font-semibold text-slate-500 shadow-sm ring-1 ring-slate-100">{g.day}</span>
                      </div>
                      {g.items.map((m) => {
                        const out = m.direction === "out";
                        return (
                          <div key={m._id} className={`flex ${out ? "justify-end" : "justify-start"}`}>
                            <div
                              className={`max-w-[75%] rounded-2xl px-3.5 py-2 text-sm shadow-sm ${
                                out
                                  ? m.status === "failed"
                                    ? "rounded-br-md bg-rose-50 text-rose-800 ring-1 ring-rose-200"
                                    : conv.platform === "instagram"
                                      ? "rounded-br-md bg-gradient-to-br from-violet-600 to-pink-500 text-white"
                                      : "rounded-br-md bg-[#0084FF] text-white"
                                  : "rounded-bl-md bg-white text-slate-800 ring-1 ring-slate-100"
                              }`}
                            >
                              {m.attachments?.map((a: any, i: number) =>
                                a.type === "image" && a.url ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img key={i} src={mediaSrc(a.url)} alt="" className="mb-1 max-h-60 rounded-lg" />
                                ) : a.type === "audio" && a.url ? (
                                  <audio key={i} controls src={a.url} className="mb-1 w-56 max-w-full" />
                                ) : a.url ? (
                                  <a key={i} href={a.url} target="_blank" rel="noreferrer" className="mb-1 flex items-center gap-1 underline">
                                    📎 {a.type} <ExternalLink className="h-3 w-3" />
                                  </a>
                                ) : (
                                  <p key={i} className="italic opacity-80">📎 {a.type}</p>
                                )
                              )}
                              {m.text && <p className="whitespace-pre-wrap break-words">{m.text}</p>}
                              <p className={`mt-0.5 flex items-center justify-end gap-1 text-[10px] ${out && m.status !== "failed" ? "text-white/75" : "text-slate-400"}`}>
                                {out && m.sentByName && <span>{m.sentByName} ·</span>}
                                {new Date(m.timestamp).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}
                                {out && (m.status === "failed" ? <AlertCircle className="h-3 w-3" /> : <CheckCheck className="h-3 w-3" />)}
                              </p>
                              {m.status === "failed" && m.error && <p className="mt-1 text-[11px]">{m.error}</p>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                  <div ref={endRef} />
                </div>

                {/* Reply window */}
                <div className="border-t border-slate-100 bg-white p-3">
                  {win?.mode === "human_agent" && (
                    <p className="mb-2 flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
                      <Clock className="h-3.5 w-3.5" /> Over 24 hours since their last message — replies go out as &quot;Human agent&quot; for {timeLeft(win.msLeft)} more.
                    </p>
                  )}
                  {win?.mode === "standard" && win.msLeft < 3 * 3600 * 1000 && (
                    <p className="mb-2 flex items-center gap-1.5 text-xs text-amber-700">
                      <Clock className="h-3.5 w-3.5" /> Standard reply window closes in {timeLeft(win.msLeft)}.
                    </p>
                  )}
                  {!win?.canSend ? (
                    <p className="flex items-center gap-2 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
                      <Lock className="h-4 w-4" /> Meta only allows replies within 7 days of the customer&apos;s last message. You can reply once they write again.
                    </p>
                  ) : (
                    <>
                      {showQuick && (
                        <div className="mb-2 rounded-xl border border-slate-200 bg-slate-50 p-2">
                          <div className="max-h-40 space-y-1 overflow-y-auto">
                            {quick.map((qr, i) => (
                              <div key={i} className="group flex items-center gap-2">
                                <button onClick={() => (setText(qr), setShowQuick(false))} className="flex-1 truncate rounded-lg px-2 py-1.5 text-left text-xs text-slate-700 hover:bg-white">
                                  {qr}
                                </button>
                                <button onClick={() => saveQuick(quick.filter((_, j) => j !== i))} className="hidden text-slate-400 hover:text-rose-500 group-hover:block" title="Remove">
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                          <div className="mt-2 flex gap-1.5">
                            <input value={newQuick} onChange={(e) => setNewQuick(e.target.value)} placeholder="Save a new quick reply…" className={`${input} py-1.5 text-xs`} />
                            <button
                              onClick={() => {
                                if (newQuick.trim()) saveQuick([...quick, newQuick.trim()]);
                                setNewQuick("");
                              }}
                              className={btn.ghost}
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                      <div className="flex items-end gap-2">
                        <button onClick={() => setShowQuick((v) => !v)} className={`${btn.ghost} h-10 w-10 ${showQuick ? "bg-emerald-50 text-emerald-700" : ""}`} title="Quick replies">
                          {showQuick ? <X className="h-4 w-4" /> : <Zap className="h-4 w-4" />}
                        </button>
                        <button onClick={() => fileRef.current?.click()} disabled={sending} className={`${btn.ghost} h-10 w-10`} title="Send a photo">
                          <ImagePlus className="h-4 w-4" />
                        </button>
                        <input
                          ref={fileRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) sendImage(f);
                            e.target.value = "";
                          }}
                        />
                        <textarea
                          value={text}
                          onChange={(e) => setText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !e.shiftKey) {
                              e.preventDefault();
                              if (text.trim() && !sending) send({ text });
                            }
                          }}
                          rows={1}
                          placeholder={`Reply on ${conv.platform === "instagram" ? "Instagram" : "Messenger"}… (Enter to send, Shift+Enter for new line)`}
                          className={`${input} max-h-32 min-h-[42px] resize-none`}
                        />
                        <button onClick={() => send({ text })} disabled={!text.trim() || sending} className={`${btn.primary} h-[42px]`}>
                          {sending ? <Spinner /> : <Send className="h-4 w-4" />}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </>
            ) : null}
          </div>

          {/* Contact panel */}
          {conv && (
            <aside className="hidden min-h-0 overflow-y-auto border-l border-slate-100 p-5 xl:block">
              <div className="text-center">
                <div className="mx-auto w-fit">
                  <Avatar c={conv} size={72} />
                </div>
                <p className="mt-3 font-semibold text-slate-900">{conv.participantName}</p>
                {conv.participantUsername && (
                  <a href={`https://instagram.com/${conv.participantUsername}`} target="_blank" rel="noreferrer" className="text-xs text-pink-600 hover:underline">
                    @{conv.participantUsername}
                  </a>
                )}
              </div>
              <dl className="mt-6 space-y-3 text-xs">
                <Row k="Channel" v={conv.platform === "instagram" ? "Instagram Direct" : "Messenger"} />
                <Row k="Account" v={convs.find((c) => c.id === conv.id)?.accountName || "—"} />
                <Row k="First message" v={new Date(conv.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} />
                <Row k="Last from them" v={conv.lastInboundAt ? timeAgo(conv.lastInboundAt) : "—"} />
                <Row k="Messages" v={String(thread?.messages.length || 0) + (thread && thread.messages.length >= 60 ? "+" : "")} />
                <Row
                  k="Can reply"
                  v={win?.canSend ? (win.mode === "standard" ? `Yes · ${timeLeft(win.msLeft)} left` : `Human agent · ${timeLeft(win.msLeft)}`) : "No — window closed"}
                />
              </dl>
              <ChatActions key={conv.id} conv={conv} canAsk={win?.mode === "standard"} show={show} />
              <div className="mt-6 rounded-xl bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-500">
                Meta&apos;s rules: businesses may reply freely for 24 hours after a customer&apos;s message, and for up to 7 days as a human agent.
              </div>
            </aside>
          )}
        </div>
      )}
    </MetaPage>
  );
}

/** Tell Meta about a sale or lead from this chat, and ask a Messenger customer if they want offers. */
function ChatActions({ conv, canAsk, show }: { conv: any; canAsk: boolean; show: (m: string, t?: "success" | "error") => void }) {
  const [open, setOpen] = useState<"" | "sale" | "ask">("");
  const [event, setEvent] = useState("Purchase");
  const [value, setValue] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [title, setTitle] = useState("Get our offers in Messenger");
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (open === "sale") await api("/api/meta/sales", { method: "POST", json: { conversationId: conv.id, event, value: Number(value), currency, key } });
      else await api("/api/meta/messenger-offers", { method: "POST", json: { conversationId: conv.id, title } });
      show(open === "sale" ? "Meta was told." : "Asked. They are added when they tap the button.");
      setOpen("");
      setValue("");
      setKey(crypto.randomUUID());
    } catch (err: any) {
      show(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-6 space-y-2">
      <button onClick={() => setOpen(open === "sale" ? "" : "sale")} aria-expanded={open === "sale"} className={`${btn.secondary} w-full`}>Add a sale or lead</button>
      {conv.platform === "facebook" && canAsk && (
        <button onClick={() => setOpen(open === "ask" ? "" : "ask")} aria-expanded={open === "ask"} className={`${btn.secondary} w-full`}>Ask to get offers</button>
      )}
      {open && (
        <form onSubmit={submit} className="space-y-2 rounded-xl bg-slate-50 p-3">
          {open === "sale" ? (
            <>
              <select value={event} onChange={(e) => setEvent(e.target.value)} aria-label="Sale or lead" className={input}>
                <option value="Purchase">Sale</option>
                <option value="LeadSubmitted">Lead</option>
              </select>
              {event === "Purchase" && (
                <div className="flex gap-2">
                  <input required type="number" min="0.01" step="any" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Amount" aria-label="Amount" className={input} />
                  <input required maxLength={3} value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} aria-label="Currency" className={`${input} w-20`} />
                </div>
              )}
              <p className="text-[11px] text-slate-500">This tells Meta that this person bought, so your ads find more buyers.</p>
            </>
          ) : (
            <input required maxLength={65} value={title} onChange={(e) => setTitle(e.target.value)} aria-label="What they will get" className={input} />
          )}
          <button disabled={busy} className={`${btn.primary} w-full`}>{busy && <Spinner />} {open === "sale" ? "Save" : "Ask"}</button>
        </form>
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-slate-500">{k}</dt>
      <dd className="text-right font-semibold text-slate-700">{v}</dd>
    </div>
  );
}
