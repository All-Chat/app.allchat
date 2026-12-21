/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useEffect, useState } from "react";
import { Download, Copy, AlertTriangle, ShieldCheck, QrCode } from "lucide-react";
import { renderQR, qrDataURL, scanWarnings } from "@/lib/qr/engine";
import { createSvgCanvas } from "./svgCanvas";
import { cx, Segmented, downloadDataURL, downloadText } from "./ui";

// px ≈ cell × 37 for a typical link: ~1000, ~2000, ~4000 px
const SIZES = { s: { cell: 27, label: "1000 px" }, m: { cell: 54, label: "2000 px" }, l: { cell: 108, label: "4000 px" } };

export function exportQR(data, design, logo, format, cell = 20, name = "qrcode") {
  const opts = { ...design, logoImg: logo?.img, cell };
  if (format === "svg") {
    const c = createSvgCanvas();
    renderQR(c, data, opts);
    downloadText(c.toSVG(), `${name}.svg`, "image/svg+xml");
    return;
  }
  const url = qrDataURL(data, opts, format === "jpeg" ? "image/jpeg" : "image/png");
  if (url) downloadDataURL(url, `${name}.${format === "jpeg" ? "jpg" : "png"}`);
}

export async function copyQR(data, design, logo, toast) {
  try {
    const url = qrDataURL(data, { ...design, logoImg: logo?.img, cell: 20 });
    const blob = await (await fetch(url)).blob();
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    toast?.("Copied to clipboard");
  } catch {
    toast?.("Copy failed. Your browser blocked it.", "error");
  }
}

export default function QRPreview({ data, design, logo, toast, name = "qrcode", emptyText = "Fill in the details to see your QR code", children }) {
  const [src, setSrc] = useState(null);
  const [err, setErr] = useState("");
  const [size, setSize] = useState("m");

  useEffect(() => {
    if (!data) { setSrc(null); setErr(""); return; }
    const t = setTimeout(() => {
      try {
        const c = document.createElement("canvas");
        renderQR(c, data, { ...design, logoImg: logo?.img, cell: 12 });
        setSrc(c.toDataURL("image/png"));
        setErr("");
      } catch (e) {
        setSrc(null);
        setErr(/too big|Amount of data/i.test(String(e?.message)) ? "Too much data for one QR code. Make the text shorter." : "Could not make this QR code.");
      }
    }, 120);
    return () => clearTimeout(t);
  }, [data, design, logo]);

  const warnings = data && src ? scanWarnings(design, !!logo) : [];
  const cell = SIZES[size].cell;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-slate-200">
        <span className="text-sm font-bold text-slate-800">Live preview</span>
        {src && (
          warnings.length ? (
            <span className="flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-full"><AlertTriangle size={12} /> Check scan</span>
          ) : (
            <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full"><ShieldCheck size={12} /> Scan-safe</span>
          )
        )}
      </div>

      <div className={cx("p-4 sm:p-6 flex items-center justify-center min-h-[240px] sm:min-h-[320px]", design.transparent ? "qr-checker" : "bg-slate-50")}>
        {src ? (
          <img key={src.length} src={src} alt="QR code preview" className="max-w-full max-h-[280px] sm:max-h-[380px] w-auto h-auto drop-shadow-sm qr-pop" />
        ) : (
          <div className="text-center px-6">
            <div className="w-20 h-20 mx-auto mb-4 rounded-3xl border-2 border-dashed border-slate-300 bg-white flex items-center justify-center">
              <QrCode size={30} className="text-slate-300" />
            </div>
            <p className={cx("text-sm font-semibold", err ? "text-red-600" : "text-slate-500")}>{err || emptyText}</p>
          </div>
        )}
      </div>

      {src && (
        <div className="p-4 sm:p-5 space-y-3 border-t border-slate-200">
          {warnings.length > 0 && (
            <ul className="text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-xl p-3 space-y-1">
              {warnings.map((w) => <li key={w}>• {w}</li>)}
            </ul>
          )}
          <Segmented size="sm" value={size} onChange={setSize} options={Object.entries(SIZES).map(([k, v]) => ({ value: k, label: v.label }))} />
          <button type="button" onClick={() => exportQR(data, design, logo, "png", cell, name)} className="w-full flex items-center justify-center gap-2 py-3.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold rounded-xl shadow-sm transition active:scale-[0.99]">
            <Download size={17} /> Download PNG
          </button>
          <div className="grid grid-cols-3 gap-2">
            <button type="button" onClick={() => exportQR(data, design, logo, "svg", cell, name)} className="py-2.5 text-xs font-bold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50">SVG</button>
            <button type="button" onClick={() => exportQR(data, design, logo, "jpeg", cell, name)} className="py-2.5 text-xs font-bold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50">JPEG</button>
            <button type="button" onClick={() => copyQR(data, design, logo, toast)} className="py-2.5 text-xs font-bold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 flex items-center justify-center gap-1"><Copy size={13} /> Copy</button>
          </div>
          {children}
        </div>
      )}
    </div>
  );
}
