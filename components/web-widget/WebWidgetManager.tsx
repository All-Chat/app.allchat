/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import {
  MessageCircleCode,
  Plus,
  Copy,
  Check,
  Download,
  Trash2,
  Smartphone,
  Monitor,
  RotateCcw,
  ExternalLink,
  QrCode,
  MousePointerClick,
  Globe,
  Loader2,
  AlertTriangle,
  Info,
  CheckCircle2,
  ArrowRight,
  CodeXml,
  Save,
  MessageCircle,
  Power,
} from "lucide-react";
import Sidebar from "@/components/Sidebar";
import PageHeader, { headerBtn } from "@/components/ui/PageHeader";
import PageLoader from "@/components/ui/PageLoader";
import { useBrand } from "@/components/BrandProvider";
import {
  COLOR_SWATCHES,
  WIDGET_DEFAULTS,
  buildWidgetScript,
  embedSnippet,
  phoneDigits,
  runtimeConfig,
  validPhone,
  waLink,
  type WidgetSettings,
} from "@/lib/webWidget";

type Stats = {
  clicks: number;
  mobile: number;
  desktop: number;
  today: number;
  week: number;
  days: { date: string; clicks: number }[];
  lastClickAt: string | null;
};

type Widget = WidgetSettings & {
  id: string;
  publicId: string;
  stats: Stats;
  lastSeenAt: string | null;
  lastSeenHost: string;
};

type WaNumber = { whatsappPhoneNumberId: string; displayPhoneNumber?: string | null; verifiedName?: string | null; name?: string };

const KEYS = Object.keys(WIDGET_DEFAULTS) as (keyof WidgetSettings)[];
const pick = (w: Partial<WidgetSettings>) => Object.fromEntries(KEYS.map((k) => [k, w[k]])) as unknown as WidgetSettings;
const OTHER = "__other__";

function timeAgo(iso: string | null) {
  if (!iso) return "";
  const s = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h > 1 ? "s" : ""} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d > 1 ? "s" : ""} ago`;
}

export default function WebWidgetManager() {
  const { status } = useSession();
  const router = useRouter();
  const brand = useBrand();
  const [mounted, setMounted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [widgets, setWidgets] = useState<Widget[]>([]);
  const [numbers, setNumbers] = useState<WaNumber[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState<WidgetSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: "ok" | "err" } | null>(null);

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (status === "unauthenticated") router.push("/");
  }, [status, router]);

  const say = useCallback((text: string, tone: "ok" | "err" = "ok") => {
    setToast({ text, tone });
    window.setTimeout(() => setToast((t) => (t?.text === text ? null : t)), 3200);
  }, []);

  const active = widgets.find((w) => w.id === activeId) || null;

  const open = useCallback((w: Widget | null) => {
    setActiveId(w?.id || null);
    setDraft(w ? pick(w) : null);
  }, []);

  useEffect(() => {
    if (status !== "authenticated") return;
    Promise.all([
      fetch("/api/web-widget").then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch("/api/user/whatsapp-numbers").then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]).then(([w, n]) => {
      const list: Widget[] = w?.items || [];
      setWidgets(list);
      setNumbers((n?.numbers || []).filter((x: WaNumber) => x.whatsappPhoneNumberId && x.displayPhoneNumber));
      open(list[0] || null);
      setLoading(false);
    });
  }, [status, open]);

  const dirty = !!(active && draft && JSON.stringify(pick(active)) !== JSON.stringify(draft));

  // Warn before leaving with unsaved changes
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const set = <K extends keyof WidgetSettings>(k: K, v: WidgetSettings[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));

  const switchTo = (w: Widget) => {
    if (w.id === activeId) return;
    if (dirty && !window.confirm("You have unsaved changes. Leave them?")) return;
    open(w);
  };

  const create = async () => {
    if (dirty && !window.confirm("You have unsaved changes. Leave them?")) return;
    setCreating(true);
    const first = numbers[0];
    const body = first
      ? { numberId: first.whatsappPhoneNumberId, phone: phoneDigits(first.displayPhoneNumber || ""), businessName: first.verifiedName || "" }
      : {};
    const res = await fetch("/api/web-widget", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, name: widgets.length ? `Website ${widgets.length + 1}` : "My website" }) })
      .then((r) => r.json())
      .catch(() => null);
    setCreating(false);
    if (!res?.success) return say(res?.message || res?.error || "Could not create the widget", "err");
    setWidgets((l) => [...l, res.item]);
    open(res.item);
    say("Chat button created. Set it up and paste the code on your website.");
  };

  const save = async () => {
    if (!active || !draft) return;
    if (!validPhone(draft.phone)) return say("Please pick a WhatsApp number first", "err");
    setSaving(true);
    const res = await fetch(`/api/web-widget/${active.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) })
      .then((r) => r.json())
      .catch(() => null);
    setSaving(false);
    if (!res?.success) return say(res?.message || "Could not save", "err");
    setWidgets((l) => l.map((w) => (w.id === res.item.id ? res.item : w)));
    setDraft(pick(res.item));
    say("Saved. Your website shows the change within about 5 minutes.");
  };

  const remove = async () => {
    if (!active) return;
    if (!window.confirm(`Delete "${active.name}"? The button disappears from every website that uses this code.`)) return;
    const res = await fetch(`/api/web-widget/${active.id}`, { method: "DELETE" }).then((r) => r.json()).catch(() => null);
    if (!res?.success) return say(res?.message || "Could not delete", "err");
    const rest = widgets.filter((w) => w.id !== active.id);
    setWidgets(rest);
    open(rest[0] || null);
    say("Widget deleted");
  };

  if (!mounted || status !== "authenticated") return <PageLoader />;

  return (
    <div className="min-h-screen bg-slate-50 text-gray-900">
      <Sidebar />
      <main className="md:ml-64 min-h-screen flex flex-col">
        <div className="flex-1 w-full mx-auto max-w-[1500px] px-4 sm:px-6 lg:p-10 py-6 space-y-6">
          <PageHeader
            icon={MessageCircleCode}
            title="Website Chat Widget"
            description="A floating WhatsApp button for your website. Visitors tap it, WhatsApp opens with your number and a ready message, and the chat lands in Live Chat."
            actions={
              widgets.length > 0 && (
                <button onClick={create} disabled={creating} className={headerBtn.primary}>
                  {creating ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} New widget
                </button>
              )
            }
          />

          {loading ? (
            <div className="flex items-center justify-center py-24 text-slate-400">
              <Loader2 className="animate-spin" />
            </div>
          ) : widgets.length === 0 || !active || !draft ? (
            <EmptyState onCreate={create} creating={creating} hasNumbers={numbers.length > 0} />
          ) : (
            <>
              {widgets.length > 1 && (
                <div className="flex flex-wrap gap-2">
                  {widgets.map((w) => (
                    <button
                      key={w.id}
                      onClick={() => switchTo(w)}
                      className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold transition ${
                        w.id === activeId ? "border-emerald-300 bg-emerald-50 text-emerald-800 shadow-sm" : "border-slate-200 bg-white text-slate-600 hover:border-emerald-200"
                      }`}
                    >
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: w.enabled ? w.color : "#cbd5e1" }} />
                      {w.name}
                      <span className="rounded-md bg-white/70 px-1.5 text-xs font-medium text-slate-500">{w.stats.clicks} clicks</span>
                    </button>
                  ))}
                </div>
              )}

              <StatsRow widget={active} />

              <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_440px]">
                {/* ---------- Settings ---------- */}
                <div className="space-y-5">
                  <Editor key={active.id} draft={draft} set={set} numbers={numbers} />

                  <div className="rounded-2xl border border-red-100 bg-white p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-slate-800">Delete this widget</p>
                        <p className="text-xs text-slate-500">The button stops showing on every website that uses its code. Click counts are deleted too.</p>
                      </div>
                      <button onClick={remove} className="inline-flex items-center gap-2 rounded-xl border border-red-200 px-3.5 py-2 text-sm font-semibold text-red-600 hover:bg-red-50">
                        <Trash2 size={15} /> Delete
                      </button>
                    </div>
                  </div>
                </div>

                {/* ---------- Preview + install ---------- */}
                <div className="space-y-5 xl:sticky xl:top-6 xl:self-start">
                  <Preview draft={draft} publicId={active.publicId} />
                  <InstallCard widget={active} saved={!dirty} brandName={brand.name} />
                  <QrCard phone={active.phone} message={active.message} name={active.name} dirty={dirty} />
                </div>
              </div>

              {/* Save bar */}
              <div
                className={`fixed bottom-5 left-1/2 z-40 -translate-x-1/2 md:left-[calc(50%+8rem)] transition-all duration-300 ${
                  dirty ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-6 opacity-0"
                }`}
              >
                <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white/95 px-4 py-3 shadow-xl backdrop-blur">
                  <span className="flex items-center gap-2 text-sm font-medium text-slate-600">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" /> Unsaved changes
                  </span>
                  <button onClick={() => setDraft(pick(active))} className="rounded-xl px-3 py-2 text-sm font-semibold text-slate-500 hover:bg-slate-100">
                    Undo
                  </button>
                  <button onClick={save} disabled={saving} className={headerBtn.primary}>
                    {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save changes
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </main>

      {toast && (
        <div
          className={`fixed right-5 top-5 z-50 flex max-w-sm items-start gap-2 rounded-xl px-4 py-3 text-sm font-medium shadow-lg ac-animate-fade-up ${
            toast.tone === "ok" ? "bg-emerald-600 text-white" : "bg-red-600 text-white"
          }`}
        >
          {toast.tone === "ok" ? <CheckCircle2 size={18} className="mt-px flex-none" /> : <AlertTriangle size={18} className="mt-px flex-none" />}
          {toast.text}
        </div>
      )}
    </div>
  );
}

/* ================================================================== */

function EmptyState({ onCreate, creating, hasNumbers }: { onCreate: () => void; creating: boolean; hasNumbers: boolean }) {
  const steps = [
    { icon: MessageCircle, title: "Design your button", text: "Pick your WhatsApp number, the text, colour and a friendly greeting." },
    { icon: CodeXml, title: "Paste one line of code", text: "Copy the code and paste it on your website (WordPress, Shopify, Wix or any site)." },
    { icon: MousePointerClick, title: "Get chats", text: "Visitors tap the button, WhatsApp opens, and the chat shows up in Live Chat." },
  ];
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-10 text-center shadow-sm">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#25D366]/10 text-[#128C7E]">
        <MessageCircleCode size={30} />
      </div>
      <h2 className="mt-4 text-xl font-bold text-slate-900">Turn website visitors into WhatsApp chats</h2>
      <p className="mx-auto mt-2 max-w-xl text-sm text-slate-500">
        Add a small &ldquo;Chat with us&rdquo; button to the corner of your website. It works on phones and computers, and on computers people can scan a QR code instead.
      </p>
      <div className="mx-auto mt-8 grid max-w-4xl gap-4 sm:grid-cols-3">
        {steps.map((s, i) => (
          <div key={s.title} className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 text-left">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-xs font-bold text-white">{i + 1}</span>
              <s.icon size={17} className="text-emerald-700" />
            </div>
            <p className="mt-3 text-sm font-bold text-slate-800">{s.title}</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">{s.text}</p>
          </div>
        ))}
      </div>
      <button onClick={onCreate} disabled={creating} className={`${headerBtn.primary} mt-8 px-6 py-3`}>
        {creating ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} Create my chat button
      </button>
      {!hasNumbers && (
        <p className="mx-auto mt-4 flex max-w-md items-center justify-center gap-1.5 text-xs text-amber-700">
          <Info size={14} /> No WhatsApp number connected yet. You can type any number, or{" "}
          <Link href="/settings" className="font-semibold underline">
            connect one in Settings
          </Link>
          .
        </p>
      )}
    </div>
  );
}

/* ================================================================== */

function StatsRow({ widget }: { widget: Widget }) {
  const s = widget.stats;
  const total = s.mobile + s.desktop;
  const mobilePct = total ? Math.round((s.mobile / total) * 100) : 0;
  const tiles = [
    { label: "Total clicks", value: s.clicks.toLocaleString(), hint: s.lastClickAt ? `Last one ${timeAgo(s.lastClickAt)}` : "No clicks yet" },
    { label: "Today", value: s.today.toLocaleString(), hint: "Chats opened today" },
    { label: "Last 7 days", value: s.week.toLocaleString(), hint: "Including today" },
    { label: "Phone / computer", value: total ? `${mobilePct}% / ${100 - mobilePct}%` : "–", hint: total ? `${s.mobile} phone · ${s.desktop} computer` : "Shows after the first clicks" },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map((t) => (
        <div key={t.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{t.label}</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{t.value}</p>
          <p className="mt-0.5 truncate text-xs text-slate-500">{t.hint}</p>
        </div>
      ))}
    </div>
  );
}

/* ================================================================== */

function Section({ title, hint, children, right }: { title: string; hint?: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">{title}</h3>
          {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
        </div>
        {right}
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function Field({ label, hint, count, children }: { label: string; hint?: string; count?: [number, number]; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center justify-between text-xs font-semibold text-slate-600">
        {label}
        {count && <span className={`font-normal ${count[0] > count[1] * 0.9 ? "text-amber-600" : "text-slate-400"}`}>{count[0]}/{count[1]}</span>}
      </span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-400">{hint}</span>}
    </label>
  );
}

const input =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-100";

function Toggle({ on, onChange, label, hint, icon: Icon }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string; icon?: React.ComponentType<{ size?: number; className?: string }> }) {
  return (
    <button type="button" onClick={() => onChange(!on)} className="flex w-full items-center gap-3 rounded-xl border border-slate-200 p-3 text-left transition hover:border-emerald-200">
      {Icon && (
        <span className={`flex h-9 w-9 flex-none items-center justify-center rounded-lg ${on ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-400"}`}>
          <Icon size={17} />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-slate-800">{label}</span>
        {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      </span>
      <span role="switch" aria-checked={on} className={`relative h-6 w-11 flex-none rounded-full transition ${on ? "bg-emerald-500" : "bg-slate-300"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </span>
    </button>
  );
}

function Editor({ draft, set, numbers }: { draft: WidgetSettings; set: <K extends keyof WidgetSettings>(k: K, v: WidgetSettings[K]) => void; numbers: WaNumber[] }) {
  const picked = numbers.find((n) => n.whatsappPhoneNumberId === draft.numberId && phoneDigits(n.displayPhoneNumber || "") === draft.phone);
  const [typing, setTyping] = useState(!picked && (!!draft.phone || numbers.length === 0));
  const selectValue = typing ? OTHER : picked?.whatsappPhoneNumberId || "";
  const phoneOk = validPhone(draft.phone);

  const choose = (v: string) => {
    if (v === OTHER) {
      setTyping(true);
      set("numberId", "");
      return;
    }
    setTyping(false);
    const n = numbers.find((x) => x.whatsappPhoneNumberId === v);
    if (!n) return;
    set("numberId", n.whatsappPhoneNumberId);
    set("phone", phoneDigits(n.displayPhoneNumber || ""));
    if (!draft.businessName && n.verifiedName) set("businessName", n.verifiedName);
  };

  return (
    <>
      <Section
        title="Basics"
        hint="Which WhatsApp number the button opens, and the message the visitor sends you."
        right={
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${draft.enabled ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${draft.enabled ? "bg-emerald-500" : "bg-slate-400"}`} />
            {draft.enabled ? "On" : "Off"}
          </span>
        }
      >
        <Field label="Widget name" hint="Only you see this. Handy if you have more than one website.">
          <input className={input} value={draft.name} maxLength={60} onChange={(e) => set("name", e.target.value)} placeholder="My website" />
        </Field>

        <Field label="WhatsApp number">
          <select className={input} value={selectValue} onChange={(e) => choose(e.target.value)}>
            {!typing && !picked && <option value="">Choose a number…</option>}
            {numbers.map((n) => (
              <option key={n.whatsappPhoneNumberId} value={n.whatsappPhoneNumberId}>
                {n.displayPhoneNumber} {n.verifiedName ? `· ${n.verifiedName}` : n.name ? `· ${n.name}` : ""}
              </option>
            ))}
            <option value={OTHER}>Type a different number…</option>
          </select>
        </Field>
        {typing && (
          <Field label="Number with country code" hint="Digits only, e.g. 919876543210 for +91 98765 43210.">
            <input className={input} inputMode="tel" value={draft.phone} onChange={(e) => set("phone", phoneDigits(e.target.value))} placeholder="919876543210" />
          </Field>
        )}
        {draft.phone && !phoneOk && (
          <p className="flex items-center gap-1.5 text-xs text-red-600">
            <AlertTriangle size={13} /> This number looks too short. Add the country code.
          </p>
        )}
        {typing && phoneOk && (
          <p className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <Info size={14} className="mt-px flex-none" /> This number isn&apos;t connected to your account, so chats go to that phone&apos;s WhatsApp app, not to Live Chat.
          </p>
        )}

        <Field label="Message the visitor sends you" hint="Typed into WhatsApp for them. They can change it before sending." count={[draft.message.length, 500]}>
          <textarea className={`${input} min-h-[80px] resize-y`} value={draft.message} maxLength={500} onChange={(e) => set("message", e.target.value)} placeholder="Hi! I have a question." />
        </Field>
      </Section>

      <Section title="Button" hint="How the button looks in the corner of your website.">
        <Field label="Button text" hint="Leave empty for a round icon-only button." count={[draft.buttonText.length, 40]}>
          <input className={input} value={draft.buttonText} maxLength={40} onChange={(e) => set("buttonText", e.target.value)} placeholder="Chat with us" />
        </Field>

        <div>
          <span className="mb-1.5 block text-xs font-semibold text-slate-600">Colour</span>
          <div className="flex flex-wrap items-center gap-2">
            {COLOR_SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Colour ${c}`}
                onClick={() => set("color", c)}
                className={`h-8 w-8 rounded-full ring-offset-2 transition ${draft.color.toLowerCase() === c.toLowerCase() ? "ring-2 ring-slate-800" : "hover:scale-110"}`}
                style={{ background: c }}
              />
            ))}
            <label className="relative flex h-8 items-center gap-2 rounded-full border border-slate-200 pl-1 pr-3 text-xs font-mono text-slate-600">
              <input type="color" value={draft.color} onChange={(e) => set("color", e.target.value)} className="h-6 w-6 cursor-pointer rounded-full border-0 bg-transparent p-0" />
              {draft.color.toUpperCase()}
            </label>
          </div>
        </div>

        <div>
          <span className="mb-1.5 block text-xs font-semibold text-slate-600">Position</span>
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
            {(["left", "right"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => set("position", p)}
                className={`rounded-lg px-4 py-1.5 text-sm font-semibold capitalize transition ${draft.position === p ? "bg-white text-emerald-700 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}
              >
                Bottom {p}
              </button>
            ))}
          </div>
        </div>
      </Section>

      <Section title="Greeting bubble" hint="A small chat bubble that pops up to say hello. Leave the greeting empty to turn it off.">
        <Field label="Business name" hint="Shown at the top of the bubble.">
          <input className={input} value={draft.businessName} maxLength={60} onChange={(e) => set("businessName", e.target.value)} placeholder="Your business" />
        </Field>
        <Field label="Greeting" count={[draft.greeting.length, 300]}>
          <textarea className={`${input} min-h-[80px] resize-y`} value={draft.greeting} maxLength={300} onChange={(e) => set("greeting", e.target.value)} placeholder="Hi there 👋 How can we help?" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
          <Field label="Business hours note (optional)" hint="e.g. We reply 10am–7pm, Monday to Saturday.">
            <input className={input} value={draft.hoursNote} maxLength={100} onChange={(e) => set("hoursNote", e.target.value)} placeholder="We reply 10am–7pm, Mon–Sat" />
          </Field>
          <Field label="Show bubble after">
            <select className={input} value={draft.greetingDelay} onChange={(e) => set("greetingDelay", Number(e.target.value))}>
              {[0, 2, 3, 5, 10, 20, 30, 60].map((s) => (
                <option key={s} value={s}>
                  {s === 0 ? "Right away" : `${s} seconds`}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </Section>

      <Section title="Where it shows" hint="Control which visitors see the button.">
        <div className="grid gap-3 sm:grid-cols-2">
          <Toggle icon={Smartphone} on={draft.showOnMobile} onChange={(v) => set("showOnMobile", v)} label="Show on phones" hint="Opens the WhatsApp app" />
          <Toggle icon={Monitor} on={draft.showOnDesktop} onChange={(v) => set("showOnDesktop", v)} label="Show on computers" hint="Opens WhatsApp Web or the QR" />
          <Toggle icon={QrCode} on={draft.desktopQr} onChange={(v) => set("desktopQr", v)} label="QR code on computers" hint="Scan with a phone to chat" />
          <Toggle icon={Power} on={draft.enabled} onChange={(v) => set("enabled", v)} label="Widget is on" hint="Turn off to hide it everywhere" />
        </div>
        {!draft.showOnMobile && !draft.showOnDesktop && (
          <p className="flex items-center gap-1.5 text-xs text-amber-700">
            <AlertTriangle size={13} /> The button is hidden on both phones and computers, so nobody will see it.
          </p>
        )}
      </Section>
    </>
  );
}

/* ================================================================== */

const MOCK_PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
body{margin:0;font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#f8fafc;color:#0f172a}
.nav{display:flex;align-items:center;justify-content:space-between;padding:14px 18px;background:#fff;border-bottom:1px solid #e2e8f0}
.logo{width:84px;height:12px;border-radius:6px;background:#cbd5e1}.links{display:flex;gap:10px}.links i{width:34px;height:8px;border-radius:4px;background:#e2e8f0;display:block}
.hero{margin:18px;padding:26px 20px;border-radius:14px;background:linear-gradient(135deg,#e2e8f0,#f1f5f9)}
.h1{width:70%;height:16px;border-radius:8px;background:#94a3b8;margin-bottom:10px}.h2{width:50%;height:10px;border-radius:5px;background:#cbd5e1}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:12px;margin:0 18px}
.card{height:90px;border-radius:12px;background:#fff;border:1px solid #e2e8f0}
</style></head><body><div class="nav"><div class="logo"></div><div class="links"><i></i><i></i><i></i></div></div>
<div class="hero"><div class="h1"></div><div class="h2"></div></div><div class="grid"><div class="card"></div><div class="card"></div><div class="card"></div><div class="card"></div><div class="card"></div><div class="card"></div></div>`;

function Preview({ draft, publicId }: { draft: WidgetSettings; publicId: string }) {
  const [mode, setMode] = useState<"desktop" | "mobile">("desktop");
  const [qrSvg, setQrSvg] = useState("");
  const [replay, setReplay] = useState(0);
  const [doc, setDoc] = useState("");
  const link = waLink(draft.phone, draft.message);

  useEffect(() => {
    let alive = true;
    QRCode.toString(link, { type: "svg", margin: 0, errorCorrectionLevel: "M" })
      .then((s) => alive && setQrSvg(s))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [link]);

  // Rebuild the preview a moment after typing stops, so it doesn't flicker on every key
  useEffect(() => {
    const t = window.setTimeout(() => {
      const cfg = { ...runtimeConfig({ ...draft, publicId }, qrSvg), preview: true, forceMode: mode, greetingDelay: Math.min(draft.greetingDelay, 0.6) };
      const script = buildWidgetScript(cfg).replace(/<\/script/gi, "<\\/script");
      setDoc(`${MOCK_PAGE}<script>${script}</script></body></html>`);
    }, 250);
    return () => window.clearTimeout(t);
  }, [draft, publicId, qrSvg, mode]);

  const hidden = (mode === "mobile" && !draft.showOnMobile) || (mode === "desktop" && !draft.showOnDesktop) || !draft.enabled;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Live preview</h3>
          <p className="text-xs text-slate-500">Exactly what visitors see. Try clicking it.</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button onClick={() => setReplay((n) => n + 1)} title="Replay" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <RotateCcw size={15} />
          </button>
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            {([
              ["desktop", Monitor],
              ["mobile", Smartphone],
            ] as const).map(([m, Icon]) => (
              <button key={m} onClick={() => setMode(m)} title={m === "desktop" ? "Computer" : "Phone"} className={`rounded-md p-1.5 ${mode === m ? "bg-white text-emerald-700 shadow-sm" : "text-slate-400 hover:text-slate-600"}`}>
                <Icon size={15} />
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={`relative mx-auto overflow-hidden bg-slate-100 ${mode === "mobile" ? "w-[290px] rounded-[2rem] border-[6px] border-slate-800" : "w-full rounded-xl border border-slate-200"}`}>
        {mode === "desktop" ? (
          <div className="flex items-center gap-1.5 border-b border-slate-200 bg-white px-3 py-2">
            <span className="h-2.5 w-2.5 rounded-full bg-red-300" />
            <span className="h-2.5 w-2.5 rounded-full bg-amber-300" />
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-300" />
            <span className="ml-2 flex-1 truncate rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-400">yourwebsite.com</span>
          </div>
        ) : (
          <div className="mx-auto mt-1 h-1.5 w-16 rounded-full bg-slate-800" />
        )}
        {doc && (
          <iframe
            key={`${replay}-${mode}`}
            title="Widget preview"
            srcDoc={doc}
            sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
            className={`block w-full border-0 bg-white ${mode === "mobile" ? "h-[500px]" : "h-[440px]"}`}
          />
        )}
        {hidden && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/70 p-6 text-center backdrop-blur-[1px]">
            <p className="rounded-xl bg-white px-4 py-3 text-sm font-medium text-slate-600 shadow">
              {!draft.enabled ? "The widget is switched off, so it is hidden everywhere." : `Hidden on ${mode === "mobile" ? "phones" : "computers"} (see “Where it shows”).`}
            </p>
          </div>
        )}
      </div>
      {draft.greeting && draft.greetingDelay > 1 && (
        <p className="mt-2 text-center text-[11px] text-slate-400">On your website the greeting appears after {draft.greetingDelay} seconds.</p>
      )}
    </section>
  );
}

/* ================================================================== */

function CopyButton({ text, label = "Copy", className = "" }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          window.setTimeout(() => setDone(false), 1800);
        });
      }}
      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${done ? "bg-emerald-600 text-white" : "bg-white/10 text-white hover:bg-white/20"} ${className}`}
    >
      {done ? <Check size={14} /> : <Copy size={14} />} {done ? "Copied!" : label}
    </button>
  );
}

const PLATFORMS = [
  { id: "any", name: "Any website", steps: ["Open your website's HTML.", "Paste the code just before the closing </body> tag.", "Save and publish. The button appears in a few seconds."] },
  { id: "wordpress", name: "WordPress", steps: ["Install a free plugin like “WPCode” (Insert Headers and Footers).", "Go to Code Snippets → Header & Footer.", "Paste the code into the Footer box and save."] },
  { id: "shopify", name: "Shopify", steps: ["Go to Online Store → Themes → ⋯ → Edit code.", "Open layout/theme.liquid.", "Paste the code just before </body> and save."] },
  { id: "wix", name: "Wix", steps: ["Go to Settings → Custom Code → Add Custom Code.", "Paste the code, choose “All pages” and “Body – end”.", "Click Apply and publish your site."] },
];

function InstallCard({ widget, saved, brandName }: { widget: Widget; saved: boolean; brandName: string }) {
  const [tab, setTab] = useState("any");
  const snippet = useMemo(() => embedSnippet(typeof window === "undefined" ? "" : window.location.origin, widget.publicId), [widget.publicId]);
  const [now] = useState(() => Date.now());
  const live = !!widget.lastSeenAt && now - new Date(widget.lastSeenAt).getTime() < 3 * 86400000;
  const platform = PLATFORMS.find((p) => p.id === tab) || PLATFORMS[0];

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Add it to your website</h3>
          <p className="text-xs text-slate-500">Paste this once. Later changes here update your site automatically.</p>
        </div>
        {live ? (
          <span className="inline-flex flex-none items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700" title={`Last seen ${timeAgo(widget.lastSeenAt)}`}>
            <Globe size={12} /> Live on {widget.lastSeenHost}
          </span>
        ) : (
          <span className="inline-flex flex-none items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-500">
            <span className="h-1.5 w-1.5 rounded-full bg-slate-400" /> Not installed yet
          </span>
        )}
      </div>

      <div className="overflow-hidden rounded-xl bg-slate-900">
        <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">HTML</span>
          <CopyButton text={snippet} label="Copy code" />
        </div>
        <pre className="overflow-x-auto whitespace-pre-wrap break-all px-3 py-3 font-mono text-[12px] leading-relaxed text-emerald-200">{snippet}</pre>
      </div>
      {!saved && <p className="mt-2 text-xs text-amber-700">Save your changes so the website shows them. The code itself stays the same.</p>}

      <div className="mt-4">
        <div className="flex flex-wrap gap-1">
          {PLATFORMS.map((p) => (
            <button key={p.id} onClick={() => setTab(p.id)} className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${tab === p.id ? "bg-emerald-50 text-emerald-700" : "text-slate-500 hover:bg-slate-50"}`}>
              {p.name}
            </button>
          ))}
        </div>
        <ol className="mt-2 space-y-1.5">
          {platform.steps.map((s, i) => (
            <li key={s} className="flex gap-2 text-xs text-slate-600">
              <span className="flex h-4 w-4 flex-none items-center justify-center rounded-full bg-slate-100 text-[10px] font-bold text-slate-500">{i + 1}</span>
              {s}
            </li>
          ))}
        </ol>
      </div>

      <div className="mt-4 flex items-start gap-2 rounded-xl bg-emerald-50/70 px-3 py-2.5 text-xs text-emerald-900">
        <MessageCircle size={15} className="mt-px flex-none" />
        <span>
          When a visitor sends the message, the chat shows up in{" "}
          <Link href="/chat" className="inline-flex items-center gap-0.5 font-semibold underline">
            Live Chat <ArrowRight size={11} />
          </Link>{" "}
          like any other {brandName} conversation.
        </span>
      </div>
    </section>
  );
}

/* ================================================================== */

function QrCard({ phone, message, name, dirty }: { phone: string; message: string; name: string; dirty: boolean }) {
  const link = waLink(phone, message);
  const [png, setPng] = useState("");
  const ok = validPhone(phone);

  useEffect(() => {
    if (!ok) return setPng("");
    QRCode.toDataURL(link, { width: 720, margin: 2, errorCorrectionLevel: "M" })
      .then(setPng)
      .catch(() => setPng(""));
  }, [link, ok]);

  const file = `whatsapp-qr-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "chat"}`;

  const downloadSvg = async () => {
    const svg = await QRCode.toString(link, { type: "svg", margin: 2, errorCorrectionLevel: "M" });
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${file}.svg`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h3 className="text-sm font-bold text-slate-900">QR code & chat link</h3>
      <p className="text-xs text-slate-500">Print it on menus, flyers or your shop counter. Scanning opens the same WhatsApp chat.</p>
      {ok ? (
        <div className="mt-3 flex gap-4">
          {png && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={png} alt="WhatsApp chat QR code" className="h-32 w-32 flex-none rounded-xl border border-slate-200 p-1" />
          )}
          <div className="min-w-0 flex-1 space-y-2">
            <a href={png} download={`${file}.png`} className={`${headerBtn.secondary} w-full py-2 text-xs`}>
              <Download size={14} /> Download PNG
            </a>
            <button onClick={downloadSvg} className={`${headerBtn.secondary} w-full py-2 text-xs`}>
              <Download size={14} /> Download SVG (for print)
            </button>
            <a href={link} target="_blank" rel="noopener noreferrer" className={`${headerBtn.secondary} w-full py-2 text-xs`}>
              <ExternalLink size={14} /> Test the chat link
            </a>
          </div>
        </div>
      ) : (
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">Pick a WhatsApp number to get your QR code.</p>
      )}
      {ok && (
        <div className="mt-3 flex items-center gap-2 rounded-lg bg-slate-900 py-1 pl-3 pr-1">
          <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-slate-300">{link}</span>
          <CopyButton text={link} label="Copy link" />
        </div>
      )}
      {dirty && ok && <p className="mt-2 text-[11px] text-slate-400">The QR uses your saved number and message.</p>}
    </section>
  );
}
