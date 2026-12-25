"use client";

/** One message in Live Chat: answer it, react to it, star it; and finding messages. */
import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Copy, CornerUpLeft, Forward, Info, Loader2, RotateCcw, TicketCheck, Zap, MoreVertical, Search, Star, X } from "lucide-react";
import { toast } from "react-toastify";
import { call } from "@/components/chat/ChatTools";

export type ToolMessage = { _id: string; text?: string; templateBodyText?: string; messageType?: string; direction: "in" | "out"; whatsappMessageId?: string; replyToId?: string; reactionIn?: string; reactionOut?: string; starred?: boolean; status?: string };
const EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
/** Width of the menu (w-64) */
const WIDE = 256;
const KIND: Record<string, string> = { image: "📷 Photo", video: "🎬 Video", audio: "🎤 Voice note", document: "📄 File", sticker: "Sticker", template: "Template" };
export const shortText = (m: ToolMessage) => (m.text || m.templateBodyText || KIND[m.messageType || ""] || "Message").replace(/\s+/g, " ").slice(0, 160);
const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");

/** The small button next to a message. `open24`: the customer wrote in the last 24 hours. */
export type MessageAction = "forward" | "info" | "ticket" | "quick" | "again";
export function MessageMenu({ msg, phone, number, open24, onReply, onChange, onAction }: { msg: ToolMessage; phone: string; number: string; open24: boolean; onReply: () => void; onAction: (a: MessageAction) => void; onChange: (change: Pick<ToolMessage, "reactionOut" | "starred">) => void }) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  /** Moves the menu sideways when it would leave a small screen */
  const [side, setSide] = useState(0);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const known = !!msg.whatsappMessageId;
  const run = async (url: string, body: Record<string, unknown>, change: Pick<ToolMessage, "reactionOut" | "starred">) => {
    setBusy(true);
    try {
      await call(url, "POST", { phone, number, ...body });
      onChange(change);
      setOpen(false);
    } catch (e) {
      toast.error(errorText(e));
    }
    setBusy(false);
  };
  const react = (emoji: string) => run("/api/chat/react", { messageId: msg.whatsappMessageId, emoji }, { reactionOut: emoji });
  const mine = msg.direction === "out", text = (msg.text || msg.templateBodyText || "").trim(), failed = ["failed", "undelivered", "invalid"].includes(msg.status || "");
  const act = (a: MessageAction) => { setOpen(false); onAction(a); };
  const item = "flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50";
  return (
    <div ref={box} className={`relative self-center ${mine ? "order-first mr-1" : "ml-1"}`}>
      <button
        type="button"
        aria-label="Reply, react or star"
        aria-expanded={open}
        onClick={(e) => {
          const at = e.currentTarget.getBoundingClientRect();
          setUp(at.bottom > window.innerHeight * 0.55);
          setSide(Math.min(0, mine ? at.right - WIDE - 8 : window.innerWidth - 8 - at.left - WIDE));
          setOpen((v) => !v);
        }}
        className={`rounded-full bg-white/90 p-1 text-gray-600 shadow-sm transition-opacity hover:text-emerald-700 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-80 ${open ? "opacity-100" : "opacity-0"}`}
      >
        <MoreVertical size={15} />
      </button>
      {open && (
        <div style={mine ? { right: side } : { left: side }} className={`absolute z-40 w-64 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl ${up ? "bottom-full mb-1" : "top-full mt-1"}`}>
          {known && (open24 ? (
            <div className="flex justify-between border-b border-gray-100 px-2 py-1.5">
              {EMOJIS.map((x) => (
                <button key={x} type="button" disabled={busy} aria-label={msg.reactionOut === x ? `Take ${x} away` : `React with ${x}`} aria-pressed={msg.reactionOut === x} onClick={() => react(msg.reactionOut === x ? "" : x)} className={`rounded-full p-1 text-xl leading-none hover:bg-gray-100 disabled:opacity-50 ${msg.reactionOut === x ? "bg-emerald-100" : ""}`}>{x}</button>
              ))}
            </div>
          ) : <p className="border-b border-gray-100 px-3.5 py-2 text-xs text-gray-500">You can reply and react again when the customer writes.</p>)}
          {known && open24 && <button type="button" onClick={() => { onReply(); setOpen(false); }} className={item}><CornerUpLeft size={15} /> Reply to this message</button>}
          {!!text && <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(text); toast.success("Copied"); } catch { toast.info(text); } setOpen(false); }} className={item}><Copy size={15} /> Copy the text</button>}
          {failed && msg.messageType === "text" && <button type="button" onClick={() => act("again")} className={item}><RotateCcw size={15} /> Try to send again</button>}
          <button type="button" onClick={() => act("forward")} className={item}><Forward size={15} /> Forward</button>
          {!!text && !mine && <button type="button" onClick={() => act("ticket")} className={item}><TicketCheck size={15} /> Make a ticket from it</button>}
          {!!text && mine && msg.messageType === "text" && <button type="button" onClick={() => act("quick")} className={item}><Zap size={15} /> Save as quick reply</button>}
          <button type="button" onClick={() => act("info")} className={item}><Info size={15} /> Details</button>
          <button type="button" disabled={busy} onClick={() => run("/api/chat/star", { id: msg._id, on: !msg.starred }, { starred: !msg.starred })} className={item}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Star size={15} className={msg.starred ? "fill-amber-400 text-amber-500" : ""} />} {msg.starred ? "Take the star away" : "Star (only your team sees it)"}
          </button>
        </div>
      )}
    </div>
  );
}

/** The message that is answered, at the top of the answer. */
export function Quote({ msg, found, who, onOpen }: { msg: ToolMessage; found?: ToolMessage; who: string; onOpen: (id: string) => void }) {
  if (!msg.replyToId) return null;
  return (
    <button type="button" disabled={!found} onClick={() => found && onOpen(found._id)} className="mb-1.5 block w-full min-w-40 rounded-lg border-l-4 border-emerald-500 bg-black/5 px-2.5 py-1.5 text-left enabled:hover:bg-black/10">
      <span className="block text-xs font-bold text-emerald-800">{found ? (found.direction === "out" ? "You" : who || "Customer") : "Reply"}</span>
      <span className="line-clamp-2 break-words text-[13px] text-gray-600">{found ? shortText(found) : "to an older message"}</span>
    </button>
  );
}

export function Marks({ msg }: { msg: ToolMessage }) {
  if (!msg.reactionIn && !msg.reactionOut && !msg.starred) return null;
  const pill = "rounded-full border border-black/10 bg-white px-1.5 py-0.5 text-sm leading-none shadow-sm";
  return (
    <span className="mt-1 flex items-center gap-1">
      {msg.reactionIn && <span className={pill} title="From the customer">{msg.reactionIn}</span>}
      {msg.reactionOut && <span className={`${pill} !bg-emerald-50`} title="From you">{msg.reactionOut}</span>}
      {msg.starred && <Star size={13} className="fill-amber-400 text-amber-500" aria-label="Starred" />}
    </span>
  );
}

/** Above the message box while one message is being answered. */
export function ReplyBar({ msg, who, onClose }: { msg: ToolMessage; who: string; onClose: () => void }) {
  return (
    <div className="mb-2 flex items-start gap-2 rounded-xl border-l-4 border-emerald-500 bg-white px-3 py-2 shadow-sm">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold text-emerald-800">Reply to {msg.direction === "out" ? "your message" : who || "the customer"}</p>
        <p className="truncate text-[13px] text-gray-600">{shortText(msg)}</p>
      </div>
      <button type="button" onClick={onClose} aria-label="Don't reply to this message" className="rounded-full p-1 text-gray-500 hover:bg-gray-100"><X size={15} /></button>
    </div>
  );
}

/** Finds words in the open chat; the newest place first, like WhatsApp. */
export function ChatFind({ messages, onShow, onClose }: { messages: ToolMessage[]; onShow: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  // -1 = nothing shown yet; the first Enter goes to the newest
  const [at, setAt] = useState(-1);
  const word = q.trim().toLowerCase();
  const hits = word.length < 2 ? [] : messages.filter((m) => `${m.text || ""} ${m.templateBodyText || ""}`.toLowerCase().includes(word)).map((m) => m._id).reverse();
  const go = (n: number, list = hits) => {
    if (!list.length) return;
    const i = (n + list.length) % list.length;
    setAt(i);
    onShow(list[i]);
  };
  const step = "rounded-full p-1.5 text-gray-600 hover:bg-gray-100 disabled:opacity-40";
  return (
    <form onSubmit={(e) => { e.preventDefault(); go(at + 1); }} className="z-20 flex items-center gap-1 border-b border-gray-200 bg-white px-3 py-2">
      <Search size={15} className="shrink-0 text-gray-500" />
      <input
        autoFocus value={q} placeholder="Search in this chat" aria-label="Search in this chat"
        onChange={(e) => {
          setQ(e.target.value);
          setAt(-1);
        }}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
        className="min-w-0 flex-1 bg-transparent px-2 py-1 text-sm outline-none"
      />
      <span role="status" className="shrink-0 text-xs text-gray-600">{word.length < 2 ? "" : hits.length ? (at < 0 ? `${hits.length} found` : `${Math.min(at + 1, hits.length)} of ${hits.length}`) : "Not found"}</span>
      <button type="button" onClick={() => go(at + 1)} disabled={!hits.length} aria-label="Older" className={step}><ChevronUp size={16} /></button>
      <button type="button" onClick={() => go(Math.max(at, 0) - 1)} disabled={!hits.length} aria-label="Newer" className={step}><ChevronDown size={16} /></button>
      <button type="button" onClick={onClose} aria-label="Close search" className={step}><X size={16} /></button>
    </form>
  );
}

export type Hit = { id: string; key: string; phone: string; name: string; text: string; mine: boolean; at: string };
/** Messages of all chats: found words, or the starred ones. */
export function MessageHits({ number, q, starred, onOpen }: { number: string; q: string; starred?: boolean; onOpen: (h: Hit) => void }) {
  const [state, setState] = useState<{ key: string; hits: Hit[]; error: string } | null>(null);
  const word = q.trim();
  const key = starred ? `*${number}` : `${number}:${word}`;
  const wanted = !!number && (starred || word.length >= 3);
  useEffect(() => {
    if (!wanted) return;
    let stop = false;
    const t = setTimeout(() => {
      call<{ success: boolean; hits: Hit[] }>(`/api/chat/find?number=${encodeURIComponent(number)}&${starred ? "starred=1" : `q=${encodeURIComponent(word)}`}`).then(
        (r) => !stop && setState({ key, hits: r.hits, error: "" }),
        (e) => !stop && setState({ key, hits: [], error: errorText(e) }),
      );
    }, starred ? 0 : 450);
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, [key, wanted, number, word, starred]);
  if (!wanted) return null;
  const now = state?.key === key ? state : null;
  const part = (t: string) => {
    const i = starred ? -1 : t.toLowerCase().indexOf(word.toLowerCase());
    if (i < 0) return t;
    const from = Math.max(0, i - 40);
    return <>{from > 0 && "…"}{t.slice(from, i)}<mark className="rounded bg-amber-200 text-gray-900">{t.slice(i, i + word.length)}</mark>{t.slice(i + word.length)}</>;
  };
  return (
    <section className="border-t border-gray-100">
      <h4 className="bg-gray-50 px-4 py-1.5 text-xs font-bold text-gray-600">{starred ? "Starred messages" : "Messages"}{now?.hits.length ? ` (${now.hits.length}${!starred && now.hits.length >= 40 ? ", the newest" : ""})` : ""}</h4>
      {!now ? <p className="flex justify-center py-4"><Loader2 size={18} className="animate-spin text-emerald-600" /></p>
        : now.error ? <p role="alert" className="px-4 py-3 text-sm text-red-700">{now.error}</p>
        : !now.hits.length ? <p className="px-4 py-3 text-sm text-gray-500">{starred ? "No starred messages yet. Use the ⋮ button next to a message." : "No message with these words."}</p>
        : now.hits.map((h) => (
          <button key={h.id} type="button" onClick={() => onOpen(h)} className="block w-full border-b border-gray-50 px-4 py-2.5 text-left hover:bg-gray-50">
            <span className="flex items-baseline justify-between gap-2"><b className="truncate text-sm font-semibold text-gray-900">{h.name || `+${h.phone}`}</b><span className="shrink-0 text-[11px] text-gray-500">{new Date(h.at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit" })}</span></span>
            <span className="line-clamp-2 break-words text-[13px] text-gray-600">{h.mine && <span className="font-semibold">You: </span>}{part(h.text)}</span>
          </button>
        ))}
    </section>
  );
}
