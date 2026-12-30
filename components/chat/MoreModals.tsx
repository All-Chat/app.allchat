"use client";

/** Live Chat windows: buttons to tap, forward a message, remind me later, message details, shortcuts, and photos in full size. */
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Search, X } from "lucide-react";
import { downloadFile } from "@/lib/download-file";
import { toast } from "react-toastify";
import { call } from "@/components/chat/ChatTools";
import { Box, field, label } from "@/components/chat/ShareModals";

type Target = { phone: string; number: string; open24: boolean; onClose: () => void; onSent: () => void };

export function ChoicesModal({ phone, number, open24, onClose, onSent, text: first }: Target & { text: string }) {
  const [text, setText] = useState(first);
  const [choices, setChoices] = useState(["", "", ""]);
  const real = choices.map((c) => c.trim()).filter(Boolean), short = real.length <= 3, most = short ? 20 : 24, long = real.find((c) => c.length > most);
  return (
    <Box title="Message with buttons" sub="The customer taps instead of typing" open24={open24} onClose={onClose} ready={!!text.trim() && real.length > 0 && !long} onSend={async () => { await call("/api/chat/choices", "POST", { phone, number, text, choices: real }); toast.success("Sent"); onSent(); }}>
      <label className={label}>Message<textarea autoFocus rows={3} maxLength={1024} value={text} onChange={(e) => setText(e.target.value)} placeholder="Which time suits you?" className={field} /></label>
      <p className={label}>Buttons</p>
      {choices.map((c, i) => <input key={i} value={c} maxLength={24} aria-label={`Button ${i + 1}`} placeholder={i === 0 ? "Morning" : i === 1 ? "Afternoon" : `Button ${i + 1}`} onChange={(e) => setChoices((l) => l.map((x, k) => (k === i ? e.target.value : x)))} className={field} />)}
      {choices.length < 10 && <button type="button" onClick={() => setChoices([...choices, ""])} className="mt-2 text-xs font-bold text-emerald-700 hover:underline">Add another</button>}
      <p className={`mt-2 text-xs ${long ? "text-red-700" : "text-gray-600"}`}>{long ? `“${long}” is too long. Up to 3 buttons can have 20 letters.` : short ? "Up to 3 are shown as buttons, more as a list." : "Shown as a list with the button “Choose”."}</p>
    </Box>
  );
}

export function ForwardModal({ id, phone, number, chats, onClose, onSent }: { id: string; phone: string; number: string; chats: { phone: string; name: string }[]; onClose: () => void; onSent: () => void }) {
  const [q, setQ] = useState("");
  const [to, setTo] = useState<string[]>([]);
  const find = q.trim().toLowerCase(), list = chats.filter((c) => c.phone !== phone && (!find || `${c.name} ${c.phone}`.toLowerCase().includes(find)));
  return (
    <Box title="Forward" sub="Only to customers who wrote in the last 24 hours" button={to.length ? `Forward to ${to.length}` : "Forward"} open24 onClose={onClose} ready={to.length > 0} onSend={async () => {
      const r = await call<{ success: boolean; sent: number; failed: { phone: string; why: string }[] }>("/api/chat/forward", "POST", { id, phone, number, to });
      toast.success(`Forwarded to ${r.sent}`);
      if (r.failed.length) toast.warn(`Not sent to ${r.failed.map((f) => `+${f.phone} (${f.why})`).join(", ")}`, { autoClose: 9000 });
      onSent();
    }}>
      <div className="relative mt-3"><Search size={15} className="absolute left-3 top-3 text-gray-500" /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your chats" aria-label="Search your chats" className={`${field} !mt-0 !pl-9`} /></div>
      <div className="mt-2 max-h-64 space-y-0.5 overflow-y-auto">
        {list.slice(0, 60).map((c) => { const on = to.includes(c.phone); return <label key={c.phone} className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm ${on ? "bg-emerald-50" : "hover:bg-gray-50"}`}><input type="checkbox" checked={on} disabled={!on && to.length >= 10} onChange={() => setTo(on ? to.filter((p) => p !== c.phone) : [...to, c.phone])} className="h-4 w-4 accent-emerald-600" /><span className="min-w-0 truncate"><b className="font-semibold text-gray-900">{c.name}</b></span></label>; })}
        {!list.length && <p className="py-4 text-center text-sm text-gray-600">No chat found.</p>}
      </div>
    </Box>
  );
}

const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
export function LaterModal({ name, onClose, onSave }: { name: string; onClose: () => void; onSave: (until: string, note: string) => Promise<void> }) {
  const at = (days: number, hour: number) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d; };
  const [when, setWhen] = useState(() => local(at(1, 10)));
  const [note, setNote] = useState("");
  const quick: [string, () => Date][] = [["In 1 hour", () => new Date(Date.now() + 3600_000)], ["In 3 hours", () => new Date(Date.now() + 3 * 3600_000)], ["Tomorrow 10 AM", () => at(1, 10)], ["In 3 days", () => at(3, 10)], ["Next week", () => at(7, 10)]];
  return (
    <Box title="Remind me later" sub={`${name}. Until then the chat waits under “Later”.`} button="Remind me" open24 onClose={onClose} ready={!!when} onSend={() => onSave(new Date(when).toISOString(), note)}>
      <div className="mt-3 flex flex-wrap gap-1.5">{quick.map(([t, get]) => <button key={t} type="button" onClick={() => setWhen(local(get()))} className="rounded-full border border-gray-200 px-3 py-1 text-xs font-semibold text-gray-700 hover:border-emerald-400">{t}</button>)}</div>
      <label className={label}>Day and time<input type="datetime-local" value={when} min={local(new Date())} onChange={(e) => setWhen(e.target.value)} className={field} /></label>
      <label className={label}>What for? (only you see this)<input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Ask if the parcel arrived" className={field} /></label>
    </Box>
  );
}

type InfoMsg = { direction: string; status?: string; error?: string; createdAt?: string; byName?: string; source?: string; messageType?: string; templateName?: string };
const FROM: Record<string, string> = { workflow: "a workflow", "phone-app": "the WhatsApp Business app", away: "the away message", campaign: "a campaign", "chat-rating": "the rating question", "chat-quote": "a quotation", "chat-ticket": "a ticket", "chat-payment": "a payment link", "chat-later": "a planned message" };
const STATUS: Record<string, string> = { sent: "Sent, not delivered yet", delivered: "Delivered, not read yet", read: "Read by the customer", failed: "Not delivered", undelivered: "Not delivered", invalid: "Not delivered" };
export function MessageInfo({ msg, onClose }: { msg: InfoMsg; onClose: () => void }) {
  const rows: [string, string][] = [["When", msg.createdAt ? new Date(msg.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : ""], ["From", msg.direction === "in" ? "The customer" : msg.byName || FROM[msg.source || ""] || (msg.templateName ? "a campaign or template" : "your account")], ["State", msg.direction === "out" ? STATUS[msg.status || "sent"] || "Sent" : ""], ["Template", msg.templateName || ""], ["Problem", msg.error || ""]];
  return (
    <Box title="Message details" sub="" button="Close" open24 onClose={onClose} ready onSend={async () => {}}>
      <dl className="mt-3 space-y-2 text-sm">{rows.filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex justify-between gap-6"><dt className="text-gray-600">{k}</dt><dd className="min-w-0 break-words text-right font-medium text-gray-900">{v}</dd></div>)}</dl>
    </Box>
  );
}

export const KEYS: [string, string][] = [["Alt + ↓ / ↑", "Next or previous chat"], ["Alt + D", "Done, or open again"], ["Alt + U", "Mark as unread"], ["Alt + L", "Remind me later"], ["Alt + G", "Give the chat to someone"], ["Alt + N", "Private note"], ["Alt + I", "Customer panel"], ["Alt + F", "Search in this chat"], ["/", "Quick replies, at the start of a message"], ["Enter", "Send. Shift + Enter makes a new line"], ["Alt + K", "This list"]];
export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  return <Box title="Shortcuts" sub="Work faster with the keyboard" button="Close" open24 onClose={onClose} ready onSend={async () => {}}><dl className="mt-3 space-y-2 text-sm">{KEYS.map(([k, v]) => <div key={k} className="flex items-center justify-between gap-4"><dt className="text-gray-700">{v}</dt><dd><kbd className="whitespace-nowrap rounded-md border border-gray-300 bg-gray-50 px-2 py-0.5 text-xs font-semibold text-gray-800">{k}</kbd></dd></div>)}</dl></Box>;
}

/** A photo in full size; arrows go through all photos of the chat. */
export function Lightbox({ src, all, onClose }: { src: string; all: string[]; onClose: () => void }) {
  const [now, setNow] = useState(src);
  const i = all.indexOf(now), go = (n: number) => { const next = all[i + n]; if (i >= 0 && next) setNow(next); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); if (e.key === "ArrowLeft") go(-1); if (e.key === "ArrowRight") go(1); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });
  const b = "absolute flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70 disabled:opacity-30";
  return (
    <div role="dialog" aria-modal="true" aria-label="Photo" onClick={onClose} className="fixed inset-0 z-[95] flex items-center justify-center bg-black/85 p-4">
      {/* eslint-disable-next-line @next/next/no-img-element -- a photo from the chat */}
      <img src={now} alt="" onClick={(e) => e.stopPropagation()} className="max-h-full max-w-full rounded-lg object-contain" />
      <button type="button" onClick={(e) => { e.stopPropagation(); downloadFile(now.startsWith("/api/chat-media") ? `${now}&download=1` : now); }} aria-label="Download the photo" className={`${b} right-20 top-4`}><Download size={20} /></button>
      <button onClick={onClose} aria-label="Close" className={`${b} right-4 top-4`}><X size={20} /></button>
      {all.length > 1 && i >= 0 && <><button disabled={i <= 0} onClick={(e) => { e.stopPropagation(); go(-1); }} aria-label="Older photo" className={`${b} left-4 top-1/2`}><ChevronLeft size={22} /></button><button disabled={i >= all.length - 1} onClick={(e) => { e.stopPropagation(); go(1); }} aria-label="Newer photo" className={`${b} right-4 top-1/2`}><ChevronRight size={22} /></button></>}
    </div>
  );
}
