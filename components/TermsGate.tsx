/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

/**
 * Asks a signed-in user to accept the current Terms (and resellers the Reseller Agreement)
 * before using the dashboard. Acceptance is recorded on the server with date, IP and browser.
 */
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import { FileText, Loader2, ShieldCheck } from "lucide-react";

// Pages that never show the gate (public pages, legal pages, login)
const OPEN = ["/", "/signup", "/download", "/terms", "/privacy", "/acceptable-use", "/reseller-agreement", "/meta-data-deletion", "/connect-whatsapp", "/onboarding"];
const OPEN_PREFIX = ["/f/", "/s/"];

export default function TermsGate() {
  const { status } = useSession();
  const pathname = usePathname() || "/";
  const [needs, setNeeds] = useState<{ terms: boolean; reseller: boolean } | null>(null);
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [agreeReseller, setAgreeReseller] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const onSettings = pathname === "/settings";
  const skip = OPEN.includes(pathname) || OPEN_PREFIX.some((p) => pathname.startsWith(p));

  useEffect(() => {
    if (status !== "authenticated" || skip) return;
    let alive = true;
    fetch("/api/account/terms", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (alive && d?.success) setNeeds(d.needs);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [status, skip]);

  if (skip || !needs || (!needs.terms && !needs.reseller)) return null;

  // On Settings the user accepts in the Legal section; just point to it
  if (onSettings) {
    return (
      <a href="#legal" className="fixed left-1/2 top-[4.5rem] z-[60] -translate-x-1/2 rounded-full bg-amber-500 px-4 py-2 text-xs font-bold text-white shadow-lg hover:bg-amber-600">
        Accept the Terms in the Legal section below to unlock the dashboard ↓
      </a>
    );
  }

  const ready = (!needs.terms || agreeTerms) && (!needs.reseller || agreeReseller);
  const accept = async () => {
    setSaving(true);
    setError("");
    try {
      const d = await fetch("/api/account/terms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accept: [needs.terms && "terms", needs.reseller && "reseller"].filter(Boolean) }),
      }).then((r) => r.json());
      if (!d.success) throw new Error(d.message || "Couldn't save. Try again.");
      setNeeds({ terms: false, reseller: false });
      window.location.reload(); // unlock the sidebar and pages
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const link = (href: string, text: string) => (
    <a href={href} target="_blank" rel="noreferrer" className="font-semibold text-emerald-700 underline">
      {text}
    </a>
  );

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <ShieldCheck size={22} />
          </span>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Please review and accept</h2>
            <p className="text-xs text-slate-500">{needs.terms ? "Our terms have been updated." : "One more agreement for resellers."}</p>
          </div>
        </div>

        <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
          <p className="flex items-center gap-1.5 font-semibold text-slate-800"><FileText size={14} /> In short</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px]">
            <li>Only message people who agreed to hear from you. No spam, fraud or illegal content.</li>
            <li>You are responsible for your contacts, your messages and how you use the service.</li>
            <li>Accounts that break the rules or WhatsApp policies can be suspended.</li>
            {needs.reseller && <li>As a reseller, you are responsible for your customers and must verify who they are.</li>}
          </ul>
        </div>

        <div className="mt-4 space-y-3 text-sm text-slate-700">
          {needs.terms && (
            <label className="flex cursor-pointer items-start gap-2.5">
              <input type="checkbox" checked={agreeTerms} onChange={(e) => setAgreeTerms(e.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-600" />
              <span>
                I have read and agree to the {link("/terms", "Terms of Service")}, {link("/acceptable-use", "Acceptable Use Policy")} and {link("/privacy", "Privacy Policy")}.
              </span>
            </label>
          )}
          {needs.reseller && (
            <label className="flex cursor-pointer items-start gap-2.5">
              <input type="checkbox" checked={agreeReseller} onChange={(e) => setAgreeReseller(e.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-600" />
              <span>I have read and agree to the {link("/reseller-agreement", "Reseller Agreement")}.</span>
            </label>
          )}
        </div>

        {error && <p className="mt-3 text-xs font-semibold text-red-600">{error}</p>}

        <div className="mt-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button onClick={() => signOut({ callbackUrl: "/" })} className="text-xs font-semibold text-slate-500 hover:text-slate-800">
              Log out
            </button>
            <a href="/settings#legal" className="text-xs font-semibold text-slate-500 hover:text-slate-800">Settings → Legal</a>
          </div>
          <button onClick={accept} disabled={!ready || saving} className="flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
            {saving && <Loader2 size={15} className="animate-spin" />} I agree
          </button>
        </div>
        <p className="mt-3 text-center text-[10px] text-slate-400">Your acceptance is recorded with the date, time and your IP address.</p>
      </div>
    </div>
  );
}
