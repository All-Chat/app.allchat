"use client";

/** What every Google Business page shares: choosing the own business from Google Maps, and asking the server. Nobody signs in to Google. */
import { useEffect, useState } from "react";
import { Loader2, MapPin, Plus, RefreshCw, Search, Star } from "lucide-react";
import { toast } from "react-toastify";
import { call } from "@/components/chat/ChatTools";
import PageHeader from "@/components/ui/PageHeader";
import Shell, { card, field, mainBtn, plainBtn } from "@/components/ui/Shell";
import type { Home, SavedHome } from "@/lib/nearby";

type Data = { success: boolean; ready: boolean; homes: SavedHome[]; left: number; period: string; price: number; found?: Home[]; paid?: number };
export type Own = { home: SavedHome; ready: boolean; busy: string; /** what one search costs, and how many are left */ note: string; send: (what: string, body: object) => Promise<Data | null> };
const KEEP = "ac:google-home";
const money = (x: number) => `₹${x.toFixed(2)}`;
export const count = (x: number) => x.toLocaleString("en-IN");
export const dayText = (at: string) => (at ? new Date(at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");
export const Stars = ({ n, size = 15 }: { n: number; size?: number }) => <span role="img" aria-label={`${n} of 5 stars`} className="inline-flex shrink-0">{[1, 2, 3, 4, 5].map((i) => <Star key={i} size={size} className={i <= Math.round(n) ? "fill-amber-400 text-amber-500" : "text-slate-300"} />)}</span>;
/** Loads the newest reviews, stars, name and address. The first time, or again: the business stays saved, so nobody has to find it again */
export const LoadReviews = ({ o }: { o: Own }) => <button disabled={!!o.busy || !o.ready} onClick={() => o.send("reviews", { do: "reviews", id: o.home.id })} className={o.home.latest ? `${plainBtn} !py-2` : mainBtn}>{o.busy === "reviews" ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} {o.home.latest ? "Update now" : "Load my reviews"}</button>;

export default function OwnPage({ icon, title, description, children }: { icon: React.ComponentType<{ className?: string; size?: number }>; title: string; description: string; children: (o: Own) => React.ReactNode }) {
  const [d, setD] = useState<Data | null>(null), [problem, setProblem] = useState(""), [busy, setBusy] = useState(""), [q, setQ] = useState(""), [found, setFound] = useState<Home[] | null>(null), [id, setId] = useState(""), [adding, setAdding] = useState(false);
  const pick = (want: string) => { setId(want); if (want) try { localStorage.setItem(KEEP, want); } catch { /* private window */ } };
  const take = (x: Data, want: string) => { setD(x); pick((x.homes.find((h) => h.id === want) || x.homes[0])?.id || ""); };
  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        const x = await call<Data>("/api/google-business/compare");
        let last = "";
        try { last = localStorage.getItem(KEEP) || ""; } catch { /* private window */ }
        setD(x); setId((x.homes.find((h) => h.id === last) || x.homes[0])?.id || "");
      } catch (e) { setProblem((e as Error).message); }
    }, 0);
    return () => clearTimeout(t);
  }, []);
  const send = async (what: string, body: object, want = id) => {
    setBusy(what);
    let x: Data | null = null;
    try { x = await call<Data>("/api/google-business/compare", "POST", body); take(x, want); if (x.paid) toast.success(`${money(x.paid)} was taken from your balance`); } catch (e) { toast.error((e as Error).message); }
    setBusy("");
    return x;
  };
  const home = d?.homes.find((h) => h.id === id);
  const note = d ? [d.price ? `One search costs ${money(d.price)} from your balance.` : "", d.left >= 0 ? `${d.left} ${d.left === 1 ? "search" : "searches"} left${d.period === "total" ? "" : ` this ${d.period}`}.` : ""].filter(Boolean).join(" ") : "";
  return (
    <Shell loading={!d && !problem}>
      <PageHeader icon={icon} title={title} description={description} />
      {!d && problem && <p role="alert" className={`${card} text-center text-sm`}>{problem}</p>}
      {d && !d.ready && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">The Google search is not set up yet. Please contact your admin.</p>}
      {d && (!home || adding) && (
        <section className={`${card} space-y-4`}>
          <div className="flex flex-wrap items-start gap-3"><div className="min-w-0 flex-1"><h2 className="font-bold">{adding ? "Add another business" : "Which business is yours?"}</h2><p className="mt-1 text-sm text-slate-600">You choose it once. You don&apos;t have to sign in to Google. This uses 1 search. {note}</p></div>{adding && <button onClick={() => { setAdding(false); setFound(null); }} className="text-xs font-semibold text-slate-600 underline">Cancel</button>}</div>
          <form onSubmit={async (e) => { e.preventDefault(); const x = await send("find", { do: "find", q }); if (x) setFound(x.found || []); }} className="flex flex-wrap gap-2"><input required minLength={3} maxLength={120} aria-label="Name and city" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name and city, for example Sharma Sweets Ambala" className={`${field} !mt-0 min-w-0 flex-1 basis-64`} /><button disabled={!!busy || !d.ready} className={mainBtn}>{busy === "find" ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />} Find</button></form>
          {found && !found.length && <p className="text-sm">Nothing was found. Write the name exactly as on Google Maps, and add the city.</p>}
          {!!found?.length && <ul className="divide-y divide-slate-100">{found.map((h) => <li key={h.id} className="flex flex-wrap items-center gap-3 py-3 text-sm"><div className="min-w-0 flex-1 basis-56"><b>{h.name}</b><p className="text-slate-600">{h.address}</p><p className="text-xs text-slate-600">{h.stars ? `${h.stars.toFixed(1)} stars, ${count(h.reviews)} reviews` : "No reviews yet"}</p></div><button disabled={!!busy} onClick={async () => { if (await send("home", { do: "add", home: h }, h.id)) { setAdding(false); setFound(null); setQ(""); } }} className={plainBtn}>This is mine</button></li>)}</ul>}
        </section>
      )}
      {d && home && !adding && (
        <>
          <section className={`${card} !py-3.5`}>
            <div className="flex flex-wrap items-center gap-3"><MapPin className="text-emerald-600" size={20} /><div className="min-w-0 flex-1 basis-52">{d.homes.length > 1 ? <select aria-label="Your business" value={id} onChange={(e) => pick(e.target.value)} className={`${field} !mt-0`}>{d.homes.map((h) => <option key={h.id} value={h.id}>{h.name}{h.address && `, ${h.address}`}</option>)}</select> : <><p className="font-bold">{home.name}</p><p className="text-xs text-slate-600">{home.address}</p></>}</div>{home.latest && <LoadReviews o={{ home, ready: d.ready, busy, note, send }} />}<button disabled={!!busy} onClick={() => setAdding(true)} className={`${plainBtn} !py-2`}><Plus size={14} /> Add a business</button><button disabled={!!busy} onClick={() => { if (window.confirm(`Remove ${home.name} from here? Its loaded reviews and saved comparisons are deleted. Nothing on Google changes.`)) send("home", { do: "remove", id }); }} className="text-xs font-semibold text-slate-600 underline hover:text-red-700">Remove</button></div>
            <p className="mt-2 text-xs text-slate-600">{home.latest ? `Saved. Updated on ${dayText(home.latest.at)}. "Update now" gets the newest stars and reviews and uses 1 search. ${note}` : "This business is saved. You don't have to find it again."}</p>
          </section>
          <div key={home.id} className="space-y-6">{children({ home, ready: d.ready, busy, note, send })}</div>
        </>
      )}
    </Shell>
  );
}
