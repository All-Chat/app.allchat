"use client";

/**
 * "Sync with Meta" button for the Products, Categories and Catalogues pages.
 * Pulls catalogues, products and categories from Meta (/api/ecommerce/meta/import),
 * then calls onDone so the page reloads its list.
 */
import { useState } from "react";
import { CloudDownload, Loader2, X } from "lucide-react";

type Result = {
  catalogues: { created: number; updated: number; missingOnMeta: number };
  products: { created: number; updated: number };
  categories: { created: number };
  errors: string[];
};

export default function MetaSyncButton({ onDone }: { onDone?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");

  const run = async () => {
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const res = await fetch("/api/ecommerce/meta/import", { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.success) throw new Error(d.message || "Couldn't sync with Meta");
      setResult(d);
      onDone?.();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Couldn't sync with Meta");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={run}
        disabled={busy}
        title="Fetch catalogues, products and categories from Meta"
        className="inline-flex items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-60"
      >
        {busy ? <Loader2 size={16} className="animate-spin" /> : <CloudDownload size={16} />}
        {busy ? "Syncing with Meta…" : "Sync with Meta"}
      </button>

      {(result || error) && (
        <div className="absolute right-0 top-full z-30 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-xl">
          <button onClick={() => { setResult(null); setError(""); }} className="absolute right-2 top-2 rounded p-1 text-slate-400 hover:bg-slate-100" aria-label="Close">
            <X size={14} />
          </button>
          {error ? (
            <p className="pr-5 text-red-600">{error}</p>
          ) : result ? (
            <div className="space-y-1.5 pr-5 text-slate-700">
              <p className="font-semibold text-slate-900">Synced with Meta</p>
              <p>Catalogues: {result.catalogues.created} new, {result.catalogues.updated} updated</p>
              <p>Products: {result.products.created} new, {result.products.updated} updated</p>
              <p>Categories: {result.categories.created} new</p>
              {result.catalogues.missingOnMeta > 0 && (
                <p className="text-amber-700">{result.catalogues.missingOnMeta} catalogue(s) no longer exist on Meta (marked with an error).</p>
              )}
              {result.errors.length > 0 && (
                <details className="text-red-600">
                  <summary className="cursor-pointer">{result.errors.length} problem(s)</summary>
                  <ul className="mt-1 max-h-32 list-disc overflow-y-auto pl-4 text-xs">
                    {result.errors.map((e, i) => <li key={i}>{e}</li>)}
                  </ul>
                </details>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
