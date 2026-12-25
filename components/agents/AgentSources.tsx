"use client";

/** AI Agent page: PDF files and websites the agent learns from (app/api/agents/[id]/sources). */
import { useEffect, useState } from "react";
import { FileText, Globe, Loader2, RefreshCw, Trash2, Upload } from "lucide-react";
import { toast } from "react-toastify";

type Source = { _id: string; kind: "pdf" | "web"; name: string; url: string; pages: number; letters: number; cut: boolean; updatedAt: string };

export default function AgentSources({ agentId, website }: { agentId: string | null; website: string }) {
  const [list, setList] = useState<Source[] | null>(null);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const at = `/api/agents/${agentId}/sources`;
  useEffect(() => {
    if (!agentId) return;
    let stop = false;
    fetch(`/api/agents/${agentId}/sources`, { cache: "no-store" }).then((r) => r.json()).then((d) => !stop && setList(d.sources || []), () => !stop && setList([]));
    return () => {
      stop = true;
    };
  }, [agentId]);

  const send = async (what: string, address: string, init: RequestInit, good: string) => {
    setBusy(what);
    setError("");
    try {
      const d = await (await fetch(address, init)).json().catch(() => ({ error: "This took too long. Please try again." }));
      if (!d.success) throw new Error(d.error || "Please try again.");
      setList(d.sources);
      toast.success(good);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy("");
    }
  };
  const read = async (address: string, what: string) => {
    if (await send(what, at, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: address }) }, "The agent has read this website")) setUrl("");
  };
  const upload = (file?: File) => {
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) return setError("The PDF is too big. It can have up to 15 MB.");
    const form = new FormData();
    form.append("file", file);
    send("pdf", at, { method: "POST", body: form }, "The agent has read this PDF");
  };
  const remove = (s: Source) => window.confirm(`Remove "${s.name}"? The agent forgets what it learned from it.`) && send(s._id, `${at}?source=${s._id}`, { method: "DELETE" }, "Removed");

  return (
    <div className="mt-5 w-0 min-w-full rounded-xl border border-slate-200 p-4">
      <p className="text-sm font-bold text-slate-900">Learn from a PDF or website</p>
      <p className="mt-0.5 text-sm text-slate-600">The agent uses this together with your text above, for example a price list or your own website.</p>
      {!agentId ? <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-900">Save the agent first. Then open it with the pencil button and add your files here.</p> : (
        <>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
            <label className={`flex cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-emerald-300 px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 focus-within:ring-2 focus-within:ring-emerald-500 ${busy ? "pointer-events-none opacity-50" : ""}`}>
              {busy === "pdf" ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />} {busy === "pdf" ? "Reading…" : "Add a PDF"}
              <input type="file" accept="application/pdf,.pdf" disabled={!!busy} className="sr-only" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            <div className="flex min-w-0 flex-col gap-2 sm:flex-1 sm:basis-72 sm:flex-row">
              <input aria-label="Address of the website" inputMode="url" value={url} disabled={!!busy} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (url.trim() && !busy) read(url, "web"); } }} placeholder={website || "www.yourcompany.com"} className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20" />
              <button type="button" disabled={!!busy || !url.trim()} onClick={() => read(url, "web")} className="flex shrink-0 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:bg-slate-300">
                {busy === "web" ? <Loader2 size={16} className="animate-spin" /> : <Globe size={16} />} {busy === "web" ? "Reading…" : "Read website"}
              </button>
            </div>
          </div>
          {busy === "web" && <p role="status" className="mt-2 text-sm text-slate-600">Reading up to 15 pages. This can take a minute.</p>}
          {error && <p role="alert" className="mt-3 text-sm font-medium text-red-700">{error}</p>}
          {!list ? <Loader2 size={16} className="mt-4 animate-spin text-emerald-600" /> : list.length > 0 && (
            <ul className="mt-4 divide-y divide-slate-100">
              {list.map((s) => (
                <li key={s._id} className="flex items-center gap-3 py-2.5">
                  {s.kind === "pdf" ? <FileText size={18} className="shrink-0 text-red-600" /> : <Globe size={18} className="shrink-0 text-sky-700" />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-900">{s.name}</p>
                    <p className="truncate text-xs text-slate-600">{s.pages} {s.pages === 1 ? "page" : "pages"} · {s.letters.toLocaleString("en-IN")} letters · read on {new Date(s.updatedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}{s.cut ? " · too long, only the first part is used" : ""}</p>
                  </div>
                  {s.kind === "web" && <button type="button" disabled={!!busy} onClick={() => read(s.url, s._id)} aria-label={`Read ${s.name} again`} title="Read it again, after the website changed" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-50">{busy === s._id ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}</button>}
                  <button type="button" disabled={!!busy} onClick={() => remove(s)} aria-label={`Remove ${s.name}`} className="rounded-lg p-2 text-red-600 hover:bg-red-50 disabled:opacity-50"><Trash2 size={15} /></button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
