"use client";

/** Login page: a new password with a 6-digit code by email (app/api/password-reset). */
import { useState } from "react";
import { Loader2 } from "lucide-react";
import PasswordInput from "@/components/ui/PasswordInput";

const box = "mt-1.5 block w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20";

export default function ForgotPassword({ name, google, onDone }: { name: string; google: boolean; onDone: (name: string) => void }) {
  const [who, setWho] = useState(name);
  const [sent, setSent] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const ask = async (method: string, body: unknown) => {
    setBusy(true);
    setError("");
    try {
      const d = await (await fetch("/api/password-reset", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
      if (!d.success) throw new Error(d.message || "Something went wrong. Please try again.");
      return d;
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  };
  if (done) return <p role="status" className="mt-3 rounded-xl bg-emerald-50 p-3.5 text-sm font-semibold text-emerald-800">Your new password is saved. You can log in now.</p>;
  const button = "mt-3 flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-40";
  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <p className="text-sm font-bold text-slate-900">Set a new password</p>
      {!sent ? (
        <>
          <label className="mt-2 block text-xs font-semibold text-slate-600">Your username or email address<input value={who} onChange={(e) => setWho(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} autoCapitalize="none" className={box} /></label>
          <button type="button" disabled={busy || !who.trim()} onClick={async () => { const d = await ask("POST", { who }); if (d) setSent(d.message); }} className={button}>{busy && <Loader2 size={14} className="animate-spin" />} Send me a code</button>
        </>
      ) : (
        <>
          <p className="mt-1 text-xs text-slate-600">{sent}</p>
          <label className="mt-3 block text-xs font-semibold text-slate-600">6-digit code<input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} className={`${box} font-mono tracking-widest`} /></label>
          <label className="mt-3 block text-xs font-semibold text-slate-600">New password<PasswordInput autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} placeholder="At least 8 letters or numbers" className={box} /></label>
          <button type="button" disabled={busy || code.length !== 6 || password.length < 8} onClick={async () => { const d = await ask("PUT", { who, code, password }); if (d) { setDone(true); onDone(d.name); } }} className={button}>{busy && <Loader2 size={14} className="animate-spin" />} Save new password</button>
          <button type="button" onClick={() => { setSent(""); setCode(""); setError(""); }} className="mt-3 text-xs font-semibold text-slate-600 underline">Send a new code</button>
        </>
      )}
      {error && <p role="alert" className="mt-2 text-xs font-semibold text-red-700">{error}</p>}
      <p className="mt-3 text-xs text-slate-600">{google ? <>Signed up with Google? You can also <a className="font-semibold underline" href="/signup">set a new password with Google</a>. </> : null}No confirmed email address? Ask your administrator.</p>
    </div>
  );
}
