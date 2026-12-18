/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Store, Link2, Gift, QrCode, Plus, Trash2, ArrowUp, ArrowDown, Upload, Loader2, Check, Copy, ExternalLink, Printer, Download, Eye, EyeOff, BarChart3, MapPin, MonitorSmartphone, ShieldCheck, LocateFixed, Sparkles, Users } from "lucide-react";
import { BRAND_ICONS } from "@/lib/qr/brandIcons";
import { DEFAULT_DESIGN, qrDataURL } from "@/lib/qr/engine";
import { Card, Field, Input, Button, Toggle, Slider, Segmented, BrandIcon, cx, shrinkImage, loadImage, downloadDataURL, downloadText } from "./ui";
import DesignPanel from "./DesignPanel";
import QRPreview from "./QRPreview";
import SmartPage, { PAGE_THEMES } from "./SmartPage";
import { POSTERS, posterPNG, printPoster } from "./posters";
import { SpinModal } from "./GiftWheel";

const LINK_TYPES = {
  instagram: { label: "Follow on Instagram", ph: "@yourhandle or Instagram link", make: (v) => (/^https?:/.test(v) ? v : `https://instagram.com/${v.replace(/^@/, "")}`), sub: (v) => (/^https?:/.test(v) ? "" : "@" + v.replace(/^@/, "")) },
  google: { label: "Leave a Google review", ph: "Your Google review link (g.page/r/...)", sub: () => "It takes 10 seconds" },
  maps: { label: "Directions", ph: "Google Maps link or your address", make: (v) => (/^https?:/.test(v) ? v : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v)}`), sub: () => "Open in Google Maps" },
  whatsapp: { label: "Chat on WhatsApp", ph: "WhatsApp number with country code", make: (v) => (/^https?:/.test(v) ? v : `https://wa.me/${v.replace(/\D/g, "")}`), sub: () => "Order or ask anything" },
  website: { label: "Visit our website", ph: "https://yourwebsite.com" },
  menu: { label: "See our menu", ph: "Link to your menu (PDF, Google Drive...)" },
  facebook: { label: "Like us on Facebook", ph: "Facebook page link" },
  youtube: { label: "Watch on YouTube", ph: "YouTube channel link" },
  zomato: { label: "Order on Zomato", ph: "Zomato restaurant link" },
  swiggy: { label: "Order on Swiggy", ph: "Swiggy restaurant link" },
  phone: { label: "Call us", ph: "Phone number", make: (v) => (/^tel:/.test(v) ? v : `tel:${v.replace(/[^\d+]/g, "")}`) },
  email: { label: "Email us", ph: "you@example.com", make: (v) => (/^mailto:/.test(v) ? v : `mailto:${v.trim()}`) },
  upi: { label: "Pay with UPI", ph: "yourname@okaxis", make: (v, n) => (/^upi:/.test(v) ? v : `upi://pay?pa=${encodeURIComponent(v.trim())}&pn=${encodeURIComponent(n || "")}&cu=INR`), sub: () => "GPay · PhonePe · Paytm" },
  x: { label: "Follow on X", ph: "x.com/yourhandle" },
  linkedin: { label: "Connect on LinkedIn", ph: "LinkedIn link" },
  telegram: { label: "Join on Telegram", ph: "t.me/yourchannel" },
  spotify: { label: "Listen on Spotify", ph: "Spotify link" },
  tripadvisor: { label: "Review on Tripadvisor", ph: "Tripadvisor link" },
  link: { label: "My link", ph: "https://..." },
};

const TASK_LABELS = {
  instagram: "Follow us on Instagram", youtube: "Subscribe on YouTube", google: "Leave a Google review", facebook: "Like our Facebook page",
  x: "Follow us on X", linkedin: "Follow us on LinkedIn", telegram: "Join our Telegram channel", whatsapp: "Join us on WhatsApp",
  spotify: "Follow us on Spotify", tripadvisor: "Review us on Tripadvisor", threads: "Follow us on Threads", zomato: "Rate us on Zomato", swiggy: "Rate us on Swiggy",
};

const COLORS = ["#0f5e46", "#059669", "#1d4ed8", "#7c3aed", "#be185d", "#dc2626", "#ea580c", "#a16207", "#111827", "#14213d"];
const STEPS = [
  { id: "brand", label: "Brand", icon: Store },
  { id: "links", label: "Links", icon: Link2 },
  { id: "stamps", label: "Stamp card", icon: Gift },
  { id: "qr", label: "QR & poster", icon: QrCode },
];

const blank = () => ({
  name: "", tagline: "", greeting: "", logo: "",
  sections: { header: true, stamp: true, bonus: true, links: true },
  theme: { color: "#0f5e46", page: "clean" },
  links: [],
  stamp: { enabled: true, total: 5, reward: "A coffee on us", cooldownHours: 20, geo: { enabled: false, lat: null, lng: null, radius: 150 }, counter: { enabled: false, mode: "onetime", digits: 4 }, tasks: [], taskVerify: "auto", gifts: [], restart: true, winMessage: "Show this screen at the counter to collect your gift.", form: { name: "required", phone: "optional", custom: [] } },
});
const uid = () => Math.random().toString(36).slice(2, 9);
const normUrl = (u) => (!u ? "" : /^[a-z][a-z0-9+.-]*:/i.test(u) ? u : "https://" + u);

export default function SmartQRBuilder({ slug: editSlug, toast }) {
  const [step, setStep] = useState("brand");
  const [form, setForm] = useState(blank);
  const [design, setDesign] = useState({ ...DEFAULT_DESIGN, dotStyle: "rounded", eyeFrame: "cushion", eyeBall: "rounded", fg: "#0b3b2e", eyeColor: "#0f5e46", eyeBallColor: "#0f5e46", frame: "banner-bottom", frameText: "Find us everywhere", frameColor: "#0f5e46", gradient: { ...DEFAULT_DESIGN.gradient }, preset: null });
  const [qrLogoOn, setQrLogoOn] = useState(true);
  const [qrLogo, setQrLogo] = useState(null);
  const [saved, setSaved] = useState(editSlug || null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(!!editSlug);
  const [missing, setMissing] = useState(false);
  const [origin, setOrigin] = useState("");

  useEffect(() => setOrigin(window.location.origin), []);

  useEffect(() => {
    if (!editSlug) return;
    fetch(`/api/smart-qr/${editSlug}`)
      .then((r) => r.json())
      .then((r) => {
        if (!r.owner) { setMissing(true); return; }
        const d = r.data;
        setForm({ name: d.name, tagline: d.tagline, greeting: d.greeting, logo: d.logo, sections: { ...blank().sections, ...(d.sections || {}) }, theme: { color: "#0f5e46", page: "clean", ...d.theme }, links: d.links, stamp: { ...blank().stamp, ...d.stamp, geo: { ...blank().stamp.geo, ...(d.stamp.geo || {}) }, counter: { enabled: !!d.stamp.counter?.enabled, mode: d.stamp.counter?.mode || "rotating", digits: d.stamp.counter?.digits || 4 }, tasks: d.stamp.tasks || [], taskVerify: d.stamp.taskVerify || "auto", gifts: d.stamp.gifts || [], winMessage: d.stamp.winMessage || blank().stamp.winMessage, restart: d.stamp.restart !== false, form: { ...blank().stamp.form, ...(d.stamp.form || {}) } } });
        if (d.design && Object.keys(d.design).length) {
          setDesign((x) => ({ ...x, ...d.design, gradient: { ...DEFAULT_DESIGN.gradient, ...(d.design.gradient || {}) } }));
          if (typeof d.design.useLogo === "boolean") setQrLogoOn(d.design.useLogo);
        }
      })
      .finally(() => setLoading(false));
  }, [editSlug]);

  // The brand logo doubles as the QR centre logo.
  useEffect(() => {
    if (!form.logo || !qrLogoOn) { setQrLogo(null); return; }
    loadImage(form.logo).then((img) => setQrLogo({ src: form.logo, img })).catch(() => setQrLogo(null));
  }, [form.logo, qrLogoOn]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setTheme = (patch) => setForm((f) => ({ ...f, theme: { ...f.theme, ...patch } }));
  const setStamp = (patch) => setForm((f) => ({ ...f, stamp: { ...f.stamp, ...patch } }));
  const setCounter = (patch) => setForm((f) => ({ ...f, stamp: { ...f.stamp, counter: { ...f.stamp.counter, ...patch } } }));
  const toggleTask = (l, on) => setForm((f) => {
    const tasks = f.stamp.tasks || [];
    const has = tasks.find((t) => t.linkId === l.id);
    const next = has
      ? tasks.map((t) => (t.linkId === l.id ? { ...t, enabled: on } : t))
      : [...tasks, { id: uid(), linkId: l.id, label: TASK_LABELS[l.type] || l.label || "Visit our page", enabled: on }];
    return { ...f, stamp: { ...f.stamp, tasks: next } };
  });
  const setTaskLabel = (linkId, label) => setForm((f) => ({ ...f, stamp: { ...f.stamp, tasks: f.stamp.tasks.map((t) => (t.linkId === linkId ? { ...t, label } : t)) } }));
  const setGeo = (patch) => setForm((f) => ({ ...f, stamp: { ...f.stamp, geo: { ...f.stamp.geo, ...patch } } }));
  const [locating, setLocating] = useState(false);
  const useMyLocation = () => {
    if (!navigator.geolocation) return toast("This browser can't share location", "error");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setGeo({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), enabled: true }); setLocating(false); toast(`Shop location saved (accurate to about ${Math.round(p.coords.accuracy)} m)`); },
      () => { setLocating(false); toast("Location blocked. Allow location for this site, or type the numbers.", "error"); },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };
  const setLink = (id, patch) => setForm((f) => ({ ...f, links: f.links.map((l) => (l.id === id ? { ...l, ...patch } : l)) }));
  const addLink = (type) => setForm((f) => ({ ...f, links: [...f.links, { id: uid(), type, label: LINK_TYPES[type].label, sub: "", url: "", raw: "", enabled: true }] }));
  const moveLink = (i, d) => setForm((f) => {
    const l = [...f.links];
    const j = i + d;
    if (j < 0 || j >= l.length) return f;
    [l[i], l[j]] = [l[j], l[i]];
    return { ...f, links: l };
  });
  const buildUrl = (l) => {
    const t = LINK_TYPES[l.type] || LINK_TYPES.link;
    const v = (l.raw ?? "").trim();
    if (!v) return l.url || "";
    return t.make ? t.make(v, form.name) : normUrl(v);
  };
  const finishLink = (l) => {
    const t = LINK_TYPES[l.type] || LINK_TYPES.link;
    const v = (l.raw ?? "").trim();
    if (!v) return;
    const patch = { url: buildUrl(l) };
    if (!l.sub && t.sub) patch.sub = t.sub(v);
    setLink(l.id, patch);
  };

  const onLogo = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try { set({ logo: await shrinkImage(f, 256) }); } catch { toast("Could not read that image", "error"); }
    e.target.value = "";
  };

  const pageUrl = saved && origin ? `${origin}/s/${saved}` : null;
  const isLocal = /^https?:\/\/(localhost|127\.|\[::1\])/.test(origin);

  const save = async () => {
    if (!form.name.trim()) { setStep("brand"); return toast("Please enter your brand or shop name", "error"); }
    const stamp = form.stamp;
    if (stamp.enabled && stamp.geo?.enabled && !(Number.isFinite(Number(stamp.geo.lat)) && Number.isFinite(Number(stamp.geo.lng)) && stamp.geo.lat !== null)) { setStep("stamps"); return toast("Set your shop location, or turn off the location check", "error"); }
    const links = form.links.map((l) => ({ id: l.id, type: l.type, label: l.label, sub: l.sub, enabled: l.enabled, url: buildUrl(l) })).filter((l) => l.url);
    const body = { ...form, links, stamp, design: { ...design, useLogo: qrLogoOn } };
    setBusy(true);
    try {
      const r = await fetch(saved ? `/api/smart-qr/${saved}` : "/api/smart-qr", {
        method: saved ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }).then((x) => x.json());
      if (!r.success) throw new Error(r.error || "Save failed");
      const s = saved || r.slug;
      if (!saved) window.history.replaceState(null, "", `/smart-qr/${s}/edit`);
      setSaved(s);
      setForm((f) => ({ ...f, links: r.data.links.map((l) => ({ ...l, raw: undefined })), stamp: { ...f.stamp } }));
      toast(saved ? "Changes saved. Your printed QR stays the same." : "Smart QR created! 🎉");
      if (!saved) setStep("qr");
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const previewQR = { ...form, slug: saved || "preview", links: form.links.filter((l) => l.enabled && (l.url || l.raw)), stamp: { ...form.stamp, needsLocation: form.stamp.geo.enabled, needsCode: form.stamp.counter.enabled, tasks: (form.stamp.tasks || []).filter((t) => t.enabled && form.links.some((l) => l.id === t.linkId && l.enabled)) }, active: true };

  if (loading) return <div className="flex items-center justify-center py-32 text-slate-500"><Loader2 className="animate-spin mr-2" /> Loading your Smart QR…</div>;
  if (missing) return <Card><p className="font-semibold text-slate-700">This Smart QR was not found, or it belongs to another account.</p><Link href="/smart-qr" className="text-emerald-700 font-bold text-sm">Back to Smart QR List</Link></Card>;

  return (
    <div className="grid xl:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
      <div className="space-y-5 min-w-0">
        <div className="bg-white rounded-2xl border border-slate-200 p-1.5 grid grid-cols-4 gap-1">
          {STEPS.map((s, i) => (
            <button key={s.id} type="button" onClick={() => setStep(s.id)} className={cx("flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition", step === s.id ? "bg-emerald-600 text-white shadow-sm" : "text-slate-500 hover:bg-slate-50")}>
              <span className={cx("w-5 h-5 rounded-full text-[10px] flex items-center justify-center", step === s.id ? "bg-white/20" : "bg-slate-100")}>{i + 1}</span>
              {s.label}
            </button>
          ))}
        </div>

        {step === "brand" && (
          <Card title="Your brand" icon={Store}>
            <div className="grid sm:grid-cols-[auto_1fr] gap-5 items-start">
              <label className="w-28 h-28 rounded-2xl border-2 border-dashed border-slate-300 flex flex-col items-center justify-center cursor-pointer hover:bg-slate-50 overflow-hidden">
                {form.logo ? <img src={form.logo} alt="Logo" className="w-full h-full object-contain p-2" /> : <><Upload size={20} className="text-slate-400 mb-1" /><span className="text-[11px] font-semibold text-slate-500">Upload logo</span></>}
                <input type="file" accept="image/*" onChange={onLogo} className="hidden" />
              </label>
              <div className="space-y-3">
                <Field label="Brand / shop name *"><Input value={form.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} placeholder="Brew & Bite" /></Field>
                <Field label="Short line about you"><Input value={form.tagline} maxLength={160} onChange={(e) => set({ tagline: e.target.value })} placeholder="Coffee, brunch and slow mornings" /></Field>
              </div>
            </div>
            {form.logo && <button type="button" onClick={() => set({ logo: "" })} className="text-xs font-semibold text-red-600 mt-2">Remove logo</button>}
            <div className="grid sm:grid-cols-2 gap-5 mt-5">
              <div>
                <span className="block text-xs font-semibold text-slate-600 mb-2">Brand colour</span>
                <div className="flex flex-wrap gap-2 items-center">
                  {COLORS.map((c) => (
                    <button key={c} type="button" onClick={() => setTheme({ color: c })} className={cx("w-8 h-8 rounded-full border-2 transition", form.theme.color === c ? "border-slate-900 scale-110" : "border-white shadow")} style={{ background: c }} />
                  ))}
                  <label className="w-8 h-8 rounded-full border-2 border-dashed border-slate-300 flex items-center justify-center cursor-pointer relative overflow-hidden" title="Custom colour">
                    <Plus size={14} className="text-slate-500" />
                    <input type="color" value={form.theme.color} onChange={(e) => setTheme({ color: e.target.value })} className="absolute inset-0 opacity-0 cursor-pointer" />
                  </label>
                </div>
              </div>
              <div>
                <span className="block text-xs font-semibold text-slate-600 mb-2">Page style</span>
                <Segmented size="sm" value={form.theme.page} onChange={(v) => setTheme({ page: v })} options={Object.entries(PAGE_THEMES).map(([k, v]) => ({ value: k, label: v.label }))} />
              </div>
            </div>
            <Field label="Welcome line (optional)" hint="Leave empty for an automatic “Good morning, welcome to”" className="mt-5">
              <Input value={form.greeting} maxLength={80} onChange={(e) => set({ greeting: e.target.value })} placeholder="Good to see you at" />
            </Field>
            <SectionSwitches sections={form.sections} setSections={(p) => set({ sections: { ...form.sections, ...p } })} />
            <div className="flex justify-end mt-5"><Button onClick={() => setStep("links")}>Next: add links →</Button></div>
          </Card>
        )}

        {step === "links" && (
          <Card title="Links customers see" icon={Link2} right={<span className="text-xs text-slate-400">{form.links.length}/20</span>}>
            <p className="text-sm text-slate-500 -mt-1 mb-4">Tap to add. Each one becomes a button on your page.</p>
            <div className="flex flex-wrap gap-2 mb-5">
              {Object.keys(LINK_TYPES).map((t) => (
                <button key={t} type="button" onClick={() => addLink(t)} disabled={form.links.length >= 20} className="flex items-center gap-1.5 pl-2 pr-3 py-1.5 rounded-full border border-slate-200 bg-white hover:border-emerald-500 hover:bg-emerald-50 text-xs font-semibold text-slate-700 transition disabled:opacity-40">
                  <BrandIcon type={t} size={14} /> {BRAND_ICONS[t]?.label || "Link"}
                </button>
              ))}
            </div>
            <div className="space-y-3">
              {form.links.map((l, i) => {
                const t = LINK_TYPES[l.type] || LINK_TYPES.link;
                return (
                  <div key={l.id} className={cx("rounded-2xl border p-3.5", l.enabled ? "border-slate-200 bg-slate-50/50" : "border-slate-200 bg-slate-100 opacity-60")}>
                    <div className="flex items-center gap-3">
                      <span className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0"><BrandIcon type={l.type} size={20} /></span>
                      <div className="flex-1 grid sm:grid-cols-2 gap-2 min-w-0">
                        <Input value={l.label} maxLength={60} onChange={(e) => setLink(l.id, { label: e.target.value })} placeholder="Button text" className="py-2" />
                        <Input value={l.sub} maxLength={80} onChange={(e) => setLink(l.id, { sub: e.target.value })} placeholder="Small text (optional)" className="py-2" />
                      </div>
                      <div className="flex flex-col sm:flex-row gap-1 shrink-0">
                        <button type="button" title="Move up" onClick={() => moveLink(i, -1)} className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500"><ArrowUp size={14} /></button>
                        <button type="button" title="Move down" onClick={() => moveLink(i, 1)} className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500"><ArrowDown size={14} /></button>
                        <button type="button" title={l.enabled ? "Hide" : "Show"} onClick={() => setLink(l.id, { enabled: !l.enabled })} className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500">{l.enabled ? <Eye size={14} /> : <EyeOff size={14} />}</button>
                        <button type="button" title="Delete" onClick={() => setForm((f) => ({ ...f, links: f.links.filter((x) => x.id !== l.id) }))} className="p-1.5 rounded-lg hover:bg-red-100 text-red-500"><Trash2 size={14} /></button>
                      </div>
                    </div>
                    <Input value={l.raw ?? l.url} onChange={(e) => setLink(l.id, { raw: e.target.value, url: "" })} onBlur={() => finishLink(l)} placeholder={t.ph} className="mt-2 py-2" />
                    {l.url && <p className="text-[11px] text-slate-400 mt-1 truncate">Opens: {l.url}</p>}
                  </div>
                );
              })}
              {!form.links.length && <div className="text-center text-sm text-slate-400 py-8 border-2 border-dashed border-slate-200 rounded-2xl">No links yet. Start with Instagram, Google review and Directions.</div>}
            </div>
            <div className="flex justify-between mt-5"><Button variant="ghost" onClick={() => setStep("brand")}>← Back</Button><Button onClick={() => setStep("stamps")}>Next: stamp card →</Button></div>
          </Card>
        )}

        {step === "stamps" && (
          <Card title="Stamp card: bring customers back" icon={Gift}>
            <Toggle checked={form.stamp.enabled} onChange={(v) => setStamp({ enabled: v })} label="Turn on the stamp card" />
            {form.stamp.enabled && (
              <div className="space-y-5 mt-5">
                <div className="grid sm:grid-cols-2 gap-5">
                  <Slider label="Stamps needed for a reward" value={form.stamp.total} min={3} max={12} onChange={(v) => setStamp({ total: v })} />
                  <Slider label="Wait between stamps" value={form.stamp.cooldownHours} min={0} max={72} onChange={(v) => setStamp({ cooldownHours: v })} suffix=" hrs" />
                </div>
                <Field label="Reward"><Input value={form.stamp.reward} maxLength={80} onChange={(e) => setStamp({ reward: e.target.value })} placeholder="A coffee on us" /></Field>
                <div className="flex flex-wrap gap-1.5 -mt-3">
                  {["A coffee on us", "Free dessert", "10% off your bill", "Free haircut", "₹100 off"].map((r) => (
                    <button key={r} type="button" onClick={() => setStamp({ reward: r })} className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600">{r}</button>
                  ))}
                </div>
                <div>
                  <span className="block text-xs font-semibold text-slate-600 mb-2">After the reward is given</span>
                  <div className="grid sm:grid-cols-2 gap-2">
                    {[
                      [true, "Start a new stamp card", "The customer can collect stamps again and win again. Best for regulars."],
                      [false, "Finish: one card per customer", "After the reward, the card is complete. No more stamps or bonuses for that person."],
                    ].map(([v, t, d]) => (
                      <button key={String(v)} type="button" onClick={() => setStamp({ restart: v })} className={cx("text-left rounded-xl border-2 p-3 transition", form.stamp.restart === v ? "border-emerald-600 bg-emerald-50/60" : "border-slate-200 hover:border-slate-300")}>
                        <div className="text-sm font-bold text-slate-900">{t}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{d}</div>
                      </button>
                    ))}
                  </div>
                </div>
                <Field label="Message when the card is full / a gift is won" hint="Customers see this on their phone. Tell them what to do next.">
                  <Input value={form.stamp.winMessage} maxLength={160} onChange={(e) => setStamp({ winMessage: e.target.value })} placeholder="Show this screen at the counter to collect your gift." />
                </Field>
                <div className="flex flex-wrap gap-1.5 -mt-3">
                  {["Show this screen at the counter to collect your gift.", "Show this to our staff on your next visit 🎁", "Valid for 30 days. Show this screen at the counter."].map((m) => (
                    <button key={m} type="button" onClick={() => setStamp({ winMessage: m })} className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 text-left">{m}</button>
                  ))}
                </div>
                <DetailsEditor form={form.stamp.form} setForm={(f) => setStamp({ form: { ...form.stamp.form, ...f } })} />
                <GiftEditor winMessage={form.stamp.winMessage} gifts={form.stamp.gifts || []} setGifts={(gifts) => setStamp({ gifts })} color={form.theme.color} name={form.name} toast={toast} />
                <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
                  <div>
                    <h4 className="flex items-center gap-2 font-bold text-slate-900"><ShieldCheck size={16} className="text-emerald-600" /> Make sure they are really at your shop</h4>
                    <p className="text-xs text-slate-500 mt-1">Without a check, someone could open the page again at home and press the stamp button. Turn on one or both checks. <b>Location + one-time code</b> is the strongest.</p>
                  </div>

                  <div className="bg-white rounded-xl border border-slate-200 p-4">
                    <Toggle checked={form.stamp.geo.enabled} onChange={(v) => setGeo({ enabled: v })} label={<span className="flex items-center gap-1.5"><MapPin size={15} /> Location check</span>} />
                    <p className="text-xs text-slate-500 mt-1.5">The customer&apos;s phone shares its location when they press the stamp button. Stamps only work near your shop. They need to allow location once.</p>
                    {form.stamp.geo.enabled && (
                      <div className="mt-3 space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <Button variant="soft" onClick={useMyLocation} disabled={locating} className="py-2">{locating ? <Loader2 size={15} className="animate-spin" /> : <LocateFixed size={15} />} Use my current location</Button>
                          <span className="text-[11px] text-slate-500">Do this while standing in your shop.</span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <Input value={form.stamp.geo.lat ?? ""} onChange={(e) => setGeo({ lat: e.target.value === "" ? null : Number(e.target.value) })} placeholder="Latitude e.g. 28.6315" inputMode="decimal" className="py-2" />
                          <Input value={form.stamp.geo.lng ?? ""} onChange={(e) => setGeo({ lng: e.target.value === "" ? null : Number(e.target.value) })} placeholder="Longitude e.g. 77.2167" inputMode="decimal" className="py-2" />
                        </div>
                        {form.stamp.geo.lat !== null && form.stamp.geo.lng !== null && (
                          <a href={`https://www.google.com/maps/search/?api=1&query=${form.stamp.geo.lat},${form.stamp.geo.lng}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700"><ExternalLink size={12} /> Check this spot on Google Maps</a>
                        )}
                        <Slider label="Allowed distance from the shop" value={form.stamp.geo.radius} min={50} max={1000} step={25} onChange={(v) => setGeo({ radius: v })} suffix=" m" />
                        <p className="text-[11px] text-slate-400">Phone GPS can be off by 20–100 m indoors. 150 m works well for most shops; use more for malls or big buildings.</p>
                      </div>
                    )}
                  </div>

                  <div className="bg-white rounded-xl border border-slate-200 p-4">
                    <Toggle checked={form.stamp.counter.enabled} onChange={(v) => setCounter({ enabled: v })} label={<span className="flex items-center gap-1.5"><MonitorSmartphone size={15} /> Staff code</span>} />
                    <p className="text-xs text-slate-500 mt-1.5">The customer types a code from your staff to get the stamp. Someone at home won&apos;t have a fresh code.</p>
                    {form.stamp.counter.enabled && (
                      <div className="mt-3 space-y-3">
                        <div className="grid sm:grid-cols-2 gap-2">
                          {[
                            ["onetime", "New code each time", "Staff press “Get code” for every customer. Each code works once, then it's gone. Strongest."],
                            ["rotating", "Changes every 2 minutes", "A phone or tablet at the counter shows the code. No buttons to press."],
                          ].map(([m, t, d]) => (
                            <button key={m} type="button" onClick={() => setCounter({ mode: m })} className={cx("text-left rounded-xl border-2 p-3 transition", form.stamp.counter.mode === m ? "border-emerald-600 bg-emerald-50/60" : "border-slate-200 hover:border-slate-300")}>
                              <div className="text-sm font-bold text-slate-900">{t}</div>
                              <div className="text-[11px] text-slate-500 mt-0.5">{d}</div>
                            </button>
                          ))}
                        </div>
                        <Slider label="Number of digits in the code" value={form.stamp.counter.digits} min={4} max={8} onChange={(v) => setCounter({ digits: v })} />
                        <p className="text-[11px] text-slate-400">Example: <b className="font-mono">{"48219375".slice(0, form.stamp.counter.digits)}</b>. More digits = harder to guess, a bit more typing.</p>
                        {saved
                          ? <Link href={`/smart-qr/${saved}/counter`} target="_blank" className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-700"><MonitorSmartphone size={15} /> Open the {form.stamp.counter.mode === "onetime" ? "Get code" : "counter"} screen</Link>
                          : <p className="text-[11px] text-amber-700">After you save, open “Counter screen” from the reports page, on any phone or tablet logged in to this dashboard.</p>}
                      </div>
                    )}
                  </div>

                </div>

                <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
                  <div>
                    <h4 className="flex items-center gap-2 font-bold text-slate-900"><Gift size={16} className="text-emerald-600" /> Bonus stamps for following you</h4>
                    <p className="text-xs text-slate-500 mt-1">Give one extra stamp when a customer follows you on Instagram, subscribes on YouTube, leaves a review and so on. Each bonus works <b>once per customer</b>. Tick the buttons that should give a bonus.</p>
                  </div>
                  {form.links.filter((l) => l.enabled && (l.url || l.raw)).length === 0 ? (
                    <p className="text-sm text-slate-400">Add links in step 2 first (for example Instagram or YouTube).</p>
                  ) : (
                    <div className="space-y-2">
                      {form.links.filter((l) => l.enabled && (l.url || l.raw)).map((l) => {
                        const t = (form.stamp.tasks || []).find((x) => x.linkId === l.id);
                        const on = !!t?.enabled;
                        return (
                          <div key={l.id} className={cx("flex flex-col sm:flex-row sm:items-center gap-2 rounded-xl border bg-white p-3", on ? "border-emerald-300" : "border-slate-200")}>
                            <label className="flex items-center gap-2.5 sm:w-56 shrink-0 cursor-pointer">
                              <input type="checkbox" checked={on} onChange={(e) => toggleTask(l, e.target.checked)} className="w-4 h-4 accent-emerald-600" />
                              <BrandIcon type={l.type} size={18} />
                              <span className="text-sm font-semibold text-slate-700 truncate">{l.label}</span>
                            </label>
                            {on && <Input value={t.label} maxLength={60} onChange={(e) => setTaskLabel(l.id, e.target.value)} placeholder="What should they do?" className="py-2" />}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <div>
                    <span className="block text-xs font-semibold text-slate-600 mb-2">When do they get the bonus stamp?</span>
                    <div className="grid sm:grid-cols-2 gap-2">
                      {[
                        ["auto", "Straight away", "After they open your page and come back. Easy, but we trust them."],
                        ["staff", "After staff approve", "It shows as “waiting” in your dashboard. Check they really followed, then press Approve."],
                      ].map(([m, t, d]) => (
                        <button key={m} type="button" onClick={() => setStamp({ taskVerify: m })} className={cx("text-left rounded-xl border-2 p-3 transition bg-white", form.stamp.taskVerify === m ? "border-emerald-600 bg-emerald-50/60" : "border-slate-200 hover:border-slate-300")}>
                          <div className="text-sm font-bold text-slate-900">{t}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">{d}</div>
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-2">Instagram, YouTube and Google don&apos;t tell any website who followed. So we check the customer opened your page first, and allow each bonus only once.</p>
                  </div>
                </div>
              </div>
            )}
            <div className="flex justify-between mt-6"><Button variant="ghost" onClick={() => setStep("links")}>← Back</Button><Button onClick={() => setStep("qr")}>Next: QR design →</Button></div>
          </Card>
        )}

        {step === "qr" && (
          <>
            {saved && pageUrl && <SavedBox url={pageUrl} slug={saved} name={form.name} toast={toast} />}
            {isLocal && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <b>Testing on localhost:</b> phones can&apos;t open “localhost” links. On the live dashboard the QR uses your real web address automatically.
              </div>
            )}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between">
              <Toggle checked={qrLogoOn} onChange={setQrLogoOn} label="Put my logo in the middle of the QR" />
              {!form.logo && <span className="text-xs text-slate-400">Upload a logo in step 1</span>}
            </div>
            <DesignPanel design={design} setDesign={setDesign} hideLogo compact />
            {saved && pageUrl && <PosterGallery form={form} url={pageUrl} design={design} logo={qrLogo} toast={toast} />}
          </>
        )}

        {/* Always-visible save bar */}
        <div className="sticky bottom-4 z-20">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between bg-slate-900 text-white rounded-2xl px-5 py-3.5 shadow-xl">
            <p className="text-sm">{saved ? <>Saved. Save again after changes. The printed QR stays the same.</> : <>Not saved yet. Save to get your QR code.</>}</p>
            <div className="flex gap-2 shrink-0">
              {saved && <Link href={`/smart-qr/${saved}`}><Button variant="ghost" className="py-2 bg-white/10 text-white border-white/20 hover:bg-white/20"><BarChart3 size={15} /> Reports</Button></Link>}
              <Button onClick={save} disabled={busy} className="py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-900">{busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} {saved ? "Save changes" : "Create Smart QR"}</Button>
            </div>
          </div>
        </div>
      </div>

      <div className="xl:sticky xl:top-24 space-y-5">
        {step === "qr" && (
          <QRPreview data={pageUrl || (origin ? `${origin}/s/preview` : null)} design={design} logo={qrLogo} toast={toast} name={`smart-qr-${saved || "preview"}`}>
            {!saved && <p className="text-[11px] text-amber-700 bg-amber-50 rounded-lg p-2 text-center">Preview only. Create the Smart QR to get your real code.</p>}
          </QRPreview>
        )}
        <div>
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 text-center">What customers see</p>
          <div className="mx-auto w-[300px] rounded-[44px] bg-slate-900 p-3 shadow-xl">
            <div className="rounded-[34px] overflow-hidden h-[560px] overflow-y-auto qr-scroll bg-white relative">
              <div className="absolute top-2 left-1/2 -translate-x-1/2 w-20 h-5 bg-slate-900 rounded-full z-10" />
              <div className="origin-top-left scale-[0.8] w-[125%]"><SmartPage qr={previewQR} preview /></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const FIELD_TYPE_LABELS = { text: "Text", number: "Number", email: "Email", date: "Date", select: "Choose from list" };
const MODE_OPTS = [{ value: "required", label: "Must fill" }, { value: "optional", label: "Optional" }, { value: "hidden", label: "Don't ask" }];

/** Which details customers fill in the first time: name, phone and your own questions. */
function DetailsEditor({ form, setForm }) {
  const custom = form.custom || [];
  const setQ = (id, patch) => setForm({ custom: custom.map((q) => (q.id === id ? { ...q, ...patch } : q)) });
  const add = (label = "", type = "text", options = []) => custom.length < 8 && setForm({ custom: [...custom, { id: uid(), label, type, options, required: false }] });
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
      <div>
        <h4 className="flex items-center gap-2 font-bold text-slate-900"><Users size={16} className="text-emerald-600" /> Customer details to ask</h4>
        <p className="text-xs text-slate-500 mt-1">Asked once, the first time a customer collects a stamp. Answers show in the customer&apos;s details and in the Excel (CSV) download.</p>
      </div>
      {[["name", "Name"], ["phone", "Phone / WhatsApp number"]].map(([k, l]) => (
        <div key={k} className="flex flex-col sm:flex-row sm:items-center gap-2 bg-white rounded-xl border border-slate-200 p-3">
          <span className="text-sm font-semibold text-slate-700 sm:w-56">{l}</span>
          <div className="flex-1"><Segmented size="sm" value={form[k]} onChange={(v) => setForm({ [k]: v })} options={MODE_OPTS} /></div>
        </div>
      ))}
      {form.name === "hidden" && <p className="text-[11px] text-amber-700 -mt-2">Without names, customers show as “Guest #1234” in your dashboard.</p>}

      {custom.map((q) => (
        <div key={q.id} className="bg-white rounded-xl border border-slate-200 p-3 space-y-2">
          <div className="flex flex-col sm:flex-row gap-2">
            <Input value={q.label} maxLength={60} onChange={(e) => setQ(q.id, { label: e.target.value })} placeholder="Question e.g. Date of birth" className="py-2 flex-1" />
            <select value={q.type} onChange={(e) => setQ(q.id, { type: e.target.value })} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm sm:w-44">
              {Object.entries(FIELD_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <button type="button" onClick={() => setForm({ custom: custom.filter((x) => x.id !== q.id) })} className="p-2 rounded-lg hover:bg-red-50 text-red-500 self-start" title="Delete question"><Trash2 size={15} /></button>
          </div>
          {q.type === "select" && (
            <Input value={(q.options || []).join(", ")} onChange={(e) => setQ(q.id, { options: e.target.value.split(",").map((x) => x.trimStart()) })} onBlur={(e) => setQ(q.id, { options: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} placeholder="Choices, separated by commas: Male, Female, Other" className="py-2" />
          )}
          <Segmented size="sm" value={q.required ? "required" : "optional"} onChange={(v) => setQ(q.id, { required: v === "required" })} options={MODE_OPTS.slice(0, 2)} />
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="soft" onClick={() => add()} disabled={custom.length >= 8} className="py-2"><Plus size={15} /> Add a question</Button>
        {[["Email", "email"], ["Date of birth", "date"], ["Area / city", "text"], ["How did you hear about us?", "select", ["Instagram", "Google", "A friend", "Walking by", "Other"]]]
          .filter(([l]) => !custom.some((q) => q.label === l))
          .map(([l, t, o]) => (
            <button key={l} type="button" onClick={() => add(l, t, o || [])} disabled={custom.length >= 8} className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-white border border-slate-200 hover:border-emerald-400 text-slate-600 disabled:opacity-40">+ {l}</button>
          ))}
      </div>
    </div>
  );
}

const GIFT_IDEAS = ["Free coffee", "Free dessert", "10% off", "₹50 off", "Free drink", "Mystery gift", "Free cookie", "Try again 😅"];

/** Gift wheel editor: name, picture, can-be-won switch and chance for each gift. */
function GiftEditor({ gifts, setGifts, color, name, toast, winMessage }) {
  const [tryOpen, setTryOpen] = useState(false);
  const update = (id, patch) => setGifts(gifts.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  const add = (label) => {
    if (gifts.length >= 8) return toast("Up to 8 gifts", "error");
    setGifts([...gifts, { id: uid(), name: label || `Gift ${gifts.length + 1}`, image: "", canWin: true, weight: 10 }]);
  };
  const onImage = async (id, e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try { update(id, { image: await shrinkImage(f, 220) }); } catch { toast("Could not read that image", "error"); }
    e.target.value = "";
  };
  const pool = gifts.filter((g) => g.canWin !== false);
  const total = pool.reduce((a, g) => a + (g.weight || 10), 0);
  const pct = (g) => (g.canWin === false || !total ? 0 : Math.round(((g.weight || 10) / total) * 100));

  return (
    <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-amber-50/60 to-white p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="flex items-center gap-2 font-bold text-slate-900"><Gift size={16} className="text-amber-600" /> Gift wheel (optional)</h4>
          <p className="text-xs text-slate-500 mt-1 max-w-xl">Add gifts with a picture. When a customer fills the card they spin a wheel and win one, with confetti 🎉. <b>Customers only see the names and pictures.</b> Whether a gift can really be won, and its chance, stay secret.</p>
        </div>
        {gifts.length > 0 && <Button variant="dark" onClick={() => setTryOpen(true)} className="py-2">🎡 Try the wheel</Button>}
      </div>

      <div className="space-y-2.5">
        {gifts.map((g) => (
          <div key={g.id} className={cx("rounded-xl border bg-white p-3", g.canWin === false ? "border-slate-200" : "border-amber-300")}>
            <div className="flex items-center gap-3">
              <label className="w-16 h-16 rounded-xl border-2 border-dashed border-slate-300 flex items-center justify-center cursor-pointer overflow-hidden shrink-0 hover:bg-slate-50" title="Upload picture">
                {g.image ? <img src={g.image} alt="" className="w-full h-full object-cover" /> : <span className="text-center text-[10px] font-semibold text-slate-400 leading-tight"><Upload size={14} className="mx-auto mb-0.5" />Picture</span>}
                <input type="file" accept="image/*" onChange={(e) => onImage(g.id, e)} className="hidden" />
              </label>
              <div className="flex-1 min-w-0 space-y-2">
                <Input value={g.name} maxLength={40} onChange={(e) => update(g.id, { name: e.target.value })} placeholder="Gift name e.g. Free coffee" className="py-2" />
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <Toggle checked={g.canWin !== false} onChange={(v) => update(g.id, { canWin: v })} label={<span className="text-xs">{g.canWin !== false ? "Can be won" : "Only for show (never won)"}</span>} />
                  {g.image && <button type="button" onClick={() => update(g.id, { image: "" })} className="text-[11px] font-semibold text-slate-500 hover:text-red-600">Remove picture</button>}
                </div>
              </div>
              <button type="button" onClick={() => setGifts(gifts.filter((x) => x.id !== g.id))} className="p-2 rounded-lg hover:bg-red-50 text-red-500 shrink-0" title="Delete gift"><Trash2 size={15} /></button>
            </div>
            {g.canWin !== false && (
              <div className="mt-3 flex items-center gap-3">
                <span className="text-[11px] font-semibold text-slate-500 w-12">Chance</span>
                <input type="range" min={1} max={100} value={g.weight || 10} onChange={(e) => update(g.id, { weight: Number(e.target.value) })} className="qr-range flex-1" />
                <span className="text-xs font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md w-14 text-center tabular-nums">{pct(g)}%</span>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="soft" onClick={() => add()} disabled={gifts.length >= 8} className="py-2"><Plus size={15} /> Add gift</Button>
        {GIFT_IDEAS.filter((x) => !gifts.some((g) => g.name === x)).slice(0, 5).map((x) => (
          <button key={x} type="button" onClick={() => add(x)} disabled={gifts.length >= 8} className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-white border border-slate-200 hover:border-amber-400 text-slate-600 disabled:opacity-40">+ {x}</button>
        ))}
      </div>
      {gifts.length > 0 && pool.length === 0 && <p className="text-[11px] font-semibold text-red-600">No gift can be won right now. Turn on “Can be won” for at least one, or customers will be asked to show the card at the counter.</p>}
      {gifts.length === 1 && <p className="text-[11px] text-slate-400">Tip: add 3–6 gifts. The wheel looks more exciting with more choices.</p>}
      {gifts.length === 0 && <p className="text-[11px] text-slate-400">No gifts: customers get the reward above when the card is full.</p>}

      {tryOpen && (
        <SpinModal
          gifts={gifts.map((g) => ({ id: g.id, name: g.name, image: g.image }))}
          color={color}
          name={name || "Your shop"}
          customerName="Preview"
          winMessage={winMessage}
          spin={async () => {
            if (!pool.length) return { error: "No gift can be won. Turn on “Can be won” for at least one gift." };
            let r = Math.random() * total;
            return pool.find((g) => (r -= g.weight || 10) < 0) || pool[0];
          }}
          onClose={() => setTryOpen(false)}
        />
      )}
    </div>
  );
}

const SECTION_LIST = [
  { id: "header", label: "Brand box", hint: "Logo, name and welcome", icon: Store },
  { id: "stamp", label: "Stamp card", hint: "The coloured card with stamps", icon: Gift },
  { id: "bonus", label: "Bonus stamps", hint: "Follow / subscribe for a stamp", icon: Sparkles },
  { id: "links", label: "Link buttons", hint: "Instagram, reviews, directions…", icon: Link2 },
];

/** Show/hide each part of the customer page. */
function SectionSwitches({ sections, setSections }) {
  const shown = SECTION_LIST.filter((x) => sections[x.id] !== false).length;
  return (
    <div className="mt-5">
      <span className="block text-xs font-semibold text-slate-600 mb-1">Show on the customer page</span>
      <p className="text-[11px] text-slate-400 mb-2">Turn off any part you don&apos;t want customers to see. You can change this any time.</p>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {SECTION_LIST.map((x) => {
          const on = sections[x.id] !== false;
          return (
            <button key={x.id} type="button" onClick={() => setSections({ [x.id]: !on })} className={cx("text-left rounded-xl border-2 p-3 transition", on ? "border-emerald-600 bg-emerald-50/60" : "border-slate-200 bg-slate-50 opacity-70 hover:opacity-100")}>
              <div className="flex items-center justify-between">
                <x.icon size={16} className={on ? "text-emerald-700" : "text-slate-400"} />
                {on ? <Eye size={14} className="text-emerald-700" /> : <EyeOff size={14} className="text-slate-400" />}
              </div>
              <div className={cx("text-sm font-bold mt-1.5", on ? "text-slate-900" : "text-slate-500 line-through")}>{x.label}</div>
              <div className="text-[11px] text-slate-500">{on ? x.hint : "Hidden"}</div>
            </button>
          );
        })}
      </div>
      {shown === 0 && <p className="text-[11px] text-amber-700 mt-2">Everything is hidden, so the page will look empty. Turn on at least one part.</p>}
    </div>
  );
}

function SavedBox({ url, slug, name, toast }) {
  const copy = async () => { try { await navigator.clipboard.writeText(url); toast("Page link copied"); } catch { toast("Copy failed", "error"); } };
  return (
    <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-5">
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0"><Check size={20} /></span>
        <div className="flex-1 min-w-0">
          <h3 className="font-bold text-slate-900">{name} is live!</h3>
          <div className="flex items-center gap-2 mt-2 bg-white border border-slate-200 rounded-xl px-3 py-2">
            <span className="text-sm font-mono text-emerald-800 truncate flex-1">{url}</span>
            <button type="button" onClick={copy} className="p-1 text-slate-500 hover:text-slate-900" title="Copy"><Copy size={15} /></button>
            <a href={url} target="_blank" rel="noopener noreferrer" className="p-1 text-slate-500 hover:text-slate-900" title="Open"><ExternalLink size={15} /></a>
          </div>
          <p className="text-xs text-slate-500 mt-2">Download the QR on the right or print a counter stand below. See scans and customers in <Link href={`/smart-qr/${slug}`} className="font-bold text-emerald-700">Reports</Link>.</p>
        </div>
      </div>
    </div>
  );
}

function PosterGallery({ form, url, design, logo, toast }) {
  const [active, setActive] = useState(POSTERS[0].id);
  const [busy, setBusy] = useState(false);
  const qr = useMemo(() => qrDataURL(url, { ...design, frame: "none", transparent: false, logoImg: logo?.img, cell: 16, margin: 1 }), [url, design, logo]);
  const params = {
    name: form.name, tagline: form.tagline, color: form.theme.color, logo: form.logo,
    links: form.links.filter((l) => l.enabled && l.url), stamp: form.stamp.enabled, stampTotal: form.stamp.total, reward: form.stamp.reward, qr,
  };
  const key = JSON.stringify({ ...params, qr: undefined });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const svgs = useMemo(() => Object.fromEntries(POSTERS.map((p) => [p.id, qr ? p.draw(params) : ""])), [qr, key]);
  const cur = svgs[active];
  const toSrc = (s) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(s);
  const file = (form.name || "poster").toLowerCase().replace(/[^\w]+/g, "-");

  const png = async () => { setBusy(true); try { downloadDataURL(await posterPNG(cur, 2), `${file}-${active}.png`); } catch { toast("Could not make the PNG", "error"); } setBusy(false); };
  const print = async () => { setBusy(true); try { if (!printPoster(await posterPNG(cur, 2), form.name)) toast("Allow pop-ups to print", "error"); } catch { toast("Could not print", "error"); } setBusy(false); };

  return (
    <Card title="Counter stand designs" icon={Printer} right={<span className="text-xs text-slate-400">Print & keep it at the counter</span>}>
      <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 mb-5">
        {POSTERS.map((p) => (
          <button key={p.id} type="button" title={p.name} onClick={() => setActive(p.id)} className={cx("rounded-xl overflow-hidden border-2 transition", active === p.id ? "border-emerald-600 ring-4 ring-emerald-600/10" : "border-slate-200 hover:border-slate-300")}>
            {svgs[p.id] && <img src={toSrc(svgs[p.id])} alt={p.name} className="w-full aspect-[12/17] object-cover" />}
          </button>
        ))}
      </div>
      <div className="grid sm:grid-cols-[minmax(0,240px)_1fr] gap-5 items-center">
        {cur && <img src={toSrc(cur)} alt="Poster" className="w-full rounded-xl shadow-lg border border-slate-200" />}
        <div className="space-y-2">
          <h4 className="font-bold text-slate-900">{POSTERS.find((p) => p.id === active)?.name}</h4>
          <p className="text-sm text-slate-500 mb-3">Print on A6 or 4×6 inch card and put it in an acrylic stand next to your payment QR.</p>
          <Button onClick={png} disabled={busy}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />} Download PNG (print quality)</Button>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => downloadText(cur, `${file}-${active}.svg`, "image/svg+xml")}>SVG</Button>
            <Button variant="ghost" onClick={print} disabled={busy}><Printer size={15} /> Print</Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
