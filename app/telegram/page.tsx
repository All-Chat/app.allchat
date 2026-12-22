/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Inbox, Search, Send, ArrowLeft, Ban, FileText, MapPin, AlertCircle, RadioTower, Bot, MessageCircle } from "lucide-react";
import { api, card, Spinner, useToast, timeAgo, EmptyState } from "@/components/meta/MetaUI";
import { TelegramShell, useTelegramStatus, BotLink } from "@/components/telegram/TelegramUI";
import { TgFormatted } from "@/components/telegram/RichComposer";

type Chat = { id: string; chatId: string; type: string; name: string; username: string; lastMessageAt: string; lastText: string; lastDirection: "in" | "out"; unread: number; blocked: boolean; startedAt: string };
type Msg = { id: string; direction: "in" | "out"; kind: string; text: string; hasFile: boolean; fileName: string; mimeType: string; status: string; error: string; sentByName: string; broadcast: boolean; createdAt: string };

const initials = (n: string) =>
  n
    .replace(/^@/, "")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("") || "?";

const COLORS = ["bg-sky-500", "bg-violet-500", "bg-emerald-500", "bg-amber-500", "bg-rose-500", "bg-teal-500", "bg-indigo-500"];
const colorFor = (id: string) => COLORS[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % COLORS.length];

const timeOf = (d: string) => new Date(d).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const dayOf = (d: string) => {
  const x = new Date(d);
  const t = new Date();
  const y = new Date(Date.now() - 86400000);
  if (x.toDateString() === t.toDateString()) return "Today";
  if (x.toDateString() === y.toDateString()) return "Yesterday";
  return x.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: x.getFullYear() === t.getFullYear() ? undefined : "numeric" });
};

export default function TelegramInboxPage() {
  const { status, loading } = useTelegramStatus();
  const [toastNode, toast] = useToast();
  const [chats, setChats] = useState<Chat[] | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const lastCount = useRef(0);

  const connected = !!status?.connected;

  // Open a chat straight away from a link (e.g. "Open chat" on a broadcast report): /telegram?chat=<id>
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("chat");
    if (id && /^[a-f0-9]{24}$/.test(id)) setActiveId(id);
  }, []);

  const loadChats = useCallback(async () => {
    try {
      const r = await api(`/api/telegram/chats?filter=${filter}${q ? `&q=${encodeURIComponent(q)}` : ""}`);
      setChats(r.chats);
    } catch {
      /* keep the old list */
    }
  }, [q, filter]);

  useEffect(() => {
    if (!connected) return;
    const t = setTimeout(loadChats, q ? 300 : 0);
    const iv = setInterval(loadChats, 6000);
    return () => {
      clearTimeout(t);
      clearInterval(iv);
    };
  }, [connected, loadChats, q]);

  const loadMsgs = useCallback(async (id: string, quiet = false) => {
    if (!quiet) setLoadingMsgs(true);
    try {
      const r = await api(`/api/telegram/chats/${id}`);
      setMsgs(r.messages);
      setChats((list) => list?.map((c) => (c.id === id ? { ...c, ...r.chat, unread: 0 } : c)) || list);
    } catch (e: any) {
      if (!quiet) toast(e.message, "error");
    } finally {
      setLoadingMsgs(false);
    }
  }, [toast]);

  useEffect(() => {
    if (!activeId) return;
    lastCount.current = 0;
    loadMsgs(activeId);
    const iv = setInterval(() => loadMsgs(activeId, true), 4000);
    return () => clearInterval(iv);
  }, [activeId, loadMsgs]);

  // Scroll to the newest message when new ones arrive
  useEffect(() => {
    if (msgs.length !== lastCount.current) {
      endRef.current?.scrollIntoView({ behavior: lastCount.current ? "smooth" : "auto" });
      lastCount.current = msgs.length;
    }
  }, [msgs]);

  const active = chats?.find((c) => c.id === activeId) || null;

  const send = async () => {
    const body = text.trim();
    if (!body || !activeId) return;
    setSending(true);
    try {
      const r = await api(`/api/telegram/chats/${activeId}`, { method: "POST", json: { text: body } });
      setMsgs((m) => [...m, r.message]);
      setText("");
      loadChats();
    } catch (e: any) {
      if (e.data?.message) setMsgs((m) => [...m, e.data.message]);
      toast(e.message, "error");
      loadChats();
    } finally {
      setSending(false);
    }
  };

  const totalUnread = chats?.reduce((n, c) => n + (c.unread ? 1 : 0), 0) || 0;

  return (
    <TelegramShell
      icon={Inbox}
      title="Telegram Inbox"
      description="Every chat with your Telegram bot. Reply here and the customer gets it in Telegram."
      status={status}
      loading={loading}
      wide
      actions={
        status?.bot && (
          <span className="hidden items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600 sm:inline-flex">
            <Bot className="h-4 w-4 text-sky-600" /> <BotLink link={status.bot.link} username={status.bot.username} />
          </span>
        )
      }
    >
      {toastNode}
      <div className={`${card} grid h-[calc(100vh-15rem)] min-h-[520px] overflow-hidden md:grid-cols-[340px_minmax(0,1fr)]`}>
        {/* ---------- Chat list ---------- */}
        <div className={`flex min-h-0 flex-col border-r border-slate-100 ${activeId ? "hidden md:flex" : "flex"}`}>
          <div className="space-y-2 border-b border-slate-100 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search name, @username or message"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm outline-none focus:border-sky-300 focus:bg-white focus:ring-4 focus:ring-sky-100"
              />
            </div>
            <div className="flex gap-1">
              {(["all", "unread"] as const).map((f) => (
                <button key={f} onClick={() => setFilter(f)} className={`rounded-lg px-3 py-1 text-xs font-semibold ${filter === f ? "bg-sky-50 text-sky-700" : "text-slate-500 hover:bg-slate-50"}`}>
                  {f === "all" ? "All" : `Unread${totalUnread && filter === "all" ? ` · ${totalUnread}` : ""}`}
                </button>
              ))}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {chats === null ? (
              <div className="flex justify-center py-10 text-slate-400">
                <Spinner />
              </div>
            ) : chats.length === 0 ? (
              <EmptyState
                icon={MessageCircle}
                title={q || filter === "unread" ? "No chats found" : "No chats yet"}
                text={q || filter === "unread" ? "Try another search." : "When someone messages your bot, the chat shows up here. Share your bot link to get started."}
              />
            ) : (
              chats.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setActiveId(c.id)}
                  className={`flex w-full items-center gap-3 border-b border-slate-50 px-3 py-3 text-left transition ${c.id === activeId ? "bg-sky-50/70" : "hover:bg-slate-50"}`}
                >
                  <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-full text-sm font-bold text-white ${colorFor(c.chatId)}`}>{initials(c.name)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className={`truncate text-sm ${c.unread ? "font-bold text-slate-900" : "font-semibold text-slate-800"}`}>{c.name}</span>
                      <span className="flex-none text-[11px] text-slate-400">{timeAgo(c.lastMessageAt)}</span>
                    </span>
                    <span className="mt-0.5 flex items-center gap-2">
                      <span className={`truncate text-xs ${c.unread ? "text-slate-700" : "text-slate-500"}`}>
                        {c.lastDirection === "out" && <span className="text-slate-400">You: </span>}
                        {c.lastText}
                      </span>
                      {c.blocked && <Ban className="h-3 w-3 flex-none text-rose-400" />}
                      {c.unread > 0 && <span className="ml-auto flex h-5 min-w-5 flex-none items-center justify-center rounded-full bg-sky-500 px-1.5 text-[10px] font-bold text-white">{c.unread}</span>}
                    </span>
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* ---------- Conversation ---------- */}
        <div className={`min-h-0 flex-col ${activeId ? "flex" : "hidden md:flex"}`}>
          {!active ? (
            <div className="flex flex-1 items-center justify-center bg-slate-50/50">
              <EmptyState icon={Inbox} title="Pick a chat" text="Choose a conversation on the left to read and reply." action={
                <Link href="/telegram/broadcasts" className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-600 hover:underline">
                  <RadioTower className="h-4 w-4" /> Or send a broadcast to everyone
                </Link>
              } />
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
                <button onClick={() => setActiveId(null)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 md:hidden" aria-label="Back">
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <span className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold text-white ${colorFor(active.chatId)}`}>{initials(active.name)}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-slate-900">{active.name}</p>
                  <p className="truncate text-xs text-slate-500">
                    {active.username ? (
                      <a href={`https://t.me/${active.username}`} target="_blank" rel="noreferrer" className="hover:underline">
                        @{active.username}
                      </a>
                    ) : (
                      "No username"
                    )}
                    {active.type !== "private" && ` · ${active.type}`} · started {timeAgo(active.startedAt)}
                  </p>
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto bg-[#eef3f8] px-4 py-4">
                {loadingMsgs && msgs.length === 0 ? (
                  <div className="flex justify-center py-10 text-slate-400">
                    <Spinner />
                  </div>
                ) : (
                  <div className="mx-auto max-w-3xl space-y-1.5">
                    {msgs.map((m, i) => {
                      const newDay = i === 0 || dayOf(msgs[i - 1].createdAt) !== dayOf(m.createdAt);
                      return (
                        <div key={m.id}>
                          {newDay && (
                            <div className="my-3 flex justify-center">
                              <span className="rounded-full bg-white/80 px-3 py-0.5 text-[11px] font-semibold text-slate-500 shadow-sm">{dayOf(m.createdAt)}</span>
                            </div>
                          )}
                          <Bubble m={m} />
                        </div>
                      );
                    })}
                    <div ref={endRef} />
                  </div>
                )}
              </div>

              {active.blocked ? (
                <div className="flex items-center gap-2 border-t border-slate-100 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                  <Ban className="h-4 w-4 flex-none" /> This person stopped or blocked your bot. Telegram won&apos;t deliver new messages until they start it again.
                </div>
              ) : (
                <div className="border-t border-slate-100 p-3">
                  <div className="flex items-end gap-2">
                    <textarea
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          send();
                        }
                      }}
                      rows={1}
                      maxLength={4096}
                      placeholder="Write a reply… *bold* _italic_ {first_name} work too (Enter to send, Shift+Enter for a new line)"
                      className="max-h-40 min-h-[44px] flex-1 resize-none rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-sky-300 focus:ring-4 focus:ring-sky-100"
                    />
                    <button onClick={send} disabled={sending || !text.trim()} className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-[#229ED9] text-white shadow-sm hover:bg-[#1c8ec4] disabled:opacity-50" aria-label="Send">
                      {sending ? <Spinner /> : <Send className="h-4 w-4" />}
                    </button>
                  </div>
                  {text.length > 3800 && <p className="mt-1 text-right text-[11px] text-amber-600">{text.length}/4096</p>}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </TelegramShell>
  );
}

function Bubble({ m }: { m: Msg }) {
  const out = m.direction === "out";
  const file = `/api/telegram/file/${m.id}`;
  return (
    <div className={`flex ${out ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[78%] rounded-2xl px-3 py-2 text-sm shadow-sm ${out ? (m.status === "failed" ? "rounded-br-md bg-rose-50 text-rose-900 ring-1 ring-rose-200" : "rounded-br-md bg-[#d9f0ff] text-slate-900") : "rounded-bl-md bg-white text-slate-900"}`}>
        {(m.sentByName || m.broadcast) && (
          <p className={`mb-0.5 text-[11px] font-semibold ${out ? "text-sky-700" : "text-violet-600"}`}>
            {m.broadcast ? "📣 Broadcast" : ""}
            {m.broadcast && m.sentByName ? " · " : ""}
            {m.sentByName}
          </p>
        )}
        {m.hasFile && (m.kind === "photo" || m.kind === "sticker") && (
          <a href={file} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={file} alt={m.kind} loading="lazy" className={`mb-1 rounded-xl ${m.kind === "sticker" ? "h-28 w-28 object-contain" : "max-h-72 w-full object-cover"}`} />
          </a>
        )}
        {m.hasFile && m.kind === "video" && <video src={file} controls preload="metadata" className="mb-1 max-h-72 w-full rounded-xl" />}
        {m.hasFile && (m.kind === "voice" || m.kind === "audio") && <audio src={file} controls preload="none" className="mb-1 h-10 w-64 max-w-full" />}
        {m.hasFile && m.kind === "document" && (
          <a href={file} target="_blank" rel="noreferrer" className="mb-1 flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 ring-1 ring-slate-100 hover:bg-slate-100">
            <FileText className="h-5 w-5 flex-none text-sky-600" />
            <span className="truncate text-xs font-semibold">{m.fileName || "File"}</span>
          </a>
        )}
        {m.kind === "location" ? (
          <a href={m.text} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 font-semibold text-sky-700 hover:underline">
            <MapPin className="h-4 w-4" /> Open location in Maps
          </a>
        ) : (
          m.text && (out ? <p><TgFormatted text={m.text} sample={false} /></p> : <p className="whitespace-pre-wrap break-words">{m.text}</p>)
        )}
        {!m.text && !m.hasFile && m.kind !== "text" && <p className="italic text-slate-400">{m.kind === "sticker" ? "Sticker" : "Unsupported message"}</p>}
        <p className={`mt-0.5 text-right text-[10px] ${out ? "text-slate-500" : "text-slate-400"}`}>
          {timeOf(m.createdAt)}
          {out && m.status === "sent" && " ✓"}
        </p>
        {m.status === "failed" && (
          <p className="mt-1 flex items-start gap-1 text-[11px] text-rose-600">
            <AlertCircle className="mt-px h-3 w-3 flex-none" /> Not delivered: {m.error}
          </p>
        )}
      </div>
    </div>
  );
}
