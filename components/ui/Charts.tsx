"use client";

import { useEffect, useMemo, useRef, useState } from "react";

/* ------------------------------------------------------------------ */
/* Shared palette                                                      */
/* ------------------------------------------------------------------ */
export const CHART_COLORS = [
  "#10b981", // emerald
  "#0ea5e9", // sky
  "#8b5cf6", // violet
  "#f59e0b", // amber
  "#ef4444", // red
  "#14b8a6", // teal
  "#ec4899", // pink
  "#64748b", // slate
];

const fmt = (n: number) =>
  Math.abs(n) >= 1e7
    ? (n / 1e7).toFixed(1) + "Cr"
    : Math.abs(n) >= 1e5
    ? (n / 1e5).toFixed(1) + "L"
    : Math.abs(n) >= 1e3
    ? (n / 1e3).toFixed(1) + "k"
    : String(Math.round(n * 100) / 100);

/* ------------------------------------------------------------------ */
/* Animated number                                                     */
/* ------------------------------------------------------------------ */
export function CountUp({
  value,
  duration = 900,
  format = (n: number) => Math.round(n).toLocaleString("en-IN"),
}: {
  value: number;
  duration?: number;
  format?: (n: number) => string;
}) {
  const [display, setDisplay] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = performance.now();
    const startVal = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(startVal + (value - startVal) * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    // Background tabs pause requestAnimationFrame: show the final value straight away there,
    // and always settle on it after the animation window in case frames never arrive.
    if (typeof document !== "undefined" && document.hidden) {
      setDisplay(value);
      from.current = value;
      return;
    }
    raf = requestAnimationFrame(tick);
    const settle = setTimeout(() => {
      cancelAnimationFrame(raf);
      setDisplay(value);
      from.current = value;
    }, duration + 150);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(settle);
    };
  }, [value, duration]);
  return <>{format(display)}</>;
}

/* ------------------------------------------------------------------ */
/* Chart card wrapper                                                  */
/* ------------------------------------------------------------------ */
export function ChartCard({
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`ac-card p-5 ac-animate-fade-up ${className}`}>
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Area / line chart (multi-series)                                    */
/* ------------------------------------------------------------------ */
export interface Series {
  name: string;
  data: number[];
  color?: string;
}

export function AreaChart({
  labels,
  series,
  height = 220,
  showLegend = true,
}: {
  labels: string[];
  series: Series[];
  height?: number;
  showLegend?: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = height;
  const pad = { t: 12, r: 12, b: 26, l: 38 };
  const n = Math.max(labels.length, 1);
  const max = Math.max(1, ...series.flatMap((s) => s.data));
  const niceMax = Math.ceil(max / 4) * 4 || 4;
  const x = (i: number) => pad.l + (n === 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (n - 1));
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / niceMax);
  const uid = useMemo(() => Math.random().toString(36).slice(2, 8), []);

  const path = (d: number[]) =>
    d
      .map((v, i) => {
        if (i === 0) return `M${x(i)},${y(v)}`;
        const cx = (x(i - 1) + x(i)) / 2;
        return `C${cx},${y(d[i - 1])} ${cx},${y(v)} ${x(i)},${y(v)}`;
      })
      .join(" ");

  const step = Math.ceil(n / 8);

  if (!labels.length) return <EmptyChart height={height} />;

  return (
    <div className="w-full">
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-auto select-none"
          onMouseLeave={() => setHover(null)}
          onMouseMove={(e) => {
            const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
            const px = ((e.clientX - r.left) / r.width) * W;
            const i = Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (n - 1));
            setHover(Math.max(0, Math.min(n - 1, i)));
          }}
        >
          <defs>
            {series.map((s, si) => (
              <linearGradient key={si} id={`g-${uid}-${si}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={s.color || CHART_COLORS[si]} stopOpacity="0.28" />
                <stop offset="100%" stopColor={s.color || CHART_COLORS[si]} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>
          {[0, 1, 2, 3, 4].map((t) => {
            const v = (niceMax / 4) * t;
            return (
              <g key={t}>
                <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="#e2e8f0" strokeDasharray="3 4" />
                <text x={pad.l - 8} y={y(v) + 4} textAnchor="end" fontSize="10" fill="#94a3b8">
                  {fmt(v)}
                </text>
              </g>
            );
          })}
          {labels.map((l, i) =>
            i % step === 0 || i === n - 1 ? (
              <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fontSize="10" fill="#94a3b8">
                {l}
              </text>
            ) : null
          )}
          {series.map((s, si) => (
            <g key={s.name}>
              <path
                className="ac-chart-area"
                d={`${path(s.data)} L${x(s.data.length - 1)},${y(0)} L${x(0)},${y(0)} Z`}
                fill={`url(#g-${uid}-${si})`}
              />
              <path
                className="ac-chart-line"
                pathLength={1}
                d={path(s.data)}
                fill="none"
                stroke={s.color || CHART_COLORS[si]}
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </g>
          ))}
          {hover !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="#cbd5e1" />
              {series.map((s, si) => (
                <circle
                  key={si}
                  cx={x(hover)}
                  cy={y(s.data[hover] ?? 0)}
                  r="4.5"
                  fill="#fff"
                  stroke={s.color || CHART_COLORS[si]}
                  strokeWidth="2.5"
                />
              ))}
            </g>
          )}
        </svg>
        {hover !== null && (
          <div
            className="pointer-events-none absolute top-1 z-10 rounded-lg bg-slate-900/95 px-3 py-2 text-xs text-white shadow-xl ac-animate-fade-in"
            style={{
              left: `${(x(hover) / W) * 100}%`,
              transform: `translateX(${hover > n / 2 ? "-110%" : "10%"})`,
            }}
          >
            <div className="font-semibold mb-1">{labels[hover]}</div>
            {series.map((s, si) => (
              <div key={si} className="flex items-center gap-2 whitespace-nowrap">
                <span className="h-2 w-2 rounded-full" style={{ background: s.color || CHART_COLORS[si] }} />
                {s.name}: <b>{(s.data[hover] ?? 0).toLocaleString("en-IN")}</b>
              </div>
            ))}
          </div>
        )}
      </div>
      {showLegend && series.length > 1 && <Legend items={series.map((s, i) => ({ name: s.name, color: s.color || CHART_COLORS[i] }))} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Bar chart (vertical, grouped)                                       */
/* ------------------------------------------------------------------ */
export function BarChart({
  labels,
  series,
  height = 220,
}: {
  labels: string[];
  series: Series[];
  height?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = height;
  const pad = { t: 12, r: 8, b: 30, l: 38 };
  const n = Math.max(labels.length, 1);
  const max = Math.max(1, ...series.flatMap((s) => s.data));
  const niceMax = Math.ceil(max / 4) * 4 || 4;
  const band = (W - pad.l - pad.r) / n;
  const gw = Math.min(band * 0.7, 56);
  const bw = gw / Math.max(series.length, 1);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / niceMax);

  if (!labels.length) return <EmptyChart height={height} />;

  return (
    <div className="w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" onMouseLeave={() => setHover(null)}>
        {[0, 1, 2, 3, 4].map((t) => {
          const v = (niceMax / 4) * t;
          return (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="#e2e8f0" strokeDasharray="3 4" />
              <text x={pad.l - 8} y={y(v) + 4} textAnchor="end" fontSize="10" fill="#94a3b8">
                {fmt(v)}
              </text>
            </g>
          );
        })}
        {labels.map((l, i) => {
          const gx = pad.l + band * i + (band - gw) / 2;
          return (
            <g key={i} onMouseEnter={() => setHover(i)}>
              <rect x={pad.l + band * i} y={pad.t} width={band} height={H - pad.t - pad.b} fill={hover === i ? "rgba(16,185,129,0.06)" : "transparent"} rx="6" />
              {series.map((s, si) => {
                const v = s.data[i] ?? 0;
                return (
                  <rect
                    key={si}
                    className="ac-chart-bar"
                    style={{ animationDelay: `${i * 40}ms` }}
                    x={gx + si * bw + 1}
                    y={y(v)}
                    width={Math.max(bw - 2, 2)}
                    height={Math.max(y(0) - y(v), 0)}
                    rx="4"
                    fill={s.color || CHART_COLORS[si]}
                    opacity={hover === null || hover === i ? 1 : 0.45}
                  >
                    <title>{`${s.name} · ${l}: ${v.toLocaleString("en-IN")}`}</title>
                  </rect>
                );
              })}
              <text x={pad.l + band * i + band / 2} y={H - 10} textAnchor="middle" fontSize="10" fill="#94a3b8">
                {l.length > 10 ? l.slice(0, 9) + "…" : l}
              </text>
            </g>
          );
        })}
      </svg>
      {series.length > 1 && <Legend items={series.map((s, i) => ({ name: s.name, color: s.color || CHART_COLORS[i] }))} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Horizontal bar list (e.g. funnel / top-N)                           */
/* ------------------------------------------------------------------ */
export function BarList({
  items,
  valueFormat = (n: number) => n.toLocaleString("en-IN"),
}: {
  items: { name: string; value: number; color?: string }[];
  valueFormat?: (n: number) => string;
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (!items.length) return <EmptyChart height={120} />;
  return (
    <div className="space-y-3">
      {items.map((it, i) => (
        <div key={it.name} className="ac-animate-fade-up" style={{ animationDelay: `${i * 60}ms` }}>
          <div className="flex justify-between text-xs mb-1.5">
            <span className="font-medium text-slate-700 truncate pr-2">{it.name}</span>
            <span className="font-semibold text-slate-900 tabular-nums">{valueFormat(it.value)}</span>
          </div>
          <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full transition-[width] duration-1000 ease-out"
              style={{
                width: `${(it.value / max) * 100}%`,
                background: it.color || CHART_COLORS[i % CHART_COLORS.length],
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Donut chart                                                         */
/* ------------------------------------------------------------------ */
export function DonutChart({
  data,
  size = 180,
  thickness = 22,
  centerLabel,
  centerValue,
}: {
  data: { name: string; value: number; color?: string }[];
  size?: number;
  thickness?: number;
  centerLabel?: string;
  centerValue?: React.ReactNode;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const total = data.reduce((a, b) => a + b.value, 0);
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="flex flex-col items-center gap-4 w-full min-w-0">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#f1f5f9" strokeWidth={thickness} />
          {total > 0 &&
            data.map((d, i) => {
              const len = (d.value / total) * c;
              const el = (
                <circle
                  key={i}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={d.color || CHART_COLORS[i % CHART_COLORS.length]}
                  strokeWidth={hover === i ? thickness + 5 : thickness}
                  strokeDasharray={`${len} ${c - len}`}
                  strokeDashoffset={-offset}
                  style={{ transition: "stroke-width .2s, opacity .2s", opacity: hover === null || hover === i ? 1 : 0.4 }}
                  className="ac-chart-area"
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                />
              );
              offset += len;
              return el;
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          <span className="text-2xl font-bold text-slate-900 tabular-nums">
            {hover !== null ? data[hover].value.toLocaleString("en-IN") : centerValue ?? total.toLocaleString("en-IN")}
          </span>
          <span className="text-[11px] text-slate-500 font-medium">
            {hover !== null ? data[hover].name : centerLabel ?? "Total"}
          </span>
        </div>
      </div>
      <div className="w-full min-w-0 space-y-1">
        {data.map((d, i) => (
          <div
            key={i}
            className="flex items-center justify-between gap-2 text-xs rounded-lg px-2 py-1.5 hover:bg-slate-50 cursor-default min-w-0"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          >
            <span className="flex items-center gap-2 text-slate-600 min-w-0">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: d.color || CHART_COLORS[i % CHART_COLORS.length] }} />
              <span className="truncate">{d.name}</span>
            </span>
            <span className="font-semibold text-slate-900 tabular-nums whitespace-nowrap shrink-0">
              {d.value.toLocaleString("en-IN")}
              <span className="text-slate-400 font-normal ml-1">
                {total ? `${Math.round((d.value / total) * 100)}%` : "0%"}
              </span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Sparkline                                                           */
/* ------------------------------------------------------------------ */
export function Sparkline({ data, color = "#10b981", height = 36 }: { data: number[]; color?: string; height?: number }) {
  const W = 120;
  if (data.length < 2) return <div style={{ height }} />;
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const pts = data.map((v, i) => [(i / (data.length - 1)) * W, height - 2 - ((v - min) / (max - min || 1)) * (height - 4)]);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0]},${p[1]}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${height}`} className="w-full" style={{ height }} preserveAspectRatio="none">
      <path d={`${d} L${W},${height} L0,${height} Z`} fill={color} opacity="0.12" className="ac-chart-area" />
      <path d={d} fill="none" stroke={color} strokeWidth="2" className="ac-chart-line" pathLength={1} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Progress ring                                                       */
/* ------------------------------------------------------------------ */
export function ProgressRing({ value, size = 64, color = "#10b981", label }: { value: number; size?: number; color?: string; label?: string }) {
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value || 0));
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="#f1f5f9" strokeWidth="6" fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth="6"
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (v / 100) * c}
          style={{ transition: "stroke-dashoffset 1.2s cubic-bezier(.22,1,.36,1)" }}
        />
      </svg>
      <span className="absolute text-xs font-bold text-slate-900">{label ?? `${Math.round(v)}%`}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* KPI stat card                                                       */
/* ------------------------------------------------------------------ */
export function StatCard({
  label,
  value,
  icon: Icon,
  tone = "emerald",
  hint,
  trend,
  spark,
  format,
}: {
  label: string;
  value: number;
  icon?: React.ComponentType<{ className?: string }>;
  tone?: "emerald" | "sky" | "violet" | "amber" | "rose" | "slate";
  hint?: string;
  trend?: number;
  spark?: number[];
  format?: (n: number) => string;
}) {
  const tones: Record<string, { bg: string; fg: string; hex: string }> = {
    emerald: { bg: "bg-emerald-50", fg: "text-emerald-600", hex: "#10b981" },
    sky: { bg: "bg-sky-50", fg: "text-sky-600", hex: "#0ea5e9" },
    violet: { bg: "bg-violet-50", fg: "text-violet-600", hex: "#8b5cf6" },
    amber: { bg: "bg-amber-50", fg: "text-amber-600", hex: "#f59e0b" },
    rose: { bg: "bg-rose-50", fg: "text-rose-600", hex: "#f43f5e" },
    slate: { bg: "bg-slate-100", fg: "text-slate-600", hex: "#64748b" },
  };
  const t = tones[tone];
  return (
    <div className="ac-card ac-card-hover p-4 sm:p-5 relative overflow-hidden group">
      <div className="absolute -right-6 -top-6 h-16 w-16 sm:h-20 sm:w-20 rounded-full opacity-[0.07] transition-transform duration-500 group-hover:scale-150" style={{ background: t.hex }} />
      {/* Label and a small icon on one row; the number gets the full width below */}
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</p>
        {Icon && (
          <div className={`h-7 w-7 sm:h-8 sm:w-8 shrink-0 rounded-lg ${t.bg} ${t.fg} flex items-center justify-center transition-transform duration-300 group-hover:rotate-6 group-hover:scale-110`}>
            <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          </div>
        )}
      </div>
      <p className="mt-1.5 sm:mt-2 text-xl sm:text-2xl font-bold text-slate-900 tabular-nums break-all leading-tight">
        <CountUp value={value} format={format} />
      </p>
      {(hint || trend !== undefined) && (
        <div className="mt-2 flex items-center gap-2 text-xs">
          {trend !== undefined && (
            <span className={`font-semibold rounded-full px-1.5 py-0.5 ${trend >= 0 ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
              {trend >= 0 ? "▲" : "▼"} {Math.abs(trend).toFixed(1)}%
            </span>
          )}
          {hint && <span className="text-slate-500 truncate">{hint}</span>}
        </div>
      )}
      {spark && spark.length > 1 && (
        <div className="mt-3 -mx-1">
          <Sparkline data={spark} color={t.hex} />
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
function Legend({ items }: { items: { name: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-3 justify-center">
      {items.map((i) => (
        <span key={i.name} className="flex items-center gap-1.5 text-xs text-slate-600">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} />
          {i.name}
        </span>
      ))}
    </div>
  );
}

function EmptyChart({ height }: { height: number }) {
  return (
    <div className="flex items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-400" style={{ height }}>
      No data for this period yet
    </div>
  );
}

/** Group records into daily buckets for the last `days` days. */
export function bucketByDay<T>(rows: T[], getDate: (r: T) => any, days = 14, getValue: (r: T) => number = () => 1) {
  const labels: string[] = [];
  const keys: string[] = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    keys.push(d.toDateString());
    labels.push(d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" }));
  }
  const values = new Array(days).fill(0);
  for (const r of rows) {
    const raw = getDate(r);
    if (!raw) continue;
    const d = new Date(typeof raw === "number" && raw < 1e10 ? raw * 1000 : raw);
    if (isNaN(d.getTime())) continue;
    const idx = keys.indexOf(new Date(d.getFullYear(), d.getMonth(), d.getDate()).toDateString());
    if (idx >= 0) values[idx] += getValue(r) || 0;
  }
  return { labels, values };
}
