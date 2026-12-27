"use client";

import { useEffect, useState } from "react";
import {
  User,
  Lock,
  Loader2,
  AlertCircle,
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck,
  Megaphone,
  MessagesSquare,
  Workflow,
  CheckCheck,
} from "lucide-react";
import { signIn } from "next-auth/react";
import { readDevice } from "@/lib/device-name";
import ForgotPassword from "@/components/ForgotPassword";
import RenewWindow from "@/components/RenewWindow";
import { useBrand } from "@/components/BrandProvider";

const SUSPENDED = "Your account has been suspended. Contact your administrator.";
const EXPIRED = "Your plan has ended, or your free trial has not started yet.";
const LOCKED = "Too many wrong tries. Please wait for the timer: even the correct username and password won't work until it ends. Each further wrong try doubles the wait.";
const WRONG_DOMAIN = "This account can't sign in on this website. Use the website your provider gave you.";

const FEATURES = [
  { icon: Megaphone, title: "Campaigns that land", text: "Send approved templates to thousands and track every reply." },
  { icon: MessagesSquare, title: "One shared inbox", text: "Your whole team answers customers from a single live chat." },
  { icon: Workflow, title: "Automation & AI", text: "Workflows and AI agents reply while you sleep." },
];

export default function SignInPage() {
  const brand = useBrand();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showForgot, setShowForgot] = useState(false);
  // Second step for accounts with two-factor authentication
  const [needOtp, setNeedOtp] = useState(false);
  const [otp, setOtp] = useState("");
  // Lock after too many wrong tries: fields stay disabled until this time (kept across refreshes)
  const [lockUntil, setLockUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [attemptsLeft, setAttemptsLeft] = useState<number | null>(null);
  const LOCK_KEY = "login-lock-until";
  const MAX_ATTEMPTS = 5;

  useEffect(() => {
    const saved = Number(localStorage.getItem(LOCK_KEY) || 0);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved lock once after load
    if (saved > Date.now()) setLockUntil(saved);
  }, []);
  useEffect(() => {
    if (lockUntil <= Date.now()) return;
    const t = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= lockUntil) {
        setLockUntil(0);
        setAttemptsLeft(null);
        setError("");
        localStorage.removeItem(LOCK_KEY);
      }
    }, 1000);
    return () => clearInterval(t);
  }, [lockUntil]);
  const locked = lockUntil > now;
  const secsLeft = Math.max(0, Math.ceil((lockUntil - now) / 1000));
  const countdown = `${Math.floor(secsLeft / 60)}:${String(secsLeft % 60).padStart(2, "0")}`;

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!locked) login();
  };
  /** `paid`: the plan was just paid here. The window with the plans stays until the dashboard opens. */
  const login = async (paid = false) => {
    setLoading(true);
    if (!paid) setError("");

    try {
      const result = await signIn("credentials", { name, password, ...(needOtp ? { otp } : {}), device: await readDevice(), redirect: false });

      if (result?.error === "OTP_REQUIRED") {
        setNeedOtp(true);
        setError("");
        setLoading(false);
        return;
      }
      if (result?.error) {
        const [code, extra] = result.error.split(":");
        if (code === "TOO_MANY_ATTEMPTS") {
          const until = Date.now() + (Number(extra) || 15) * 1000;
          localStorage.setItem(LOCK_KEY, String(until));
          setLockUntil(until);
          setNow(Date.now());
          setAttemptsLeft(0);
          setPassword("");
          setOtp("");
          setError(LOCKED);
          setLoading(false);
          return;
        }
        if (code === "WRONG_CREDENTIALS" || code === "OTP_INVALID") {
          const left = Number(extra);
          setAttemptsLeft(Number.isFinite(left) ? left : null);
          setError(
            code === "OTP_INVALID"
              ? `That code didn't work. ${left} of ${MAX_ATTEMPTS} attempts left.`
              : `Wrong username or password. ${left} of ${MAX_ATTEMPTS} attempts left.`
          );
          setLoading(false);
          return;
        }
        let errorMessage = "Invalid name or password";
        if (result.error === "ACCOUNT_SUSPENDED" || result.status === 403) errorMessage = SUSPENDED;
        else if (result.error === "PLAN_EXPIRED") errorMessage = EXPIRED;
        else if (result.error === "WRONG_DOMAIN") errorMessage = WRONG_DOMAIN;
        else if (result.error === "OTP_INVALID") errorMessage = "That code didn't work. Use the newest 6-digit code from your authenticator app, or a recovery code.";
        else if (result.error !== "CredentialsSignin") errorMessage = result.error;
        setError(errorMessage);
        setLoading(false);
        return;
      }

      window.location.href = "/dashboard";
    } catch {
      setError("Network error. Check your connection.");
    } finally {
      setLoading(false);
    }
  };

  const errorTitle = error === LOCKED ? "Too many wrong attempts" : error.startsWith("Wrong username") ? "Sign-in failed" : error.startsWith("That code") ? "Wrong code" : error === SUSPENDED ? "Account suspended" : error === EXPIRED ? "No active plan" : error === WRONG_DOMAIN ? "Wrong website" : error.startsWith("Too many") ? "Temporarily locked" : "Sign-in failed";
  const clearError = () => error && setError("");

  return (
    <div className="relative h-[calc(100dvh-4rem)] w-full overflow-hidden bg-white lg:grid lg:grid-cols-[1.05fr_1fr]">
      <style jsx>{`
        @keyframes ac-float {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-10px); }
        }
        @keyframes ac-rise {
          from { opacity: 0; transform: translateY(14px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .float { animation: ac-float 7s ease-in-out infinite; }
        .float-slow { animation: ac-float 9s ease-in-out infinite; animation-delay: -3s; }
        .rise { animation: ac-rise 0.6s cubic-bezier(0.22, 1, 0.36, 1) both; }
        @media (prefers-reduced-motion: reduce) {
          .float, .float-slow, .rise { animation: none; }
        }
      `}</style>

      {/* ============ Brand panel (large screens) ============ */}
      <aside className="relative hidden overflow-hidden bg-[var(--brand-deep,#062a1c)] lg:flex lg:flex-col lg:justify-center lg:gap-[clamp(1rem,3.5vh,2.25rem)] px-12 py-8 xl:px-16 text-white">
        {/* light + texture */}
        <div className="pointer-events-none absolute -top-32 -left-24 h-[460px] w-[460px] rounded-full bg-[var(--brand,#00CE6D)]/25 blur-[110px]" />
        <div className="pointer-events-none absolute -bottom-40 right-[-80px] h-[420px] w-[420px] rounded-full bg-teal-400/15 blur-[110px]" />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "linear-gradient(rgba(255,255,255,.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.6) 1px, transparent 1px)",
            backgroundSize: "44px 44px",
            maskImage: "radial-gradient(ellipse at 30% 40%, black 20%, transparent 75%)",
            WebkitMaskImage: "radial-gradient(ellipse at 30% 40%, black 20%, transparent 75%)",
          }}
        />

        <div className="relative rise">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-200">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--brand,#00CE6D)] shadow-[0_0_10px_var(--brand,#00CE6D)]" />
            WhatsApp Business CRM
          </span>
          <h2 className="mt-5 max-w-md text-[clamp(1.75rem,4.2vh,2.5rem)] font-bold leading-[1.1] tracking-tight">
            Every customer conversation,{" "}
            <span className="bg-gradient-to-r from-[var(--brand,#00CE6D)] to-teal-300 bg-clip-text text-transparent">in one place.</span>
          </h2>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-emerald-100/70">
            Run campaigns, chat live with customers and automate replies, all from your {brand.name} dashboard.
          </p>
        </div>

        {/* Chat preview */}
        {/* hidden on short screens so the panel never needs to scroll */}
        <div className="relative h-[222px] shrink-0 [@media(max-height:700px)]:hidden">
          <div className="float absolute left-0 top-0 w-[300px] rounded-2xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-md shadow-2xl">
            <div className="flex items-center gap-3 border-b border-white/10 pb-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-[var(--brand,#00CE6D)] to-teal-500 text-xs font-bold">
                RS
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold">Riya Sharma</p>
                <p className="text-[11px] text-emerald-200/70">online</p>
              </div>
            </div>
            <div className="mt-3 space-y-2 text-[13px]">
              <p className="w-fit max-w-[85%] rounded-2xl rounded-tl-sm bg-white/10 px-3 py-2">Is the blue kurta back in stock?</p>
              <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-tr-sm bg-[var(--brand,#00CE6D)] px-3 py-2 text-[#032a1a] font-medium">
                Yes! Sizes M and L are available. Want me to reserve one?
                <CheckCheck className="ml-1 inline h-3.5 w-3.5 text-[#032a1a]/70" />
              </p>
            </div>
          </div>
          <div className="float-slow absolute left-[236px] top-[162px] rounded-2xl border border-white/10 bg-white px-4 py-3 text-slate-900 shadow-2xl">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Campaign delivered</p>
            <p className="mt-0.5 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold">98.4%</span>
              <span className="text-xs font-semibold text-emerald-600">12,480 sent</span>
            </p>
          </div>
        </div>

        <ul className="relative grid gap-3.5">
          {FEATURES.map((f, i) => (
            <li key={f.title} className="rise flex items-start gap-3.5" style={{ animationDelay: `${150 + i * 90}ms` }}>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5">
                <f.icon className="h-4 w-4 text-[var(--brand,#00CE6D)]" />
              </span>
              <span>
                <span className="block text-sm font-semibold">{f.title}</span>
                <span className="block text-[13px] text-emerald-100/60">{f.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </aside>

      {/* ============ Sign-in form ============ */}
      <main className="relative flex h-full items-center justify-center overflow-hidden px-5 py-6 sm:px-8">
        <div className="pointer-events-none absolute -top-24 right-[-120px] h-[340px] w-[340px] rounded-full bg-[var(--brand,#00CE6D)]/10 blur-3xl lg:hidden" />

        <div className="rise relative w-full max-w-[400px]">
          {brand.isWhiteLabel && brand.logoUrl ? (
            <img src={brand.logoUrl} alt={brand.name} className="mb-6 h-12 w-auto max-w-[220px] object-contain" />
          ) : (
            <span className="mb-6 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--brand,#00CE6D)] text-white shadow-lg shadow-[var(--brand,#00CE6D)]/30">
              <MessagesSquare className="h-5 w-5" strokeWidth={2.4} />
            </span>
          )}
          <h1 className="text-[1.9rem] font-bold tracking-tight text-slate-900">Welcome back</h1>
          <p className="mt-1.5 text-sm text-slate-500">{brand.loginTagline}</p>

          {(error || locked) && (
            <div role="alert" className="mt-6 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-3.5">
              <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-red-500" />
              <div>
                <p className="text-sm font-semibold text-red-800">{locked ? "Too many wrong attempts" : errorTitle}</p>
                <p className="mt-0.5 text-xs text-red-600">{error || LOCKED}</p>
                {error === EXPIRED && !locked && <RenewWindow name={name} password={password} onPaid={() => login(true)} />}
                {locked && <p className="mt-1.5 font-mono text-lg font-bold text-red-700">{countdown}</p>}
                {attemptsLeft !== null && (
                  <div className="mt-2 flex items-center gap-1" aria-label={`${attemptsLeft} of ${MAX_ATTEMPTS} attempts left`}>
                    {Array.from({ length: MAX_ATTEMPTS }, (_, i) => (
                      <span key={i} className={`h-1.5 w-6 rounded-full ${i < attemptsLeft ? "bg-red-300" : "bg-red-600"}`} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleLogin} className="mt-7 space-y-5">
            <div>
              <label htmlFor="login-name" className="mb-1.5 block text-[13px] font-semibold text-slate-700">
                Username
              </label>
              <div className="group flex items-center rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 transition-all focus-within:border-[var(--brand,#00CE6D)] focus-within:bg-white focus-within:ring-4 focus-within:ring-[var(--brand,#00CE6D)]/10 hover:border-slate-300">
                <User className="h-[18px] w-[18px] text-slate-400 transition-colors group-focus-within:text-[var(--brand,#00CE6D)]" />
                <input
                  id="login-name"
                  disabled={locked}
                  type="text"
                  autoComplete="username"
                  autoFocus
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    clearError();
                  }}
                  placeholder="Enter your username"
                  className="w-full bg-transparent px-3 py-3 text-sm font-medium text-slate-900 outline-none placeholder:text-slate-400 !shadow-none focus:!ring-0 border-0"
                  required
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="login-password" className="block text-[13px] font-semibold text-slate-700">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowForgot((v) => !v)}
                  className="text-xs font-semibold text-[var(--brand-dark,#00a85a)] hover:text-[var(--brand-dark,#008a4a)] hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="group flex items-center rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 transition-all focus-within:border-[var(--brand,#00CE6D)] focus-within:bg-white focus-within:ring-4 focus-within:ring-[var(--brand,#00CE6D)]/10 hover:border-slate-300">
                <Lock className="h-[18px] w-[18px] text-slate-400 transition-colors group-focus-within:text-[var(--brand,#00CE6D)]" />
                <input
                  id="login-password"
                  disabled={locked}
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    clearError();
                  }}
                  placeholder="Enter your password"
                  className="w-full bg-transparent px-3 py-3 text-sm font-medium text-slate-900 outline-none placeholder:text-slate-400 !shadow-none focus:!ring-0 border-0"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="rounded-md p-1 text-slate-400 transition-colors hover:text-slate-700"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
                </button>
              </div>
              {showForgot && (
                <ForgotPassword name={name} google={!brand.isWhiteLabel} onDone={(n) => { setName(n); setPassword(""); clearError(); }} />
              )}
            </div>

            {needOtp && (
              <div className="rounded-xl border border-[var(--brand,#00CE6D)]/30 bg-[var(--brand,#00CE6D)]/5 p-3.5">
                <label htmlFor="login-otp" className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-slate-700">
                  <ShieldCheck className="h-4 w-4 text-[var(--brand,#00CE6D)]" /> Two-factor code
                </label>
                <input
                  id="login-otp"
                  disabled={locked}
                  autoFocus
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={otp}
                  onChange={(e) => {
                    setOtp(e.target.value.slice(0, 20));
                    clearError();
                  }}
                  placeholder="6-digit code"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-center font-mono text-lg tracking-[0.3em] text-slate-900 outline-none focus:border-[var(--brand,#00CE6D)]"
                  required
                />
                <p className="mt-1.5 text-[11px] text-slate-500">Open your authenticator app. Lost your phone? Enter one of your recovery codes.</p>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || locked}
              className="group flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand,#00CE6D)] py-3.5 text-sm font-bold text-white shadow-lg shadow-[var(--brand,#00CE6D)]/25 transition-all duration-200 hover:bg-[var(--brand-dark,#00bb63)] hover:shadow-xl hover:shadow-[var(--brand,#00CE6D)]/30 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {locked ? (
                <>
                  <Lock className="h-4 w-4" />
                  Locked. Try again in {countdown}
                </>
              ) : loading ? (
                <>
                  <Loader2 className="h-[18px] w-[18px] animate-spin" />
                  Signing in…
                </>
              ) : (
                <>
                  Sign in
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </>
              )}
            </button>
          </form>

          {!brand.isWhiteLabel && (
            <p className="mt-6 text-center text-sm text-slate-600">
              No account yet? <a href="/signup" className="font-bold text-[var(--brand-dark,#008a4a)] underline">Sign up</a>
            </p>
          )}

          <p className="mt-3 text-center text-sm text-slate-600"><a href="/download" className="font-semibold underline">Get the phone app</a></p>

          <p className="mt-8 flex items-center justify-center gap-1.5 text-xs text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5" />
            Secure, encrypted sign-in
          </p>
        </div>
      </main>
    </div>
  );
}
