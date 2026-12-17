/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { ArrowLeft, Maximize, Loader2, KeyRound, CheckCircle2, Clock, XCircle } from "lucide-react";
import { qrDataURL } from "@/lib/qr/engine";

const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;

/** Staff page for the counter. Rotating mode: code changes every 2 min. One-time mode: press "Get code". */
export default function CounterScreen({ slug }) {
  const { status } = useSession();
  const [d, setD] = useState(null);
  const [left, setLeft] = useState(0);
  const [err, setErr] = useState("");
  const [otp, setOtp] = useState(null); // { code, expiresAt }
  const [recent, setRecent] = useState([]);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(0);
  const timer = useRef(null);

  const load = useCallback(() => {
    fetch(`/api/smart-qr/${slug}/counter`)
      .then((r) => r.json())
      .then((r) => {
        if (!r.success) return setErr(r.error || "Could not load");
        setErr("");
        setD(r);
        setLeft(r.secondsLeft || 0);
      })
      .catch(() => setErr("No internet. Retrying…"));
  }, [slug]);

  const loadRecent = useCallback(() => {
    fetch(`/api/smart-qr/${slug}/codes`).then((r) => r.json()).then((r) => r.success && setRecent(r.codes)).catch(() => {});
  }, [slug]);

  useEffect(() => setNow(Date.now()), []);
  useEffect(() => {
    if (status === "unauthenticated") window.location.href = "/";
    if (status === "authenticated") load();
  }, [status, load]);

  useEffect(() => {
    if (d?.mode === "onetime") loadRecent();
  }, [d?.mode, loadRecent]);

  // Clock: rotating code countdown, one-time code expiry, and refresh "used" status.
  useEffect(() => {
    clearInterval(timer.current);
    let tick = 0;
    timer.current = setInterval(() => {
      setNow(Date.now());
      tick++;
      if (d?.mode === "onetime") { if (tick % 5 === 0) loadRecent(); return; }
      setLeft((s) => {
        if (s <= 1) { load(); return 0; }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(timer.current);
  }, [load, loadRecent, d?.mode]);

  const cancelCode = async (code) => {
    const r = await fetch(`/api/smart-qr/${slug}/codes`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) }).then((x) => x.json()).catch(() => ({ error: "No internet" }));
    if (!r.success) setErr(r.error || "Could not cancel");
    else setErr("");
    loadRecent();
  };

  const getCode = async () => {
    setBusy(true);
    const r = await fetch(`/api/smart-qr/${slug}/codes`, { method: "POST" }).then((x) => x.json()).catch(() => ({ error: "No internet" }));
    setBusy(false);
    if (!r.success) return setErr(r.error || "Could not make a code");
    setErr("");
    setOtp({ code: r.code, expiresAt: r.expiresAt });
    loadRecent();
  };

  if (status !== "authenticated" || (!d && !err)) return <div className="fixed inset-0 z-[400] bg-slate-950 text-white flex items-center justify-center"><Loader2 className="animate-spin" /></div>;

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const shown = d?.mode === "onetime" ? otp?.code : d?.code;
  const otpRow = otp && recent.find((c) => c.code === otp.code);
  const otpUsed = otpRow?.usedAt ? otpRow : null;
  const otpCancelled = !!otpRow?.cancelledAt;
  const otpLeft = otp ? Math.round((new Date(otp.expiresAt) - now) / 1000) : 0;
  const otpLive = otp && !otpUsed && !otpCancelled && otpLeft > 0;
  const qr = shown && (d?.mode !== "onetime" || otpLive)
    ? qrDataURL(`${origin}/s/${slug}?c=${shown}`, { dotStyle: "rounded", eyeFrame: "cushion", eyeBall: "rounded", fg: "#0f172a", eyeColor: "#0f172a", eyeBallColor: "#059669", cell: 10, margin: 2, errorLevel: "M" })
    : null;
  const big = (digits) => (digits > 6 ? "text-[13vw] lg:text-[110px]" : digits > 4 ? "text-[16vw] lg:text-[130px]" : "text-[22vw] lg:text-[160px]");

  return (
    <div className="fixed inset-0 z-[400] bg-slate-950 text-white overflow-auto">
      <div className="flex items-center justify-between px-5 py-4">
        <Link href={`/smart-qr/${slug}`} className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-white"><ArrowLeft size={16} /> Back</Link>
        <button type="button" onClick={() => document.documentElement.requestFullscreen?.()} className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-white"><Maximize size={16} /> Full screen</button>
      </div>
      <div className="min-h-[80vh] flex flex-col items-center justify-center text-center px-6 pb-10">
        <p className="text-emerald-400 font-bold tracking-widest text-sm uppercase">{d?.name}</p>
        {err && <p className="text-red-400 mt-2">{err}</p>}

        {d && !d.enabled && <p className="text-slate-300 mt-6 max-w-md">The stamp code is off for this Smart QR. Turn on “Staff code” in the stamp card settings.</p>}

        {d?.enabled && d.mode !== "onetime" && (
          <>
            <h1 className="text-3xl sm:text-4xl font-extrabold mt-2">Stamp code</h1>
            <p className="text-slate-400 mt-1">Type this on your phone, or scan the QR, to collect your stamp</p>
            <div className="mt-8 flex flex-col lg:flex-row items-center gap-10">
              <div className={`font-mono font-black tracking-[0.2em] leading-none tabular-nums ${big(d.digits)}`}>{d.code}</div>
              {qr && <img src={qr} alt="Scan to collect a stamp" className="w-56 h-56 rounded-3xl bg-white p-3" />}
            </div>
            <div className="w-72 h-2 rounded-full bg-white/10 mt-10 overflow-hidden">
              <div className="h-full bg-emerald-500 transition-all duration-1000 ease-linear" style={{ width: `${d.period ? (left / d.period) * 100 : 0}%` }} />
            </div>
            <p className="text-slate-400 text-sm mt-2">New code in {mmss(left)}</p>
          </>
        )}

        {d?.enabled && d.mode === "onetime" && (
          <>
            <h1 className="text-3xl sm:text-4xl font-extrabold mt-2">One-time stamp code</h1>
            <p className="text-slate-400 mt-1">Press “Get code” for each customer. Each code works for one stamp only.</p>

            <div className="mt-8 min-h-[180px] flex flex-col lg:flex-row items-center justify-center gap-10">
              {otp ? (
                <>
                  <div className={`font-mono font-black tracking-[0.2em] leading-none tabular-nums ${big(d.digits)} ${otpLive ? "" : "opacity-30 line-through"}`}>{otp.code}</div>
                  {qr && <img src={qr} alt="Scan to collect a stamp" className="w-48 h-48 rounded-3xl bg-white p-3" />}
                </>
              ) : (
                <p className="text-slate-500">No code yet</p>
              )}
            </div>
            {otp && (
              <p className={`mt-3 text-sm font-semibold ${otpUsed ? "text-emerald-400" : otpLive ? "text-slate-300" : "text-red-400"}`}>
                {otpUsed ? `✓ Used by ${otpUsed.usedBy}. Press “Get code” for the next customer.` : otpCancelled ? "Cancelled. This code no longer works." : otpLive ? `Waiting for the customer · expires in ${mmss(otpLeft)}` : "Expired. Press “Get code” again."}
              </p>
            )}
            {otpLive && (
              <button type="button" onClick={() => cancelCode(otp.code)} className="mt-3 flex items-center gap-1.5 px-4 py-2 rounded-xl border border-red-400/40 text-red-300 hover:bg-red-500/10 text-sm font-bold">
                <XCircle size={15} /> Cancel this code
              </button>
            )}

            <button type="button" onClick={getCode} disabled={busy} className="mt-8 flex items-center gap-3 px-10 py-5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-2xl font-extrabold shadow-lg shadow-emerald-500/30 active:scale-[0.98] disabled:opacity-60">
              {busy ? <Loader2 className="animate-spin" /> : <KeyRound />} Get code
            </button>
            <p className="text-slate-500 text-xs mt-2">{d.digits} digits · each code expires after 10 minutes</p>

            {recent.length > 0 && (
              <div className="mt-10 w-full max-w-md text-left">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Recent codes</p>
                <ul className="divide-y divide-white/5 rounded-2xl bg-white/5">
                  {recent.map((c) => {
                    const expired = !c.usedAt && !c.cancelledAt && new Date(c.expiresAt) < now;
                    return (
                      <li key={c.code + c.createdAt} className="flex items-center justify-between px-4 py-2.5 text-sm">
                        <span className="font-mono tracking-widest">{c.code}</span>
                        {c.usedAt ? <span className="flex items-center gap-1 text-emerald-400"><CheckCircle2 size={14} /> {c.usedBy}</span>
                          : c.cancelledAt ? <span className="flex items-center gap-1 text-red-300"><XCircle size={14} /> Cancelled</span>
                          : expired ? <span className="flex items-center gap-1 text-slate-500"><XCircle size={14} /> Expired</span>
                          : (
                            <span className="flex items-center gap-2">
                              <span className="flex items-center gap-1 text-amber-300"><Clock size={14} /> Waiting</span>
                              <button type="button" onClick={() => cancelCode(c.code)} className="px-2 py-0.5 rounded-lg border border-red-400/40 text-red-300 hover:bg-red-500/10 text-xs font-bold">Cancel</button>
                            </span>
                          )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
