"use client";

/**
 * Asks for the panel password (AllChat's, or with `endpoint` a reseller's own) every time the panel is opened or reloaded, whoever is logged in.
 * Moving between admin pages does not ask again. The server checks it on every request too.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Eye, EyeOff, Loader2, Lock, ShieldCheck } from "lucide-react";
import { useBrand } from "@/components/BrandProvider";
import BrandLogo from "@/components/ui/BrandLogo";

export default function AdminGate({ children, endpoint = "/api/admin/unlock" }: { children: React.ReactNode; endpoint?: string }) {
  const [open, setOpen] = useState(false);
  const [left, setLeft] = useState(0);
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [caps, setCaps] = useState(false);
  const brand = useBrand();

  // Ask again when the time is over
  useEffect(() => {
    if (!open || !left) return;
    const t = setTimeout(() => setOpen(false), left);
    return () => clearTimeout(t);
  }, [open, left]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
      const d = await r.json().catch(() => ({}));
      if (!d.success) throw new Error(d.message || "Something went wrong. Try again.");
      setPassword("");
      setLeft(d.left || 0);
      setOpen(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (open) return <>{children}</>;
  const own = endpoint !== "/api/admin/unlock"; // a reseller's or main account's own panel password
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-slate-50 via-white to-emerald-50 p-4">
      <div aria-hidden className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-emerald-200/40 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-40 -left-32 h-96 w-96 rounded-full bg-sky-200/40 blur-3xl" />
      <div className="relative w-full max-w-md">
        {brand.logoUrl && <div className="mb-6 flex justify-center"><BrandLogo brand={brand} className="h-11 w-auto max-w-[220px] object-contain" /></div>}
        <form onSubmit={submit} className="rounded-3xl border border-slate-200/80 bg-white p-7 shadow-xl shadow-slate-200/60 sm:p-9">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-500/30"><ShieldCheck size={30} /></span>
          <h1 className="mt-5 text-center text-2xl font-bold tracking-tight text-slate-900">{own ? "This page is locked" : "Admin Panel"}</h1>
          <p className="mt-1.5 text-center text-sm text-slate-500">{own ? "Type your panel password. It is not your login password." : "Type the admin password to go in."}</p>
          <label className="mt-7 block text-sm font-semibold text-slate-700" htmlFor="admin-password">Password</label>
          <div className="relative mt-2">
            <Lock size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              id="admin-password"
              type={show ? "text" : "password"}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError("");
              }}
              onKeyUp={(e) => setCaps(e.getModifierState("CapsLock"))}
              placeholder="Your password"
              autoFocus
              autoComplete="off"
              aria-invalid={!!error}
              className={`w-full rounded-2xl border bg-slate-50 py-3.5 pl-11 pr-12 text-base outline-none transition focus:bg-white focus:ring-4 ${error ? "border-red-300 focus:border-red-400 focus:ring-red-500/10" : "border-slate-200 focus:border-emerald-500 focus:ring-emerald-500/15"}`}
            />
            <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
              {show ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          </div>
          {caps && <p className="mt-2 text-xs font-medium text-amber-700">Caps Lock is on</p>}
          {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700">{error}</p>}
          <button type="submit" disabled={busy || !password} className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-3.5 text-base font-bold text-white shadow-lg shadow-emerald-600/20 transition hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none">
            {busy ? <><Loader2 size={18} className="animate-spin" /> Checking…</> : <>Open <ArrowRight size={18} /></>}
          </button>
        </form>
        <Link href="/dashboard" className="mt-5 flex items-center justify-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900"><ArrowLeft size={15} /> Back to dashboard</Link>
      </div>
    </div>
  );
}
