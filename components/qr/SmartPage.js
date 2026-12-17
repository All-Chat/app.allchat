/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useEffect, useRef, useState } from "react";
import { Gift, Star, ArrowUpRight, Share2, Link2, Check, Loader2, Store, MapPin } from "lucide-react";
import { BrandIcon, cx } from "./ui";

export const PAGE_THEMES = {
  clean: { label: "Clean", bg: "#f6f7f6", card: "#ffffff", text: "#111827", muted: "#6b7280", line: "#e5e7eb" },
  mint: { label: "Mint", bg: "#ecf7f1", card: "#ffffff", text: "#0b3b2e", muted: "#5f7d72", line: "#d5ebe0" },
  warm: { label: "Warm", bg: "#f7f1e8", card: "#fffdf8", text: "#2b2118", muted: "#8a7a68", line: "#eadfce" },
  dark: { label: "Dark", bg: "#0f1115", card: "#1a1d24", text: "#f3f4f6", muted: "#9ca3af", line: "#2a2e37" },
  bold: { label: "Bold", bg: null, card: "#ffffff", text: "#111827", muted: "#6b7280", line: "#e5e7eb" },
};

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};

function visitorId() {
  try {
    let v = localStorage.getItem("sqr_vid");
    if (!v) {
      const a = new Uint8Array(16);
      crypto.getRandomValues(a);
      v = Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
      localStorage.setItem("sqr_vid", v);
    }
    return v;
  } catch {
    return "anon" + Math.random().toString(36).slice(2, 12);
  }
}

function getLocation() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve({ error: "Your phone can't share location, so the stamp can't be checked. Ask the staff." });
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) => resolve({ error: e.code === 1 ? "Please allow location (tap the lock icon in the address bar) so we can check you are at the shop." : "Couldn't get your location. Turn on GPS and try again." }),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
    );
  });
}

const api = (slug, path, body) =>
  fetch(`/api/smart-qr/${slug}/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());

const inp = "w-full rounded-xl px-3 py-2.5 bg-white text-gray-900 text-sm placeholder:text-gray-400 outline-none";

function StampCard({ qr, customer, color, busy, onStamp, msg, needForm, form, setForm }) {
  const total = qr.stamp.total;
  const stamps = Math.min(customer?.stamps || 0, total);
  const full = stamps >= total;
  const checkInputs = (
    <>
      {qr.stamp.needsCode && (
        <input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.replace(/\D/g, "").slice(0, qr.stamp.codeDigits || 4) })} inputMode="numeric" placeholder={qr.stamp.codeMode === "onetime" ? `${qr.stamp.codeDigits || 4}-digit code from the staff` : `${qr.stamp.codeDigits || 4}-digit code shown at the counter`} className={cx(inp, "mt-2 text-center tracking-[0.3em] font-bold")} />
      )}
      {qr.stamp.needsLocation && (
        <p className="mt-2 flex items-center justify-center gap-1 text-[11px] opacity-90"><MapPin size={12} /> Your phone will check you are at the shop</p>
      )}
    </>
  );
  return (
    <div className="rounded-3xl p-5 text-white shadow-lg" style={{ background: color }}>
      <div className="flex items-center justify-between">
        <div>
          <div className="text-[15px] font-bold">{qr.name}</div>
          <div className="text-xs opacity-80">Every visit, one stamp</div>
        </div>
        <span className="text-[10px] font-bold bg-white/20 px-2 py-1 rounded-full">{stamps}/{total}</span>
      </div>
      <div className="grid gap-2 my-4" style={{ gridTemplateColumns: `repeat(${Math.min(total, 6)}, minmax(0,1fr))` }}>
        {Array.from({ length: total }).map((_, i) => {
          const on = i < stamps;
          const last = i === total - 1;
          return (
            <div key={i} className={cx("aspect-square rounded-full flex items-center justify-center", on ? (last ? "bg-amber-400" : "bg-white") : "border-2 border-dashed border-white/50")}>
              {on && <Star size={18} fill={last ? "#1f2937" : color} stroke="none" />}
              {!on && last && <Gift size={16} className="opacity-70" />}
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-3 bg-white/95 text-gray-900 rounded-2xl px-4 py-3">
        <Gift size={20} style={{ color }} />
        <div className="flex-1 min-w-0">
          <div className="text-[10px] uppercase tracking-wide text-gray-500 font-semibold">{full ? "Card full. Reward ready!" : "Reward"}</div>
          <div className="text-sm font-bold truncate">{qr.stamp.reward}</div>
        </div>
        <div className="text-sm font-bold" style={{ color }}>{stamps}/{total}</div>
      </div>

      {full ? (
        <div className="mt-3 text-center text-sm font-semibold bg-white/15 rounded-2xl p-3">
          🎉 Show this screen at the counter to get your reward.
        </div>
      ) : (
        <div className="mt-3">
          {needForm && (
            <div className="space-y-2">
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Your name" className={inp} />
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} inputMode="tel" placeholder="WhatsApp number (optional, for offers)" className={inp} />
            </div>
          )}
          {checkInputs}
          <button type="button" onClick={onStamp} disabled={busy} className="mt-2 w-full py-3 rounded-xl bg-white text-gray-900 text-sm font-bold flex items-center justify-center gap-2">
            {busy && <Loader2 size={16} className="animate-spin" />} {needForm ? "Collect my stamp" : "Collect today's stamp"}
          </button>
        </div>
      )}
      {msg && <p className="mt-2 text-center text-xs font-semibold bg-black/15 rounded-xl py-2 px-3">{msg}</p>}
    </div>
  );
}

/** The page a customer sees after scanning. `preview` = used inside the builder (no network calls). */
export default function SmartPage({ qr, preview = false }) {
  const theme = PAGE_THEMES[qr.theme?.page] || PAGE_THEMES.clean;
  const color = qr.theme?.color || "#0f5e46";
  const bold = qr.theme?.page === "bold";
  const [customer, setCustomer] = useState(preview ? { name: "", stamps: 1, visits: 1 } : null);
  const [loaded, setLoaded] = useState(preview);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [copied, setCopied] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", code: "" });
  const [hello, setHello] = useState("Welcome to");
  const vid = useRef(null);

  useEffect(() => {
    setHello(`${greeting()}, welcome to`);
    if (preview) return;
    const c = new URLSearchParams(window.location.search).get("c");
    if (c && /^\d{4,8}$/.test(c)) setForm((f) => ({ ...f, code: c }));
    vid.current = visitorId();
    api(qr.slug, "visit", { visitorId: vid.current, event: "scan" })
      .then((r) => r.success && setCustomer(r.customer))
      .finally(() => setLoaded(true));
  }, [preview, qr.slug]);

  const click = (l) => {
    if (preview || !vid.current) return;
    const body = JSON.stringify({ visitorId: vid.current, event: "click", linkId: l.id });
    if (navigator.sendBeacon) navigator.sendBeacon(`/api/smart-qr/${qr.slug}/visit`, new Blob([body], { type: "application/json" }));
    else api(qr.slug, "visit", JSON.parse(body));
  };

  const stamp = async () => {
    if (preview) return setMsg("This is a preview. Customers collect stamps here.");
    setBusy(true);
    setMsg("");
    let location;
    if (qr.stamp.needsLocation) {
      setMsg("Checking you are at the shop…");
      location = await getLocation();
      if (location.error) { setBusy(false); return setMsg(location.error); }
    }
    const r = await api(qr.slug, "stamp", { visitorId: vid.current, ...form, location }).catch(() => ({ error: "Network error" }));
    setBusy(false);
    if (r.success) {
      setCustomer(r.customer);
      setMsg(r.full ? "Card complete! Your reward is ready 🎉" : "Stamp added! See you next time ✨");
    } else setMsg(r.error || "Could not add stamp");
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch {}
  };
  const share = async () => {
    if (preview) return;
    try { if (navigator.share) await navigator.share({ title: qr.name, url: window.location.href }); else await copy(); } catch {}
  };

  if (qr.active === false) {
    return (
      <div className="min-h-full flex items-center justify-center p-8 text-center" style={{ background: theme.bg, color: theme.text }}>
        <div><Store size={36} className="mx-auto mb-3 opacity-50" /><p className="font-bold">{qr.name}</p><p className="text-sm opacity-70">This page is paused right now.</p></div>
      </div>
    );
  }

  const links = qr.links || [];
  const known = customer?.name;
  const soft = bold ? "#ffffffcc" : theme.muted;

  return (
    <div className="min-h-full w-full flex justify-center" style={{ background: bold ? color : theme.bg, color: theme.text }}>
      <div className="w-full max-w-md px-4 pt-8 pb-10">
        <div className="rounded-[28px] px-5 pt-7 pb-6 text-center shadow-sm" style={{ background: theme.card, border: `1px solid ${theme.line}` }}>
          <div className="w-20 h-20 mx-auto rounded-full flex items-center justify-center overflow-hidden mb-3 border-4" style={{ borderColor: theme.card, background: qr.logo ? "#fff" : color, boxShadow: "0 4px 14px rgba(0,0,0,.08)" }}>
            {qr.logo ? <img src={qr.logo} alt={qr.name} className="w-full h-full object-contain" /> : <Store size={34} className="text-white" />}
          </div>
          <p className="text-xs" style={{ color: theme.muted }}>{qr.greeting || hello}</p>
          <h1 className="text-2xl font-extrabold tracking-tight mt-0.5" style={{ color: theme.text }}>{qr.name || "Your brand"}</h1>
          {qr.tagline && <p className="text-sm mt-1" style={{ color: theme.muted }}>{qr.tagline}</p>}
          {loaded && known && (
            <span className="inline-block mt-3 text-xs font-semibold px-3 py-1 rounded-full" style={{ background: color + "1a", color }}>
              Hi {customer.name.split(" ")[0]}, good to see you again 👋
            </span>
          )}
        </div>

        {qr.stamp?.enabled && (
          <div className="mt-4">
            <StampCard qr={qr} customer={customer} color={color} busy={busy} msg={msg} onStamp={stamp} needForm={!known && loaded} form={form} setForm={setForm} />
          </div>
        )}

        <div className="mt-4 space-y-2.5">
          {links.map((l) => (
            <a
              key={l.id}
              href={preview ? undefined : l.url}
              target={/^https?:/.test(l.url || "") ? "_blank" : undefined}
              rel="noopener noreferrer"
              onClick={() => click(l)}
              className="flex items-center gap-3 rounded-2xl px-4 py-3.5 transition hover:-translate-y-0.5 active:scale-[0.99]"
              style={{ background: theme.card, border: `1px solid ${theme.line}` }}
            >
              <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: theme.bg || "#f3f4f6" }}>
                <BrandIcon type={l.type} size={20} color={qr.theme?.page === "dark" && ["x", "threads", "tiktok"].includes(l.type) ? "#fff" : undefined} />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-[15px] font-bold truncate" style={{ color: theme.text }}>{l.label}</span>
                {l.sub && <span className="block text-xs truncate" style={{ color: theme.muted }}>{l.sub}</span>}
              </span>
              <span className="w-8 h-8 rounded-full flex items-center justify-center text-white shrink-0" style={{ background: color }}>
                <ArrowUpRight size={16} />
              </span>
            </a>
          ))}
          {!links.length && <p className="text-center text-sm py-6" style={{ color: soft }}>Links you add will show here.</p>}
        </div>

        <div className="flex justify-center gap-6 mt-6 text-xs font-semibold" style={{ color: soft }}>
          <button type="button" onClick={share} className="flex items-center gap-1.5"><Share2 size={14} /> Share</button>
          <button type="button" onClick={copy} className="flex items-center gap-1.5">{copied ? <Check size={14} /> : <Link2 size={14} />} {copied ? "Copied" : "Copy link"}</button>
        </div>
      </div>
    </div>
  );
}
