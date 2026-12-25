"use client";

import { useState } from "react";
import { ExternalLink, Loader2, Plus, Store, Trash2, X } from "lucide-react";
import { toast } from "react-toastify";
import { call } from "@/components/chat/ChatTools";
import BusinessPage, { ofPlace, useGoogle, Wait } from "@/components/google/Business";
import { card, field, label, mainBtn, plainBtn } from "@/components/ui/Shell";
import { DAYS, type Category, type Place, type Profile, type Service, type SpecialDay, type Week } from "@/lib/google-business-logic";

type Save = (part: string, data: object) => Promise<boolean>;
type Part = { p: Profile; save: Save; busy: string };
const out = (href: string, text: string) => <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-emerald-700 underline">{text} <ExternalLink size={13} /></a>;
const clock = (t: string) => (t === "24:00" ? "00:00" : t);

/** One part of the profile with its own save button, so only that part is sent to Google. */
function Box({ id, title, help, busy, onSave, children, off }: { id: string; title: string; help?: React.ReactNode; busy: string; onSave: () => void; children: React.ReactNode; off?: boolean }) {
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(); }} className={`${card} space-y-4`}>
      <div><h2 className="font-bold">{title}</h2>{help && <p className="mt-1 text-sm text-slate-600">{help}</p>}</div>
      {children}
      {!off && <div><button disabled={!!busy} className={mainBtn}>{busy === id && <Loader2 size={14} className="animate-spin" />} Save on Google</button></div>}
    </form>
  );
}

function About({ p, save, busy }: Part) {
  const [about, setAbout] = useState(p.about);
  return <Box id="about" title="Description" help="What you do, for whom and where. Google doesn't allow links, prices or offers here." busy={busy} onSave={() => save("about", { about })}><label className={label}>Text<textarea rows={6} maxLength={750} value={about} onChange={(e) => setAbout(e.target.value)} className={field} /><span className="mt-1 block font-normal text-slate-600">{about.length} of 750</span></label></Box>;
}
function Contact({ p, save, busy }: Part) {
  const [phone, setPhone] = useState(p.phone), [more, setMore] = useState(p.phones.join(", ")), [website, setWebsite] = useState(p.website);
  return (
    <Box id="contact" title="Phone and website" busy={busy} onSave={() => save("contact", { phone, phones: more.split(","), website })}>
      <label className={label}>Phone number<input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" className={field} /></label>
      <label className={label}>More numbers, up to 2, with a comma between<input value={more} onChange={(e) => setMore(e.target.value)} className={field} /></label>
      <label className={label}>Website<input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://" className={field} /></label>
    </Box>
  );
}
function WhatsApp({ p, save, busy }: Part) {
  const [number, setNumber] = useState((p.whatsapp.link.match(/(?:wa\.me\/|phone=)\+?(\d+)/) || [])[1] || "");
  if (!p.whatsapp.can) return null;
  return <Box id="whatsapp" title="WhatsApp button on Google" help="People tap it and write to you on WhatsApp. With your AllChat number, the messages come into Live Chat." busy={busy} onSave={() => save("whatsapp", { number })}><label className={label}>WhatsApp number with country code<input inputMode="tel" value={number} onChange={(e) => setNumber(e.target.value)} placeholder="919876543210" className={field} /><span className="mt-1 block font-normal text-slate-600">Leave it empty to take the button away.</span></label></Box>;
}
function Hours({ p, save, busy }: Part) {
  const [week, setWeek] = useState<Week>(p.week || DAYS.map(() => []));
  const day = (i: number, d: Week[number]) => setWeek(week.map((x, j) => (j === i ? d : x)));
  if (!p.week) return <Box id="hours" title="Opening hours" off busy={busy} onSave={() => {}}><p className="text-sm">Your hours on Google are special, so they can&apos;t be changed here. {out("https://business.google.com", "Change them on Google")}</p></Box>;
  return (
    <Box id="hours" title="Opening hours" help="Closing after midnight is fine, for example 18:00 to 02:00." busy={busy} onSave={() => save("hours", { week })}>
      <ul className="space-y-3">{DAYS.map((name, i) => {
        const d = week[i], all = d.length === 1 && d[0].from === "00:00" && d[0].to === "24:00";
        return (
          <li key={name} className="border-b border-slate-100 pb-3 text-sm last:border-0">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><b className="w-24">{name}</b>
              <label className="flex items-center gap-2"><input type="checkbox" checked={!!d.length} onChange={(e) => day(i, e.target.checked ? [{ from: "09:00", to: "18:00" }] : [])} /> Open</label>
              {!!d.length && <label className="flex items-center gap-2"><input type="checkbox" checked={all} onChange={(e) => day(i, [e.target.checked ? { from: "00:00", to: "24:00" } : { from: "09:00", to: "18:00" }])} /> All day and night</label>}
              {!d.length && <span className="text-slate-600">Closed</span>}
            </div>
            {!all && d.map((r, j) => (
              <div key={j} className="mt-2 flex flex-wrap items-center gap-2">
                <input required type="time" aria-label={`${name} opens`} value={r.from} onChange={(e) => day(i, d.map((x, k) => (k === j ? { ...x, from: e.target.value } : x)))} className={`${field} !mt-0 !w-32`} /> to
                <input required type="time" aria-label={`${name} closes`} value={clock(r.to)} onChange={(e) => day(i, d.map((x, k) => (k === j ? { ...x, to: e.target.value } : x)))} className={`${field} !mt-0 !w-32`} />
                {d.length > 1 && <button type="button" aria-label="Remove this time" onClick={() => day(i, d.filter((_, k) => k !== j))} className="rounded-lg p-2 text-red-700 hover:bg-red-50"><X size={16} /></button>}
                {j === d.length - 1 && d.length < 3 && <button type="button" onClick={() => day(i, [...d, { from: "", to: "" }])} className="text-xs font-semibold text-emerald-700 underline">Add a break</button>}
              </div>
            ))}
          </li>
        );
      })}</ul>
      <button type="button" onClick={() => setWeek(week.map(() => week[0].map((r) => ({ ...r }))))} className="block text-sm font-semibold text-emerald-700 underline">Copy Monday to all days</button>
    </Box>
  );
}
function Special({ p, save, busy }: Part) {
  const [today] = useState(() => new Date().toLocaleDateString("en-CA"));
  const [list, setList] = useState<SpecialDay[]>(p.special.filter((s) => s.date >= today).map((s) => ({ ...s, to: clock(s.to) })));
  const set = (i: number, x: Partial<SpecialDay>) => setList(list.map((s, j) => (j === i ? { ...s, ...x } : s)));
  return (
    <Box id="special" title="Holidays and special days" help="These days count before your normal hours." busy={busy} onSave={() => save("special", { special: list })}>
      {!p.hasHours ? <p className="text-sm text-slate-600">Save your normal opening hours first.</p> : (
        <>
          <ul className="space-y-3">{list.map((s, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2 text-sm">
              <input required type="date" min={today} aria-label="Date" value={s.date} onChange={(e) => set(i, { date: e.target.value })} className={`${field} !mt-0 !w-40`} />
              <label className="flex items-center gap-2 px-1"><input type="checkbox" checked={s.closed} onChange={(e) => set(i, { closed: e.target.checked, from: "10:00", to: "14:00" })} /> Closed</label>
              {!s.closed && <><input required type="time" aria-label="Opens" value={s.from} onChange={(e) => set(i, { from: e.target.value })} className={`${field} !mt-0 !w-32`} /> to <input required type="time" aria-label="Closes" value={s.to} onChange={(e) => set(i, { to: e.target.value })} className={`${field} !mt-0 !w-32`} /></>}
              <button type="button" aria-label="Remove this day" onClick={() => setList(list.filter((_, j) => j !== i))} className="rounded-lg p-2 text-red-700 hover:bg-red-50"><Trash2 size={16} /></button>
            </li>
          ))}</ul>
          <button type="button" onClick={() => setList([...list, { date: "", closed: true, from: "", to: "" }])} className={`${plainBtn} !py-2`}><Plus size={14} /> Add a day</button>
        </>
      )}
    </Box>
  );
}
function Categories({ p, save, busy, place }: Part & { place: Place }) {
  const [main, setMain] = useState(p.category), [more, setMore] = useState(p.more), [q, setQ] = useState(""), [hits, setHits] = useState<Category[] | null>(null), [looking, setLooking] = useState(false);
  const find = async () => {
    if (q.trim().length < 2) return;
    setLooking(true);
    try { setHits((await call<{ success: boolean; categories: Category[] }>(`/api/google-business?${new URLSearchParams({ what: "categories", ...ofPlace(place), q, region: p.region })}`)).categories); } catch (e) { toast.error((e as Error).message); }
    setLooking(false);
  };
  const used = (c: Category) => c.id === main?.id || more.some((x) => x.id === c.id);
  return (
    <Box id="categories" title="Categories" help="The main category decides most for which searches you are found. Add others only if they really fit." busy={busy} onSave={() => { if (main) save("categories", { category: main.id, more: more.map((c) => c.id) }); else toast.error("Choose a main category."); }}>
      <p className="text-sm">Main: <b>{main?.label || "not chosen"}</b></p>
      {!!more.length && <ul className="flex flex-wrap gap-2">{more.map((c) => <li key={c.id} className="flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 py-1 pl-3 pr-1 text-sm">{c.label}<button type="button" aria-label={`Remove ${c.label}`} onClick={() => setMore(more.filter((x) => x.id !== c.id))} className="rounded-full p-1 hover:bg-slate-200"><X size={14} /></button></li>)}</ul>}
      <div className="flex gap-2"><input aria-label="Find a category" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); find(); } }} placeholder="Start of the name, for example Bak" className={`${field} !mt-0`} /><button type="button" onClick={find} disabled={looking} className={plainBtn}>{looking ? <Loader2 size={14} className="animate-spin" /> : "Find"}</button></div>
      {hits && (hits.length ? <ul className="divide-y divide-slate-100 text-sm">{hits.map((c) => <li key={c.id} className="flex flex-wrap items-center gap-2 py-2"><span className="flex-1">{c.label}</span>{used(c) ? <span className="text-xs text-slate-600">Chosen</span> : <><button type="button" onClick={() => setMain(c)} className="font-semibold text-emerald-700 underline">Make main</button>{more.length < 9 && <button type="button" onClick={() => setMore([...more, c])} className="font-semibold text-emerald-700 underline">Add</button>}</>}</li>)}</ul> : <p className="text-sm text-slate-600">Google has no category that starts like this. Try another word in English.</p>)}
    </Box>
  );
}
function Services({ p, save, busy }: Part) {
  const [list, setList] = useState<Service[]>(p.services);
  if (!p.canServices) return null;
  const set = (i: number, x: Partial<Service>) => setList(list.map((s, j) => (j === i ? { ...s, ...x } : s)));
  return (
    <Box id="services" title="Services" help={p.fixedServices ? `${p.fixedServices} more from Google's own list stay as they are.` : "What people can get from you."} busy={busy} onSave={() => save("services", { services: list })}>
      <ul className="space-y-3">{list.map((s, i) => (
        <li key={i} className="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-[1fr_8rem_auto]">
          <input required maxLength={140} aria-label="Name of the service" placeholder="Name" value={s.name} onChange={(e) => set(i, { name: e.target.value })} className={`${field} !mt-0`} />
          {p.currency ? <input inputMode="decimal" aria-label={`Price in ${p.currency}`} placeholder={`Price ${p.currency}`} value={s.price} onChange={(e) => set(i, { price: e.target.value })} className={`${field} !mt-0`} /> : <span />}
          <button type="button" aria-label={`Remove ${s.name || "service"}`} onClick={() => setList(list.filter((_, j) => j !== i))} className="justify-self-start rounded-lg p-2 text-red-700 hover:bg-red-50"><Trash2 size={16} /></button>
          <input maxLength={250} aria-label="Short text" placeholder="Short text (you can leave it empty)" value={s.note} onChange={(e) => set(i, { note: e.target.value })} className={`${field} !mt-0 sm:col-span-3`} />
        </li>
      ))}</ul>
      <button type="button" onClick={() => setList([...list, { name: "", note: "", price: "" }])} className={`${plainBtn} !py-2`}><Plus size={14} /> Add a service</button>
    </Box>
  );
}

function Editor({ place }: { place: Place }) {
  const { data, problem, load } = useGoogle<{ profile: Profile }>("profile", place);
  const [busy, setBusy] = useState("");
  if (!data) return <Wait problem={problem} again={load} />;
  const p = data.profile;
  const save: Save = async (part, more) => {
    setBusy(part);
    let done = false;
    try { await call("/api/google-business", "POST", { do: "save", part, ...ofPlace(place), ...more }); done = true; toast.success("Sent to Google. It can take some time until people see it."); if (part === "hours" || part === "status") await load(); } catch (e) { toast.error((e as Error).message); }
    setBusy("");
    return done;
  };
  const same = { p, save, busy };
  return (
    <>
      <section className={`${card} space-y-3 text-sm`}>
        <p className="text-lg font-bold">{p.name}</p><p>{p.address || "No address on Google"}</p>
        <p className="text-slate-600">Change your name or address on Google itself, because Google often checks the business again after that. {out("https://business.google.com", "Open Google")}</p>
        {p.mapsLink && <p>{out(p.mapsLink, "See your business on Google Maps")}</p>}
        {!p.verified && <p className="rounded-xl bg-red-50 px-4 py-3 text-red-900">Google has not confirmed this business, so people may not see your changes. {out("https://business.google.com", "Confirm it on Google")}</p>}
        {p.pending && <p className="rounded-xl bg-amber-50 px-4 py-3 text-amber-900">Google is still checking some of your last changes.</p>}
        {p.closedForGood ? <p className="rounded-xl bg-red-50 px-4 py-3 text-red-900">Google shows this business as closed for good. {out("https://business.google.com", "Open it again on Google")}</p> : (
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3"><span className="flex-1">{p.closedForNow ? "Google shows your business as closed for now." : "Your business is shown as open."}</span><button disabled={!!busy} onClick={() => { if (window.confirm(p.closedForNow ? "Show your business as open again?" : "Show your business as closed for now? Everybody on Google sees this.")) save("status", { closed: !p.closedForNow }); }} className={`${plainBtn} !py-2`}>{busy === "status" && <Loader2 size={14} className="animate-spin" />}{p.closedForNow ? "Open again" : "Closed for now"}</button></div>
        )}
      </section>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6"><About {...same} /><Contact {...same} /><WhatsApp {...same} /><Categories {...same} place={place} /></div>
        <div className="space-y-6"><Hours {...same} /><Special {...same} /><Services {...same} /></div>
      </div>
    </>
  );
}
export default function ProfilePage() {
  return <BusinessPage icon={Store} title="Google Profile" description="Change what people see about your business on Google Search and Maps.">{(p) => <Editor place={p} />}</BusinessPage>;
}
