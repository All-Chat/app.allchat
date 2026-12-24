/* eslint-disable @next/next/no-img-element */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

/** Settings → Security: turn two-factor authentication (authenticator app codes) on or off. */
import { useCallback, useEffect, useState } from "react";
import { ShieldCheck, ShieldAlert, Loader2, Copy, Check, KeyRound, Smartphone, Download } from "lucide-react";
import { toast } from "react-toastify";
import PasswordInput from "@/components/ui/PasswordInput";

export default function SecurityCard({ required = false }: { required?: boolean }) {
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [recoveryLeft, setRecoveryLeft] = useState(0);
  const [setup, setSetup] = useState<{ qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [mode, setMode] = useState<"idle" | "disable" | "recovery">("idle");
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await fetch("/api/account/2fa", { cache: "no-store" }).then((r) => r.json());
      if (d.success) {
        setEnabled(!!d.enabled);
        setRecoveryLeft(d.recoveryLeft || 0);
      }
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const call = async (body: any) => {
    setBusy(true);
    try {
      const d = await fetch("/api/account/2fa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
      if (!d.success) throw new Error(d.message || "Something went wrong");
      return d;
    } catch (e: any) {
      toast.error(e.message);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const start = async () => {
    const d = await call({ action: "start" });
    if (d) {
      setSetup({ qr: d.qr, secret: d.secret });
      setCode("");
    }
  };
  const confirm = async () => {
    const d = await call({ action: "confirm", code });
    if (d) {
      setSetup(null);
      setCodes(d.recoveryCodes);
      setEnabled(true);
      setRecoveryLeft(d.recoveryCodes.length);
      setCode("");
      toast.success("Two-factor authentication is on");
    }
  };
  const disable = async () => {
    const d = await call({ action: "disable", code, password });
    if (d) {
      setEnabled(false);
      setMode("idle");
      setCode("");
      setPassword("");
      toast.success("Two-factor authentication is off");
    }
  };
  const newCodes = async () => {
    const d = await call({ action: "recovery", code });
    if (d) {
      setCodes(d.recoveryCodes);
      setRecoveryLeft(d.recoveryCodes.length);
      setMode("idle");
      setCode("");
    }
  };

  const copyCodes = () => {
    if (!codes) return;
    navigator.clipboard?.writeText(codes.join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  const downloadCodes = () => {
    if (!codes) return;
    const blob = new Blob([`Recovery codes (each works once)\n\n${codes.join("\n")}\n`], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "recovery-codes.txt";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const inputCls = "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20";

  return (
    <div className="ac-card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${enabled ? "bg-emerald-50 text-emerald-600" : "bg-amber-50 text-amber-600"}`}>
            {enabled ? <ShieldCheck size={20} /> : <ShieldAlert size={20} />}
          </span>
          <div>
            <p className="font-bold text-slate-900">Two-factor authentication</p>
            <p className="mt-0.5 max-w-xl text-xs text-slate-500">
              After your password, you also enter a 6-digit code from an authenticator app on your phone (Google Authenticator, Microsoft Authenticator, Authy…). Someone who steals your password still can&apos;t log in.
            </p>
            {required && !enabled && <p className="mt-1.5 text-xs font-semibold text-amber-700">Required to open the Admin Panel and Reseller Reports.</p>}
          </div>
        </div>
        {!loading && (
          <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${enabled ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{enabled ? "On" : "Off"}</span>
        )}
      </div>

      {loading ? (
        <div className="mt-4 flex justify-center"><Loader2 className="animate-spin text-slate-400" size={18} /></div>
      ) : codes ? (
        <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="flex items-center gap-1.5 text-sm font-bold text-amber-900"><KeyRound size={15} /> Save your recovery codes now</p>
          <p className="mt-1 text-xs text-amber-800">If you lose your phone, each code lets you log in once. They won&apos;t be shown again.</p>
          <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {codes.map((c) => <code key={c} className="rounded-lg bg-white px-2 py-1.5 text-center font-mono text-sm font-semibold text-slate-800">{c}</code>)}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={copyCodes} className="flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900">{copied ? <Check size={13} /> : <Copy size={13} />} Copy</button>
            <button onClick={downloadCodes} className="flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900"><Download size={13} /> Download</button>
            <button onClick={() => setCodes(null)} className="ml-auto rounded-lg bg-amber-600 px-4 py-1.5 text-xs font-bold text-white">I&apos;ve saved them</button>
          </div>
        </div>
      ) : setup ? (
        <div className="mt-5 grid gap-5 sm:grid-cols-[auto_1fr]">
          <div className="flex flex-col items-center">
            <img src={setup.qr} alt="QR code for your authenticator app" className="h-44 w-44 rounded-xl border border-slate-200 bg-white p-2" />
            <p className="mt-2 max-w-[180px] break-all text-center font-mono text-[10px] text-slate-500">{setup.secret}</p>
          </div>
          <div className="space-y-3">
            <ol className="list-decimal space-y-1 pl-4 text-sm text-slate-700">
              <li>Open your authenticator app and tap <b>Add</b> → <b>Scan a QR code</b>.</li>
              <li>Scan this code (or type the key under it).</li>
              <li>Enter the 6-digit code the app shows.</li>
            </ol>
            <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" className={`${inputCls} max-w-[200px] text-center font-mono text-lg tracking-[0.3em]`} />
            <div className="flex gap-2">
              <button onClick={confirm} disabled={busy || code.length !== 6} className="flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
                {busy ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />} Turn on
              </button>
              <button onClick={() => setSetup(null)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium">Cancel</button>
            </div>
          </div>
        </div>
      ) : !enabled ? (
        <button onClick={start} disabled={busy} className="mt-5 flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50">
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Smartphone size={15} />} Set up two-factor authentication
        </button>
      ) : mode === "idle" ? (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <span className="mr-auto text-xs text-slate-500">{recoveryLeft} recovery code{recoveryLeft === 1 ? "" : "s"} left</span>
          <button onClick={() => setMode("recovery")} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold hover:bg-slate-50">New recovery codes</button>
          <button onClick={() => setMode("disable")} className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100">Turn off</button>
        </div>
      ) : (
        <div className="mt-5 max-w-md space-y-2.5">
          <p className="text-sm font-semibold text-slate-800">{mode === "disable" ? "Turn off two-factor authentication" : "Make new recovery codes (old ones stop working)"}</p>
          {mode === "disable" && <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" autoComplete="current-password" className={inputCls} />}
          <input value={code} onChange={(e) => setCode(e.target.value.slice(0, 20))} placeholder={mode === "disable" ? "6-digit code or a recovery code" : "6-digit code"} className={`${inputCls} font-mono`} />
          <div className="flex gap-2">
            <button onClick={mode === "disable" ? disable : newCodes} disabled={busy || !code || (mode === "disable" && !password)} className={`flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50 ${mode === "disable" ? "bg-red-600 hover:bg-red-700" : "bg-slate-900 hover:bg-slate-800"}`}>
              {busy && <Loader2 size={15} className="animate-spin" />} {mode === "disable" ? "Turn off" : "Make new codes"}
            </button>
            <button onClick={() => { setMode("idle"); setCode(""); setPassword(""); }} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium">Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
