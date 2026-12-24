"use client";

/** Inside a reseller's or main account's panel: change the panel password. Not shown when the panel has none. */
import { useEffect, useState } from "react";
import { KeyRound, Loader2, X } from "lucide-react";
import { toast } from "react-toastify";
import PasswordInput from "@/components/ui/PasswordInput";

const field = "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20";

export default function PanelPasswordButton() {
  const [has, setHas] = useState(false);
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/panel/unlock", { cache: "no-store" }).then((r) => r.json()).then((d) => setHas(!!d.needed)).catch(() => {});
  }, []);
  if (!has) return null;

  const close = () => {
    setOpen(false);
    setCurrent("");
    setPassword("");
    setAgain("");
    setError("");
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (password.length < 8) return setError("The new password must have at least 8 characters.");
    if (password !== again) return setError("The two new passwords are not the same.");
    setBusy(true);
    try {
      const d = await fetch("/api/panel/unlock", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ current, password }) }).then((r) => r.json());
      if (!d.success) throw new Error(d.message || "Could not change the password.");
      toast.success("Panel password changed");
      close();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"><KeyRound size={16} /> Panel password</button>
      {open && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/40 p-4 text-left backdrop-blur-sm">
          <form onSubmit={save} role="dialog" aria-modal="true" aria-label="Change panel password" className="relative w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <button type="button" onClick={close} aria-label="Close" className="absolute right-4 top-4 rounded-lg p-1 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
            <h2 className="text-lg font-bold text-slate-900">Change panel password</h2>
            <p className="mt-1 text-sm text-slate-500">This is only for this panel. Your login password is in Settings.</p>
            <div className="mt-4 space-y-3 text-xs font-semibold text-slate-600">
              <label className="block">Current panel password<PasswordInput value={current} onChange={(e) => setCurrent(e.target.value)} required autoComplete="off" className={field} /></label>
              <label className="block">New panel password<PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="off" className={field} /></label>
              <label className="block">New panel password again<PasswordInput value={again} onChange={(e) => setAgain(e.target.value)} required autoComplete="off" className={field} /></label>
            </div>
            {error && <p role="alert" className="mt-3 text-sm font-medium text-red-600">{error}</p>}
            <button type="submit" disabled={busy} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50">{busy && <Loader2 size={16} className="animate-spin" />} Change password</button>
          </form>
        </div>
      )}
    </>
  );
}
