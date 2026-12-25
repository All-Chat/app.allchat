"use client";

/** Makes a limited-time offer template: countdown, code to copy and a link (rules: lib/offers.ts). */
import Link from "next/link";
import { useEffect, useState } from "react";
import { CheckCircle2, Copy, ExternalLink, Loader2, Send, Tag, Timer, Upload, X } from "lucide-react";
import { call } from "@/components/chat/ChatTools";
import LanguageSelect from "@/components/LanguageSelect";
import { languageName, wrongLanguage } from "@/lib/template-languages";
import LegalConfirm from "@/components/legal/LegalConfirm";
import PageHeader, { headerBtn } from "@/components/ui/PageHeader";
import Shell, { card, field, label, mainBtn } from "@/components/ui/Shell";
import { renderWhatsApp } from "@/components/WhatsAppText";
import { consentToken } from "@/lib/consent-text";
import { toLocalInput } from "@/lib/local-input";
import { cleanOffer } from "@/lib/offers";

type NumberRow = { whatsappPhoneNumberId?: string; name: string };

export default function OfferPage() {
  const [f, setF] = useState({ name: "", language: "en", number: "", text: "", body: "", code: "", url: "", buttonText: "Shop now", mode: "date" as "date" | "hours", endsAt: "", hours: "24" });
  const [examples, setExamples] = useState<string[]>([]);
  const [numbers, setNumbers] = useState<NumberRow[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [legal, setLegal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [made, setMade] = useState("");
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  useEffect(() => { fetch("/api/user/whatsapp-numbers").then((r) => r.json()).then((d) => setNumbers((d.numbers || []).filter((n: NumberRow) => n.whatsappPhoneNumberId))).catch(() => {}); }, []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const boxes = [...new Set((f.body.match(/\{\{\s*\d+\s*\}\}/g) || []).map((m) => Number(m.replace(/\D/g, ""))))].sort((a, b) => a - b);
  const data = () => ({ ...f, endsAt: f.mode === "date" && f.endsAt ? new Date(f.endsAt).toISOString() : "", hours: f.mode === "hours" ? Number(f.hours) : 0, examples: boxes.map((_, i) => examples[i] || "") });
  const choose = (x?: File) => { setFile(x || null); setPreview(x ? URL.createObjectURL(x) : ""); };
  const send = async () => {
    setError("");
    const checked = cleanOffer(data());
    if (typeof checked === "string") return setError(checked);
    if (f.mode === "hours" && !data().hours) return setError("Enter how many hours the offer lasts.");
    setBusy(true);
    try {
      const form = new FormData();
      form.append("legalConsent", consentToken("template"));
      form.append("data", JSON.stringify(data()));
      if (file) form.append("file", file);
      setMade((await call<{ success: boolean; name: string }>("/api/offers", "POST", form)).name);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const wrong = wrongLanguage(f.body, f.language);
  const text = f.body.replace(/\{\{\s*(\d+)\s*\}\}/g, (m, i) => examples[boxes.indexOf(Number(i))] || m);

  return (
    <Shell>
      <PageHeader icon={Timer} title="Limited-time Offer" description="A WhatsApp template with a countdown, a code to copy and a link." actions={<Link href="/dashboard/view-templates" className={headerBtn.secondary}>View templates</Link>} />
      {made ? (
        <div className={`${card} py-12 text-center`}>
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
          <h2 className="mt-3 text-lg font-bold">Sent to Meta</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">Meta checks “{made}” first. When it is approved, choose it in Create Campaign or Send Test Message.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2"><Link href="/campaigns/create" className={headerBtn.primary}>Create campaign</Link><button onClick={() => { setMade(""); setF({ ...f, name: "" }); }} className={headerBtn.secondary}>Make another offer</button></div>
        </div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <form onSubmit={(e) => { e.preventDefault(); send(); }} className="space-y-6">
            <section className={`${card} grid gap-4 sm:grid-cols-2`}>
              <label className={label}>Template name<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_") })} placeholder="diwali_offer" className={field} /></label>
              <label className={label}>Language of the message<LanguageSelect value={f.language} onChange={(language) => setF({ ...f, language })} className={field} /></label>
              {numbers.length > 1 && <label className={`${label} sm:col-span-2`}>WhatsApp number<select value={f.number} onChange={set("number")} className={field}><option value="">Main number</option>{numbers.map((n) => <option key={n.whatsappPhoneNumberId} value={n.whatsappPhoneNumberId}>{n.name}</option>)}</select></label>}
            </section>
            <section className={`${card} space-y-4`}>
              <label className={label}>Photo or video (if you like)
                <span className="mt-1 flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 px-3 py-4 text-sm font-semibold text-slate-700 hover:border-emerald-500"><Upload size={16} />{file ? file.name : "Choose a JPG, PNG or MP4"}<input type="file" accept="image/jpeg,image/png,video/mp4" className="sr-only" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} /></span>
              </label>
              {file && <button type="button" onClick={() => choose()} className="flex items-center gap-1 text-xs font-semibold text-red-700 hover:underline"><X size={13} /> Take it out</button>}
              <label className={label}>Offer title <span className="font-normal">({f.text.length} of 16)</span><input value={f.text} maxLength={16} onChange={set("text")} placeholder="Diwali offer!" className={field} /></label>
              <label className={label}>Message <span className="font-normal">({f.body.length} of 600). Write {"{{1}}"} where the customer&apos;s name or another word goes.</span><textarea rows={5} maxLength={600} value={f.body} onChange={set("body")} placeholder="Hi {{1}}, get 20% off everything in our shop. Use the code before the time runs out." className={field} /></label>
              {wrong !== null && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">{wrong ? `This text looks like ${languageName(wrong)}` : `${languageName(f.language)} must be written in its own letters`}, but {languageName(f.language)} is chosen. Meta will most likely refuse it.</p>}
              {boxes.map((b, i) => <label key={b} className={label}>Example for {`{{${b}}}`}<input value={examples[i] || ""} onChange={(e) => setExamples(boxes.map((_, j) => (j === i ? e.target.value : examples[j] || "")))} placeholder={i ? "" : "Priya"} className={field} /></label>)}
            </section>
            <section className={`${card} space-y-4`}>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={label}>Offer code<input value={f.code} maxLength={15} onChange={(e) => setF({ ...f, code: e.target.value.replace(/[^A-Za-z0-9]/g, "") })} placeholder="DIWALI20" className={field} /></label>
                <label className={label}>Text of the link button<input value={f.buttonText} maxLength={25} onChange={set("buttonText")} className={field} /></label>
                <label className={`${label} sm:col-span-2`}>Link<input value={f.url} onChange={set("url")} placeholder="https://example.com/diwali" className={field} /></label>
              </div>
              <fieldset>
                <legend className={label}>When does the offer end?</legend>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  {([["date", "On a day", "The same end for everyone"], ["hours", "Some hours after sending", "Every customer gets the same time"]] as const).map(([k, a, b]) => <label key={k} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm ${f.mode === k ? "border-emerald-600 bg-emerald-50" : "border-slate-200"}`}><input type="radio" name="end" checked={f.mode === k} onChange={() => setF({ ...f, mode: k })} className="mt-0.5 accent-emerald-600" /><span><b className="font-semibold">{a}</b><span className="block text-xs text-slate-600">{b}</span></span></label>)}
                </div>
                {f.mode === "date" ? <input type="datetime-local" aria-label="End of the offer" value={f.endsAt} min={toLocalInput(new Date())} onChange={set("endsAt")} className={`${field} mt-3`} /> : <label className={`${label} mt-3`}>Hours (1 to 720)<input inputMode="numeric" value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value.replace(/\D/g, "") })} className={field} /></label>}
              </fieldset>
            </section>
            <LegalConfirm kind="template" onChange={setLegal} />
            {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
            <button disabled={busy || !legal || !f.name} className={mainBtn}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Send to Meta for approval</button>
          </form>
          <aside className={`${card} lg:sticky lg:top-20`}>
            <p className="mb-3 text-xs font-bold text-slate-600">Preview</p>
            <div className="ac-chat-bg rounded-xl p-3">
              <div className="ac-bubble-in overflow-hidden rounded-lg text-sm shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element -- the chosen file */}
                {file && (file.type.startsWith("video") ? <video src={preview} className="max-h-48 w-full bg-black" /> : <img src={preview} alt="" className="max-h-48 w-full object-cover" />)}
                <div className="m-2 flex items-center gap-3 rounded-lg bg-slate-100 p-2.5"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white"><Tag size={16} /></span><span><b className="block">{f.text || "Offer title"}</b><span className="text-xs text-slate-600">{f.mode === "hours" ? `Ends in ${f.hours || "…"} hours` : f.endsAt ? `Ends ${new Date(f.endsAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : "Ends on …"}</span><span className="block text-xs text-slate-600">Code: {f.code || "…"}</span></span></div>
                <p className="whitespace-pre-wrap break-words px-3 pb-3 text-slate-800">{text ? renderWhatsApp(text) : "Your message"}</p>
                <p className="flex items-center justify-center gap-2 border-t border-slate-200 py-2 font-semibold text-sky-700"><Copy size={14} /> Copy offer code</p>
                <p className="flex items-center justify-center gap-2 border-t border-slate-200 py-2 font-semibold text-sky-700"><ExternalLink size={14} /> {f.buttonText || "Link"}</p>
              </div>
            </div>
          </aside>
        </div>
      )}
    </Shell>
  );
}
