/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useState } from "react";
import { PartyPopper, Pencil } from "lucide-react";
import { MetaPage, useMetaStatus, useToast, useAccount, api, card, btn, input, AccountSelect, fmtDateTime, Spinner, EmptyState, NoAccounts } from "@/components/meta/MetaUI";

const EMPTY = { id: "", title: "", start: "", end: "" };
/** For <input type="datetime-local">, in this computer's time. */
const local = (v?: string) => {
  if (!v) return "";
  const d = new Date(v);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export default function EventsPage() {
  const { status, loading } = useMetaStatus();
  const [toast, show] = useToast();
  const { accounts, acc, setId } = useAccount(status, "instagram");
  const [events, setEvents] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const accId = acc?.id;

  const load = useCallback(async () => {
    if (!accId) return;
    setError("");
    try {
      setEvents((await api(`/api/meta/events?accountId=${accId}`)).events);
    } catch (e: any) {
      setEvents([]);
      setError(e.message);
    }
  }, [accId]);
  useEffect(() => {
    setEvents(null);
    setF(EMPTY);
    load();
  }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/meta/events", {
        method: "POST",
        json: { accountId: accId, id: f.id || undefined, title: f.title, start: new Date(f.start).toISOString(), end: f.end ? new Date(f.end).toISOString() : undefined },
      });
      show(f.id ? "Event changed." : "Event made.");
      setF(EMPTY);
      load();
    } catch (err: any) {
      show(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <MetaPage icon={PartyPopper} title="Instagram Events" description="Make an event (sale, launch, live show) that people can ask a reminder for." status={status} loading={loading} permission="publish">
      {toast}
      {!acc ? (
        <NoAccounts platform="instagram" />
      ) : (
        <>
          <AccountSelect accounts={accounts} value={acc.id} onChange={setId} />
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <form onSubmit={save} className={`${card} space-y-4 p-5`}>
              <h3 className="font-semibold text-slate-900">{f.id ? "Change event" : "New event"}</h3>
              <label className="block text-sm font-semibold text-slate-700">
                Name
                <input required maxLength={100} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="New Year Sale" className={`${input} mt-1 font-normal`} />
              </label>
              <label className="block text-sm font-semibold text-slate-700">
                Starts
                <input required type="datetime-local" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} className={`${input} mt-1 font-normal`} />
              </label>
              <label className="block text-sm font-semibold text-slate-700">
                Ends (optional)
                <input type="datetime-local" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} className={`${input} mt-1 font-normal`} />
              </label>
              <p className="text-xs text-slate-500">People who ask for a reminder get one a day before, 15 minutes before and at the start. Use the event in Meta Ads Manager to show it in a reminder ad.</p>
              <div className="flex gap-2">
                <button disabled={busy} className={btn.primary}>{busy && <Spinner />} {f.id ? "Save" : "Make event"}</button>
                {f.id && <button type="button" onClick={() => setF(EMPTY)} className={btn.secondary}>Cancel</button>}
              </div>
            </form>
            <section className={card}>
              <h3 className="border-b border-slate-100 px-5 py-4 font-semibold text-slate-900">Coming events</h3>
              {error && <p role="alert" className="px-5 py-4 text-sm text-rose-600">{error}</p>}
              {!events ? (
                <div className="flex justify-center py-10"><Spinner className="h-5 w-5 text-emerald-600" /></div>
              ) : !events.length ? (
                !error && <EmptyState icon={PartyPopper} title="No events yet" text="Only events made here or in Ads Manager are listed." />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {events.map((e) => (
                    <li key={e.id} className="flex items-center gap-3 px-5 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-800">{e.title}</p>
                        <p className="text-xs text-slate-500">{fmtDateTime(e.start_time)}{e.end_time ? ` to ${fmtDateTime(e.end_time)}` : ""}</p>
                      </div>
                      <button onClick={() => setF({ id: String(e.id), title: e.title || "", start: local(e.start_time), end: local(e.end_time) })} className={btn.ghost}>
                        <Pencil className="h-3.5 w-3.5" /> Change
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </MetaPage>
  );
}
