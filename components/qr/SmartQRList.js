/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, ScanLine, Users, Gift, UserX, BarChart3, Pencil, ExternalLink, Copy, Sparkles, Loader2, Search, MonitorSmartphone, Download, Eye, Maximize2, X, Trash2 } from "lucide-react";
import { DEFAULT_DESIGN, qrDataURL } from "@/lib/qr/engine";
import { Button, Input, cx, loadImage } from "./ui";
import { exportQR } from "./QRPreview";

const SIZES = [
  { id: "m", label: "Medium · about 1000 px", cell: 27, hint: "Phone, WhatsApp, website" },
  { id: "l", label: "Large · about 2000 px", cell: 54, hint: "Printing up to A4" },
  { id: "xl", label: "Extra large · about 4000 px", cell: 108, hint: "Big posters & banners" },
];

/** Saved design + logo for one Smart QR. */
function useQRDesign(it) {
  const [logo, setLogo] = useState(null);
  const design = { ...DEFAULT_DESIGN, ...(it.design || {}), gradient: { ...DEFAULT_DESIGN.gradient, ...(it.design?.gradient || {}) } };
  const useLogo = it.logo && design.useLogo !== false;
  useEffect(() => {
    if (!useLogo) { setLogo(null); return; }
    loadImage(it.logo).then((img) => setLogo({ src: it.logo, img })).catch(() => setLogo(null));
  }, [useLogo, it.logo]);
  return { design, logo };
}

const fileName = (it) => `smart-qr-${(it.name || it.slug).toLowerCase().replace(/[^\w]+/g, "-")}`;

/** Big in-page preview of the QR with size choice and downloads. */
function PreviewModal({ it, url, onClose }) {
  const { design, logo } = useQRDesign(it);
  const [size, setSize] = useState("l");
  const cell = SIZES.find((x) => x.id === size).cell;
  const src = qrDataURL(url, { ...design, logoImg: logo?.img, cell: 16 });
  const file = fileName(it);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white rounded-3xl shadow-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto qr-pop">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div className="min-w-0">
            <h3 className="font-bold text-slate-900 truncate">{it.name}</h3>
            <p className="text-xs text-slate-500 font-mono truncate">{url.replace(/^https?:\/\//, "")}</p>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100 text-slate-500" aria-label="Close"><X size={20} /></button>
        </div>
        <div className="grid md:grid-cols-[1fr_260px] gap-6 p-6">
          <div className={cx("rounded-2xl flex items-center justify-center p-6", design.transparent ? "qr-checker" : "bg-slate-50")}>
            {src ? <img src={src} alt={`QR code for ${it.name}`} className="w-full max-w-[420px] h-auto" /> : <p className="text-sm text-slate-400">Could not draw this QR</p>}
          </div>
          <div className="space-y-4">
            <div>
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Download size</p>
              <div className="space-y-1.5">
                {SIZES.map((x) => (
                  <button key={x.id} type="button" onClick={() => setSize(x.id)} className={cx("w-full text-left rounded-xl border-2 px-3 py-2 transition", size === x.id ? "border-emerald-600 bg-emerald-50/60" : "border-slate-200 hover:border-slate-300")}>
                    <div className="text-sm font-bold text-slate-900">{x.label}</div>
                    <div className="text-[11px] text-slate-500">{x.hint}</div>
                  </button>
                ))}
              </div>
            </div>
            <button type="button" onClick={() => exportQR(url, design, logo, "png", cell, file)} className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"><Download size={16} /> Download PNG</button>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => exportQR(url, design, logo, "jpeg", cell, file)} className="py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-xs font-bold text-slate-700">JPG</button>
              <button type="button" onClick={() => exportQR(url, design, logo, "svg", 24, file)} className="py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-xs font-bold text-slate-700">SVG</button>
            </div>
            <p className="text-[11px] text-slate-400">SVG is a vector file: it stays sharp at any size. Best for print shops.</p>
            <a href={url} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-1.5 text-xs font-bold text-emerald-700"><ExternalLink size={13} /> Open the customer page</a>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The Smart QR's own code on its card, with preview and quick downloads. */
function CardQR({ it, url, onPreview }) {
  const { design, logo } = useQRDesign(it);
  if (!url) return null;
  // Drawn at high resolution so it stays crisp on sharp (retina) screens.
  const src = qrDataURL(url, { ...design, logoImg: logo?.img, cell: 12 });
  const file = fileName(it);
  const dl = (format) => exportQR(url, design, logo, format, 54, file);

  return (
    <div className="flex items-center gap-4 mt-4 p-3 rounded-2xl bg-slate-50 border border-slate-100">
      <button type="button" onClick={onPreview} title="Preview" className="group relative shrink-0 rounded-xl bg-white p-1.5 border border-slate-200 hover:border-emerald-400 transition">
        {src ? <img src={src} alt={`QR code for ${it.name}`} className="w-28 h-28 object-contain" /> : <div className="w-28 h-28 flex items-center justify-center text-[10px] text-slate-400">No preview</div>}
        <span className="absolute inset-0 rounded-xl bg-slate-900/60 text-white opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-1 text-xs font-bold"><Maximize2 size={14} /> Preview</span>
      </button>
      <div className="flex-1 min-w-0 space-y-1.5">
        <button type="button" onClick={onPreview} className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-slate-700"><Eye size={13} /> Preview</button>
        <button type="button" onClick={() => dl("png")} className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"><Download size={13} /> PNG · high quality</button>
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" onClick={() => exportQR(url, design, logo, "svg", 24, file)} className="py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-slate-700">SVG</button>
          <button type="button" onClick={() => dl("jpeg")} className="py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-slate-700">JPG</button>
        </div>
      </div>
    </div>
  );
}

export default function SmartQRList({ toast }) {
  const [items, setItems] = useState(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [origin, setOrigin] = useState("");
  const [preview, setPreview] = useState(null);
  const [deleting, setDeleting] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
    fetch("/api/smart-qr")
      .then((r) => r.json())
      .then((r) => (r.success ? setItems(r.items) : setErr(r.error || "Could not load")))
      .catch(() => setErr("Network error"));
  }, []);

  if (err) return <p className="text-red-600">{err}</p>;
  if (!items) return <div className="flex items-center justify-center py-24 text-slate-500"><Loader2 className="animate-spin mr-2" /> Loading…</div>;

  if (!items.length) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 text-center py-16 px-6">
        <div className="w-16 h-16 rounded-2xl bg-emerald-600 text-white flex items-center justify-center mx-auto mb-5"><Sparkles size={28} /></div>
        <h2 className="text-xl font-bold text-slate-900">No Smart QR yet</h2>
        <p className="text-slate-500 mt-2 mb-6 max-w-lg mx-auto">Make one QR for the counter. Customers follow you, leave reviews and collect stamps. You see who&apos;s new, who&apos;s regular and who hasn&apos;t come back.</p>
        <Link href="/smart-qr/create"><Button className="px-6 py-3"><Plus size={16} /> Create Smart QR</Button></Link>
      </div>
    );
  }

  const shown = items.filter((i) => i.name.toLowerCase().includes(q.toLowerCase()));
  const remove = async (it) => {
    if (!confirm(`Delete "${it.name}" forever? The printed QR will stop working and all customer data and reports are deleted. This cannot be undone.`)) return;
    setDeleting(it.slug);
    const r = await fetch(`/api/smart-qr/${it.slug}`, { method: "DELETE" }).then((x) => x.json()).catch(() => ({ error: "Network error" }));
    setDeleting("");
    if (!r.success) return toast(r.error || "Delete failed", "error");
    setItems((list) => list.filter((x) => x.slug !== it.slug));
    toast(`"${it.name}" deleted`);
  };
  const copy = async (url) => { try { await navigator.clipboard.writeText(url); toast("Link copied"); } catch { toast("Copy failed", "error"); } };

  return (
    <div className="space-y-4">
      {preview && origin && <PreviewModal it={preview} url={`${origin}/s/${preview.slug}`} onClose={() => setPreview(null)} />}
      <div className="relative max-w-sm">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search Smart QRs" className="pl-9 py-2" />
      </div>
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {shown.map((it) => {
          const url = `${origin}/s/${it.slug}`;
          const s = it.summary;
          return (
            <div key={it.slug} className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl overflow-hidden flex items-center justify-center shrink-0 border border-slate-200" style={{ background: it.logo ? "#fff" : it.theme?.color || "#0f5e46" }}>
                  {it.logo ? <img src={it.logo} alt="" className="w-full h-full object-contain" /> : <span className="text-white font-bold">{it.name.slice(0, 2).toUpperCase()}</span>}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-slate-900 truncate">{it.name}</h3>
                    <span className={cx("text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0", it.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500")}>{it.active ? "LIVE" : "PAUSED"}</span>
                  </div>
                  <button type="button" onClick={() => copy(url)} className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 font-mono truncate max-w-full"><span className="truncate">/s/{it.slug}</span><Copy size={11} /></button>
                </div>
              </div>
              <CardQR it={it} url={origin ? url : ""} onPreview={() => setPreview(it)} />
              <div className="grid grid-cols-4 gap-2 my-4 text-center">
                {[
                  [ScanLine, s.today, "Today"],
                  [Users, s.people, "People"],
                  [UserX, s.notback, "Not back"],
                  [Gift, s.rewardsReady, "Rewards"],
                ].map(([I, v, l]) => (
                  <div key={l} className="bg-slate-50 rounded-xl py-2">
                    <I size={13} className="mx-auto text-slate-400" />
                    <div className="font-extrabold text-slate-900 tabular-nums">{v}</div>
                    <div className="text-[10px] font-semibold text-slate-500">{l}</div>
                  </div>
                ))}
              </div>
              <p className="text-xs text-slate-500 mb-4">{s.scans} total scans · {s.regular} regulars</p>
              {it.stamp?.enabled && (
                it.stamp.counter?.enabled ? (
                  <Link href={`/smart-qr/${it.slug}/counter`} target="_blank" className="block mb-2">
                    <Button variant="dark" className="w-full py-2"><MonitorSmartphone size={15} /> Counter screen · {it.stamp.counter.mode === "onetime" ? `Get code (${it.stamp.counter.digits} digits)` : "changing code"}</Button>
                  </Link>
                ) : (
                  <Link href={`/smart-qr/${it.slug}/edit`} className="block mb-3 text-[11px] text-amber-700 font-semibold hover:underline">⚠ Stamps aren&apos;t checked. Turn on a staff code or location check →</Link>
                )
              )}
              <div className="mt-auto flex gap-2">
                <Link href={`/smart-qr/${it.slug}`} className="flex-1"><Button className="w-full py-2"><BarChart3 size={15} /> Reports</Button></Link>
                <Link href={`/smart-qr/${it.slug}/edit`}><Button variant="ghost" className="py-2"><Pencil size={15} /></Button></Link>
                <a href={url} target="_blank" rel="noopener noreferrer"><Button variant="ghost" className="py-2"><ExternalLink size={15} /></Button></a>
                <Button variant="ghost" className="py-2" onClick={() => remove(it)} disabled={deleting === it.slug} title="Delete this Smart QR" aria-label={`Delete ${it.name}`}>
                  {deleting === it.slug ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} className="text-red-500" />}
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
