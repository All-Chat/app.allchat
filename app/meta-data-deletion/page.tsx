/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useEffect, useState } from "react";
import { ShieldCheck, Clock, CheckCircle2, XCircle, Search } from "lucide-react";

type Status = { found: boolean; status?: string; kind?: string; requestedAt?: string; completedAt?: string };

/** Public page Meta links to after a "delete my data" request. Works without signing in. */
export default function MetaDataDeletionPage() {
  const [code, setCode] = useState("");
  const [res, setRes] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);

  const check = async (c: string) => {
    if (!c.trim()) return;
    setBusy(true);
    try {
      const r = await fetch(`/api/meta/data-deletion?code=${encodeURIComponent(c.trim().toUpperCase())}`);
      setRes(await r.json());
    } catch {
      setRes({ found: false });
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("code") || "";
    if (c) {
      setCode(c);
      check(c);
    }
  }, []);

  const fmt = (d?: string) => (d ? new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—");

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">Facebook data deletion status</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          When you ask Facebook to delete the data AllChat received through Facebook Login, we remove your Facebook access tokens, connected Pages and Instagram accounts,
          Messenger and Instagram conversations, scheduled posts, Lead Ads submissions and ad billing details stored in AllChat. Enter your confirmation code to see the status.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            check(code);
          }}
          className="mt-6 flex gap-2"
        >
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="AC-XXXXXXXXXXXX"
            className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2.5 font-mono text-sm uppercase focus:border-emerald-400 focus:outline-none"
          />
          <button disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
            <Search className="h-4 w-4" /> Check
          </button>
        </form>

        {res && (
          <div className="mt-6 rounded-xl bg-slate-50 p-4 text-sm">
            {!res.found ? (
              <p className="flex items-center gap-2 text-slate-600">
                <XCircle className="h-4 w-4 text-slate-400" /> We couldn&apos;t find a request with that code.
              </p>
            ) : (
              <>
                <p className="flex items-center gap-2 font-semibold">
                  {res.status === "completed" ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" /> <span className="text-emerald-700">Completed — your data has been deleted.</span>
                    </>
                  ) : res.status === "failed" ? (
                    <>
                      <XCircle className="h-4 w-4 text-rose-600" /> <span className="text-rose-700">Something went wrong. Please contact support with your code.</span>
                    </>
                  ) : (
                    <>
                      <Clock className="h-4 w-4 text-amber-600" /> <span className="text-amber-700">In progress.</span>
                    </>
                  )}
                </p>
                <dl className="mt-3 space-y-1 text-slate-600">
                  <div className="flex justify-between">
                    <dt>Type</dt>
                    <dd>{res.kind === "deauthorize" ? "App removed (access tokens deleted)" : "Full data deletion"}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Requested</dt>
                    <dd>{fmt(res.requestedAt)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Completed</dt>
                    <dd>{fmt(res.completedAt)}</dd>
                  </div>
                </dl>
              </>
            )}
          </div>
        )}
        <p className="mt-6 text-xs text-slate-400">
          Questions? Read our <a href="/privacy" className="underline">Privacy Policy</a>.
        </p>
      </div>
    </main>
  );
}
