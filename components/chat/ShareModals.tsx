"use client";

/** Live Chat: send a location or a contact card, and show the ones in the chat. */
import { useState } from "react";
import { Loader2, LocateFixed, MapPin, Send, UserRound, X } from "lucide-react";
import CountrySelect, { useCountries } from "@/components/CountryCode";
import { call } from "@/components/chat/ChatTools";
import type { Shared } from "@/lib/shared-card";

type Props = { phone: string; number: string; open24: boolean; onClose: () => void; onSent: () => void };
export const field = "mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm font-normal text-gray-800 focus:border-emerald-400 focus:outline-none";
export const label = "mt-3 block text-xs font-semibold text-gray-600";
const optional = <span className="font-normal text-gray-500">(if you like)</span>;
const LAST = "ac:chat-place";

export function Box({ title, sub, button = "Send", wide, open24, onClose, onSend, ready, children }: Pick<Props, "open24" | "onClose"> & { title: string; sub: string; button?: string; wide?: boolean; ready: boolean; onSend: () => Promise<void>; children: React.ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async () => {
    setBusy(true);
    setError("");
    try {
      await onSend();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setBusy(false);
    }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <form role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (ready && !busy) send(); }} className={`max-h-[90vh] w-full ${wide ? "max-w-xl" : "max-w-md"} overflow-y-auto rounded-2xl bg-white p-5 shadow-xl`}>
        <div className="flex items-start justify-between gap-3">
          <div><h3 className="font-bold text-gray-900">{title}</h3><p className="text-xs text-gray-600">{sub}</p></div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"><X size={18} /></button>
        </div>
        {children}
        {!open24 && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">The customer has not written in the last 24 hours, so WhatsApp only allows a template now.</p>}
        {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
        <button disabled={busy || !ready || !open24} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 font-semibold text-white hover:bg-emerald-700 disabled:bg-gray-300">{busy ? <Loader2 size={16} className="animate-spin" /> : /^(Send|Forward)/.test(button) && <Send size={16} />} {button}</button>
      </form>
    </div>
  );
}

export function LocationModal({ phone, number, open24, onClose, onSent }: Props) {
  // The shop's own address is sent again and again: keep the last one on this computer
  const [v, setV] = useState<{ place: string; name: string; address: string }>(() => {
    try { return { place: "", name: "", address: "", ...JSON.parse(localStorage.getItem(LAST) || "{}") }; } catch { return { place: "", name: "", address: "" }; }
  });
  const [finding, setFinding] = useState(false);
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState(false);
  const askThem = async () => {
    setAsking(true);
    try { await call("/api/chat/choices", "POST", { phone, number, ask: "location", text: "Please send us your location." }); onSent(); onClose(); } catch (e) { setNote((e as Error).message); setAsking(false); }
  };
  const here = () => {
    setNote("");
    if (!navigator.geolocation) return setNote("This browser can't find your location.");
    setFinding(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setFinding(false); setV({ place: `${p.coords.latitude.toFixed(6)}, ${p.coords.longitude.toFixed(6)}`, name: "", address: "" }); },
      () => { setFinding(false); setNote("Your browser did not give the location. Paste a Google Maps link instead."); },
      { enableHighAccuracy: true, timeout: 12_000 },
    );
  };
  return (
    <Box title="Send a location" sub={`To +${phone}`} open24={open24} onClose={onClose} ready={!!v.place.trim()} onSend={async () => {
      await call("/api/chat/share", "POST", { type: "location", phone, number, ...v });
      try { localStorage.setItem(LAST, JSON.stringify(v)); } catch { /* not important */ }
      onSent();
    }}>
      <label className={label}>Google Maps link, or numbers like 30.3782, 76.7767
        <input autoFocus value={v.place} onChange={(e) => setV({ ...v, place: e.target.value })} placeholder="https://maps.app.goo.gl/…" className={field} />
      </label>
      <button type="button" onClick={here} disabled={finding} className="mt-2 flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:underline disabled:opacity-60">{finding ? <Loader2 size={14} className="animate-spin" /> : <LocateFixed size={14} />} Use where I am now</button>
      {note && <p className="mt-1 text-xs text-amber-700">{note}</p>}
      <button type="button" onClick={askThem} disabled={asking || !open24} className="mt-2 block text-xs font-bold text-emerald-700 hover:underline disabled:opacity-60">Or ask the customer for their location</button>
      <label className={label}>Name of the place {optional}<input value={v.name} maxLength={100} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="Our shop" className={field} /></label>
      <label className={label}>Address {optional}<input value={v.address} maxLength={300} onChange={(e) => setV({ ...v, address: e.target.value })} className={field} /></label>
    </Box>
  );
}

export function ContactModal({ phone, number, open24, onClose, onSent }: Props) {
  const { countries, code, setCode } = useCountries();
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  return (
    <Box title="Send a contact card" sub={`To +${phone}`} open24={open24} onClose={onClose} ready={!!name.trim() && contact.replace(/\D/g, "").length >= 7} onSend={async () => { await call("/api/chat/share", "POST", { type: "contact", phone, number, name, contact, code }); onSent(); }}>
      <label className={label}>Name on the card<input autoFocus value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="Ravi, Sales" className={field} /></label>
      <label className={label}>Country<CountrySelect value={code} onChange={setCode} countries={countries} className={field} /></label>
      <label className={label}>Phone number<input inputMode="tel" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="98765 43210" className={field} /></label>
    </Box>
  );
}

/** A location or contact in the chat. */
export function SharedCard({ shared }: { shared: Shared }) {
  const place = shared.type === "location";
  const href = place ? `https://www.google.com/maps?q=${shared.lat},${shared.lng}` : `/chat?phone=${shared.phone}`;
  const Icon = place ? MapPin : UserRound;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-xl bg-white/80 p-3 shadow-sm hover:bg-white">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white ${place ? "bg-red-600" : "bg-sky-600"}`}><Icon size={20} /></span>
      <span className="min-w-0">
        <span className="block break-words text-sm font-semibold text-gray-900">{shared.name || "Location"}</span>
        <span className="block break-words text-xs text-gray-600">{place ? shared.address || `${shared.lat}, ${shared.lng}` : `+${shared.phone}`}</span>
        <span className="block text-xs font-medium text-emerald-700">{place ? "Open in Google Maps" : "Open the chat"}</span>
      </span>
    </a>
  );
}
