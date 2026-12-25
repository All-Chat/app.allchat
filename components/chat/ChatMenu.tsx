"use client";

/** Live Chat header: Done or Open, and a menu to download the chat or block the customer. */
import { useEffect, useRef, useState } from "react";
import { AlarmClock, Ban, Check, CheckCircle2, FileSpreadsheet, FileText, Info, Keyboard, Loader2, MailOpen, MoreVertical, Pin, PinOff, RotateCcw, Search, Star, TicketCheck } from "lucide-react";
import { toast } from "react-toastify";
import { call } from "@/components/chat/ChatTools";

export function DoneButton({ done, busy, onClick }: { done: boolean; busy: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={busy} title={done ? "Put this chat back to Open" : "Mark this chat as Done"} className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold disabled:opacity-60 ${done ? "border-slate-300 bg-white text-slate-700 hover:bg-slate-50" : "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700"}`}>
      {busy ? <Loader2 size={13} className="animate-spin" /> : done ? <RotateCcw size={13} /> : <Check size={13} />} {done ? "Open again" : "Done"}
    </button>
  );
}

export function ChatMenu({ phone, number, name, blocked, pinned, onInfo, onBlock, onPin, onFind, onUnread, onRate, onTicket, onLater, onKeys }: {
  phone: string; number: string; name: string; blocked: boolean; pinned: boolean; onInfo: () => void; onBlock: () => Promise<void>; onPin: () => Promise<void>; onFind: () => void; onUnread: () => Promise<void>; onRate: () => Promise<void>; onTicket: () => void; onLater: () => void; onKeys: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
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

  const download = async (type: "text" | "excel") => {
    setBusy(type);
    try {
      const r = await fetch(`/api/chat/download?phone=${phone}&number=${encodeURIComponent(number)}&type=${type}`);
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || "The chat could not be downloaded.");
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `Chat-${phone}.${type === "excel" ? "xlsx" : "txt"}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setOpen(false);
    } catch (e) {
      toast.error((e as Error).message);
    }
    setBusy("");
  };
  const block = async () => {
    if (!blocked && !window.confirm(`Block ${name}? They can't write to or call this WhatsApp number any more, and get no messages from it. You can unblock them later.`)) return;
    setBusy("block");
    await onBlock();
    setBusy("");
    setOpen(false);
  };
  const item = "flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50";
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="More for this chat" title="More" className="rounded-full p-2 transition-colors hover:bg-gray-200 md:p-2.5"><MoreVertical className="h-5 w-5" /></button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-1 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white py-1.5 shadow-xl">
          <button type="button" onClick={() => { onInfo(); setOpen(false); }} className={item}><Info size={16} /> Customer details</button>
          <button type="button" onClick={() => { onFind(); setOpen(false); }} className={item}><Search size={16} /> Search in this chat</button>
          <button type="button" disabled={!!busy} onClick={async () => { setBusy("pin"); await onPin(); setBusy(""); setOpen(false); }} className={item}>{busy === "pin" ? <Loader2 size={16} className="animate-spin" /> : pinned ? <PinOff size={16} /> : <Pin size={16} />} {pinned ? "Unpin this chat" : "Pin this chat to the top"}</button>
          <button type="button" disabled={!!busy} onClick={async () => { setOpen(false); await onUnread(); }} className={item}><MailOpen size={16} /> Mark as unread</button>
          <button type="button" onClick={() => { onLater(); setOpen(false); }} className={item}><AlarmClock size={16} /> Remind me later</button>
          <button type="button" onClick={() => { onTicket(); setOpen(false); }} className={item}><TicketCheck size={16} /> Make a ticket</button>
          <button type="button" disabled={!!busy} onClick={async () => { setBusy("rate"); await onRate(); setBusy(""); setOpen(false); }} className={item}>{busy === "rate" ? <Loader2 size={16} className="animate-spin" /> : <Star size={16} />} Ask for a rating</button>
          <button type="button" disabled={!!busy} onClick={() => download("text")} className={item}>{busy === "text" ? <Loader2 size={16} className="animate-spin" /> : <FileText size={16} />} Download as text</button>
          <button type="button" disabled={!!busy} onClick={() => download("excel")} className={item}>{busy === "excel" ? <Loader2 size={16} className="animate-spin" /> : <FileSpreadsheet size={16} />} Download as Excel</button>
          <button type="button" onClick={() => { onKeys(); setOpen(false); }} className={`${item} max-md:hidden`}><Keyboard size={16} /> Shortcuts</button>
          <button type="button" disabled={!!busy} onClick={block} className={`${item} border-t border-slate-100 ${blocked ? "" : "!text-red-600"}`}>{busy === "block" ? <Loader2 size={16} className="animate-spin" /> : blocked ? <CheckCircle2 size={16} /> : <Ban size={16} />} {blocked ? "Unblock customer" : "Block customer"}</button>
        </div>
      )}
    </div>
  );
}

export const setChatState = (phone: string, number: string, action: "done" | "open" | "block" | "unblock" | "pin" | "unpin" | "read" | "unread" | "later" | "now", name = "", more: Record<string, unknown> = {}) => call<{ success: boolean; asked?: boolean }>("/api/chat/state", "POST", { phone, number, action, name, ...more });

