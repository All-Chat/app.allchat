"use client";

/**
 * Asks for the panel password (AllChat's, or with `endpoint` a reseller's own) every time the panel is opened or reloaded, whoever is logged in.
 * Moving between admin pages does not ask again. The server checks it on every request too.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, Loader2, Lock } from "lucide-react";

export default function AdminGate({ children, endpoint = "/api/admin/unlock" }: { children: React.ReactNode; endpoint?: string }) {
  const [open, setOpen] = useState(false);
  const [left, setLeft] = useState(0);
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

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
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600"><Lock size={22} /></span>
        <h1 className="mt-4 text-xl font-bold text-slate-900">{endpoint !== "/api/admin/unlock" ? "This page is locked" : "Admin Panel"}</h1>
        <p className="mt-1 text-sm text-slate-500">{endpoint !== "/api/admin/unlock" ? "Enter your panel password to continue. This is not your login password." : "Enter the admin password to continue."}</p>
        <label className="mt-5 block text-xs font-semibold text-slate-600" htmlFor="admin-password">Password</label>
        <div className="relative mt-1.5">
          <input
            id="admin-password"
            type={show ? "text" : "password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoFocus
            autoComplete="off"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 pr-11 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20"
          />
          <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:text-slate-700">
            {show ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </div>
        {error && <p role="alert" className="mt-2 text-sm font-medium text-red-600">{error}</p>}
        <button type="submit" disabled={busy || !password} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
          {busy && <Loader2 size={16} className="animate-spin" />} {endpoint !== "/api/admin/unlock" ? "Open" : "Open Admin Panel"}
        </button>
        <Link href="/dashboard" className="mt-3 block text-center text-sm text-slate-500 hover:text-slate-800">Back to dashboard</Link>
      </form>
    </div>
  );
}
