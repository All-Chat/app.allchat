"use client";
/** Sends an API key by email: the token in the text, and the PDF guide with the token attached. */
import { useState } from "react";
import { CheckCircle2, Loader2, Mail } from "lucide-react";
import { call } from "@/components/chat/ChatTools";
import { field, label, mainBtn, plainBtn } from "@/components/ui/Shell";

export default function EmailKey({ api, id, email, onClose }: { api: string; id: string; email: string; onClose: () => void }) {
  const [to, setTo] = useState(email);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try { await call(api, "POST", { mail: id, to, note }); setSent(to); } catch (x) { setError((x as Error).message); }
    setBusy(false);
  };
  if (sent) return <div role="status" className="flex w-full flex-wrap items-center gap-3 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><CheckCircle2 size={17} /><span className="flex-1">The email with the token and the PDF was sent to {sent}.</span><button type="button" onClick={onClose} className={`${plainBtn} !px-3 !py-1.5`}>Close</button></div>;
  return (
    <form onSubmit={send} className="w-full space-y-3 rounded-xl border border-slate-200 p-4">
      <label className={label}>Send to<input type="email" required maxLength={200} autoComplete="off" value={to} onChange={(e) => setTo(e.target.value)} placeholder="name@company.com" className={field} /></label>
      <label className={label}>Your own message (optional)<textarea rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} className={field} /></label>
      <p className="text-xs text-slate-600">The email says how to start and has the full token. The PDF guide with the token is attached. Check the address well: whoever gets this email can use the key.</p>
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || !to.trim()} className={mainBtn}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Mail size={16} />} Send email</button>
        <button type="button" onClick={onClose} className={plainBtn}>Cancel</button>
      </div>
    </form>
  );
}
