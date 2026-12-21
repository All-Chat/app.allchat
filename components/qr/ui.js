"use client";

import { useCallback, useRef, useState } from "react";
import { BRAND_ICONS } from "@/lib/qr/brandIcons";

export const cx = (...a) => a.filter(Boolean).join(" ");

export function useToasts() {
  const [toasts, setToasts] = useState([]);
  const id = useRef(0);
  const toast = useCallback((message, type = "success") => {
    const k = ++id.current;
    setToasts((t) => [...t, { k, message, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.k !== k)), 3200);
  }, []);
  const view = (
    <div className="fixed top-20 left-4 right-4 sm:left-auto sm:right-5 z-[60] flex flex-col items-stretch sm:items-end gap-2 pointer-events-none">
      {toasts.map((t) => (
        <div key={t.k} className={cx("px-4 py-3 rounded-xl text-sm font-semibold shadow-lg qr-slide", t.type === "error" ? "bg-red-600 text-white" : "bg-slate-900 text-white")}>
          {t.message}
        </div>
      ))}
    </div>
  );
  return [toast, view];
}

export function Card({ title, icon: Icon, right, children, className }) {
  return (
    <section className={cx("bg-white rounded-2xl border border-slate-200 shadow-[0_1px_2px_rgba(0,0,0,0.04)]", className)}>
      {title && (
        <div className="flex items-center justify-between px-5 pt-4 pb-3">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800">
            {Icon && <Icon size={16} className="text-emerald-700" />} {title}
          </h3>
          {right}
        </div>
      )}
      <div className={title ? "px-5 pb-5" : "p-5"}>{children}</div>
    </section>
  );
}

export function Field({ label, hint, children, className }) {
  return (
    <label className={cx("block", className)}>
      {label && <span className="block text-xs font-semibold text-slate-600 mb-1.5">{label}</span>}
      {children}
      {hint && <span className="block text-[11px] text-slate-400 mt-1">{hint}</span>}
    </label>
  );
}

export const inputCls =
  "w-full bg-white border border-slate-300 px-3.5 py-2.5 text-sm rounded-xl focus:outline-none focus:border-emerald-600 focus:ring-4 focus:ring-emerald-600/10 transition placeholder:text-slate-400";

export function Input(props) {
  return <input {...props} className={cx(inputCls, props.className)} />;
}

export function TextArea(props) {
  return <textarea {...props} className={cx(inputCls, "resize-none", props.className)} />;
}

export function Select({ children, ...props }) {
  return (
    <select {...props} className={cx(inputCls, "appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%2378716c%22 stroke-width=%222%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-no-repeat bg-[right_12px_center] pr-9", props.className)}>
      {children}
    </select>
  );
}

export function ColorInput({ label, value, onChange }) {
  return (
    <div className="flex items-center gap-2.5 p-2 pr-3 bg-slate-50 rounded-xl border border-slate-200">
      <span className="relative w-9 h-9 rounded-lg overflow-hidden border border-slate-300 shrink-0" style={{ background: value }}>
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 opacity-0 cursor-pointer w-full h-full" />
      </span>
      <div className="min-w-0">
        <div className="text-[11px] font-semibold text-slate-500 leading-tight">{label}</div>
        <div className="text-xs font-mono text-slate-800 uppercase">{value}</div>
      </div>
    </div>
  );
}

export function Segmented({ options, value, onChange, size = "md" }) {
  return (
    <div className="flex flex-wrap sm:flex-nowrap p-1 bg-slate-100 rounded-xl gap-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx(
            "flex-1 min-w-0 px-1.5 rounded-lg font-semibold leading-tight transition",
            size === "sm" ? "py-1.5 text-[11px]" : "py-2 text-xs",
            value === o.value ? "bg-white text-emerald-800 shadow-sm" : "text-slate-500 hover:text-slate-800"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Slider({ label, value, min, max, step = 1, onChange, suffix = "" }) {
  return (
    <div>
      <div className="flex justify-between items-center mb-2">
        <span className="text-xs font-semibold text-slate-600">{label}</span>
        <span className="text-[11px] font-mono font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md">{value}{suffix}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="qr-range" />
    </div>
  );
}

export function Toggle({ checked, onChange, label }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="flex items-center gap-2.5 text-sm font-semibold text-slate-700">
      <span className={cx("w-10 h-6 rounded-full p-0.5 transition", checked ? "bg-emerald-600" : "bg-slate-300")}>
        <span className={cx("block w-5 h-5 bg-white rounded-full shadow transition", checked && "translate-x-4")} />
      </span>
      {label}
    </button>
  );
}

export function Button({ variant = "primary", className, children, ...props }) {
  const v = {
    primary: "bg-emerald-700 text-white hover:bg-emerald-800 shadow-sm",
    dark: "bg-slate-900 text-white hover:bg-slate-800",
    ghost: "bg-white text-slate-700 border border-slate-300 hover:bg-slate-50",
    soft: "bg-emerald-50 text-emerald-800 hover:bg-emerald-100",
    danger: "bg-red-50 text-red-700 hover:bg-red-100 border border-red-100",
  }[variant];
  return (
    <button type="button" {...props} className={cx("inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.98]", v, className)}>
      {children}
    </button>
  );
}

export function BrandIcon({ type, size = 20, color, className }) {
  const ic = BRAND_ICONS[type] || BRAND_ICONS.link;
  return (
    <svg viewBox={ic.viewBox} width={size} height={size} className={className} fill={color || ic.color} aria-hidden="true">
      <path d={ic.d} />
    </svg>
  );
}

export const GlobalStyles = () => (
  <style jsx global>{`
    @keyframes qrSlide { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: none; } }
    @keyframes qrPop { from { opacity: 0; transform: scale(0.97); } to { opacity: 1; transform: none; } }
    .qr-slide { animation: qrSlide 0.25s ease-out; }
    .qr-pop { animation: qrPop 0.3s ease-out; }
    .qr-scroll::-webkit-scrollbar { width: 8px; height: 8px; }
    .qr-scroll::-webkit-scrollbar-thumb { background: #d6d3d1; border-radius: 8px; }
    .qr-scroll::-webkit-scrollbar-track { background: transparent; }
    .qr-range { -webkit-appearance: none; appearance: none; width: 100%; height: 6px; border-radius: 6px; background: #e7e5e4; cursor: pointer; }
    .qr-range::-webkit-slider-thumb { -webkit-appearance: none; width: 18px; height: 18px; border-radius: 50%; background: #059669; border: 3px solid #fff; box-shadow: 0 1px 4px rgba(0,0,0,.25); }
    .qr-range::-moz-range-thumb { width: 18px; height: 18px; border-radius: 50%; background: #059669; border: 3px solid #fff; }
    .qr-checker { background-image: linear-gradient(45deg,#e7e5e4 25%,transparent 25%),linear-gradient(-45deg,#e7e5e4 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#e7e5e4 75%),linear-gradient(-45deg,transparent 75%,#e7e5e4 75%); background-size: 16px 16px; background-position: 0 0,0 8px,8px -8px,-8px 0; }
  `}</style>
);

export const readFileAsDataURL = (file) =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(file);
  });

export const loadImage = (src) =>
  new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });

/** Shrink an uploaded logo to a small PNG/JPEG data URL (keeps the database light). */
export async function shrinkImage(file, max = 256) {
  const src = await readFileAsDataURL(file);
  const img = await loadImage(src);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k) || max;
  c.height = Math.round(img.height * k) || max;
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}

export function downloadDataURL(url, name) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function downloadText(text, name, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  downloadDataURL(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
