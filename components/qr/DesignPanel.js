"use client";

import { useMemo, useState } from "react";
import { Sparkles, Shapes, Palette, Image as ImageIcon, Frame, Settings2, Upload, X } from "lucide-react";
import { DOT_STYLES, EYE_FRAMES, EYE_BALLS, FRAMES, PRESETS, DEFAULT_DESIGN, qrDataURL } from "@/lib/qr/engine";
import { BRAND_ICONS } from "@/lib/qr/brandIcons";
import { cx, ColorInput, Segmented, Slider, Toggle, Input, BrandIcon, readFileAsDataURL, loadImage } from "./ui";

const SAMPLE = "https://vectorlogoworld.com";
const TABS = [
  { id: "designs", label: "Designs", icon: Sparkles },
  { id: "shapes", label: "Shapes", icon: Shapes },
  { id: "colors", label: "Colours", icon: Palette },
  { id: "logo", label: "Logo", icon: ImageIcon },
  { id: "frame", label: "Frame", icon: Frame },
  { id: "more", label: "More", icon: Settings2 },
];
const LOGO_ICONS = ["instagram", "whatsapp", "facebook", "youtube", "google", "maps", "website", "phone", "email", "upi", "x", "linkedin", "spotify", "telegram", "menu", "star"];

const Tile = ({ active, onClick, children, label, className }) => (
  <button
    type="button"
    onClick={onClick}
    className={cx(
      "group flex flex-col items-center gap-1.5 p-2 rounded-xl border-2 transition",
      active ? "border-emerald-600 bg-emerald-50/60" : "border-slate-200 hover:border-slate-300 bg-white",
      className
    )}
  >
    {children}
    {label && <span className={cx("text-[11px] font-semibold", active ? "text-emerald-800" : "text-slate-500")}>{label}</span>}
  </button>
);

function EyeIcon({ frame, ball, color = "#1f2937" }) {
  const s = 28;
  const outer = { square: 0, rounded: 6, cushion: 10, circle: 14, leaf: null, dotted: 0 }[frame];
  const inner = { square: 0, rounded: 2.5, circle: 6, leaf: null, diamond: null, star: null }[ball];
  return (
    <svg width={s} height={s} viewBox="0 0 28 28">
      {frame && (frame === "leaf" ? (
        <path d="M14 0H26.5Q28 0 28 1.5V14A14 14 0 0 1 14 28H1.5Q0 28 0 26.5V14A14 14 0 0 1 14 0ZM14 4A10 10 0 0 0 4 14V24H14A10 10 0 0 0 24 14V4Z" fill={color} fillRule="evenodd" />
      ) : frame === "dotted" ? (
        [...Array(7)].flatMap((_, i) => [...Array(7)].map((__, j) => (i === 0 || j === 0 || i === 6 || j === 6) ? <circle key={`${i}${j}`} cx={2 + j * 4} cy={2 + i * 4} r="1.7" fill={color} /> : null))
      ) : (
        <path d={`M0 ${outer}Q0 0 ${outer} 0H${28 - outer}Q28 0 28 ${outer}V${28 - outer}Q28 28 ${28 - outer} 28H${outer}Q0 28 0 ${28 - outer}ZM4 ${4 + outer * 0.6}Q4 4 ${4 + outer * 0.6} 4H${24 - outer * 0.6}Q24 4 24 ${4 + outer * 0.6}V${24 - outer * 0.6}Q24 24 ${24 - outer * 0.6} 24H${4 + outer * 0.6}Q4 24 4 ${24 - outer * 0.6}Z`} fill={color} fillRule="evenodd" />
      ))}
      {ball && (ball === "leaf" ? (
        <path d="M14 8H20V14A6 6 0 0 1 14 20H8V14A6 6 0 0 1 14 8Z" fill={color} />
      ) : ball === "diamond" ? (
        <path d="M14 7L21 14L14 21L7 14Z" fill={color} />
      ) : ball === "star" ? (
        <path d="M14 7l2 4.6 5 .5-3.8 3.3 1.1 4.9L14 17.8 9.7 20.3l1.1-4.9L7 12.1l5-.5z" fill={color} />
      ) : (
        <rect x="8" y="8" width="12" height="12" rx={inner} fill={color} />
      ))}
    </svg>
  );
}

function FrameIcon({ id }) {
  const c = "#059669";
  const qr = <rect x="11" y="7" width="18" height="18" rx="1.5" fill="#44403c" />;
  const m = {
    none: <rect x="11" y="9" width="18" height="18" rx="1.5" fill="#44403c" />,
    "banner-bottom": <><rect x="7" y="3" width="26" height="34" rx="4" fill={c} /><rect x="9" y="5" width="22" height="22" rx="2" fill="#fff" />{qr}<rect x="13" y="30" width="14" height="3" rx="1.5" fill="#fff" /></>,
    "banner-top": <><rect x="7" y="3" width="26" height="34" rx="4" fill={c} /><rect x="9" y="13" width="22" height="22" rx="2" fill="#fff" /><rect x="11" y="15" width="18" height="18" rx="1.5" fill="#44403c" /><rect x="13" y="6" width="14" height="3" rx="1.5" fill="#fff" /></>,
    bubble: <><rect x="8" y="4" width="24" height="24" rx="4" fill="none" stroke={c} strokeWidth="2" />{qr}<path d="M9 30h22a2 2 0 0 1 0 6H9a2 2 0 0 1 0-6zM18 30l2-2 2 2z" fill={c} /></>,
    pill: <>{qr}<rect x="11" y="29" width="18" height="6" rx="3" fill={c} /></>,
    corners: <><path d="M8 9V5h4M28 5h4v4M8 26v4h4M28 30h4v-4" stroke={c} strokeWidth="2" fill="none" />{qr}<rect x="13" y="33" width="14" height="2.5" rx="1" fill={c} /></>,
    square: <><rect x="8" y="4" width="24" height="33" fill="none" stroke={c} strokeWidth="2" />{qr}<rect x="13" y="29" width="14" height="3" rx="1" fill={c} /></>,
    rounded: <><rect x="8" y="4" width="24" height="33" rx="5" fill="none" stroke={c} strokeWidth="2" />{qr}<rect x="13" y="29" width="14" height="3" rx="1" fill={c} /></>,
    polaroid: <><rect x="8" y="4" width="24" height="33" rx="2" fill="#fff" stroke="#d6d3d1" />{qr}<rect x="13" y="29" width="14" height="2.5" rx="1" fill={c} /></>,
    circle: <><circle cx="20" cy="20" r="16" fill={c} /><circle cx="20" cy="20" r="14" fill="#fff" /><rect x="12" y="12" width="16" height="16" rx="1" fill="#44403c" /></>,
  };
  return <svg width="40" height="40" viewBox="0 0 40 40">{m[id]}</svg>;
}

export function iconDataURL(type, color) {
  const ic = BRAND_ICONS[type];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${ic.viewBox}" width="256" height="256"><path fill="${color || ic.color}" d="${ic.d}"/></svg>`;
  return "data:image/svg+xml;base64," + btoa(svg);
}

export default function DesignPanel({ design, setDesign, logo, setLogo, hideLogo = false, compact = false }) {
  const [tab, setTab] = useState("designs");
  const set = (patch) => setDesign((d) => ({ ...d, ...patch }));
  const setGrad = (patch) => setDesign((d) => ({ ...d, gradient: { ...d.gradient, ...patch } }));

  const presetThumbs = useMemo(() => PRESETS.map((p) => ({ ...p, src: qrDataURL(SAMPLE, { ...DEFAULT_DESIGN, ...p.d, cell: 3, margin: 1 }) })), []);
  const dotThumbs = useMemo(
    () => DOT_STYLES.map((s) => ({ ...s, src: qrDataURL(SAMPLE, { ...DEFAULT_DESIGN, dotStyle: s.id, fg: design.fg, eyeColor: design.fg, eyeBallColor: design.fg, bg: "#ffffff", cell: 3, margin: 1 }) })),
    [design.fg]
  );

  const pickPreset = (p) => setDesign((d) => ({ ...d, ...DEFAULT_DESIGN, ...p.d, frame: d.frame, frameText: d.frameText, frameColor: d.frameColor, frameTextColor: d.frameTextColor, errorLevel: d.errorLevel, margin: d.margin, logoSize: d.logoSize, logoShape: d.logoShape, gradient: { ...DEFAULT_DESIGN.gradient, ...(p.d.gradient || {}) }, preset: p.id }));

  const onLogoFile = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const src = await readFileAsDataURL(f);
    setLogo({ src, img: await loadImage(src), name: f.name });
    if (design.errorLevel !== "H") set({ errorLevel: "H" });
    e.target.value = "";
  };
  const pickIcon = async (type) => {
    const src = iconDataURL(type);
    setLogo({ src, img: await loadImage(src), name: type, icon: type });
    set({ errorLevel: "H" });
  };

  const tabs = hideLogo ? TABS.filter((t) => t.id !== "logo") : TABS;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
      <div className="flex overflow-x-auto qr-scroll border-b border-slate-200 bg-slate-50/60">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cx(
              "flex shrink-0 items-center gap-1.5 px-3 sm:px-4 py-3 text-xs font-bold whitespace-nowrap border-b-2 -mb-px transition",
              tab === t.id ? "border-emerald-600 text-emerald-800 bg-white" : "border-transparent text-slate-500 hover:text-slate-800"
            )}
          >
            <t.icon size={14} /> {t.label}
          </button>
        ))}
      </div>

      <div className="p-4 sm:p-5">
        {tab === "designs" && (
          <div className={cx("grid gap-2.5", compact ? "grid-cols-3 sm:grid-cols-4" : "grid-cols-3 sm:grid-cols-4 xl:grid-cols-5")}>
            {presetThumbs.map((p) => (
              <Tile key={p.id} active={design.preset === p.id} onClick={() => pickPreset(p)} label={p.name}>
                {p.src && <img src={p.src} alt={p.name} className="w-full aspect-square rounded-lg" />}
              </Tile>
            ))}
          </div>
        )}

        {tab === "shapes" && (
          <div className="space-y-6">
            <div>
              <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Dot pattern</h4>
              <div className="grid grid-cols-3 min-[420px]:grid-cols-4 sm:grid-cols-5 xl:grid-cols-7 gap-2">
                {dotThumbs.map((s) => (
                  <Tile key={s.id} active={design.dotStyle === s.id} onClick={() => set({ dotStyle: s.id, preset: null })} label={s.label}>
                    {s.src && <img src={s.src} alt={s.label} className="w-full aspect-square rounded-md" />}
                  </Tile>
                ))}
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-6">
              <div>
                <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Corner frame</h4>
                <div className="grid grid-cols-3 gap-2">
                  {EYE_FRAMES.map((e) => (
                    <Tile key={e.id} active={design.eyeFrame === e.id} onClick={() => set({ eyeFrame: e.id, preset: null })} label={e.label}>
                      <EyeIcon frame={e.id} color={design.eyeColor} />
                    </Tile>
                  ))}
                </div>
              </div>
              <div>
                <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Corner centre</h4>
                <div className="grid grid-cols-3 gap-2">
                  {EYE_BALLS.map((e) => (
                    <Tile key={e.id} active={design.eyeBall === e.id} onClick={() => set({ eyeBall: e.id, preset: null })} label={e.label}>
                      <EyeIcon ball={e.id} color={design.eyeBallColor} />
                    </Tile>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === "colors" && (
          <div className="space-y-5">
            <Toggle checked={design.gradient.enabled} onChange={(v) => setGrad({ enabled: v })} label="Use a gradient for the dots" />
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-3 gap-3">
              {design.gradient.enabled ? (
                <>
                  <ColorInput label="Gradient start" value={design.gradient.c1} onChange={(v) => setGrad({ c1: v })} />
                  <ColorInput label="Gradient end" value={design.gradient.c2} onChange={(v) => setGrad({ c2: v })} />
                </>
              ) : (
                <ColorInput label="Dots" value={design.fg} onChange={(v) => set({ fg: v, preset: null })} />
              )}
              <ColorInput label="Background" value={design.bg} onChange={(v) => set({ bg: v, preset: null })} />
              <ColorInput label="Corner frame" value={design.eyeColor} onChange={(v) => set({ eyeColor: v, preset: null })} />
              <ColorInput label="Corner centre" value={design.eyeBallColor} onChange={(v) => set({ eyeBallColor: v, preset: null })} />
            </div>
            {design.gradient.enabled && (
              <div className="grid sm:grid-cols-2 gap-4">
                <Segmented value={design.gradient.type} onChange={(v) => setGrad({ type: v })} options={[{ value: "linear", label: "Linear" }, { value: "radial", label: "Radial" }]} />
                {design.gradient.type === "linear" && <Slider label="Angle" value={design.gradient.angle} min={0} max={360} step={15} onChange={(v) => setGrad({ angle: v })} suffix="°" />}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => set({ eyeColor: design.gradient.enabled ? design.gradient.c1 : design.fg, eyeBallColor: design.gradient.enabled ? design.gradient.c2 : design.fg })} className="text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 rounded-lg">
                Match corners to dots
              </button>
              <Toggle checked={design.transparent} onChange={(v) => set({ transparent: v })} label="Transparent background (PNG)" />
            </div>
          </div>
        )}

        {tab === "logo" && !hideLogo && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-3 sm:gap-4">
              {logo ? (
                <div className="flex items-center gap-3">
                  <img src={logo.src} alt="Logo" className="w-16 h-16 object-contain rounded-xl border border-slate-200 bg-white p-1" />
                  <button type="button" onClick={() => setLogo(null)} className="flex items-center gap-1 text-xs font-bold text-red-600 bg-red-50 px-3 py-2 rounded-lg hover:bg-red-100">
                    <X size={14} /> Remove
                  </button>
                </div>
              ) : null}
              <label className="flex-1 min-w-[180px] h-16 border-2 border-dashed border-slate-300 rounded-xl flex items-center justify-center gap-2 cursor-pointer hover:bg-slate-50 text-sm font-semibold text-slate-500">
                <Upload size={16} /> {logo ? "Change logo" : "Upload your logo"}
                <input type="file" accept="image/*" onChange={onLogoFile} className="hidden" />
              </label>
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Or pick an icon</h4>
              <div className="grid grid-cols-6 sm:grid-cols-8 gap-2">
                {LOGO_ICONS.map((t) => (
                  <button key={t} type="button" title={BRAND_ICONS[t].label} onClick={() => pickIcon(t)} className={cx("aspect-square rounded-xl border-2 flex items-center justify-center hover:bg-slate-50", logo?.icon === t ? "border-emerald-600 bg-emerald-50" : "border-slate-200")}>
                    <BrandIcon type={t} size={20} />
                  </button>
                ))}
              </div>
            </div>
            {logo && (
              <div className="grid sm:grid-cols-2 gap-5">
                <Slider label="Logo size" value={design.logoSize} min={10} max={32} onChange={(v) => set({ logoSize: v })} suffix="%" />
                <div>
                  <span className="text-xs font-semibold text-slate-600 block mb-2">Logo background</span>
                  <Segmented size="sm" value={design.logoBgOn ? design.logoShape : "none"} onChange={(v) => (v === "none" ? set({ logoBgOn: false }) : set({ logoBgOn: true, logoShape: v }))} options={[{ value: "none", label: "None" }, { value: "square", label: "Square" }, { value: "rounded", label: "Rounded" }, { value: "circle", label: "Circle" }]} />
                </div>
                {design.logoBgOn && <ColorInput label="Logo background colour" value={design.logoBg} onChange={(v) => set({ logoBg: v })} />}
              </div>
            )}
          </div>
        )}

        {tab === "frame" && (
          <div className="space-y-5">
            <div className="grid grid-cols-3 min-[420px]:grid-cols-4 sm:grid-cols-5 gap-2">
              {FRAMES.map((f) => (
                <Tile key={f.id} active={design.frame === f.id} onClick={() => set({ frame: f.id })} label={f.label}>
                  <FrameIcon id={f.id} />
                </Tile>
              ))}
            </div>
            {design.frame !== "none" && design.frame !== "circle" && (
              <div className="grid sm:grid-cols-3 gap-3">
                <div className="sm:col-span-3">
                  <Input value={design.frameText} maxLength={40} onChange={(e) => set({ frameText: e.target.value })} placeholder="SCAN ME" />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {["SCAN ME", "SCAN TO PAY", "FOLLOW US", "SCAN FOR MENU", "LEAVE A REVIEW", "CONNECT WIFI", "Find us everywhere"].map((t) => (
                      <button key={t} type="button" onClick={() => set({ frameText: t })} className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600">{t}</button>
                    ))}
                  </div>
                </div>
                <ColorInput label="Frame colour" value={design.frameColor} onChange={(v) => set({ frameColor: v })} />
                {["banner-bottom", "banner-top", "bubble", "pill"].includes(design.frame) && <ColorInput label="Text colour" value={design.frameTextColor} onChange={(v) => set({ frameTextColor: v })} />}
              </div>
            )}
            {design.frame === "circle" && <ColorInput label="Frame colour" value={design.frameColor} onChange={(v) => set({ frameColor: v })} />}
          </div>
        )}

        {tab === "more" && (
          <div className="space-y-6">
            <div>
              <span className="text-xs font-semibold text-slate-600 block mb-2">Error correction (higher = still scans when damaged or with a logo)</span>
              <Segmented value={design.errorLevel} onChange={(v) => set({ errorLevel: v })} options={[{ value: "L", label: "L · 7%" }, { value: "M", label: "M · 15%" }, { value: "Q", label: "Q · 25%" }, { value: "H", label: "H · 30%" }]} />
            </div>
            <Slider label="Quiet zone (margin)" value={design.margin} min={0} max={8} onChange={(v) => set({ margin: v })} />
            <button type="button" onClick={() => setDesign({ ...DEFAULT_DESIGN, gradient: { ...DEFAULT_DESIGN.gradient } })} className="text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 px-3 py-2 rounded-lg">
              Reset design
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
