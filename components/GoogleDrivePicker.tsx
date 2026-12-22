/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

// "From Google Drive": browse or search the user's Drive and pick a file.
// The chosen file is downloaded and handed back as a normal browser File, so every
// existing upload flow (template sample, message media, workflow media) just works.

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, Search, Loader2, Folder, FileText, Image as ImageIcon, Film, Music, File as FileIcon, ChevronRight, HardDrive, ExternalLink } from "lucide-react";

export type DrivePickKind = "all" | "image" | "video" | "document" | "audio";

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size: number | null;
  modifiedTime: string;
  isFolder: boolean;
}

const fmtSize = (n: number | null) =>
  n == null ? "" : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`;

function TypeIcon({ f }: { f: DriveFile }) {
  const m = f.mimeType;
  const cls = "shrink-0";
  if (f.isFolder) return <Folder size={18} className={`${cls} text-amber-500`} />;
  if (m.startsWith("image/")) return <ImageIcon size={18} className={`${cls} text-sky-500`} />;
  if (m.startsWith("video/")) return <Film size={18} className={`${cls} text-violet-500`} />;
  if (m.startsWith("audio/")) return <Music size={18} className={`${cls} text-pink-500`} />;
  if (m.includes("pdf") || m.includes("document") || m.includes("text")) return <FileText size={18} className={`${cls} text-red-500`} />;
  return <FileIcon size={18} className={`${cls} text-slate-400`} />;
}

export function GoogleDriveButton({
  onPick,
  kind = "all",
  className,
  label = "From Google Drive",
  disabled,
}: {
  onPick: (file: File) => void;
  kind?: DrivePickKind;
  className?: string;
  label?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        className={
          className ||
          "inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:border-emerald-300 hover:text-emerald-700 disabled:opacity-50"
        }
      >
        <HardDrive size={13} /> {label}
      </button>
      {open &&
        typeof document !== "undefined" &&
        // Rendered on <body>, so it isn't trapped inside a workflow canvas or a scrolling panel.
        createPortal(
        <GoogleDrivePicker
          kind={kind}
          onClose={() => setOpen(false)}
          onPick={(f) => {
            setOpen(false);
            onPick(f);
          }}
        />,
          document.body
        )}
    </>
  );
}

export default function GoogleDrivePicker({
  onPick,
  onClose,
  kind = "all",
}: {
  onPick: (file: File) => void;
  onClose: () => void;
  kind?: DrivePickKind;
}) {
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ text: string; setup?: boolean } | null>(null);
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [path, setPath] = useState<{ id: string; name: string }[]>([]);
  const [downloading, setDownloading] = useState<string | null>(null);
  const reqId = useRef(0);

  const folderId = path.length ? path[path.length - 1].id : "";

  const load = useCallback(
    async (pageToken?: string) => {
      const id = ++reqId.current;
      setLoading(true);
      setError(null);
      try {
        const p = new URLSearchParams({ kind });
        if (search) p.set("q", search);
        else if (folderId) p.set("folderId", folderId);
        if (pageToken) p.set("pageToken", pageToken);
        const r = await fetch(`/api/google-drive/files?${p}`, { cache: "no-store" });
        const d = await r.json();
        if (id !== reqId.current) return;
        if (!d.success) {
          setError({ text: d.error || "Could not load your Drive", setup: !!d.needsSetup });
          if (!pageToken) setFiles([]);
          return;
        }
        setFiles((prev) => (pageToken ? [...prev, ...d.files] : d.files));
        setNext(d.nextPageToken);
      } catch {
        if (id === reqId.current) setError({ text: "Could not load your Drive. Please try again." });
      } finally {
        if (id === reqId.current) setLoading(false);
      }
    },
    [kind, search, folderId]
  );

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pick = async (f: DriveFile) => {
    if (f.isFolder) {
      setSearch("");
      setQ("");
      setPath((p) => [...p, { id: f.id, name: f.name }]);
      return;
    }
    setDownloading(f.id);
    setError(null);
    try {
      const r = await fetch(`/api/google-drive/download?id=${encodeURIComponent(f.id)}`);
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        setError({ text: d.error || "Could not download that file" });
        return;
      }
      const blob = await r.blob();
      const name = decodeURIComponent(r.headers.get("X-File-Name") || "") || f.name;
      onPick(new File([blob], name, { type: blob.type || f.mimeType }));
    } catch {
      setError({ text: "Could not download that file. Please try again." });
    } finally {
      setDownloading(null);
    }
  };

  const kindLabel = kind === "all" ? "files" : kind === "document" ? "documents" : `${kind}s`;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" onClick={(e) => e.stopPropagation()}>
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <div className="relative flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl text-[12px] font-bold text-white" style={{ background: "#1FA463" }}>
            GD
          </div>
          <div className="flex-1">
            <h3 className="text-base font-bold text-slate-900">Choose from Google Drive</h3>
            <p className="text-xs text-slate-500">Showing {kindLabel}{kind !== "all" ? " and folders" : ""}.</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-2 border-b border-slate-100 px-5 py-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSearch(q.trim());
            }}
            className="relative"
          >
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                if (!e.target.value) setSearch("");
              }}
              placeholder="Search your Drive and press Enter"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm outline-none focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500"
            />
          </form>
          {!search && (
            <div className="flex flex-wrap items-center gap-1 text-xs text-slate-500">
              <button onClick={() => setPath([])} className={`rounded px-1.5 py-0.5 hover:bg-slate-100 ${!path.length ? "font-bold text-slate-800" : ""}`}>
                My Drive
              </button>
              {path.map((p, i) => (
                <span key={p.id} className="flex items-center gap-1">
                  <ChevronRight size={12} />
                  <button onClick={() => setPath(path.slice(0, i + 1))} className={`max-w-[160px] truncate rounded px-1.5 py-0.5 hover:bg-slate-100 ${i === path.length - 1 ? "font-bold text-slate-800" : ""}`}>
                    {p.name}
                  </button>
                </span>
              ))}
            </div>
          )}
          {search && <p className="text-xs text-slate-500">Results for “{search}” across your Drive</p>}
        </div>

        <div className="min-h-[240px] flex-1 overflow-y-auto">
          {error && (
            <div className="m-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {error.text}
              {error.setup && (
                <a href="/integrations" target="_blank" rel="noopener noreferrer" className="mt-2 flex items-center gap-1 font-bold text-red-800 hover:underline">
                  Open Integrations <ExternalLink size={12} />
                </a>
              )}
            </div>
          )}
          {!error && !loading && files.length === 0 && <p className="p-8 text-center text-sm text-slate-400">No {kindLabel} here.</p>}
          <ul className="divide-y divide-slate-100">
            {files.map((f) => (
              <li key={f.id}>
                <button
                  onClick={() => pick(f)}
                  disabled={!!downloading}
                  className="flex w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-emerald-50/50 disabled:opacity-60"
                >
                  <TypeIcon f={f} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-800">{f.name}</span>
                    <span className="block text-[11px] text-slate-400">
                      {f.isFolder ? "Folder" : [fmtSize(f.size), new Date(f.modifiedTime).toLocaleDateString()].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  {downloading === f.id ? <Loader2 size={16} className="animate-spin text-emerald-600" /> : f.isFolder ? <ChevronRight size={16} className="text-slate-300" /> : null}
                </button>
              </li>
            ))}
          </ul>
          {loading && (
            <div className="flex items-center justify-center gap-2 p-6 text-sm text-slate-500">
              <Loader2 size={16} className="animate-spin" /> Loading…
            </div>
          )}
          {!loading && next && (
            <div className="p-3 text-center">
              <button onClick={() => load(next)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50">
                Load more
              </button>
            </div>
          )}
        </div>
        {downloading && <div className="border-t border-slate-100 px-5 py-2.5 text-xs text-slate-500">Downloading from Drive…</div>}
      </div>
    </div>
  );
}
