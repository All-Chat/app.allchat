"use client";
/** Settings → Security: delete your own account. A window asks first, and the account name has to be typed. */
import { useEffect, useRef, useState } from "react";
import { signOut } from "next-auth/react";
import { Loader2, Trash2 } from "lucide-react";
import { call } from "@/components/chat/ChatTools";
import { plainBtn } from "@/components/ui/Shell";

const API = "/api/account/delete";

export default function DeleteAccountCard() {
  const box = useRef<HTMLDialogElement>(null);
  const [me, setMe] = useState<{ name: string; balance: number } | null>(null);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { if (open) box.current?.showModal(); }, [open]);
  const start = async () => {
    setBusy(true); setError(""); setTyped("");
    try { setMe(await call<{ success: boolean; name: string; balance: number }>(API)); setOpen(true); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const remove = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try { await call(API, "POST", { confirm: typed }); await signOut({ callbackUrl: "/" }); } catch (x) { setError((x as Error).message); setBusy(false); }
  };

  return (
    <div className="ac-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h2 className="font-bold text-slate-900">Delete account</h2>
          <p className="mt-0.5 text-sm text-slate-600">Closes your account. You can&apos;t log in any more and nothing is sent for you.</p>
        </div>
        <button type="button" onClick={start} disabled={busy} className={`${plainBtn} !border-red-200 !text-red-700 hover:!bg-red-50`}>{busy && !open ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />} Delete my account</button>
      </div>
      {error && !open && <p role="alert" className="mt-3 text-sm font-medium text-red-700">{error}</p>}
      {open && me && (
        <dialog ref={box} aria-labelledby="delete-title" onCancel={(e) => { if (busy) e.preventDefault(); }} onClose={() => { setOpen(false); setError(""); }} className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xl backdrop:bg-slate-900/50">
          <form onSubmit={remove} className="space-y-4">
            <h2 id="delete-title" className="text-lg font-bold">Are you sure you want to delete your account?</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
              <li>You are logged out and can&apos;t log in again.</li>
              <li>Campaigns, planned messages and auto-pay stop.</li>
              <li>Your API keys stop working.</li>
              {me.balance > 0 && <li>You still have ₹{me.balance.toLocaleString("en-IN", { maximumFractionDigits: 2 })} balance. You can&apos;t use it any more.</li>}
            </ul>
            <p className="text-sm text-slate-700">Your saved data is not erased at once. Ask support if you want all of it erased, or if you deleted the account by mistake.</p>
            <label className="block text-sm text-slate-700">Type your account name <b className="select-all break-all text-slate-900">{me.name}</b> to delete it
              <input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-red-400 focus:ring-2 focus:ring-red-500/20" />
            </label>
            {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => box.current?.close()} className={plainBtn}>Cancel</button>
              <button type="submit" disabled={busy || typed !== me.name} className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">{busy && <Loader2 size={16} className="animate-spin" />} Delete account</button>
            </div>
          </form>
        </dialog>
      )}
    </div>
  );
}
