/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useEffect, useRef, useState } from "react";
import { Gift, Star, ArrowUpRight, Share2, Link2, Check, Loader2, Store, MapPin, Clock, Sparkles } from "lucide-react";
import { BrandIcon, cx } from "./ui";
import { SpinModal } from "./GiftWheel";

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

/** The details the shop asks for the first time: name, phone and their own questions. */
function DetailsForm({ qr, form, setForm, className, style }) {
  const f = { name: "required", phone: "optional", custom: [], ...(qr.stamp?.form || {}) };
  const extra = form.extra || {};
  const setX = (id, v) => setForm({ ...form, extra: { ...extra, [id]: v } });
  const opt = (req) => (req ? "" : " (optional)");
  return (
    <div className="space-y-2">
      {f.name !== "hidden" && <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={`Your name${opt(f.name === "required")}`} className={className} style={style} />}
      {f.phone !== "hidden" && <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} inputMode="tel" placeholder={`WhatsApp number${f.phone === "required" ? "" : " (optional, for offers)"}`} className={className} style={style} />}
      {(f.custom || []).map((q) => {
        const ph = `${q.label}${opt(q.required)}`;
        if (q.type === "select") {
          return (
            <select key={q.id} value={extra[q.id] || ""} onChange={(e) => setX(q.id, e.target.value)} className={className} style={style}>
              <option value="">{ph}</option>
              {(q.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          );
        }
        if (q.type === "date") {
          return (
            <label key={q.id} className="block">
              <span className="block text-[11px] font-semibold opacity-80 mb-1 text-left">{ph}</span>
              <input type="date" value={extra[q.id] || ""} onChange={(e) => setX(q.id, e.target.value)} className={className} style={style} />
            </label>
          );
        }
        return <input key={q.id} type={q.type === "email" ? "email" : "text"} inputMode={q.type === "number" ? "decimal" : undefined} value={extra[q.id] || ""} onChange={(e) => setX(q.id, e.target.value)} placeholder={ph} className={className} style={style} />;
      })}
    </div>
  );
}

function StampCard({ qr, customer, color, busy, onStamp, msg, needForm, form, setForm, onSpin }) {
  const gifts = qr.stamp.gifts || [];
  const prizeGift = customer?.prize ? gifts.find((g) => g.id === customer.prize.giftId) || { name: customer.prize.name } : null;
  const total = qr.stamp.total;
  const stamps = Math.min(customer?.stamps || 0, total);
  const full = stamps >= total;
  const finished = (qr.stamp.restart === false || customer?.noNewCard) && (customer?.rewardsRedeemed || 0) > 0 && !full;
  const checkInputs = (
    <>
      {qr.stamp.needsCode && (
        <input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.replace(/\D/g, "").slice(0, qr.stamp.codeDigits || 4) })} inputMode="numeric" placeholder={qr.stamp.codeMode === "onetime" ? `${qr.stamp.codeDigits || 4}-digit code from the staff` : `${qr.stamp.codeDigits || 4}-digit code shown at the counter`} className={cx(inp, "mt-2 text-center font-bold tracking-[0.3em] placeholder:tracking-normal placeholder:font-medium")} />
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
          <div className="text-sm font-bold truncate">{gifts.length ? `Spin the wheel: ${gifts.length} gifts to win` : qr.stamp.reward}</div>
        </div>
        <div className="text-sm font-bold" style={{ color }}>{stamps}/{total}</div>
      </div>

      {finished ? (
        <div className="mt-3 text-center text-sm font-semibold bg-white/15 rounded-2xl p-3">
          ✅ Card completed. Thank you for being a regular! 💚
        </div>
      ) : full ? (
        gifts.length ? (
          prizeGift ? (
            <button type="button" onClick={onSpin} className="mt-3 w-full flex items-center gap-3 bg-white text-gray-900 rounded-2xl p-3 text-left">
              <span className="w-14 h-14 rounded-xl overflow-hidden flex items-center justify-center shrink-0" style={{ background: color + "18" }}>
                {prizeGift.image ? <img src={prizeGift.image} alt="" className="w-full h-full object-cover" /> : <Gift size={26} style={{ color }} />}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-[10px] font-bold uppercase tracking-wide text-gray-500">🎉 You won</span>
                <span className="block text-base font-extrabold truncate">{prizeGift.name}</span>
                <span className="block text-[11px] text-gray-500">{qr.stamp.winMessage || "Show this at the counter to collect it"}</span>
              </span>
            </button>
          ) : (
            <button type="button" onClick={onSpin} className="mt-3 w-full py-4 rounded-2xl bg-white text-gray-900 text-lg font-extrabold flex items-center justify-center gap-2 shadow-lg" style={{ animation: "gwPulse 1.6s ease-in-out infinite" }}>
              🎡 Spin the wheel &amp; win a gift!
              <style>{`@keyframes gwPulse { 0%,100% { transform: scale(1) } 50% { transform: scale(1.04) } }`}</style>
            </button>
          )
        ) : (
          <div className="mt-3 text-center text-sm font-semibold bg-white/15 rounded-2xl p-3">
            🎉 {qr.stamp.winMessage || "Show this screen at the counter to get your reward."}
          </div>
        )
      ) : (
        <div className="mt-3">
          {needForm && <DetailsForm qr={qr} form={form} setForm={setForm} className={inp} />}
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

function BonusTasks({ qr, customer, color, theme, form, setForm, known, onOpen, onClaim, busyTask, taskMsg, opened }) {
  const tasks = qr.stamp?.tasks || [];
  if (!tasks.length) return null;
  const status = (id) => (customer?.tasksDone || []).find((t) => t.taskId === id)?.status;
  return (
    <div className="rounded-3xl p-5" style={{ background: theme.card, border: `1px solid ${theme.line}` }}>
      <div className="flex items-center gap-2 font-bold" style={{ color: theme.text }}><Sparkles size={16} style={{ color }} /> Bonus stamps</div>
      <p className="text-xs mt-0.5" style={{ color: theme.muted }}>Get an extra stamp for each one. Tap, do it, then come back here.</p>
      {!known && (
        <div className="mt-3">
          <DetailsForm qr={qr} form={form} setForm={setForm} className="w-full rounded-xl px-3 py-2.5 text-sm outline-none border" style={{ background: theme.bg || "#fff", color: theme.text, borderColor: theme.line }} />
        </div>
      )}
      <div className="mt-3 space-y-2.5">
        {tasks.map((t) => {
          const link = (qr.links || []).find((l) => l.id === t.linkId);
          if (!link) return null;
          const st = status(t.id);
          const wasOpened = !!opened[t.id];
          return (
            <div key={t.id} className="rounded-2xl p-3" style={{ background: theme.bg || "#f6f7f6" }}>
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-xl bg-white flex items-center justify-center shrink-0"><BrandIcon type={link.type} size={18} /></span>
                <span className="flex-1 min-w-0 text-sm font-bold truncate" style={{ color: theme.text }}>{t.label}</span>
                <span className="text-[11px] font-bold px-2 py-1 rounded-full shrink-0" style={{ background: color + "1a", color }}>+1 ⭐</span>
              </div>
              {st === "approved" ? (
                <p className="mt-2 flex items-center gap-1 text-xs font-bold text-emerald-600"><Check size={14} /> Done. Stamp added. Thank you!</p>
              ) : st === "pending" ? (
                <p className="mt-2 flex items-center gap-1 text-xs font-bold text-amber-600"><Clock size={14} /> Waiting for the staff to confirm</p>
              ) : st === "rejected" ? (
                <p className="mt-2 text-xs font-semibold" style={{ color: theme.muted }}>The staff couldn&apos;t confirm this one.</p>
              ) : (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <a href={link.url} target="_blank" rel="noopener noreferrer" onClick={() => onOpen(t, link)} className="text-center py-2 rounded-xl text-xs font-bold text-white" style={{ background: color }}>
                    {wasOpened ? "Open again" : "1. Open"}
                  </a>
                  <button type="button" disabled={!wasOpened || busyTask === t.id} onClick={() => onClaim(t)} className="py-2 rounded-xl text-xs font-bold border disabled:opacity-40 flex items-center justify-center gap-1" style={{ borderColor: color, color }}>
                    {busyTask === t.id && <Loader2 size={12} className="animate-spin" />} 2. I did it, give my stamp
                  </button>
                </div>
              )}
              {taskMsg[t.id] && <p className="mt-2 text-[11px] font-semibold" style={{ color: theme.muted }}>{taskMsg[t.id]}</p>}
            </div>
          );
        })}
      </div>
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
  const [form, setForm] = useState({ name: "", phone: "", code: "", extra: {} });
  const [hello, setHello] = useState("Welcome to");
  const vid = useRef(null);
  const [opened, setOpened] = useState({});
  const [busyTask, setBusyTask] = useState(null);
  const [taskMsg, setTaskMsg] = useState({});
  const [spinOpen, setSpinOpen] = useState(false);

  useEffect(() => {
    setHello(`${greeting()}, welcome to`);
    if (preview) return;
    const c = new URLSearchParams(window.location.search).get("c");
    if (c && /^\d{4,8}$/.test(c)) setForm((f) => ({ ...f, code: c }));
    vid.current = visitorId();
    try { setOpened(JSON.parse(localStorage.getItem(`sqr_open_${qr.slug}`) || "{}")); } catch {}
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

  // The real draw happens on the server. In the builder preview we fake it with the same rules.
  const spin = async () => {
    if (preview) {
      const pool = (qr.stamp.gifts || []).filter((g) => g.canWin !== false);
      if (!pool.length) return { error: "No gift can be won. Turn on “Can be won” for at least one gift." };
      const total = pool.reduce((a, g) => a + (g.weight || 10), 0);
      let r = Math.random() * total;
      return pool.find((g) => (r -= g.weight || 10) < 0) || pool[0];
    }
    const r = await api(qr.slug, "spin", { visitorId: vid.current });
    return r.success ? r.gift : { error: r.error };
  };
  const wonGift = (g) => setCustomer((c) => ({ ...(c || {}), prize: { giftId: g.id, name: g.name } }));

  const openTask = (t, link) => {
    click(link);
    setOpened((o) => {
      const n = { ...o, [t.id]: Date.now() };
      try { localStorage.setItem(`sqr_open_${qr.slug}`, JSON.stringify(n)); } catch {}
      return n;
    });
    setTaskMsg((m) => ({ ...m, [t.id]: "" }));
  };
  const claimTask = async (t) => {
    if (preview) return setTaskMsg((m) => ({ ...m, [t.id]: "This is a preview. Customers get their bonus here." }));
    setBusyTask(t.id);
    const r = await api(qr.slug, "task", { visitorId: vid.current, taskId: t.id, name: form.name, phone: form.phone, extra: form.extra }).catch(() => ({ error: "Network error" }));
    setBusyTask(null);
    if (r.success) {
      setCustomer(r.customer);
      setTaskMsg((m) => ({ ...m, [t.id]: r.pending ? "Sent! The staff will confirm it." : r.full ? "Stamp added. Your card is full, reward ready! 🎉" : "Stamp added! 🎉" }));
    } else setTaskMsg((m) => ({ ...m, [t.id]: r.error || "Could not add the bonus" }));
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
  const show = { header: true, stamp: true, bonus: true, links: true, ...(qr.sections || {}) };
  // "known" = already gave their details; the greeting still needs a name
  const known = !!(customer?.hasDetails || customer?.name);
  const soft = bold ? "#ffffffcc" : theme.muted;

  const giftsAll = qr.stamp?.gifts || [];
  const already = customer?.prize ? giftsAll.find((g) => g.id === customer.prize.giftId) || { id: customer.prize.giftId, name: customer.prize.name } : null;

  return (
    <div className="min-h-full w-full flex justify-center" style={{ background: bold ? color : theme.bg, color: theme.text }}>
      {spinOpen && giftsAll.length > 0 && (
        <SpinModal gifts={giftsAll} color={color} name={qr.name} winMessage={qr.stamp?.winMessage} customerName={customer?.name} already={already} spin={spin} onWon={wonGift} onClose={() => setSpinOpen(false)} />
      )}
      <div className="w-full max-w-md px-4 pt-8 pb-10 space-y-4">
        {show.header && <div className="rounded-[28px] px-5 pt-7 pb-6 text-center shadow-sm" style={{ background: theme.card, border: `1px solid ${theme.line}` }}>
          <div className="w-20 h-20 mx-auto rounded-full flex items-center justify-center overflow-hidden mb-3 border-4" style={{ borderColor: theme.card, background: qr.logo ? "#fff" : color, boxShadow: "0 4px 14px rgba(0,0,0,.08)" }}>
            {qr.logo ? <img src={qr.logo} alt={qr.name} className="w-full h-full object-contain" /> : <Store size={34} className="text-white" />}
          </div>
          <p className="text-xs" style={{ color: theme.muted }}>{qr.greeting || hello}</p>
          <h1 className="text-2xl font-extrabold tracking-tight mt-0.5" style={{ color: theme.text }}>{qr.name || "Your brand"}</h1>
          {qr.tagline && <p className="text-sm mt-1" style={{ color: theme.muted }}>{qr.tagline}</p>}
          {loaded && customer?.name && (
            <span className="inline-block mt-3 text-xs font-semibold px-3 py-1 rounded-full" style={{ background: color + "1a", color }}>
              Hi {customer.name.split(" ")[0]}, good to see you again 👋
            </span>
          )}
        </div>}

        {qr.stamp?.enabled && show.stamp && (
          <StampCard qr={qr} customer={customer} color={color} busy={busy} msg={msg} onStamp={stamp} needForm={!known && loaded} form={form} setForm={setForm} onSpin={() => setSpinOpen(true)} />
        )}
        {qr.stamp?.enabled && show.bonus && (
          <BonusTasks qr={qr} customer={customer} color={color} theme={theme} form={form} setForm={setForm} known={!!known} onOpen={openTask} onClaim={claimTask} busyTask={busyTask} taskMsg={taskMsg} opened={opened} />
        )}

        {show.links && <div className="space-y-2.5">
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
        </div>}
        {!show.header && !show.stamp && !show.bonus && !show.links && (
          <p className="text-center text-sm py-16" style={{ color: soft }}>{qr.name}</p>
        )}

        <div className="flex justify-center gap-6 mt-6 text-xs font-semibold" style={{ color: soft }}>
          <button type="button" onClick={share} className="flex items-center gap-1.5"><Share2 size={14} /> Share</button>
          <button type="button" onClick={copy} className="flex items-center gap-1.5">{copied ? <Check size={14} /> : <Link2 size={14} />} {copied ? "Copied" : "Copy link"}</button>
        </div>
      </div>
    </div>
  );
}
