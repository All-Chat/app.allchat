"use client";

/**
 * Sign up: 1. choose a plan and for how long, 2. Google confirms who it is, 3. business and login, 4. auto-pay, and the
 * free trial starts. Also sets a new password with the same Google login (lib/signup.ts).
 */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { signIn } from "next-auth/react";
import { Check, Loader2 } from "lucide-react";
import { useBrand } from "@/components/BrandProvider";
import { inr } from "@/components/pay";
import PlanBox, { boxGrid, type BoxPlan, TermButtons } from "@/components/PlanBox";
import CountrySelect from "@/components/CountryCode";
import PlanCard from "@/components/PlanCard";
import { fullNumber } from "@/lib/phone";
import PasswordInput from "@/components/ui/PasswordInput";
import { readDevice } from "@/lib/device-name";
import { TERM_NAME } from "@/lib/plan-features";

type Plan = BoxPlan & { terms: { months: number; price: number }[] };
type Info = { on: boolean; reset: boolean; days: number; autoPay: boolean; gstPercent: number; plans: Plan[]; google: { email: string; name: string } | null; account: string };
type Choice = { plan: string; months: number };
const CHOICE = "signup-choice";
const PROBLEM: Record<string, string> = {
  setup: "Signing up with Google is not ready yet. Please contact us.",
  stopped: "You stopped at Google. Please try again.",
  again: "That took too long. Please try again.",
  google: "Google could not confirm your account. Please try again, or use another Google account.",
};
const box = "mt-1.5 block w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm font-normal text-slate-900 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20";
const label = "block text-sm font-semibold text-slate-700";
const main = "flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:bg-slate-300";

function GoogleButton({ text }: { text: string }) {
  return (
    <a href="/api/signup/google" className="flex w-full items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white py-3.5 text-sm font-bold text-slate-800 hover:bg-slate-50">
      <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden><path fill="#4285F4" d="M45 24.5c0-1.6-.1-2.8-.4-4H24v7.5h12.1c-.2 1.9-1.6 4.8-4.5 6.7l6.9 5.3C42.6 36.3 45 30.9 45 24.5z" /><path fill="#34A853" d="M24 46c5.9 0 10.9-1.9 14.5-5.3l-6.9-5.3c-1.9 1.3-4.3 2.2-7.6 2.2-5.8 0-10.7-3.8-12.5-9.1l-7.1 5.5C8 41.1 15.4 46 24 46z" /><path fill="#FBBC05" d="M11.5 28.5c-.5-1.4-.7-2.9-.7-4.5s.3-3.1.7-4.5l-7.1-5.5C2.9 17 2 20.4 2 24s.9 7 2.4 10l7.1-5.5z" /><path fill="#EA4335" d="M24 10.4c4.1 0 6.9 1.8 8.5 3.3l6.2-6C34.9 4.1 29.9 2 24 2 15.4 2 8 6.9 4.4 14l7.1 5.5c1.8-5.3 6.7-9.1 12.5-9.1z" /></svg>
      {text}
    </a>
  );
}

function Steps({ now }: { now: number }) {
  return (
    <ol className="mb-6 flex flex-wrap gap-x-5 gap-y-2 text-sm">
      {["Plan", "Google", "Your account", "Auto-pay"].map((x, i) => (
        <li key={x} aria-current={i === now ? "step" : undefined} className={`flex items-center gap-2 ${i === now ? "font-bold text-slate-900" : "text-slate-600"}`}>
          <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${i < now ? "bg-emerald-600 text-white" : i === now ? "bg-slate-900 text-white" : "bg-slate-200 text-slate-600"}`}>{i < now ? <Check size={13} /> : i + 1}</span>{x}
        </li>
      ))}
    </ol>
  );
}

export default function SignupPage() {
  const brand = useBrand();
  const [info, setInfo] = useState<Info | null>(null);
  const [choice, setChoice] = useState<Choice>({ plan: "", months: 12 });
  const [changing, setChanging] = useState(false);
  const [f, setF] = useState({ business: "", name: "", phone: "", password: "", terms: false });
  const [code, setCode] = useState("91");
  const [made, setMade] = useState<{ name: string; pass: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const problem = PROBLEM[new URLSearchParams(window.location.search).get("problem") || ""];
    if (problem) setError(problem);
    try {
      const d: Info = await (await fetch("/api/signup", { cache: "no-store" })).json();
      setInfo(d);
      // Kept while the person was at Google
      const saved = JSON.parse(sessionStorage.getItem(CHOICE) || "null") as Choice | null;
      const lengths = d.plans?.[0]?.terms.map((t) => t.months) || [];
      if (saved && d.plans.some((p) => p.id === saved.plan) && lengths.includes(saved.months)) setChoice(saved);
    } catch {
      setError("The page could not be loaded. Check your internet and reload.");
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const enter = async (name: string, to: string) => {
    const r = await signIn("credentials", { name, password: f.password, device: await readDevice(), redirect: false });
    // For example the two-step code: the login page knows what to do
    window.location.href = r?.error ? "/" : to;
  };
  const send = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError("");
    try {
      const d = await (await fetch("/api/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
      if (!d.success) throw new Error(d.message || "Something went wrong. Please try again.");
      if (d.pass) {
        setMade(d);
        setBusy(false);
      } else await enter(d.name, body.newPassword ? "/dashboard" : "/settings#numbers");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const choose = (plan: string) => {
    const next = { plan, months };
    setChoice(next);
    sessionStorage.setItem(CHOICE, JSON.stringify(next));
    setChanging(false);
    window.scrollTo({ top: 0 });
  };

  const google = info?.google;
  const reset = !!google && !!info?.account && !made;
  const lengths = info?.plans?.[0]?.terms.map((t) => t.months) || [];
  const months = lengths.includes(choice.months) ? choice.months : lengths[lengths.length - 1] || 12;
  const plan = info?.plans?.find((p) => p.id === choice.plan);
  const price = plan?.terms.find((t) => t.months === months)?.price || 0;
  const step = made ? 3 : !plan || changing ? 0 : google ? 2 : 1;
  const days = info?.days || 7;

  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-slate-50 px-4 py-8 sm:py-12">
      <div className={`mx-auto ${info?.on && !reset && step === 0 ? "max-w-5xl" : "max-w-xl"}`}>
        {error && <p role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm font-medium text-red-700">{error}</p>}
        {!info ? (!error && <Loader2 className="mx-auto mt-10 animate-spin text-emerald-600" aria-label="Loading" />) : reset ? (
          <form onSubmit={(e) => { e.preventDefault(); send({ newPassword: f.password }); }} className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
            <div><h1 className="text-xl font-bold text-slate-900">Set a new password</h1><p className="mt-1 text-sm text-slate-600">You already have an account with {google!.email}. Your username is <b className="text-slate-900">{info.account}</b>.</p></div>
            <label className={label}>New password<PasswordInput autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} placeholder="At least 8 letters or numbers" className={box} /></label>
            <button disabled={busy || f.password.length < 8} className={main}>{busy && <Loader2 size={16} className="animate-spin" />} Save and log in</button>
            <p className="text-center text-sm text-slate-600">You know your password? <Link href="/" className="font-semibold text-emerald-700 underline">Log in</Link></p>
          </form>
        ) : !info.on ? (
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
            <h1 className="text-xl font-bold text-slate-900">New accounts are closed right now</h1>
            <p className="mt-1 mb-6 text-sm text-slate-600">Please contact us, and we will open one for you.</p>
            {info.reset && <GoogleButton text="Set a new password with Google" />}
            <p className="mt-6 text-center text-sm text-slate-600">You already have an account? <Link href="/" className="font-semibold text-emerald-700 underline">Log in</Link></p>
          </div>
        ) : (
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
            {info.autoPay && <Steps now={step} />}
            {step === 0 ? (
              <>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Choose your {brand.name} plan</h1>
                <p className="mt-1.5 mb-6 text-sm text-slate-600">{days} days free first. You pay after that{info.autoPay ? ", and you can stop before the first payment" : ""}.</p>
                <TermButtons lengths={lengths} months={months} onChange={(m) => setChoice({ ...choice, months: m })} />
                <div className={boxGrid}>
                  {info.plans.map((p) => <PlanBox key={p.id} p={p} price={p.terms.find((t) => t.months === months)?.price || 0} months={months} chosen={p.id === choice.plan} button={`Choose ${p.name}`} onChoose={() => choose(p.id)} />)}
                </div>
                <p className="mt-6 text-sm text-slate-600">In the free days you can look at every page and use what Basic has. Messages to your customers are paid from the balance you add.</p>
                <p className="mt-4 text-sm text-slate-600">You already have an account? <Link href="/" className="font-semibold text-emerald-700 underline">Log in</Link></p>
              </>
            ) : (
              <>
                <div className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">
                  <p><b>{plan!.name}, {TERM_NAME[months]}</b><br />{days} days free, then {inr(price)} + {info.gstPercent}% GST</p>
                  {!made && <button type="button" onClick={() => setChanging(true)} className="font-semibold underline">Change</button>}
                </div>
                {step === 1 && (
                  <>
                    <h1 className="text-xl font-bold text-slate-900">Show us who you are</h1>
                    <p className="mt-1 mb-5 text-sm text-slate-600">Google confirms your email address. We only read your name and email.</p>
                    <GoogleButton text="Continue with Google" />
                  </>
                )}
                {step === 2 && (
                  <form onSubmit={(e) => { e.preventDefault(); send({ ...f, phone: `+${fullNumber(f.phone, code)}` }); }} className="space-y-4">
                    <div><h1 className="text-xl font-bold text-slate-900">Your account</h1><p className="mt-1 text-sm text-slate-600">Confirmed email: {google!.email}. <a href="/api/signup/google" className="font-semibold text-emerald-700 underline">Use another</a></p></div>
                    <label className={label}>Business name<input value={f.business} maxLength={150} autoComplete="organization" onChange={(e) => setF({ ...f, business: e.target.value })} required className={box} /></label>
                    <div><label className={label} htmlFor="signup-phone">Mobile number</label>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <CountrySelect value={code} onChange={setCode} className={`${box} sm:!w-48`} />
                        <input id="signup-phone" inputMode="tel" value={f.phone} maxLength={18} autoComplete="tel" placeholder={code === "91" ? "98765 43210" : "Your number"} onChange={(e) => setF({ ...f, phone: e.target.value })} required className={box} />
                      </div>
                    </div>
                    <label className={label}>Choose a username<input value={f.name} maxLength={30} autoComplete="username" autoCapitalize="none" placeholder="for example ravitraders" onChange={(e) => setF({ ...f, name: e.target.value.toLowerCase().replace(/[^a-z\d._-]/g, "") })} required className={box} /></label>
                    <label className={label}>Password<PasswordInput autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} placeholder="At least 8 letters or numbers" className={box} /></label>
                    <label className="flex items-start gap-2.5 text-sm text-slate-600">
                      <input type="checkbox" checked={f.terms} onChange={(e) => setF({ ...f, terms: e.target.checked })} className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600" />
                      <span>I accept the <Link href="/terms" target="_blank" className="font-semibold underline">Terms</Link>, the <Link href="/acceptable-use" target="_blank" className="font-semibold underline">Acceptable Use rules</Link> and the <Link href="/privacy" target="_blank" className="font-semibold underline">Privacy Policy</Link>.</span>
                    </label>
                    <button disabled={busy || !f.terms} className={main}>{busy && <Loader2 size={16} className="animate-spin" />} {info.autoPay ? "Next" : `Start my ${days} free days`}</button>
                  </form>
                )}
                {made && (
                  <>
                    <h1 className="text-xl font-bold text-slate-900">Turn on auto-pay</h1>
                    <p className="mt-1 text-sm text-slate-600">Your account <b className="text-slate-900">{made.name}</b> is ready. This is the last step. If you stop here, log in later to finish it.</p>
                    <PlanCard pass={made.pass} only={{ plan: choice.plan, months }} onPaid={() => { sessionStorage.removeItem(CHOICE); enter(made.name, "/settings#numbers"); }} />
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
