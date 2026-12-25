"use client";

/** Live Chat, left side: start a new chat, choose whose chats and which tag, and do something with many chats at once. */
import { useEffect, useState } from "react";
import { CheckCheck, CheckCircle2, Loader2, MailOpen, Tag, UserPlus, X } from "lucide-react";
import { toast } from "react-toastify";
import CountrySelect, { useCountries } from "@/components/CountryCode";
import { call } from "@/components/chat/ChatTools";
import { Box, field, label } from "@/components/chat/ShareModals";
import { fullNumber, numberOk } from "@/lib/phone";

export type Member = { id: string; name: string; main: boolean };
/** The team is asked once for the whole page. */
export function useTeam() {
  const [team, setTeam] = useState<{ me: string; list: Member[] }>({ me: "", list: [] });
  useEffect(() => { call<{ success: boolean; me: string; team: Member[] }>("/api/chat/assign").then((r) => setTeam({ me: r.me, list: r.team })).catch(() => {}); }, []);
  return team;
}

export function NewChatModal({ onClose, onOpen }: { onClose: () => void; onOpen: (phone: string) => void }) {
  const { countries, code, setCode } = useCountries();
  const [phone, setPhone] = useState("");
  const full = fullNumber(phone, code);
  return (
    <Box title="New chat" sub="Write to someone who is not in the list yet" button="Open the chat" open24 onClose={onClose} ready={numberOk(full)} onSend={async () => onOpen(full)}>
      <label className={label}>Country<CountrySelect value={code} onChange={setCode} countries={countries} className={field} /></label>
      <label className={label}>WhatsApp number<input autoFocus inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" className={field} /></label>
      <p className="mt-3 text-xs text-gray-600">WhatsApp lets you start only with an approved template. After the customer answers you can write freely.</p>
    </Box>
  );
}

export function AssignModal({ team, me, now, name, onClose, onPick }: { team: Member[]; me: string; now: string; name: string; onClose: () => void; onPick: (id: string) => Promise<void> }) {
  const [to, setTo] = useState(now);
  return (
    <Box title="Who takes care of it?" sub={name} button="Save" open24 onClose={onClose} ready={to !== now} onSend={() => onPick(to)}>
      <div className="mt-3 max-h-72 space-y-1 overflow-y-auto">
        {[{ id: "", name: "Nobody" }, ...team].map((m) => <label key={m.id || "-"} className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm ${to === m.id ? "bg-emerald-50 font-semibold" : "hover:bg-gray-50"}`}><input type="radio" name="who" checked={to === m.id} onChange={() => setTo(m.id)} className="accent-emerald-600" />{m.name}{m.id === me && m.id ? " (you)" : ""}</label>)}
      </div>
      {team.length < 2 && <p className="mt-2 text-xs text-gray-600">Add team members under Team → Users.</p>}
    </Box>
  );
}

export function BulkBar({ phones, number, team, tags, onAll, onClose, onDone }: { phones: string[]; number: string; team: Member[]; tags: string[]; onAll: () => void; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const run = async (action: string, value = "") => {
    setBusy(true);
    try { const r = await call<{ success: boolean; count: number }>("/api/chat/bulk", "POST", { number, phones, action, value }); toast.success(`${r.count} chat${r.count === 1 ? "" : "s"} changed`); onDone(); } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  };
  const off = busy || !phones.length, b = "flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50";
  const pick = `${b} max-w-36 appearance-none`;
  return (
    <div className="border-b border-emerald-200 bg-emerald-50 px-3 py-2">
      <div className="mb-2 flex items-center gap-3 text-xs"><b className="text-emerald-900">{phones.length} chosen</b><button onClick={onAll} className="font-semibold text-emerald-800 underline">All in the list</button>{busy && <Loader2 size={14} className="animate-spin" />}<button onClick={onClose} aria-label="Stop choosing" className="ml-auto rounded p-1 hover:bg-emerald-100"><X size={15} /></button></div>
      <div className="flex flex-wrap gap-1.5">
        <button disabled={off} onClick={() => run("done")} className={b}><CheckCircle2 size={13} /> Done</button>
        <button disabled={off} onClick={() => run("read")} className={b}><CheckCheck size={13} /> Read</button>
        <button disabled={off} onClick={() => run("unread")} className={b}><MailOpen size={13} /> Unread</button>
        {team.length > 1 && <label className="relative"><span className="sr-only">Give to</span><UserPlus size={13} className="pointer-events-none absolute left-2 top-2 text-gray-600" /><select disabled={off} value="-" onChange={(e) => run("assign", e.target.value)} className={`${pick} !pl-7`}><option value="-" disabled>Give to…</option><option value="">Nobody</option>{team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
        <label className="relative"><span className="sr-only">Add a tag</span><Tag size={13} className="pointer-events-none absolute left-2 top-2 text-gray-600" /><select disabled={off} value="-" onChange={(e) => { const v = e.target.value === "+" ? window.prompt("Name of the new tag") || "" : e.target.value; if (v) run("tag", v); }} className={`${pick} !pl-7`}><option value="-" disabled>Add tag…</option><option value="+">New tag…</option>{tags.map((t) => <option key={t}>{t}</option>)}</select></label>
      </div>
    </div>
  );
}
