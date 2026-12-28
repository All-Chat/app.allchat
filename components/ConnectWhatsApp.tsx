"use client";
/** Public page with one button, "Connect with Meta", opened with a link from the REST API (POST /connect-link). The part after # is the link's own token. */
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { useBrand } from "@/components/BrandProvider";
import NumberSetupSteps from "@/components/NumberSetupSteps";
import { loadMeta, openMetaSignup, type MetaSignupApp } from "@/lib/meta-signup";

type Info = { name: string; back: string; app: MetaSignupApp };
const ask = async (path = "", body?: object) => {
  const r = await fetch(`/api/connect-whatsapp${path}`, { method: body ? "POST" : "GET", cache: "no-store", headers: { "x-connect": window.location.hash.slice(1), ...(body ? { "Content-Type": "application/json" } : {}) }, body: body && JSON.stringify(body) });
  return r.json();
};
const setup = (body?: object) => ask(body ? "" : "?setup=1", body);
const nothing = () => {};

export default function ConnectWhatsApp() {
  const brand = useBrand();
  const [info, setInfo] = useState<Info | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ numberId: string; phone: string } | null>(null);

  const start = useCallback(async () => {
    try {
      const d = await ask();
      if (!d.success) throw new Error(d.message);
      setInfo(d);
      if (!d.app?.appId || !d.app.configId) throw new Error("Connecting is not set up here yet. Please ask the person who sent you the link.");
      await loadMeta(d.app.appId);
      setReady(true);
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { const t = setTimeout(start, 0); return () => clearTimeout(t); }, [start]);

  const connect = async () => {
    setBusy(true); setError("");
    try {
      const r = await openMetaSignup(info!.app);
      const d = await ask("", r);
      if (!d.success) throw new Error(d.message || "This did not work. Please try again.");
      setDone({ numberId: d.data?.numberId || "", phone: d.data?.displayPhone || "" });
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  return (
    <main className="flex min-h-[80vh] items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-lg space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        {/* eslint-disable-next-line @next/next/no-img-element -- the logo of this brand */}
        {brand.logoUrl && <img src={brand.logoUrl} alt={brand.name} className="h-11 w-auto max-w-[200px] object-contain" />}
        {done ? <>
          <div role="status" className="flex items-start gap-3"><CheckCircle2 className="mt-1 shrink-0 text-emerald-600" /><div><h1 className="text-2xl font-extrabold text-slate-900">Your number is connected</h1><p className="mt-1 text-sm text-slate-600">{done.phone && `${done.phone}. `}It is being set up now. You can close this page, it goes on by itself.</p></div></div>
          <NumberSetupSteps newest={done.numberId} onReady={nothing} send={setup} />
          {info?.back && <a href={info.back} className="inline-flex rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-700">Go on</a>}
        </> : <>
          <div><h1 className="text-2xl font-extrabold text-slate-900">Connect your WhatsApp number</h1><p className="mt-1 text-sm text-slate-600">{info ? <>For the account <b className="text-slate-900">{info.name}</b>. </> : ""}Sign in with Facebook, choose your business and your number. You need about five minutes and the phone with this number.</p></div>
          {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
          {(info || !error) && <button type="button" onClick={connect} disabled={!ready || busy} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0866FF] px-5 py-3.5 text-base font-bold text-white hover:bg-[#0757da] disabled:bg-slate-300">{(busy || (!ready && !error)) && <Loader2 size={18} className="animate-spin" />}{busy ? "Go on in Meta's window" : "Connect with Meta"}</button>}
          <p className="text-xs text-slate-600">Meta shows its own window. We never see your Facebook password.</p>
        </>}
      </div>
    </main>
  );
}
