"use client";

/** Settings → Security: the email address that gets the code for a new password. */
import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Mail } from "lucide-react";
import { toast } from "react-toastify";

export default function LoginEmailCard() {
  const [info, setInfo] = useState<{ email: string; ready: boolean } | null>(null);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [change, setChange] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let on = true;
    fetch("/api/account/email", { cache: "no-store" }).then((r) => r.json()).then((d) => on && d.success && setInfo(d)).catch(() => {});
    return () => {
      on = false;
    };
  }, []);
  // Someone else's dashboard is open
  if (!info) return null;
  const ask = async (method: string, body: unknown) => {
    setBusy(true);
    setError("");
    try {
      const d = await (await fetch("/api/account/email", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
      if (!d.success) throw new Error(d.message);
      return d;
    } catch (e) {
      setError((e as Error).message || "Please try again.");
      return null;
    } finally {
      setBusy(false);
    }
  };
  const box = "mt-1.5 block w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-normal outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20";
  const button = "rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:bg-slate-300";
  return (
    <div className="ac-card mb-4 p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><Mail size={19} /></span>
        <div><h3 className="font-bold text-slate-900">Email address of your login</h3><p className="text-sm text-slate-500">If you forget your password, we send a code to it.</p></div>
      </div>
      {info.email && !change ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm"><span className="flex items-center gap-1.5 font-semibold text-slate-900"><CheckCircle2 size={17} className="text-emerald-600" /> {info.email}</span><button type="button" onClick={() => setChange(true)} className="font-semibold text-emerald-700 underline">Change</button></div>
      ) : !info.ready ? <p className="mt-4 text-sm text-slate-600">This is not ready yet. Please ask your admin.</p> : !sent ? (
        <form onSubmit={async (e) => { e.preventDefault(); if (await ask("POST", { email })) setSent(true); }} className="mt-4 flex max-w-lg flex-wrap items-end gap-3">
          <label className="min-w-0 flex-1 basis-56 text-xs font-semibold text-slate-600">Email address<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className={box} /></label>
          <button disabled={busy || !email} className={button}>{busy ? <Loader2 size={16} className="animate-spin" /> : "Send code"}</button>
        </form>
      ) : (
        <form onSubmit={async (e) => { e.preventDefault(); const d = await ask("PUT", { code }); if (d) { setInfo({ ...info, email: d.email }); setSent(false); setChange(false); setCode(""); toast.success("Email address confirmed"); } }} className="mt-4 flex max-w-lg flex-wrap items-end gap-3">
          <label className="text-xs font-semibold text-slate-600">Code from {email}<input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} className={`${box} !w-40 font-mono tracking-widest`} /></label>
          <button disabled={busy || code.length !== 6} className={button}>{busy ? <Loader2 size={16} className="animate-spin" /> : "Confirm"}</button>
          <button type="button" onClick={() => setSent(false)} className="py-2.5 text-sm font-semibold text-slate-600 underline">Back</button>
        </form>
      )}
      {error && <p role="alert" className="mt-3 text-sm font-medium text-red-600">{error}</p>}
    </div>
  );
}
