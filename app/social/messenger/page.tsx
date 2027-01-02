/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BellRing, Megaphone, Plus, Send, Square } from "lucide-react";
import { MetaPage, useMetaStatus, useToast, useAccount, api, card, btn, input, AccountSelect, fmtDateTime, fmtMoney, fmtNum, Spinner, EmptyState, NoAccounts, type MetaStatus, type ToastFn } from "@/components/meta/MetaUI";

const label = "block text-sm font-semibold text-slate-700";
const field = `${input} mt-1 font-normal`;
const LANGUAGES = [["en", "English"], ["hi", "Hindi"], ["bn", "Bengali"], ["gu", "Gujarati"], ["kn", "Kannada"], ["ml", "Malayalam"], ["mr", "Marathi"], ["pa", "Punjabi"], ["ta", "Tamil"], ["te", "Telugu"], ["ur", "Urdu"]];
const countBlanks = (t: string) => new Set([...t.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => m[1])).size;

export default function MessengerPage() {
  const { status, loading } = useMetaStatus();
  const [toast, show] = useToast();
  const { accounts, acc, setId } = useAccount(status, "facebook");
  const [tab, setTab] = useState<"offers" | "updates">("offers");

  return (
    <MetaPage icon={BellRing} title="Messenger Offers & Updates" description="Write to your Messenger customers also after the normal reply time is over." status={status} loading={loading}>
      {toast}
      {!acc ? (
        <NoAccounts platform="facebook" />
      ) : (
        <>
          <AccountSelect accounts={accounts} value={acc.id} onChange={setId} />
          <div className="flex gap-2" role="tablist">
            <button role="tab" aria-selected={tab === "offers"} onClick={() => setTab("offers")} className={tab === "offers" ? btn.primary : btn.secondary}><Megaphone className="h-4 w-4" /> Offers (paid)</button>
            <button role="tab" aria-selected={tab === "updates"} onClick={() => setTab("updates")} className={tab === "updates" ? btn.primary : btn.secondary}><BellRing className="h-4 w-4" /> Order & appointment updates</button>
          </div>
          {tab === "offers" ? <Offers key={acc.id} accountId={acc.id} status={status!} show={show} /> : <Updates key={acc.id} accountId={acc.id} show={show} />}
        </>
      )}
    </MetaPage>
  );
}

const NEW_OFFER = { title: "", text: "", imageUrl: "", buttonText: "Shop now", url: "", budget: "" };

function Offers({ accountId, status, show }: { accountId: string; status: MetaStatus; show: ToastFn }) {
  const [people, setPeople] = useState<number | null>(null);
  const [offers, setOffers] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [f, setF] = useState(NEW_OFFER);
  const [act, setAct] = useState(status.defaultAdAccountId || status.adAccounts[0]?.id || "");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const currency = status.adAccounts.find((a) => a.id === act)?.currency || "INR";
  const sending = offers.some((o) => o.status === "sending");

  const load = useCallback(
    async (withPeople: boolean) => {
      try {
        const r = await api(`/api/meta/messenger-offers?accountId=${accountId}${withPeople ? "&people=1" : ""}`);
        setOffers(r.offers);
        if (withPeople) setPeople(r.people);
      } catch (e: any) {
        setError(e.message);
      }
    },
    [accountId],
  );
  useEffect(() => {
    load(false);
    load(true);
  }, [load]);
  useEffect(() => {
    if (!sending) return;
    const t = setInterval(() => !document.hidden && load(false), 5000);
    return () => clearInterval(t);
  }, [sending, load]);

  const upload = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await api("/api/meta/media", { method: "POST", body: fd });
      if (r.kind !== "image") throw new Error("Only photos can be used here.");
      setF((cur) => ({ ...cur, imageUrl: r.url }));
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api("/api/meta/messenger-offers", { method: "POST", json: { accountId, adAccountId: act, ...f, budget: Number(f.budget), agree } });
      show(`Sending to ${fmtNum(r.people)} ${r.people === 1 ? "person" : "people"}.`);
      setF(NEW_OFFER);
      setAgree(false);
      load(false);
    } catch (err: any) {
      show(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const stop = async (id: string) => {
    try {
      await api("/api/meta/messenger-offers", { method: "PATCH", json: { id } });
      show("Stopped. Messages already sent can't be taken back.");
    } catch (e: any) {
      show(e.message, "error");
    }
    load(false);
  };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <form onSubmit={send} className={`${card} space-y-4 p-5`}>
        <h3 className="font-semibold text-slate-900">New offer</h3>
        {error ? (
          <p role="alert" className="text-sm text-rose-600">{error}</p>
        ) : (
          <p className="text-sm text-slate-600">
            {people === null ? "Counting the people who asked for offers…" : `${fmtNum(people)} ${people === 1 ? "person" : "people"} asked for offers from this Page.`} To get more, open a Messenger chat in the{" "}
            <Link href="/social/inbox" className="font-semibold text-emerald-700 underline">Social Inbox</Link> and press &quot;Ask to get offers&quot;.
          </p>
        )}
        {!status.adAccounts.length && <p className="text-sm text-amber-700">Offers are paid from a Meta ad account. Connect one in Social Media → Connected Accounts.</p>}
        <label className={label}>Title<input required maxLength={80} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="20% off this weekend" className={field} /></label>
        <label className={label}>Text (optional)<input maxLength={80} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} placeholder="On all shoes, until Sunday" className={field} /></label>
        <label className={label}>Photo (optional)<input type="file" accept="image/jpeg,image/png" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} className={field} /></label>
        {f.imageUrl && <p className="text-xs text-emerald-700">Photo added. <button type="button" onClick={() => setF({ ...f, imageUrl: "" })} className="underline">Remove</button></p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>Button<input required maxLength={20} value={f.buttonText} onChange={(e) => setF({ ...f, buttonText: e.target.value })} className={field} /></label>
          <label className={label}>Button link<input required type="url" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://" className={field} /></label>
          <label className={label}>
            Ad account that pays
            <select required value={act} onChange={(e) => setAct(e.target.value)} className={field}>
              {status.adAccounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
            </select>
          </label>
          <label className={label}>Spend at most ({currency})<input required type="number" min="1" step="any" value={f.budget} onChange={(e) => setF({ ...f, budget: e.target.value })} className={field} /></label>
        </div>
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 accent-emerald-600" />
          Meta charges this ad account for every delivered message, up to the amount above. I agree.
        </label>
        <button disabled={busy || !agree || !people || !status.can.manageAds} className={btn.primary}>{busy ? <Spinner /> : <Send className="h-4 w-4" />} Send offer</button>
      </form>

      <section className={card}>
        <h3 className="border-b border-slate-100 px-5 py-4 font-semibold text-slate-900">Sent offers</h3>
        {!offers.length ? (
          <EmptyState icon={Megaphone} title="No offers yet" />
        ) : (
          <ul className="divide-y divide-slate-100">
            {offers.map((o) => (
              <li key={o._id} className="px-5 py-3 text-sm">
                <div className="flex items-start gap-2">
                  <p className="min-w-0 flex-1 font-semibold text-slate-800">{o.title}</p>
                  {o.status === "sending" && <button onClick={() => stop(o._id)} className={btn.ghost}><Square className="h-3.5 w-3.5" /> Stop</button>}
                </div>
                <p className="text-xs text-slate-500">{fmtDateTime(o.createdAt)} · at most {fmtMoney(o.budget, o.currency)}</p>
                <p className="mt-1 text-slate-600">
                  {o.status === "sending" ? "Sending" : o.status === "done" ? "Finished" : "Stopped"}: {fmtNum(o.sent)} of {fmtNum(o.total)} sent{o.skipped ? `, ${fmtNum(o.skipped)} can't get it now` : ""}.
                </p>
                {o.note && <p className="mt-1 text-xs text-rose-600">{o.note}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Updates({ accountId, show }: { accountId: string; show: ToastFn }) {
  const [templates, setTemplates] = useState<any[] | null>(null);
  const [chats, setChats] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [making, setMaking] = useState(false);
  const [n, setN] = useState({ name: "", language: "en", text: "", examples: [] as string[] });
  const [pick, setPick] = useState("");
  const [chat, setChat] = useState("");
  const [values, setValues] = useState<string[]>([]);

  const load = useCallback(async () => {
    setError("");
    try {
      setTemplates((await api(`/api/meta/messenger-updates?accountId=${accountId}`)).templates);
    } catch (e: any) {
      setTemplates([]);
      setError(e.message);
    }
  }, [accountId]);
  useEffect(() => {
    load();
    api(`/api/meta/inbox?platform=facebook&accountId=${accountId}`).then((r) => setChats(r.conversations), () => {});
  }, [load, accountId]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const usable = (templates || []).filter((t) => t.usable && t.status === "APPROVED");
  const t = usable.find((x) => x.id === pick);
  const need = countBlanks(n.text);
  const set = (list: string[], i: number, v: string) => Object.assign([...list], { [i]: v });

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <form
        className={`${card} space-y-4 p-5`}
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await api("/api/meta/messenger-updates", { method: "PUT", json: { conversationId: chat, template: t.name, language: t.language, values } });
            show("Update sent.");
            setChat("");
            setValues([]);
          });
        }}
      >
        <h3 className="font-semibold text-slate-900">Send an update</h3>
        <p className="text-sm text-slate-600">For order news, appointments and reminders. Advertising is not allowed here; use Offers for that.</p>
        <label className={label}>
          Customer
          <select required value={chat} onChange={(e) => setChat(e.target.value)} className={field}>
            <option value="">Choose a Messenger chat</option>
            {chats.map((c) => <option key={c.id} value={c.id}>{c.participantName}</option>)}
          </select>
        </label>
        <label className={label}>
          Template
          <select required value={pick} onChange={(e) => (setPick(e.target.value), setValues([]))} className={field}>
            <option value="">Choose a template</option>
            {usable.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.language})</option>)}
          </select>
        </label>
        {t && <p className="whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{t.text.replace(/\{\{\s*(\d+)\s*\}\}/g, (all: string, i: string) => values[Number(i) - 1] || all)}</p>}
        {t && Array.from({ length: t.blanks }, (_, i) => (
          <label key={i} className={label}>{`Blank {{${i + 1}}}`}<input required value={values[i] || ""} onChange={(e) => setValues(set(values, i, e.target.value))} className={field} /></label>
        ))}
        <button disabled={busy || !t || !chat} className={btn.primary}>{busy ? <Spinner /> : <Send className="h-4 w-4" />} Send update</button>
      </form>

      <section className={card}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <h3 className="font-semibold text-slate-900">Templates</h3>
          <button onClick={() => setMaking(!making)} className={btn.secondary}><Plus className="h-4 w-4" /> New template</button>
        </div>
        {error && <p role="alert" className="px-5 py-4 text-sm text-rose-600">{error}</p>}
        {making && (
          <form
            className="space-y-4 border-b border-slate-100 p-5"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                const r = await api("/api/meta/messenger-updates", { method: "POST", json: { accountId, ...n } });
                show(r.status === "APPROVED" ? "Template approved. You can use it now." : r.status === "REJECTED" ? "Meta did not accept this template." : "Template sent to Meta for checking.", r.status === "REJECTED" ? "error" : "success");
                setMaking(false);
                setN({ name: "", language: "en", text: "", examples: [] });
                load();
              });
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={label}>Name<input required value={n.name} onChange={(e) => setN({ ...n, name: e.target.value })} placeholder="order_sent" className={field} /></label>
              <label className={label}>Language<select value={n.language} onChange={(e) => setN({ ...n, language: e.target.value })} className={field}>{LANGUAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            </div>
            <label className={label}>Message<textarea required maxLength={1000} rows={4} value={n.text} onChange={(e) => setN({ ...n, text: e.target.value })} placeholder="Hi {{1}}, your order {{2}} is on its way." className={field} /></label>
            <p className="text-xs text-slate-500">{"Write {{1}}, {{2}} where a name or number goes."}</p>
            {Array.from({ length: need }, (_, i) => (
              <label key={i} className={label}>{`Example for {{${i + 1}}}`}<input required value={n.examples[i] || ""} onChange={(e) => setN({ ...n, examples: set(n.examples, i, e.target.value) })} className={field} /></label>
            ))}
            <button disabled={busy} className={btn.primary}>{busy && <Spinner />} Send to Meta</button>
          </form>
        )}
        {!templates ? (
          <div className="flex justify-center py-10"><Spinner className="h-5 w-5 text-emerald-600" /></div>
        ) : !templates.length ? (
          !error && <EmptyState icon={BellRing} title="No templates yet" text="Make one; Meta usually answers in seconds." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {templates.map((x) => (
              <li key={x.id} className="px-5 py-3 text-sm">
                <p className="font-semibold text-slate-800">{x.name} <span className="font-normal text-slate-500">· {x.language} · {x.status.toLowerCase()}</span></p>
                <p className="mt-0.5 whitespace-pre-wrap text-slate-600">{x.text}</p>
                {!x.usable && <p className="mt-0.5 text-xs text-amber-700">Made elsewhere; it can&apos;t be sent from AllChat.</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
