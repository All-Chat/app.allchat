"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Loader2, MessageSquareText, RefreshCw, Search, Star, TrendingDown, TrendingUp } from "lucide-react";
import { toast } from "react-toastify";
import { call } from "@/components/chat/ChatTools";
import PageHeader from "@/components/ui/PageHeader";
import Shell, { card, field, label, mainBtn } from "@/components/ui/Shell";
import Switch from "@/components/ui/Switch";

type Rating = { _id: string; phone: string; phoneNumberId: string; name: string; askedBy: string; askedByName: string; stars: number; comment?: string; answeredAt: string | null; createdAt: string };
type Data = {
  success: boolean; asked: number; answered: number; average: number; before: number; stars: { stars: number; count: number }[];
  people: { _id: string; name: string; average: number; n: number }[]; latest: Rating[];
};
type Options = { ratingOn: boolean; ratingText: string; ratingThanks: string; ratingLowText: string; ratingLink: string; ratingReopen: boolean };
type Show = "all" | "5" | "4" | "3" | "2" | "1" | "low" | "comment" | "waiting";

const FIELDS = ["ratingOn", "ratingText", "ratingThanks", "ratingLowText", "ratingLink", "ratingReopen"] as const;
const AGAIN = 20_000;
const Stars = ({ n }: { n: number }) => <span role="img" aria-label={`${n} of 5 stars`} className="inline-flex">{[1, 2, 3, 4, 5].map((i) => <Star key={i} size={15} className={i <= n ? "fill-amber-400 text-amber-500" : "text-slate-300"} />)}</span>;
const when = (d: string) => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const fits = (r: Rating, show: Show) => show === "all" ? true : show === "waiting" ? !r.stars : show === "comment" ? !!r.comment : show === "low" ? r.stars > 0 && r.stars <= 2 : r.stars === Number(show);

/** Opens in Excel. A value that starts like a formula is made plain text. */
function download(rows: Rating[]) {
  const cell = (v: unknown) => `"${String(v ?? "").replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""')}"`;
  const lines = [["Name", "Phone", "Stars", "Comment", "Team member", "Asked", "Answered"], ...rows.map((r) => [r.name, r.phone, r.stars || "no answer yet", r.comment, r.askedByName, new Date(r.createdAt).toLocaleString("en-IN"), r.answeredAt ? new Date(r.answeredAt).toLocaleString("en-IN") : ""])];
  const url = URL.createObjectURL(new Blob(["\uFEFF" + lines.map((l) => l.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
  Object.assign(document.createElement("a"), { href: url, download: "chat-ratings.csv" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export default function RatingsPage() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Data | null>(null);
  const [opt, setOpt] = useState<Options | null>(null);
  const [canEdit, setCanEdit] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [show, setShow] = useState<Show>("all");
  const [who, setWho] = useState("");
  const [q, setQ] = useState("");
  const [most, setMost] = useState(30);
  const load = useCallback((quiet = false) => call<Data>(`/api/ratings?days=${days}`).then(setData).catch((e) => { if (!quiet) toast.error(e.message); }), [days]);
  // New answers show up by themselves while the page is open
  useEffect(() => {
    load();
    const again = () => { if (!document.hidden) load(true); };
    const timer = setInterval(again, AGAIN);
    document.addEventListener("visibilitychange", again);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", again); };
  }, [load]);
  useEffect(() => {
    call<{ success: boolean; options: Options; canEdit: boolean }>("/api/chat-options").then((r) => { setOpt(r.options); setCanEdit(r.canEdit); }).catch((e) => toast.error(e.message));
  }, []);
  /** A switch saves only itself, so texts that are being written stay as they are. */
  const save = async (part: Partial<Options>) => {
    setBusy(true);
    try {
      const { options } = await call<{ success: boolean; options: Options }>("/api/chat-options", "PUT", part);
      setOpt((o) => ({ ...o!, ...Object.fromEntries(Object.keys(part).map((k) => [k, options[k as keyof Options]])) }));
      toast.success("Saved");
    } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  };
  const list = useMemo(() => {
    const find = q.trim().toLowerCase(), number = find.replace(/\D/g, "");
    return (data?.latest || []).filter((r) => fits(r, show) && (!who || r.askedBy === who) && (!find || `${r.name} ${r.comment || ""}`.toLowerCase().includes(find) || (number.length > 2 && r.phone.includes(number))));
  }, [data, show, who, q]);
  const top = Math.max(1, ...(data?.stars || []).map((s) => s.count));
  const change = data?.answered && data.before ? data.average - data.before : 0;
  const unhappy = (data?.stars || []).reduce((a, s) => a + (s.stars <= 2 ? s.count : 0), 0);
  const choose = (s: Show) => { setShow(s); setMost(30); };
  const chip = (on: boolean) => `rounded-lg border px-3 py-1.5 text-xs font-semibold ${on ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`;
  const small = "inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";
  return (
    <Shell loading={!data || !opt}>
      {data && opt && (
        <>
          <PageHeader icon={Star} title="Chat Ratings" description="Customers rate a chat with 1 to 5 stars." actions={
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={loading} aria-label="Load again" title="Load again" onClick={async () => { setLoading(true); await load(); setLoading(false); }} className={small}><RefreshCw size={16} className={loading ? "animate-spin" : ""} /></button>
              <select aria-label="Time" value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700">
                <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option><option value={365}>Last year</option><option value={0}>Lifetime</option>
              </select>
            </div>
          } />
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <section className={card}>
              <p className="text-4xl font-extrabold">{data.answered ? data.average.toFixed(1) : "–"} <span className="text-base font-semibold text-slate-600">of 5 stars</span></p>
              {Math.abs(change) >= 0.05 && <p className={`mt-1 flex items-center gap-1 text-sm font-semibold ${change > 0 ? "text-emerald-700" : "text-red-700"}`}>{change > 0 ? <TrendingUp size={15} /> : <TrendingDown size={15} />} {Math.abs(change).toFixed(1)} {change > 0 ? "better" : "worse"} than the {days} days before</p>}
              <p className="mt-1 text-sm text-slate-600">{data.answered} of {data.asked} customers answered{data.asked > 0 && ` (${Math.round((data.answered / data.asked) * 100)}%)`}</p>
              <div className="mt-4 space-y-1">
                {data.stars.map((s) => (
                  <button key={s.stars} type="button" onClick={() => choose(String(s.stars) as Show)} title={`Show the ratings with ${s.stars} stars`} className="flex w-full items-center gap-3 rounded-lg py-1 text-sm hover:bg-slate-50"><Stars n={s.stars} /><span className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-amber-400" style={{ width: `${(s.count / top) * 100}%` }} /></span><b className="w-8 text-right">{s.count}</b></button>
                ))}
              </div>
              {unhappy > 0 && <button type="button" onClick={() => choose("low")} className="mt-4 w-full rounded-xl bg-red-50 px-4 py-3 text-left text-sm font-semibold text-red-800 hover:bg-red-100">{unhappy} unhappy customer{unhappy === 1 ? "" : "s"} (1 or 2 stars). Click to see {unhappy === 1 ? "them" : "all"}.</button>}
              {!!data.people.length && (
                <div className="mt-5 border-t border-slate-100 pt-4">
                  <h2 className="mb-1 font-bold">Your team</h2>
                  <ul className="divide-y divide-slate-100">{data.people.map((p) => <li key={p._id} className="flex items-center justify-between gap-3 py-2 text-sm"><span className="min-w-0 truncate font-semibold">{p.name || "Team member"}</span><span className="flex shrink-0 items-center gap-2 text-slate-600"><Stars n={Math.round(p.average)} /> <b className="text-slate-900">{p.average.toFixed(1)}</b> from {p.n}</span></li>)}</ul>
                </div>
              )}
            </section>
            <section className={`${card} space-y-4`}>
              <Switch on={opt.ratingOn} disabled={busy || !canEdit} onChange={(ratingOn) => save({ ratingOn })} label="Ask when a chat is marked as Done" hint="At most once a day for each customer. You can also ask by hand: open a chat, then the menu with three dots." />
              <Switch on={opt.ratingReopen} disabled={busy || !canEdit} onChange={(ratingReopen) => save({ ratingReopen })} label="Bring unhappy customers back" hint="With 1 or 2 stars the chat is open and unread again, so you can help quickly." />
              <form onSubmit={(e) => { e.preventDefault(); save(Object.fromEntries(FIELDS.filter((f) => typeof opt[f] === "string").map((f) => [f, opt[f]]))); }}>
                <fieldset disabled={busy || !canEdit} className="space-y-3">
                  <label className={label}>Question<textarea rows={2} maxLength={1000} value={opt.ratingText} onChange={(e) => setOpt({ ...opt, ratingText: e.target.value })} className={field} /></label>
                  <label className={label}>Thank-you message (empty = send nothing)<textarea rows={2} maxLength={1000} value={opt.ratingThanks} onChange={(e) => setOpt({ ...opt, ratingThanks: e.target.value })} className={field} /></label>
                  <label className={label}>After 1 to 3 stars, ask why (empty = only say thank you)<textarea rows={2} maxLength={1000} value={opt.ratingLowText} onChange={(e) => setOpt({ ...opt, ratingLowText: e.target.value })} className={field} /></label>
                  <label className={label}>Review link after 4 or 5 stars, e.g. your Google reviews (optional)<input type="url" maxLength={500} placeholder="https://" value={opt.ratingLink} onChange={(e) => setOpt({ ...opt, ratingLink: e.target.value })} className={field} /></label>
                  {canEdit ? <button className={mainBtn}>{busy && <Loader2 size={14} className="animate-spin" />} Save messages</button> : <p className="text-xs text-slate-600">Only the main account can change this.</p>}
                </fieldset>
              </form>
            </section>
          </div>
          <section className={card}>
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <h2 className="mr-auto font-bold">All ratings</h2>
              {data.people.length > 1 && <select aria-label="Team member" value={who} onChange={(e) => setWho(e.target.value)} className="max-w-44 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"><option value="">Whole team</option>{data.people.map((p) => <option key={p._id} value={p._id}>{p.name || "Team member"}</option>)}</select>}
              <div className="relative"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, number or comment" aria-label="Search the ratings" className="w-56 rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm" /></div>
              <button type="button" disabled={!list.length} onClick={() => download(list)} className={small}><Download size={15} /> Excel</button>
            </div>
            <div className="mb-2 flex flex-wrap gap-2">
              {([["all", "All"], ["5", "5 stars"], ["4", "4"], ["3", "3"], ["2", "2"], ["1", "1"], ["low", "Unhappy"], ["comment", "With comment"], ["waiting", "No answer yet"]] as [Show, string][]).map(([id, name]) => <button key={id} type="button" aria-pressed={show === id} onClick={() => choose(id)} className={chip(show === id)}>{name}</button>)}
            </div>
            {!list.length && <p className="py-6 text-center text-sm text-slate-600">{data.latest.length ? "No rating fits this choice." : "Nobody was asked yet. Open a chat, click the three dots and choose “Ask for a rating”."}</p>}
            <ul className="divide-y divide-slate-100">
              {list.slice(0, most).map((r) => (
                <li key={r._id} className="py-2.5 text-sm">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    {r.stars ? <Stars n={r.stars} /> : <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">No answer yet</span>}
                    <a href={`/chat?phone=${r.phone}&number=${r.phoneNumberId}`} title="Open the chat" className="font-semibold text-emerald-700 hover:underline">{r.name || `+${r.phone}`}</a>
                    {r.askedByName && <span className="text-slate-600">{r.askedByName}</span>}
                    <span className="ml-auto text-xs text-slate-600">{when(r.answeredAt || r.createdAt)}</span>
                  </div>
                  {r.comment && <p className="mt-1.5 flex gap-2 rounded-lg bg-slate-50 px-3 py-2 text-slate-700"><MessageSquareText size={15} className="mt-0.5 shrink-0 text-slate-500" /><span className="min-w-0 whitespace-pre-wrap break-words">{r.comment}</span></p>}
                </li>
              ))}
            </ul>
            {list.length > most && <button type="button" onClick={() => setMost(most + 50)} className="mt-3 w-full rounded-xl border border-slate-200 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Show more</button>}
          </section>
        </>
      )}
    </Shell>
  );
}
