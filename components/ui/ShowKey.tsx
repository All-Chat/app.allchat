"use client";
/** The eye next to an API key: asks for the key's password, then shows the whole key until it is hidden again. */
import { useState } from "react";
import { Check, Copy, Eye, EyeOff, Loader2 } from "lucide-react";
import { call } from "@/components/chat/ChatTools";
import PasswordInput from "@/components/ui/PasswordInput";
import { plainBtn } from "@/components/ui/Shell";

export default function ShowKey({ api, id, prefix, canShow }: { api: string; id: string; prefix: string; canShow: boolean }) {
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState("");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const show = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try { setKey((await call<{ success: boolean; key: string }>(api, "POST", { show: id, password })).key); setAsking(false); } catch (x) { setError((x as Error).message); }
    setPassword(""); setBusy(false);
  };
  const small = "rounded-lg p-1.5 text-slate-600 hover:bg-slate-100";
  return (
    <div className="text-sm text-slate-600">
      <span className="flex items-center gap-1">
        <code className="break-all">{key || `${prefix}…`}</code>
        {key && <button type="button" aria-label="Copy key" title="Copy key" onClick={() => navigator.clipboard.writeText(key).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {})} className={small}>{copied ? <Check size={15} /> : <Copy size={15} />}</button>}
        {canShow && <button type="button" aria-label={key ? "Hide key" : "Show key"} title={key ? "Hide key" : "Show key"} aria-expanded={asking} onClick={() => { setError(""); if (key) setKey(""); else setAsking(!asking); }} className={small}>{key ? <EyeOff size={15} /> : <Eye size={15} />}</button>}
      </span>
      {asking && (
        <form onSubmit={show} className="mt-1.5 flex max-w-sm items-start gap-2">
          <div className="flex-1"><PasswordInput autoFocus aria-label="Password of this key" placeholder="Password of this key" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-400" /></div>
          <button type="submit" disabled={busy || !password} className={`${plainBtn} !px-3 !py-2`}>{busy && <Loader2 size={14} className="animate-spin" />} Show</button>
        </form>
      )}
      {error && <p role="alert" className="mt-1 text-xs font-medium text-red-700">{error}</p>}
    </div>
  );
}
