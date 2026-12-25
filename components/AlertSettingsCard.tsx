"use client";

import CountrySelect, { useCountries } from "@/components/CountryCode";
import { codeOf, fullNumber } from "@/lib/phone";
import { useEffect, useState } from "react";
import { BellRing, Loader2 } from "lucide-react";
import { toast } from "react-toastify";

type Settings = { low: boolean; lowAmount: number | string; health: boolean; plan: boolean; phone: string; whatsapp: boolean; replySite: boolean; replyApp: boolean; from: string };

const APPROVAL: Record<string, [string, string]> = {
  APPROVED: ["Approved. Alerts can be sent on WhatsApp.", "text-emerald-700"],
  PENDING: ["WhatsApp is checking the template. Until it is approved, you see alerts only here.", "text-amber-700"],
  REJECTED: ["WhatsApp rejected the template, so you see alerts only here.", "text-red-700"],
  UNKNOWN: ["We could not ask WhatsApp now. Please try again.", "text-amber-700"],
};

/** Settings → Alerts */
export default function AlertSettingsCard() {
  const [s, setS] = useState<Settings | null>(null);
  const [numbers, setNumbers] = useState<{ id: string; name: string }[]>([]);
  const [template, setTemplate] = useState("");
  const [savedPhone, setSavedPhone] = useState("");
  const [savedFrom, setSavedFrom] = useState("");
  const [testing, setTesting] = useState(false);
  const [working, setWorking] = useState("");
  const [ownWallet, setOwnWallet] = useState(true);
  const [last, setLast] = useState<{ result: string; at: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/alerts?settings=1", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!d.success) throw new Error(d.message);
        setS(d.settings);
        setSavedPhone(d.settings.phone);
        setSavedFrom(d.settings.from);
        setNumbers(d.numbers);
        setTemplate(d.template);
        setOwnWallet(d.ownWallet);
        setLast(d.lastWhatsApp);
      })
      .catch(() => setError("Could not load your alerts. Please reload the page."));
  }, []);
  const { code, setCode } = useCountries();
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!s) return;
    setBusy(true);
    setError("");
    try {
      const d = await (await fetch("/api/alerts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ settings: { ...s, phone: s.phone.trim() ? `+${fullNumber(s.phone, code)}` : "" } }) })).json();
      if (!d.success) throw new Error(d.message || "Could not save.");
      setS({ ...s, phone: d.phone });
      setSavedPhone(d.phone);
      setSavedFrom(s.from);
      toast.success("Alerts saved");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  /** Each number can belong to another WhatsApp account, with its own template */
  const check = async (from: string) => {
    setWorking("check");
    try {
      const d = await (await fetch(`/api/alerts?settings=1&from=${encodeURIComponent(from)}`, { cache: "no-store" })).json();
      setTemplate(d.success ? d.template : "UNKNOWN");
    } catch {
      setTemplate("UNKNOWN");
    } finally {
      setWorking("");
    }
  };
  const createTemplate = async () => {
    if (!s) return;
    setWorking("create");
    setError("");
    try {
      const d = await (await fetch("/api/alerts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ createTemplate: true, from: s.from }) })).json();
      if (!d.success) throw new Error(d.message || "The template could not be created.");
      setTemplate(d.template);
      toast.success(d.template === "APPROVED" ? "The template is ready" : "Template created and sent to WhatsApp for approval");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setWorking("");
    }
  };
  const test = async () => {
    setTesting(true);
    setError("");
    try {
      const d = await (await fetch("/api/alerts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ test: true }) })).json();
      if (!d.success) throw new Error(d.message || "Could not send the test.");
      toast.success("Test alert sent");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setTesting(false);
    }
  };
  const status = APPROVAL[template] || (template ? [`WhatsApp says: ${template.toLowerCase()}`, "text-amber-700"] : null);
  const box = "rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20";
  const tick = "mt-0.5 h-4 w-4 shrink-0 accent-emerald-600";
  return (
    <form onSubmit={save} className="ac-card p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><BellRing size={20} /></span>
        <div>
          <p className="font-bold text-slate-900">Alerts</p>
          <p className="mt-0.5 text-xs text-slate-500">You see alerts at the top of every page. Switch off what you don&apos;t need. It counts only for your own login.</p>
        </div>
      </div>
      {!s ? (
        !error && <Loader2 size={18} className="mt-6 animate-spin text-emerald-600" />
      ) : (
        <div className="mt-5 space-y-5">
          <fieldset className="space-y-4 rounded-xl border border-slate-200 p-4">
            <legend className="px-1 text-sm font-bold text-slate-900">When a customer replies</legend>
              <label className="flex items-start gap-3">
                <input type="checkbox" checked={s.replySite} onChange={(e) => setS({ ...s, replySite: e.target.checked })} className={tick} />
                <span className="text-sm"><b className="text-slate-900">On the website</b><span className="mt-0.5 block text-slate-600">Sound and pop-up on every page.</span></span>
              </label>
              <label className="flex items-start gap-3">
                <input type="checkbox" checked={s.replyApp} onChange={(e) => setS({ ...s, replyApp: e.target.checked })} className={tick} />
                <span className="text-sm"><b className="text-slate-900">On my phones and computers with the AllChat app</b><span className="mt-0.5 block text-slate-600">Alerts that come also when AllChat is closed. WhatsApp calls still ring.</span></span>
              </label>
            <p className="text-xs text-slate-600">Replies are never sent to your WhatsApp. You always see them in Live Chat.</p>
          </fieldset>
          {ownWallet && (
            <label className="flex items-start gap-3">
              <input type="checkbox" checked={s.low} onChange={(e) => setS({ ...s, low: e.target.checked })} className={tick} />
              <span className="text-sm">
                <b className="text-slate-900">My balance is low</b>
                <span className="mt-1.5 flex flex-wrap items-center gap-2 text-slate-600">
                  Tell me when it is below ₹
                  <input inputMode="numeric" aria-label="Amount in rupees" disabled={!s.low} value={s.lowAmount} onChange={(e) => setS({ ...s, lowAmount: e.target.value.replace(/\D/g, "") })} className={`${box} w-28 py-1.5 disabled:opacity-50`} />
                </span>
              </span>
            </label>
          )}
          <label className="flex items-start gap-3">
            <input type="checkbox" checked={s.health} onChange={(e) => setS({ ...s, health: e.target.checked })} className={tick} />
            <span className="text-sm">
              <b className="text-slate-900">My WhatsApp number or a template has a problem</b>
              <span className="mt-0.5 block text-slate-600">For example, WhatsApp lowers the quality of your number or rejects a template.</span>
            </span>
          </label>
          {ownWallet && (
            <label className="flex items-start gap-3">
              <input type="checkbox" checked={s.plan} onChange={(e) => setS({ ...s, plan: e.target.checked })} className={tick} />
              <span className="text-sm">
                <b className="text-slate-900">My plan ends soon</b>
                <span className="mt-0.5 block text-slate-600">We tell you 15, 7, 3 and 1 days before, and when it has ended.</span>
              </span>
            </label>
          )}
          <label className="flex items-start gap-3">
            <input type="checkbox" checked={s.whatsapp} onChange={(e) => setS({ ...s, whatsapp: e.target.checked })} className={tick} />
            <span className="text-sm"><b className="text-slate-900">Send alerts to my WhatsApp too</b><span className="mt-0.5 block text-slate-600">Low balance, problems, end of the plan and new leads. Off: nothing is sent, and your number stays saved.</span></span>
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">Send alerts to this WhatsApp number (optional)</span>
            <input inputMode="tel" value={s.phone} onChange={(e) => setS({ ...s, phone: e.target.value })} placeholder="WhatsApp number" className={`${box} mt-1.5 block w-full sm:max-w-xs`} />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">Country of this number</span>
            <CountrySelect value={codeOf(s.phone.length > 10 ? s.phone : "") || code} onChange={(c) => { setCode(c); setS({ ...s, phone: s.phone.length > 10 ? "" : s.phone }); }} className={`${box} mt-1.5 block w-full sm:max-w-xs`} />
          </label>
          {numbers.length > 0 && (
            <label className="block">
              <span className="text-xs font-semibold text-slate-600">Sent from your own number</span>
              <select value={s.from} disabled={!!working} onChange={(e) => { setS({ ...s, from: e.target.value }); check(e.target.value); }} className={`${box} mt-1.5 block w-full sm:max-w-xs`}>
                {numbers.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
              </select>
              <span className="mt-1.5 block text-xs text-slate-500">Each alert costs one template message from your balance. When the balance is finished, you see the alert only here.</span>
            </label>
          )}
          {!numbers.length && <p className="text-xs text-amber-700">Connect a WhatsApp number first. Alerts are sent from your own number.</p>}
          {numbers.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-sm font-bold text-slate-900">Alert template</p>
              <p className="mt-0.5 text-xs text-slate-500">WhatsApp needs an approved template to send alerts. You create it once, and every alert uses it.</p>
              <div className="mt-3 max-w-sm rounded-xl rounded-tl-sm bg-[#D9FDD3] px-3 py-2 text-[13px] leading-relaxed text-slate-800">
                <p>Hello <b>{"{{your name}}"}</b>, this is an update about your account.</p>
                <p className="mt-2"><b>{"{{the alert}}"}</b></p>
                <p className="mt-2">Please open your dashboard to check it.</p>
              </div>
              <p className="mt-1 text-[11px] text-slate-400">Type: Utility</p>
              {status && <p className={`mt-3 text-xs font-semibold ${status[1]}`}>{status[0]}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {(!template || template === "REJECTED") && (
                  <button type="button" onClick={createTemplate} disabled={!!working} className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
                    {working === "create" && <Loader2 size={13} className="animate-spin" />} {template ? "Send to WhatsApp again" : "Create template"}
                  </button>
                )}
                {template && template !== "APPROVED" && template !== "REJECTED" && (
                  <button type="button" onClick={() => check(s.from)} disabled={!!working} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">{working === "check" ? "Checking…" : "Check again"}</button>
                )}
                {template === "APPROVED" && savedPhone && savedFrom === s.from && (
                  <button type="button" onClick={test} disabled={testing} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">{testing ? "Sending…" : "Send a test"}</button>
                )}
              </div>
              {template === "APPROVED" && !savedPhone && <p className="mt-2 text-xs text-slate-500">Now add the WhatsApp number that should get the alerts, and save.</p>}
            </div>
          )}
          {last && s.phone && <p className="text-xs text-slate-500">Last WhatsApp alert ({new Date(last.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}): {last.result === "sent" ? "sent" : <span className="text-amber-700">not sent. {last.result}.</span>}</p>}
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm font-medium text-red-600">{error}</p>}
      {s && (
        <div className="mt-4 flex justify-end">
          <button type="submit" disabled={busy} className="flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50">{busy && <Loader2 size={15} className="animate-spin" />} Save alerts</button>
        </div>
      )}
    </form>
  );
}
