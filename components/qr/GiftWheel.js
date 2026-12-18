/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Gift, X, Loader2, PartyPopper } from "lucide-react";

/* ---------------- confetti (party poppers) ---------------- */

const CONFETTI_COLORS = ["#f43f5e", "#f59e0b", "#10b981", "#3b82f6", "#8b5cf6", "#ec4899", "#facc15", "#22d3ee"];

/** Full-screen confetti. Change `burst` to a new number to fire again. */
export function Confetti({ burst }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!burst) return;
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = window.innerWidth, H = window.innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.scale(dpr, dpr);

    const parts = [];
    const shoot = (x, y, angle, spread, count, power) => {
      for (let i = 0; i < count; i++) {
        const a = angle + (Math.random() - 0.5) * spread;
        const v = power * (0.55 + Math.random() * 0.6);
        parts.push({
          x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
          w: 6 + Math.random() * 7, h: 8 + Math.random() * 10,
          rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.35,
          color: CONFETTI_COLORS[(Math.random() * CONFETTI_COLORS.length) | 0],
          shape: Math.random() < 0.15 ? "circle" : Math.random() < 0.3 ? "ribbon" : "rect",
          wobble: Math.random() * 10, life: 1,
        });
      }
    };
    // Two party poppers from the bottom corners, then a shower from the top.
    const pw = Math.max(14, W / 38);
    shoot(0, H, -Math.PI / 3.1, 0.7, 140, pw);
    shoot(W, H, -Math.PI + Math.PI / 3.1, 0.7, 140, pw);
    const t2 = setTimeout(() => { shoot(W * 0.25, H, -Math.PI / 2.3, 0.6, 70, pw * 0.9); shoot(W * 0.75, H, -Math.PI / 1.75, 0.6, 70, pw * 0.9); }, 350);
    const t3 = setTimeout(() => { for (let i = 0; i < 90; i++) shoot(Math.random() * W, -20, Math.PI / 2, 0.4, 1, 3); }, 700);

    let raf;
    const start = performance.now();
    const loop = (now) => {
      ctx.clearRect(0, 0, W, H);
      const age = (now - start) / 1000;
      for (const p of parts) {
        p.vy += 0.32; // gravity
        p.vx *= 0.985;
        p.vy *= 0.985;
        p.x += p.vx + Math.sin((p.wobble += 0.1)) * 0.6;
        p.y += p.vy;
        p.rot += p.vr;
        if (age > 3.2) p.life -= 0.02;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.shape === "circle") { ctx.beginPath(); ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2); ctx.fill(); }
        else if (p.shape === "ribbon") ctx.fillRect(-p.w / 2, -p.h, p.w / 3, p.h * 2);
        else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.rot * 2)) + 2);
        ctx.restore();
      }
      if (age < 5.5) raf = requestAnimationFrame(loop);
      else ctx.clearRect(0, 0, W, H);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); clearTimeout(t2); clearTimeout(t3); };
  }, [burst]);
  return <canvas ref={ref} className="pointer-events-none fixed inset-0 z-[700] w-screen h-screen" />;
}

/* ---------------- the wheel ---------------- */

const SLICE_COLORS = ["#fef3c7", "#dbeafe", "#fce7f3", "#dcfce7", "#ede9fe", "#ffedd5", "#cffafe", "#fee2e2"];

/** Repeat gifts so the wheel always has 6–10 slices (looks like a real prize wheel). */
function makeSlices(gifts) {
  if (!gifts.length) return [];
  const reps = Math.max(1, Math.ceil(6 / gifts.length));
  const out = [];
  for (let r = 0; r < reps; r++) gifts.forEach((g) => out.push(g));
  return out.slice(0, Math.max(gifts.length, Math.min(10, out.length)));
}

function wedge(cx, cy, r, a0, a1) {
  const p = (a) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  const [x0, y0] = p(a0), [x1, y1] = p(a1);
  return `M${cx} ${cy} L${x0} ${y0} A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1} ${y1} Z`;
}

export function Wheel({ gifts, color = "#059669", rotation, spinning, onEnd, size = 300 }) {
  const slices = useMemo(() => makeSlices(gifts), [gifts]);
  const n = slices.length || 1;
  const step = (2 * Math.PI) / n;
  const C = 150, R = 140;
  return (
    <div className="relative mx-auto select-none" style={{ width: size, height: size }}>
      {/* pointer */}
      <div className="absolute left-1/2 -top-2 -translate-x-1/2 z-10 drop-shadow-md">
        <svg width="36" height="42" viewBox="0 0 36 42"><path d="M18 42 L4 10 A16 16 0 1 1 32 10 Z" fill="#111827" /><circle cx="18" cy="15" r="6" fill="#fff" /></svg>
      </div>
      <svg
        viewBox="0 0 300 300"
        width={size}
        height={size}
        onTransitionEnd={onEnd}
        style={{
          transform: `rotate(${rotation}deg)`,
          transition: spinning ? "transform 5.6s cubic-bezier(0.12, 0.75, 0.12, 1)" : "none",
        }}
      >
        <circle cx={C} cy={C} r={R + 8} fill={color} />
        {Array.from({ length: 24 }).map((_, i) => {
          const a = (i / 24) * Math.PI * 2;
          return <circle key={i} cx={C + (R + 4) * Math.sin(a)} cy={C - (R + 4) * Math.cos(a)} r="2.6" fill={i % 2 ? "#fff" : "#fde68a"} />;
        })}
        {slices.map((g, i) => {
          const a0 = i * step, a1 = (i + 1) * step, mid = (a0 + a1) / 2;
          const deg = (mid * 180) / Math.PI;
          const ix = C + R * 0.64 * Math.sin(mid), iy = C - R * 0.64 * Math.cos(mid);
          const tx = C + R * 0.36 * Math.sin(mid), ty = C - R * 0.36 * Math.cos(mid);
          const img = Math.min(44, R * step * 0.55);
          return (
            <g key={i}>
              <path d={wedge(C, C, R, a0, a1)} fill={SLICE_COLORS[i % SLICE_COLORS.length]} stroke="#fff" strokeWidth="2" />
              {g.image ? (
                <>
                  <clipPath id={`gw${i}`}><circle cx={ix} cy={iy} r={img / 2} /></clipPath>
                  <circle cx={ix} cy={iy} r={img / 2 + 2} fill="#fff" />
                  <image href={g.image} x={ix - img / 2} y={iy - img / 2} width={img} height={img} clipPath={`url(#gw${i})`} preserveAspectRatio="xMidYMid slice" transform={`rotate(${deg} ${ix} ${iy})`} />
                </>
              ) : (
                <text x={ix} y={iy} fontSize="22" textAnchor="middle" dominantBaseline="central" transform={`rotate(${deg} ${ix} ${iy})`}>🎁</text>
              )}
              <text x={tx} y={ty} fontSize={n > 7 ? 9 : 10.5} fontWeight="800" fill="#1f2937" textAnchor="middle" dominantBaseline="central" transform={`rotate(${deg - 90} ${tx} ${ty})`}>
                {g.name.length > 14 ? g.name.slice(0, 13) + "…" : g.name}
              </text>
            </g>
          );
        })}
        <circle cx={C} cy={C} r="26" fill="#fff" stroke={color} strokeWidth="5" />
        <circle cx={C} cy={C} r="10" fill={color} />
      </svg>
    </div>
  );
}

/** Rotation (deg) that lands the pointer on a slice showing `giftId`, after several full turns. */
function targetRotation(current, gifts, giftId) {
  const slices = makeSlices(gifts);
  const n = slices.length;
  const idx = slices.map((g, i) => (g.id === giftId ? i : -1)).filter((i) => i >= 0);
  const pick = idx[(Math.random() * idx.length) | 0] ?? 0;
  const step = 360 / n;
  const centre = (pick + 0.5) * step;
  const jitter = (Math.random() - 0.5) * step * 0.6; // don't always stop dead centre
  const base = current - (current % 360);
  return base + 360 * 7 + (360 - centre) + jitter;
}

/* ---------------- spin popup ---------------- */

/**
 * Full-screen spin popup.
 * - spin(): async () => gift  (server decides; preview passes a local picker)
 * - onWon(gift) after the wheel stops
 */
export function SpinModal({ gifts, color, name, customerName, spin, onWon, onClose, already, winMessage }) {
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [won, setWon] = useState(already || null);
  const [err, setErr] = useState("");
  const [burst, setBurst] = useState(0);
  const pending = useRef(null);

  const go = async () => {
    if (busy || spinning || won) return;
    setErr("");
    setBusy(true);
    let gift;
    try { gift = await spin(); } catch (e) { gift = { error: e?.message }; }
    setBusy(false);
    if (!gift || gift.error) { setErr(gift?.error || "Could not spin. Try again."); return; }
    pending.current = gift;
    setSpinning(true);
    // next frame so the transition applies
    requestAnimationFrame(() => setRotation((r) => targetRotation(r, gifts, gift.id)));
  };

  const ended = () => {
    if (!pending.current) return;
    setSpinning(false);
    const g = pending.current;
    pending.current = null;
    setWon(g);
    setBurst(Date.now());
    onWon?.(g);
  };

  const when = new Date().toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

  return (
    <div className="fixed inset-0 z-[650] flex items-center justify-center p-4">
      <Confetti burst={burst} />
      <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm" onClick={!spinning ? onClose : undefined} />
      <div className="relative w-full max-w-sm rounded-[32px] bg-white p-6 text-center shadow-2xl qr-pop">
        {!spinning && <button type="button" onClick={onClose} className="absolute right-4 top-4 p-1.5 rounded-full hover:bg-slate-100 text-slate-500" aria-label="Close"><X size={18} /></button>}
        {won ? (
          <div className="py-2">
            <p className="text-xs font-bold uppercase tracking-widest" style={{ color }}>{name}</p>
            <h2 className="text-2xl font-extrabold text-slate-900 mt-1 flex items-center justify-center gap-2"><PartyPopper size={24} className="text-amber-500" /> You won!</h2>
            <div className="mx-auto mt-5 w-40 h-40 rounded-3xl overflow-hidden flex items-center justify-center shadow-lg" style={{ background: won.image ? "#fff" : color + "18", animation: "gwPop .6s cubic-bezier(.2,1.4,.4,1)" }}>
              {won.image ? <img src={won.image} alt={won.name} className="w-full h-full object-cover" /> : <Gift size={64} style={{ color }} />}
            </div>
            <p className="text-2xl font-black text-slate-900 mt-4">{won.name}</p>
            <div className="mt-4 rounded-2xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900">
              <b>{winMessage || "Show this screen at the counter to collect your gift."}</b>
              <div className="text-[11px] mt-1 opacity-80">{customerName ? `${customerName} · ` : ""}{when}</div>
            </div>
            <button type="button" onClick={onClose} className="mt-4 w-full py-3 rounded-2xl text-white font-bold" style={{ background: color }}>Done</button>
          </div>
        ) : (
          <>
            <p className="text-xs font-bold uppercase tracking-widest" style={{ color }}>{name}</p>
            <h2 className="text-2xl font-extrabold text-slate-900 mt-1">Spin to win a gift!</h2>
            <p className="text-sm text-slate-500 mb-5">Your card is full. Tap spin and see what you get.</p>
            <Wheel gifts={gifts} color={color} rotation={rotation} spinning={spinning} onEnd={ended} />
            {err && <p className="text-sm font-semibold text-red-600 mt-3">{err}</p>}
            <button type="button" onClick={go} disabled={busy || spinning} className="mt-5 w-full py-4 rounded-2xl text-white text-lg font-extrabold shadow-lg disabled:opacity-80 flex items-center justify-center gap-2" style={{ background: color, boxShadow: `0 10px 24px -8px ${color}` }}>
              {busy ? <Loader2 className="animate-spin" /> : spinning ? "Good luck… 🤞" : "SPIN 🎡"}
            </button>
          </>
        )}
      </div>
      <style>{`@keyframes gwPop { 0% { transform: scale(.3) rotate(-12deg); opacity: 0 } 100% { transform: scale(1) rotate(0); opacity: 1 } }`}</style>
    </div>
  );
}
