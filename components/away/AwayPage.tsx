"use client";

import { useEffect, useState } from "react";
import { Loader2, Moon } from "lucide-react";
import { toast } from "react-toastify";
import { call } from "@/components/chat/ChatTools";
import PageHeader from "@/components/ui/PageHeader";
import Shell, { card, field, label, mainBtn } from "@/components/ui/Shell";
import Switch from "@/components/ui/Switch";
import { businessHours } from "@/lib/workflow-logic";

type Day = { enabled: boolean; open: string; close: string };
type Options = { awayOn: boolean; awayText: string; awayZone: string; awayDays: Record<string, Day>; awayUntil: string | null };
const DAYS: [string, string][] = [["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]];
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const zones = () => { try { return Intl.supportedValuesOf("timeZone"); } catch { return ["Asia/Kolkata"]; } };

export default function AwayPage() {
  const [o, setO] = useState<Options | null>(null);
  const [canEdit, setCanEdit] = useState(true);
  const [busy, setBusy] = useState(false);
  const [allZones, setZones] = useState<string[]>([]);
  useEffect(() => {
    call<{ success: boolean; options: Options; canEdit: boolean }>("/api/chat-options").then((r) => { setO(r.options); setCanEdit(r.canEdit); setZones([...new Set(["Asia/Kolkata", r.options.awayZone, ...zones()])]); }).catch((e) => toast.error(e.message));
  }, []);
  const save = async (part: Partial<Options>) => {
    setBusy(true);
    try {
      const r = await call<{ success: boolean; options: Options }>("/api/chat-options", "PUT", part);
      setO((x) => ({ ...x!, ...Object.fromEntries(Object.keys(part).map((k) => [k, r.options[k as keyof Options]])) }));
      toast.success("Saved");
    } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  };
  const setDay = (d: string, change: Partial<Day>) => setO((x) => x && { ...x, awayDays: { ...x.awayDays, [d]: { ...x.awayDays[d], ...change } } });
  const holiday = !!o?.awayUntil && new Date(o.awayUntil) > new Date();
  const closed = !!o && (holiday || businessHours({ timezone: o.awayZone, days: o.awayDays }) === "closed");
  const time = "rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-900 disabled:opacity-50";
  return (
    <Shell loading={!o}>
      {o && (
        <>
          <PageHeader icon={Moon} title="Away Message" description="When you are closed, customers get an answer at once." />
          <section className={`${card} space-y-3`}>
            <Switch on={o.awayOn} disabled={busy || !canEdit} onChange={(awayOn) => save({ awayOn })} label="Send the away message" hint="Only when no workflow and no AI Agent answers. Each customer gets it at most once in 8 hours." />
            <p className={`rounded-xl px-4 py-3 text-sm font-semibold ${!o.awayOn ? "bg-slate-100 text-slate-700" : closed ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-900"}`}>{!o.awayOn ? "Switched off" : closed ? "You are closed right now, so it is being sent." : "You are open right now, so nothing is sent."}</p>
          </section>
          <form onSubmit={(e) => { e.preventDefault(); save({ awayText: o.awayText, awayZone: o.awayZone, awayDays: o.awayDays, awayUntil: o.awayUntil }); }}>
            <fieldset disabled={busy || !canEdit} className="grid items-start gap-6 lg:grid-cols-2">
              <section className={card}>
                <h2 className="font-bold">Opening hours</h2>
                <ul className="mt-2 divide-y divide-slate-100">
                  {DAYS.map(([d, name]) => {
                    const v = o.awayDays[d];
                    return (
                      <li key={d} className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 py-2">
                        <label className="flex w-32 items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={v.enabled} onChange={(e) => setDay(d, { enabled: e.target.checked })} className="h-4 w-4 accent-emerald-600" /> {name}</label>
                        {v.enabled ? <span className="flex items-center gap-2 text-sm text-slate-600"><input type="time" required aria-label={`${name}, open from`} value={v.open} onChange={(e) => setDay(d, { open: e.target.value })} className={time} /> to <input type="time" required aria-label={`${name}, open until`} value={v.close} onChange={(e) => setDay(d, { close: e.target.value })} className={time} /></span> : <span className="text-sm text-slate-600">Closed</span>}
                      </li>
                    );
                  })}
                </ul>
                <label className={`${label} mt-3`}>Time zone<select value={o.awayZone} onChange={(e) => setO({ ...o, awayZone: e.target.value })} className={field}>{allZones.map((z) => <option key={z}>{z}</option>)}</select></label>
              </section>
              <section className={`${card} space-y-4`}>
                <label className={label}>Message<textarea rows={4} maxLength={1000} value={o.awayText} onChange={(e) => setO({ ...o, awayText: e.target.value })} className={field} /></label>
                <label className={label}>Holiday: closed until (if you like)<input type="datetime-local" value={o.awayUntil ? local(new Date(o.awayUntil)) : ""} onChange={(e) => setO({ ...o, awayUntil: e.target.value ? new Date(e.target.value).toISOString() : null })} className={field} /></label>
                {o.awayUntil && <button type="button" onClick={() => setO({ ...o, awayUntil: null })} className="text-xs font-semibold text-emerald-700 hover:underline">No holiday</button>}
                {canEdit ? <button className={`${mainBtn} w-full`}>{busy && <Loader2 size={14} className="animate-spin" />} Save</button> : <p className="text-xs text-slate-600">Only the main account can change this.</p>}
              </section>
            </fieldset>
          </form>
        </>
      )}
    </Shell>
  );
}
