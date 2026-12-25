"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, SlidersHorizontal } from "lucide-react";
import { toast } from "react-toastify";
import { call } from "@/components/chat/ChatTools";
import { useTeam } from "@/components/chat/ListTools";
import PageHeader from "@/components/ui/PageHeader";
import Shell, { card, field, label, mainBtn } from "@/components/ui/Shell";
import Switch from "@/components/ui/Switch";

type Options = {
  shareOn: boolean; shareMode: "turn" | "least"; shareTo: string[]; shareOnline: boolean; shareAgain: boolean; readTicks: boolean; showTyping: boolean; autoDoneDays: number;
  ticketHours: number; ticketUrgentHours: number; capOn: boolean; capMost: number; capDays: number; dailyOn: boolean; dailyHour: number; dailyNote: string;
};
const num = `${field} !mt-0 !w-20 text-center`;
const hour = (h: number) => new Date(2026, 0, 1, h).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

export default function ChatSettingsPage() {
  const [o, setO] = useState<Options | null>(null);
  const [canEdit, setCanEdit] = useState(true);
  const [busy, setBusy] = useState(false);
  const team = useTeam();
  useEffect(() => { call<{ success: boolean; options: Options; canEdit: boolean }>("/api/chat-options").then((r) => { setO(r.options); setCanEdit(r.canEdit); }).catch((e) => toast.error(e.message)); }, []);
  const save = async (part: Partial<Options>) => {
    setBusy(true);
    try {
      const r = await call<{ success: boolean; options: Options }>("/api/chat-options", "PUT", part);
      setO((x) => ({ ...x!, ...Object.fromEntries([...Object.keys(part), "dailyNote"].map((k) => [k, r.options[k as keyof Options]])) }));
      toast.success("Saved");
    } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  };
  const off = busy || !canEdit, set = (part: Partial<Options>) => setO((x) => x && { ...x, ...part });
  const others = team.list.filter((m) => !m.main), pickable = team.list;
  const saveBtn = (part: Partial<Options>) => <button type="button" disabled={off} onClick={() => save(part)} className={mainBtn}>{busy && <Loader2 size={14} className="animate-spin" />} Save</button>;
  return (
    <Shell loading={!o}>
      {o && (
        <>
          <PageHeader icon={SlidersHorizontal} title="Chat Settings" description="How your team works with chats, tickets and offers." />
          {!canEdit && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">Only the main account can change these settings.</p>}
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <section className={`${card} space-y-4`}>
              <h2 className="font-bold">Share new chats</h2>
              <Switch on={o.shareOn} disabled={off} onChange={(shareOn) => save({ shareOn })} label="Give every new chat to a team member by itself" hint="Chats that already have a person stay with them." />
              {o.shareOn && (
                <>
                  {others.length === 0 && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">Add team members first, under <Link href="/tenant/users" className="font-semibold underline">Team → Users</Link>.</p>}
                  <label className={label}>Who is next?<select disabled={off} value={o.shareMode} onChange={(e) => save({ shareMode: e.target.value as "turn" })} className={field}><option value="turn">One after another</option><option value="least">The person with the fewest open chats</option></select></label>
                  <fieldset disabled={off}><legend className={label}>Who gets chats? (nobody ticked = everyone except the main account)</legend><div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-2">{pickable.map((m) => <label key={m.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={o.shareTo.includes(m.id)} onChange={(e) => save({ shareTo: e.target.checked ? [...o.shareTo, m.id] : o.shareTo.filter((x) => x !== m.id) })} className="h-4 w-4 accent-emerald-600" /> {m.name}</label>)}</div></fieldset>
                  <Switch on={o.shareOnline} disabled={off} onChange={(shareOnline) => save({ shareOnline })} label="Only people who have AllChat open" hint="When nobody is there, the chat waits for the next message." />
                  <Switch on={o.shareAgain} disabled={off} onChange={(shareAgain) => save({ shareAgain })} label="Share finished chats again" hint="After “Done”, the next message goes to the next person." />
                </>
              )}
            </section>
            <section className={`${card} space-y-4`}>
              <h2 className="font-bold">What the customer sees</h2>
              <Switch on={o.readTicks} disabled={off} onChange={(readTicks) => save({ readTicks })} label="Blue ticks when you read a message" />
              <Switch on={o.showTyping} disabled={off} onChange={(showTyping) => save({ showTyping })} label="“typing…” while you write" hint="WhatsApp shows blue ticks together with it." />
              <h2 className="border-t border-slate-100 pt-4 font-bold">Quiet chats</h2>
              <div className="flex flex-wrap items-center gap-2 text-sm">Mark a chat as Done after <input type="number" min={0} max={365} disabled={off} aria-label="Days" value={o.autoDoneDays} onChange={(e) => set({ autoDoneDays: Number(e.target.value) })} className={num} /> days without a message {saveBtn({ autoDoneDays: o.autoDoneDays })}</div>
              <p className="text-xs text-slate-600">0 = never. It opens again when the customer writes.</p>
            </section>
            <section className={`${card} space-y-4`}>
              <h2 className="font-bold">Late tickets</h2>
              <div className="flex flex-wrap items-center gap-2 text-sm">Warn us when a ticket is open for <input type="number" min={0} max={720} disabled={off} aria-label="Hours" value={o.ticketHours} onChange={(e) => set({ ticketHours: Number(e.target.value) })} className={num} /> hours</div>
              <div className="flex flex-wrap items-center gap-2 text-sm">Urgent tickets already after <input type="number" min={1} max={720} disabled={off || !o.ticketHours} aria-label="Hours for urgent tickets" value={o.ticketUrgentHours} onChange={(e) => set({ ticketUrgentHours: Number(e.target.value) })} className={num} /> hours</div>
              <p className="text-xs text-slate-600">0 = no warning. The person who takes care of it and the main account are told.</p>
              {saveBtn({ ticketHours: o.ticketHours, ticketUrgentHours: o.ticketUrgentHours })}
            </section>
            <section className={`${card} space-y-4`}>
              <h2 className="font-bold">Not too many offers</h2>
              <Switch on={o.capOn} disabled={off} onChange={(capOn) => save({ capOn, capMost: o.capMost, capDays: o.capDays })} label="Limit the offers for each customer" hint="Too many offers make people block you, and WhatsApp then limits your number." />
              <div className="flex flex-wrap items-center gap-2 text-sm">At most <input type="number" min={1} max={50} disabled={off} aria-label="Offers" value={o.capMost} onChange={(e) => set({ capMost: Number(e.target.value) })} className={num} /> marketing campaigns in <input type="number" min={1} max={90} disabled={off} aria-label="Days" value={o.capDays} onChange={(e) => set({ capDays: Number(e.target.value) })} className={num} /> days {saveBtn({ capMost: o.capMost, capDays: o.capDays })}</div>
              <p className="text-xs text-slate-600">Who already got enough is left out and costs nothing. The campaign report shows them. Order messages and login codes always go out.</p>
            </section>
            <section className={`${card} space-y-4 lg:col-span-2`}>
              <h2 className="font-bold">Daily summary for the owner</h2>
              <Switch on={o.dailyOn} disabled={off} onChange={(dailyOn) => save({ dailyOn })} label="Send me the day on WhatsApp" hint="Chats, who still waits, tickets, orders, payments and ratings of the last 24 hours. It is one message at your normal price for service templates." />
              {o.dailyOn && <label className={`${label} max-w-xs`}>When?<select disabled={off} value={o.dailyHour} onChange={(e) => save({ dailyHour: Number(e.target.value) })} className={field}>{Array.from({ length: 21 }, (_, h) => <option key={h} value={h}>{hour(h)}</option>)}</select></label>}
              {o.dailyOn && <p className="text-xs text-slate-600">It goes to the WhatsApp number in <Link href="/settings#alerts" className="font-semibold text-emerald-700 underline">Settings → Alerts</Link>, with the alert template there.</p>}
              {o.dailyOn && o.dailyNote && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">The last one was not sent: {o.dailyNote}</p>}
            </section>
          </div>
        </>
      )}
    </Shell>
  );
}
