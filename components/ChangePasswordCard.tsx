"use client";

/** Settings → Security: change your own password. */
import { useState } from "react";
import { signOut } from "next-auth/react";
import { KeyRound, Loader2 } from "lucide-react";
import PasswordInput from "@/components/ui/PasswordInput";
import { toast } from "react-toastify";

export default function ChangePasswordCard() {
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (password.length < 8) return setError("The new password must have at least 8 characters.");
    if (password !== again) return setError("The two new passwords are not the same.");
    setBusy(true);
    try {
      const d = await fetch("/api/account/password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ current, password }) }).then((r) => r.json());
      if (!d.success) throw new Error(d.message || "Could not change the password.");
      toast.success("Password changed. Please log in with the new one.");
      setTimeout(() => signOut({ callbackUrl: "/" }), 1500);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  const field = (id: string, label: string, value: string, set: (v: string) => void, auto: string) => (
    <label className="block" htmlFor={id}>
      <span className="text-xs font-semibold text-slate-600">{label}</span>
      <PasswordInput id={id} value={value} onChange={(e) => set(e.target.value)} autoComplete={auto} required className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20" />
    </label>
  );

  return (
    <form onSubmit={submit} className="ac-card p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><KeyRound size={20} /></span>
        <div>
          <p className="font-bold text-slate-900">Change password</p>
          <p className="mt-0.5 text-xs text-slate-500">After the change, you log in again on every device.</p>
        </div>
      </div>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">{field("pw-current", "Current password", current, setCurrent, "current-password")}</div>
        {field("pw-new", "New password (at least 8 characters)", password, setPassword, "new-password")}
        {field("pw-again", "New password again", again, setAgain, "new-password")}
      </div>
      {error && <p role="alert" className="mt-3 text-sm font-medium text-red-600">{error}</p>}
      <div className="mt-4 flex justify-end">
        <button type="submit" disabled={busy || !current || !password || !again} className="flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50">
          {busy && <Loader2 size={15} className="animate-spin" />} Change password
        </button>
      </div>
      <p className="mt-3 text-xs text-slate-500">Forgot your current password? Ask your admin to set a new one.</p>
    </form>
  );
}
