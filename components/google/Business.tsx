"use client";

/** What every Google Business page shares: the connect button, the choice of the business and asking the server. */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Clock3, Loader2, Plus, Star, Users } from "lucide-react";
import { toast } from "react-toastify";
import { call } from "@/components/chat/ChatTools";
import PageHeader from "@/components/ui/PageHeader";
import Shell, { card, field, plainBtn } from "@/components/ui/Shell";
import type { Place } from "@/lib/google-business-logic";

const KEEP = "ac:google-place";
/** Tells the server which business, and which connected Google account manages it */
export const ofPlace = (p: Place) => ({ login: p.login, account: p.account, place: p.id });
type Login = { id: string; email: string; businesses: number; problem: "" | "connect" | "waiting" | "error"; message: string };

export const GoogleG = ({ size = 18 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden className="shrink-0"><path fill="#4285F4" d="M45 24.5c0-1.6-.1-2.8-.4-4H24v7.5h12.1c-.2 1.9-1.6 4.8-4.5 6.7l6.9 5.3C42.6 36.3 45 30.9 45 24.5z" /><path fill="#34A853" d="M24 46c5.9 0 10.9-1.9 14.5-5.3l-6.9-5.3c-1.9 1.3-4.3 2.2-7.6 2.2-5.8 0-10.7-3.8-12.5-9.1l-7.1 5.5C8 41.1 15.4 46 24 46z" /><path fill="#FBBC05" d="M11.5 28.5c-.5-1.4-.7-2.9-.7-4.5s.3-3.1.7-4.5l-7.1-5.5C2.9 17 2 20.4 2 24s.9 7 2.4 10l7.1-5.5z" /><path fill="#EA4335" d="M24 10.4c4.1 0 6.9 1.8 8.5 3.3l6.2-6C34.9 4.1 29.9 2 24 2 15.4 2 8 6.9 4.4 14l7.1 5.5c1.8-5.3 6.7-9.1 12.5-9.1z" /></svg>;

export const Stars = ({ n, size = 15 }: { n: number; size?: number }) => <span role="img" aria-label={`${n} of 5 stars`} className="inline-flex shrink-0">{[1, 2, 3, 4, 5].map((i) => <Star key={i} size={size} className={i <= Math.round(n) ? "fill-amber-400 text-amber-500" : "text-slate-300"} />)}</span>;
export const dayText = (at: string) => (at ? new Date(at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");
export const Busy = () => <div className={`${card} py-12`}><Loader2 className="mx-auto animate-spin text-emerald-600" aria-label="Loading" /></div>;

/** Asks for one part of the chosen business, and again after a change. */
export function useGoogle<T>(what: string, place: Place) {
  const [data, setData] = useState<T | null>(null);
  const [problem, setProblem] = useState("");
  const load = useCallback(async () => {
    try {
      setData(await call<T & { success: boolean }>(`/api/google-business?${new URLSearchParams({ what, ...ofPlace(place) })}`));
      setProblem("");
    } catch (e) { setProblem((e as Error).message); }
  }, [what, place]);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);
  return { data, setData, problem, load };
}
/** Loading, or what went wrong */
export const Wait = ({ problem, again }: { problem: string; again: () => void }) => problem ? <div className={`${card} space-y-3 text-center text-sm`}><p>{problem}</p><button onClick={again} className={plainBtn}>Try again</button></div> : <Busy />;

/** Opens Google's page to connect an account. again: one that is connected already */
async function openGoogle(again = false) {
  try { window.location.href = (await call<{ success: boolean; url: string }>(`/api/google-business/auth${again ? "?again=1" : ""}`)).url; return true; } catch (e) { toast.error((e as Error).message); return false; }
}
function Connect() {
  const [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); if (!(await openGoogle())) setBusy(false); };
  return (
    <section className={`${card} px-6 py-10 text-center`}>
      <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-slate-200 bg-white"><GoogleG size={28} /></span>
      <h2 className="mt-4 text-lg font-bold">Connect your Google business</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">Sign in with the Google account that manages your business. Then you can change your profile, answer reviews, post offers and add photos from here.</p>
      <button onClick={go} disabled={busy} className="mt-5 inline-flex items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 shadow-sm hover:bg-slate-50 disabled:opacity-60">{busy ? <Loader2 size={18} className="animate-spin" /> : <GoogleG />} Connect with Google</button>
      <p className="mx-auto mt-4 max-w-md text-xs text-slate-600">On Google&apos;s page, tick the box that lets AllChat manage your business. You can disconnect at any time, and add more Google accounts later.</p>
      <p className="mt-4 text-sm"><Link href="/google-business/compare" className="font-semibold text-emerald-700 underline">Compare with businesses nearby</Link> <span className="text-slate-600">works without connecting.</span></p>
    </section>
  );
}
/** The connected Google accounts, with a button for one more */
function Accounts({ logins, changed }: { logins: Login[]; changed: () => void }) {
  const [busy, setBusy] = useState("");
  const add = async (id: string) => { setBusy(id); if (!(await openGoogle(id !== "new"))) setBusy(""); };
  const stop = async (l: Login) => {
    if (!window.confirm(`Disconnect ${l.email || "this Google account"}? Nothing on Google changes.`)) return;
    setBusy(l.id);
    try { await call(`/api/google-business/auth?login=${encodeURIComponent(l.id)}`, "DELETE"); toast.success("Disconnected. To take back the access fully, open myaccount.google.com/connections."); changed(); } catch (e) { toast.error((e as Error).message); }
    setBusy("");
  };
  return (
    <div className="space-y-3">
      <ul className="divide-y divide-slate-100">{logins.map((l) => (
        <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm">
          <GoogleG size={16} /><div className="min-w-0 flex-1 basis-48"><p className="break-all font-semibold">{l.email || "Google account"}</p><p className={`text-xs ${l.problem ? "text-red-700" : "text-slate-600"}`}>{l.problem ? l.message : `${l.businesses} ${l.businesses === 1 ? "business" : "businesses"}`}</p></div>
          {l.problem === "connect" && <button disabled={!!busy} onClick={() => add(l.id)} className="text-xs font-semibold text-emerald-700 underline">Connect again</button>}
          <button disabled={!!busy} onClick={() => stop(l)} className="text-xs font-semibold text-slate-600 underline hover:text-red-700">Disconnect</button>
        </li>
      ))}</ul>
      <button disabled={!!busy} onClick={() => add("new")} className={`${plainBtn} !py-2`}>{busy === "new" ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Add another Google account</button>
    </div>
  );
}

/** The frame of a page: shows the connect button until Google is connected, then the page for the chosen business. */
export default function BusinessPage({ icon, title, description, children }: { icon: React.ComponentType<{ className?: string; size?: number }>; title: string; description: string; children: (place: Place) => React.ReactNode }) {
  const [data, setData] = useState<{ logins: Login[]; places: Place[] } | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [problem, setProblem] = useState("");
  const [open, setOpen] = useState(false);
  const load = useCallback(async () => {
    try {
      const d = await call<{ success: boolean; logins: Login[]; places: Place[] }>("/api/google-business?what=places");
      let last = "";
      try { last = localStorage.getItem(KEEP) || ""; } catch { /* private window */ }
      setProblem(""); setData(d); setPlace(d.places.find((p) => p.id === last) || d.places[0] || null);
    } catch (e) { setProblem((e as Error).message); }
  }, []);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get("google") === "error") toast.error(p.get("message") || "Google sign-in did not work.");
    if (p.get("google") === "connected") toast.success("Google is connected");
    if (p.get("google")) window.history.replaceState(null, "", window.location.pathname);
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);
  const choose = (id: string) => { setPlace(data!.places.find((p) => p.id === id)!); try { localStorage.setItem(KEEP, id); } catch { /* private window */ } };
  const logins = data?.logins || [], trouble = logins.some((l) => l.problem);
  return (
    <Shell loading={!data && !problem}>
      <PageHeader icon={icon} title={title} description={description} />
      {!data && problem && <Wait problem={problem} again={load} />}
      {data && !logins.length && <Connect />}
      {data && !!logins.length && !place && (
        <section className={`${card} space-y-4`}>
          <p className="flex gap-3 text-sm"><Clock3 size={20} className="shrink-0 text-amber-600" />{trouble ? "Your businesses can't be shown now. Below you see why." : "No business was found in your Google account. Make one at business.google.com, or add another account."}</p>
          <Accounts logins={logins} changed={load} />
          <button onClick={load} className={plainBtn}>Try again</button>
        </section>
      )}
      {place && data && (
        <>
          <section className={`${card} !py-3.5`}>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
              <GoogleG size={22} />
              <div className="min-w-0 flex-1 basis-56">
                {data.places.length > 1 ? (
                  <select aria-label="Business" value={place.id} onChange={(e) => choose(e.target.value)} className={`${field} !mt-0`}>{logins.filter((l) => data.places.some((p) => p.login === l.id)).map((l) => <optgroup key={l.id} label={l.email || "Google account"}>{data.places.filter((p) => p.login === l.id).map((p) => <option key={p.id} value={p.id}>{p.name}{p.address && `, ${p.address}`}</option>)}</optgroup>)}</select>
                ) : <><p className="truncate font-bold">{place.name}</p><p className="truncate text-xs text-slate-600">{place.address}</p></>}
              </div>
              <button aria-expanded={open} onClick={() => setOpen(!open)} className={`${plainBtn} !py-2`}><Users size={14} /> Google accounts ({logins.length}){trouble && <span className="h-2 w-2 rounded-full bg-red-600" role="img" aria-label="One needs your attention" />}</button>
            </div>
            {open && <div className="mt-3 border-t border-slate-100 pt-2"><Accounts logins={logins} changed={load} /></div>}
          </section>
          <div key={place.id} className="space-y-6">{children(place)}</div>
        </>
      )}
    </Shell>
  );
}
