/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, ExternalLink, Mail, Search, UserRoundSearch } from "lucide-react";
import { MetaPage, useMetaStatus, useToast, useAccount, api, card, btn, input, AccountSelect, Spinner, EmptyState, NoAccounts, fmtNum } from "@/components/meta/MetaUI";

const FOLLOWERS = [10000, 25000, 50000, 75000, 100000, 250000, 1000000];
const INTERESTS = [
  "ANIMALS_AND_PETS", "BEAUTY", "BOOKS_AND_LITERATURE", "BUSINESS_FINANCE_AND_ECONOMICS", "EDUCATION_AND_LEARNING", "FASHION", "FITNESS_AND_WORKOUTS", "FOOD_AND_DRINK",
  "GAMES_PUZZLES_AND_PLAY", "HISTORY_AND_PHILOSOPHY", "HOLIDAYS_AND_CELEBRATIONS", "HOME_AND_GARDEN", "MUSIC_AND_AUDIO", "PERFORMING_ARTS", "SCIENCE_AND_TECH", "SPORTS",
  "TRAVEL_AND_LEISURE_ACTIVITIES", "TV_AND_MOVIES", "VEHICLES_AND_TRANSPORTATION", "VISUAL_ARTS_ARCHITECTURE_AND_CRAFTS",
];
const words = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ");

export default function InfluencersPage() {
  const { status, loading } = useMetaStatus();
  const [toast, show] = useToast();
  const { accounts, acc, setId } = useAccount(status, "instagram");
  const [f, setF] = useState({ q: "", username: "", country: "IN", min: "", max: "", interest: "" });
  const [shown, setShown] = useState<Record<string, string> | null>(null);
  const [creators, setCreators] = useState<any[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [partners, setPartners] = useState<any[] | null>(null);
  const [partnerNote, setPartnerNote] = useState("");
  const [asking, setAsking] = useState("");
  const accId = acc?.id;

  const loadPartners = useCallback(async () => {
    if (!accId) return;
    setPartnerNote("");
    try {
      setPartners((await api(`/api/meta/creators?list=partners&accountId=${accId}`)).partners);
    } catch (e: any) {
      setPartners([]);
      setPartnerNote(e.message);
    }
  }, [accId]);
  useEffect(() => {
    setPartners(null);
    setShown(null);
    setCreators([]);
    loadPartners();
  }, [loadPartners]);

  const load = async (want: Record<string, string>, after?: string) => {
    setBusy(true);
    try {
      const r = await api(`/api/meta/creators?${new URLSearchParams({ ...want, ...(after ? { after } : {}) })}`);
      setCreators((cur) => (after ? [...cur, ...r.creators] : r.creators));
      setNext(r.next);
      setShown(want);
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const ask = async (key: string, json: Record<string, unknown>, ok: string) => {
    setAsking(key);
    try {
      await api("/api/meta/creators", { method: "POST", json: { accountId: accId, ...json } });
      show(ok);
      loadPartners();
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setAsking("");
    }
  };

  const select = (key: "min" | "max", label: string) => (
    <label className="text-xs font-semibold text-slate-600">
      {label}
      <select value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} className={`${input} mt-1 font-normal`}>
        <option value="">Any</option>
        {FOLLOWERS.map((n) => <option key={n} value={n}>{fmtNum(n)}</option>)}
      </select>
    </label>
  );

  return (
    <MetaPage icon={UserRoundSearch} title="Influencers" description="Find Instagram creators for your brand and ask them for partnership ads." status={status} loading={loading} wide permission="manageAds">
      {toast}
      {!acc ? (
        <NoAccounts platform="instagram" />
      ) : (
        <>
          <AccountSelect accounts={accounts} value={acc.id} onChange={setId} />
          <form
            className={`${card} grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-6`}
            onSubmit={(e) => {
              e.preventDefault();
              load({ ...f, accountId: acc.id });
            }}
          >
            <label className="text-xs font-semibold text-slate-600">
              Topic or words
              <input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="travel" className={`${input} mt-1 font-normal`} />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Or one username
              <input value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} placeholder="@name" autoCapitalize="none" className={`${input} mt-1 font-normal`} />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Country (2 letters)
              <input value={f.country} maxLength={2} onChange={(e) => setF({ ...f, country: e.target.value.toUpperCase() })} className={`${input} mt-1 font-normal`} />
            </label>
            {select("min", "Followers from")}
            {select("max", "Followers up to")}
            <label className="text-xs font-semibold text-slate-600">
              Subject
              <select value={f.interest} onChange={(e) => setF({ ...f, interest: e.target.value })} className={`${input} mt-1 font-normal`}>
                <option value="">Any</option>
                {INTERESTS.map((i) => <option key={i} value={i}>{words(i)}</option>)}
              </select>
            </label>
            <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-6">
              <button disabled={busy} className={btn.primary}>{busy ? <Spinner /> : <Search className="h-4 w-4" />} Search</button>
              <p className="text-xs text-slate-500">With a username, the other choices are not used.</p>
            </div>
          </form>

          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="space-y-4">
              {!shown ? (
                <div className={card}><EmptyState icon={UserRoundSearch} title="Search for influencers" text="Choose a topic, country or number of followers above." /></div>
              ) : !creators.length ? (
                <div className={card}><EmptyState icon={UserRoundSearch} title="Nobody found" text="Try other words or fewer choices." /></div>
              ) : (
                creators.map((c) => (
                  <div key={c.id} className={`${card} flex flex-wrap items-start gap-4 p-4`}>
                    {c.picture ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.picture} alt="" className="h-14 w-14 rounded-full object-cover" />
                    ) : (
                      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 font-bold text-slate-500">{(c.username || "?").slice(0, 1).toUpperCase()}</span>
                    )}
                    <div className="min-w-[200px] flex-1">
                      <p className="flex items-center gap-1 font-semibold text-slate-900">
                        @{c.username} {c.verified && <BadgeCheck className="h-4 w-4 text-sky-500" aria-label="Verified" />}
                      </p>
                      <p className="text-xs text-slate-500">{[c.followers !== null && `${fmtNum(c.followers)} followers`, c.country].filter(Boolean).join(" · ")}</p>
                      {c.bio && <p className="mt-1 line-clamp-2 text-sm text-slate-600">{c.bio}</p>}
                      {!!c.badges.length && <p className="mt-1 text-xs text-emerald-700">{c.badges.join(" · ")}</p>}
                      <p className="mt-2 flex flex-wrap gap-1">
                        <a href={`https://www.instagram.com/${encodeURIComponent(c.username)}/`} target="_blank" rel="noreferrer" className={btn.ghost}><ExternalLink className="h-3.5 w-3.5" /> Profile</a>
                        {c.portfolio && <a href={c.portfolio} target="_blank" rel="noreferrer" className={btn.ghost}><ExternalLink className="h-3.5 w-3.5" /> Portfolio</a>}
                        {c.email && <a href={`mailto:${c.email}`} className={btn.ghost}><Mail className="h-3.5 w-3.5" /> {c.email}</a>}
                      </p>
                    </div>
                    <button onClick={() => ask(c.username, { username: c.username }, `Request sent to @${c.username}.`)} disabled={!!asking || partners?.some((p) => p.username === c.username && p.status !== "REVOKED")} className={btn.secondary}>
                      {asking === c.username && <Spinner />} {partners?.some((p) => p.username === c.username && p.status !== "REVOKED") ? "Asked" : "Ask for partnership"}
                    </button>
                  </div>
                ))
              )}
              {shown && next && (
                <div className="text-center"><button onClick={() => load(shown, next)} disabled={busy} className={btn.secondary}>{busy && <Spinner />} Load more</button></div>
              )}
            </div>

            <section className={card}>
              <h3 className="border-b border-slate-100 px-5 py-4 font-semibold text-slate-900">Your partners</h3>
              {partnerNote && <p role="alert" className="px-5 py-4 text-sm text-rose-600">{partnerNote}</p>}
              {!partners ? (
                <div className="flex justify-center py-8"><Spinner className="h-5 w-5 text-emerald-600" /></div>
              ) : !partners.length ? (
                !partnerNote && <p className="px-5 py-6 text-sm text-slate-500">Influencers you ask are listed here. They answer in their Instagram app.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {partners.map((p) => (
                    <li key={p.id || p.username} className="flex items-center gap-2 px-5 py-3 text-sm">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-slate-800">@{p.username}</span>
                        <span className="text-xs text-slate-500">{words(p.status)}</span>
                      </span>
                      {p.status !== "REVOKED" && p.id && (
                        <button
                          onClick={() => window.confirm(`Stop the partnership with @${p.username}?`) && ask(p.id, { id: p.id, revoke: true }, "Partnership stopped.")}
                          disabled={!!asking}
                          className={btn.ghost}
                        >
                          {asking === p.id ? <Spinner className="h-3.5 w-3.5" /> : "Stop"}
                        </button>
                      )}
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
