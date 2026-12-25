"use client";

/** Files that wait above the message box. */
import { useEffect, useMemo } from "react";
import { FileText, X } from "lucide-react";

const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
export default function FileQueue({ files, onRemove }: { files: File[]; onRemove: (i: number) => void }) {
  const urls = useMemo(() => files.map((f) => (f.type.startsWith("image/") ? URL.createObjectURL(f) : "")), [files]);
  useEffect(() => () => urls.forEach((u) => u && URL.revokeObjectURL(u)), [urls]);
  if (!files.length) return null;
  return (
    <div className="mb-2 flex max-h-40 flex-wrap gap-2 overflow-y-auto">
      {files.map((f, i) => (
        <div key={`${f.name}${i}`} className="relative flex items-center gap-2 rounded-xl border border-emerald-200 bg-white p-1.5 pr-7 text-xs shadow-sm">
          {urls[i]
            // eslint-disable-next-line @next/next/no-img-element -- the chosen file on this computer
            ? <img src={urls[i]} alt="" className="h-12 w-12 rounded-lg object-cover" /> : <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-gray-100 text-gray-600"><FileText size={20} /></span>}
          <span className="max-w-32"><b className="block truncate text-gray-900">{f.name}</b><span className="text-gray-600">{size(f.size)}</span></span>
          <button onClick={() => onRemove(i)} aria-label={`Remove ${f.name}`} className="absolute right-1 top-1 rounded-full p-1 text-gray-600 hover:bg-gray-100"><X size={13} /></button>
        </div>
      ))}
      {files.length > 1 && <p className="w-full text-xs text-gray-600">{files.length} files. Your text goes with the first one.</p>}
    </div>
  );
}
