"use client";

/** Meta's own ready-made templates, with a preview of each. One click adds a template to the account (app/api/templates/library). */
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, LibraryBig, Loader2, MousePointerClick, Phone, Search, X } from "lucide-react";
import { call } from "@/components/chat/ChatTools";
import LanguageSelect from "@/components/LanguageSelect";
import LegalConfirm from "@/components/legal/LegalConfirm";
import PageHeader, { headerBtn } from "@/components/ui/PageHeader";
import Shell, { card, field, label, mainBtn, plainBtn } from "@/components/ui/Shell";
import { renderWhatsApp } from "@/components/WhatsAppText";
import { consentToken } from "@/lib/consent-text";
import { plainWord, type LibraryCard } from "@/lib/template-library-card";

const PAGE = 24;
type Filter = "category" | "industry" | "topic" | "usecase";
const FILTERS: { key: Filter; name: string }[] = [{ key: "category", name: "Category" }, { key: "industry", name: "Industry" }, { key: "topic", name: "Topic" }, { key: "usecase", name: "Use" }];
const none: Record<Filter, string> = { category: "", industry: "", topic: "", usecase: "" };
const has = (c: LibraryCard, k: Filter, v: string) => !v || (k === "industry" ? c.industry.includes(v) : c[k] === v);

function Bubble({ c }: { c: LibraryCard }) {
  return (
    <div className="flex-1 bg-[#ECE5DD] p-4">
      <div className="overflow-hidden rounded-lg rounded-tl-none bg-white text-sm text-gray-900 shadow-sm">
        <div className="space-y-1 p-3" dir="auto">
          {c.header && <p className="font-bold">{c.header}</p>}
          <p className="whitespace-pre-wrap break-words">{renderWhatsApp(c.example)}</p>
          {c.footer && <p className="text-xs text-gray-600">{c.footer}</p>}
        </div>
        {c.buttons.map((b, i) => (
          <p key={i} className="flex items-center justify-center gap-1.5 border-t border-gray-100 py-2 text-xs font-semibold text-sky-700">
            {b.type === "URL" ? <ExternalLink size={13} aria-hidden /> : b.type === "PHONE_NUMBER" ? <Phone size={13} aria-hidden /> : <MousePointerClick size={13} aria-hidden />}{b.text || (b.type === "OTP" ? "Copy code" : "Button")}
          </p>
        ))}
      </div>
    </div>
  );
}

function UseIt({ c, language, onClose }: { c: LibraryCard; language: string; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(c.name.toLowerCase());
  const [typed, setTyped] = useState<{ url?: string; phone?: string }[]>(() => c.buttons.map(() => ({})));
  const [legal, setLegal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [made, setMade] = useState("");
  useEffect(() => { box.current?.showModal(); }, []);
  const add = async () => {
    setError(""); setBusy(true);
    try {
      setMade((await call<{ success: boolean; status: string }>("/api/templates/library", "POST", { libraryName: c.name, name, language, buttons: typed, legalConsent: consentToken("template") })).status);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  return (
    <dialog ref={box} onClose={onClose} aria-labelledby="use-title" className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl p-0 backdrop:bg-black/60">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <h2 id="use-title" className="text-base font-bold text-slate-900">{made ? "Template added" : "Use this template"}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="p-1 text-slate-500 hover:text-slate-900"><X size={18} /></button>
      </div>
      {made ? (
        <div className="space-y-4 p-5">
          <p className="text-sm text-slate-700">{made === "APPROVED" ? `Meta approved "${name}". You can send it now.` : `"${name}" is with Meta for a check. You see the answer in View Templates.`}</p>
          <div className="flex flex-wrap gap-2"><Link href="/dashboard/view-templates" className={mainBtn}>View templates</Link><button type="button" onClick={onClose} className={plainBtn}>Choose another</button></div>
        </div>
      ) : (
        <div className="space-y-4 p-5">
          <div className="overflow-hidden rounded-xl"><Bubble c={c} /></div>
          <p className="text-xs text-slate-600">Meta&apos;s text stays as it is. The example values are replaced with your own when you send.</p>
          <label className={label}>Name of your template<input className={field} value={name} onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"))} /></label>
          {c.buttons.map((b, i) => {
            const set = (x: { url?: string; phone?: string }) => setTyped(typed.map((t, j) => (j === i ? x : t)));
            if (b.type === "URL") return <label key={i} className={label}>Link of the button &quot;{b.text}&quot;<input type="url" placeholder="https://example.com" className={field} value={typed[i].url || ""} onChange={(e) => set({ url: e.target.value })} /></label>;
            if (b.type === "PHONE_NUMBER") return <label key={i} className={label}>Phone number of the button &quot;{b.text}&quot;<input type="tel" placeholder="+91 98765 43210" className={field} value={typed[i].phone || ""} onChange={(e) => set({ phone: e.target.value })} /></label>;
            return null;
          })}
          <LegalConfirm kind="template" onChange={setLegal} />
          {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <button type="button" onClick={add} disabled={busy || !legal || !name} className={`${mainBtn} w-full`}>{busy && <Loader2 size={16} className="animate-spin" />}{busy ? "Sending to Meta…" : "Add to my templates"}</button>
        </div>
      )}
    </dialog>
  );
}

export default function TemplateLibrary() {
  const [language, setLanguage] = useState("en_US");
  const [cards, setCards] = useState<LibraryCard[] | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState(none);
  const [shown, setShown] = useState(PAGE);
  const [using, setUsing] = useState<LibraryCard | null>(null);

  useEffect(() => {
    // ?category=AUTHENTICATION comes from the login code part of Create Templates
    const wanted = new URLSearchParams(window.location.search).get("category");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (wanted) setFilter({ ...none, category: wanted });
  }, []);
  useEffect(() => {
    let old = false;
    call<{ success: boolean; templates: LibraryCard[] }>(`/api/templates/library?language=${encodeURIComponent(language)}`)
      .then((d) => { if (!old) setCards(d.templates); })
      .catch((e: Error) => { if (!old) { setCards([]); setError(e.message); } });
    return () => { old = true; };
  }, [language]);

  const words = search.trim().toLowerCase();
  const match = (c: LibraryCard, but?: Filter) => FILTERS.every(({ key }) => key === but || has(c, key, filter[key])) && (!words || `${c.name} ${c.header} ${c.example}`.toLowerCase().includes(words));
  const list = (cards || []).filter((c) => match(c));
  /** Each choice with how many templates it leaves */
  const choices = useMemo(() => Object.fromEntries(FILTERS.map(({ key }) => {
    const count = new Map<string, number>();
    for (const c of cards || []) if (match(c, key)) for (const v of key === "industry" ? c.industry : [c[key] as string]) if (v) count.set(v, (count.get(v) || 0) + 1);
    if (filter[key] && !count.has(filter[key])) count.set(filter[key], 0);
    return [key, [...count].sort((a, b) => a[0].localeCompare(b[0]))];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  })) as Record<Filter, [string, number][]>, [cards, filter, words]);

  return (
    <Shell>
      <PageHeader icon={LibraryBig} title="Template Library" description="Ready-made templates written by Meta. Choose one, give it a name and send it." actions={<Link href="/dashboard/templates" className={headerBtn.secondary}>Write my own</Link>} />
      <div className={`${card} grid gap-3 sm:grid-cols-2 lg:grid-cols-3`}>
        <label className={label}>Search<span className="relative block"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden /><input type="search" placeholder="payment, delivery, code…" className={`${field} pl-9`} value={search} onChange={(e) => { setSearch(e.target.value); setShown(PAGE); }} /></span></label>
        <div className={label}><span aria-hidden>Language</span><LanguageSelect value={language} onChange={(l) => { setCards(null); setError(""); setShown(PAGE); setLanguage(l); }} className={field} /></div>
        {FILTERS.filter(({ key }) => choices[key].length > 0).map(({ key, name }) => (
          <label key={key} className={label}>{name}
            <select className={field} value={filter[key]} onChange={(e) => { setFilter({ ...filter, [key]: e.target.value }); setShown(PAGE); }}>
              <option value="">All</option>
              {choices[key].map(([v, n]) => <option key={v} value={v}>{plainWord(v)} ({n})</option>)}
            </select>
          </label>
        ))}
      </div>

      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {!cards ? (
        <p role="status" className="flex items-center justify-center gap-2 py-16 text-sm text-slate-600"><Loader2 size={18} className="animate-spin" /> Getting the templates from Meta…</p>
      ) : list.length === 0 ? (
        !error && (
          <div className={`${card} py-12 text-center text-sm text-slate-700`}>
            {cards.length ? <>Nothing fits your search. <button type="button" onClick={() => { setSearch(""); setFilter(none); }} className="font-semibold text-emerald-700 underline">Show all</button></> : "Meta has no ready-made templates in this language. Try English (US)."}
          </div>
        )
      ) : (
        <>
          <p className="text-sm text-slate-600">{list.length} {list.length === 1 ? "template" : "templates"}</p>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {list.slice(0, shown).map((c) => (
              <li key={c.name} className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <Bubble c={c} />
                <div className="space-y-3 p-4">
                  <div><p className="break-all text-sm font-semibold text-slate-900">{c.name}</p><p className="text-xs text-slate-600">{[c.category, c.usecase].filter(Boolean).map(plainWord).join(", ")}</p></div>
                  {c.usable ? <button type="button" onClick={() => setUsing(c)} className={`${plainBtn} w-full`}>Use this template</button> : <p className="text-xs text-slate-600">This one has a form that can only be set up in WhatsApp Manager.</p>}
                </div>
              </li>
            ))}
          </ul>
          {list.length > shown && <div className="text-center"><button type="button" onClick={() => setShown(shown + PAGE)} className={plainBtn}>Show more</button></div>}
        </>
      )}
      {using && <UseIt key={using.name} c={using} language={language} onClose={() => setUsing(null)} />}
    </Shell>
  );
}
