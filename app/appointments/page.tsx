/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable react-hooks/exhaustive-deps */
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import MessageContactButton from "@/components/MessageContactButton";
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  Cake,
  Ban,
  Plus,
  Trash2,
  Download,
  Settings2,
  ListChecks,
  CalendarDays,
  Bell,
  Phone,
  Clock,
  X,
  Check,
  Search,
  Info,
  Upload,
} from "lucide-react";
import Sidebar from "@/components/Sidebar";
import CountrySelect, { useCountries } from "@/components/CountryCode";
import { fullNumber } from "@/lib/phone";

/* =========================================================================
   TYPES & HELPERS
   ========================================================================= */
type Appt = {
  id: string;
  phone: string;
  customerName: string;
  serviceName: string;
  date: string;
  time: string;
  startAt: string;
  status: "booked" | "completed" | "cancelled" | "no_show";
  source: "whatsapp" | "manual";
  notes: string;
  reminderSentAt: string | null;
  remindersSent?: { label: string; at: string; ok: boolean | null; skipped: boolean; error: string | null }[];
  reminderError: string | null;
  createdAt: string;
};
type Birthday = {
  id: string;
  phone: string;
  name: string;
  day: number;
  month: number;
  year: number | null;
  source: string;
  lastWishedYear: number | null;
  lastWishError: string | null;
};
type BusyBlock = { _id?: string; date: string; start: string; end: string; reason: string };
type TemplateRef = {
  name: string;
  language: string;
  category?: string;
  params: string[];
  headerType?: string;
  headerParams?: string[];
  buttonParams?: { index: number; value: string }[];
  media?: { file?: string; url?: string; filename?: string } | null;
};
type Reminder = {
  id: string;
  enabled: boolean;
  amount: number;
  unit: "minutes" | "hours" | "days";
  direction: "before" | "after";
  message: string;
  template: TemplateRef;
  // Follow-up options ("after" only)
  sendMessage?: boolean;
  onlyCompleted?: boolean;
  staffTask?: { enabled: boolean; leadTypeId: string; note: string } | null;
};
type Settings = {
  serviceName: string;
  timezone: string;
  workingDays: number[];
  startTime: string;
  endTime: string;
  slotMinutes: number;
  capacityPerSlot: number;
  bookingWindowDays: number;
  minNoticeMinutes: number;
  busyBlocks: BusyBlock[];
  askDob: boolean;
  confirmationMessage: string;
  noSlotsMessage: string;
  reminderEnabled: boolean;
  reminderHoursBefore: number;
  reminderMessage: string;
  reminderTemplate: TemplateRef;
  reminders: Reminder[];
  birthdayEnabled: boolean;
  birthdaySendHour: number;
  birthdayMessage: string;
  birthdayTemplate: TemplateRef;
  defaultPhoneNumberId: string | null;
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const STATUS_META: Record<Appt["status"], { label: string; chip: string; dot: string }> = {
  booked: { label: "Booked", chip: "bg-emerald-50 text-emerald-700 border-emerald-200", dot: "bg-emerald-500" },
  completed: { label: "Completed", chip: "bg-sky-50 text-sky-700 border-sky-200", dot: "bg-sky-500" },
  cancelled: { label: "Cancelled", chip: "bg-slate-100 text-slate-500 border-slate-200", dot: "bg-slate-400" },
  no_show: { label: "No-show", chip: "bg-rose-50 text-rose-700 border-rose-200", dot: "bg-rose-500" },
};

const pad = (n: number) => String(n).padStart(2, "0");
const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const weekdayOf = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};
const fmtTime = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(m)} ${h >= 12 ? "PM" : "AM"}`;
};
const fmtDate = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};
const todayIn = (tz: string) => {
  try {
    const p = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    return p;
  } catch {
    return keyOf(new Date());
  }
};
const addDays = (date: string, n: number) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

async function api(url: string, init?: RequestInit) {
  const res = await fetch(url, {
    cache: "no-store",
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) throw new Error(data.message || "Request failed");
  return data;
}

const inputCls =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-emerald-400 focus:ring-4 focus:ring-emerald-100";
const labelCls = "mb-1 block text-xs font-semibold text-slate-600";

/* =========================================================================
   PAGE
   ========================================================================= */
export default function AppointmentsPage() {
  const [tab, setTab] = useState<"calendar" | "report" | "birthdays" | "settings">("calendar");
  const [settings, setSettings] = useState<Settings | null>(null);
  const [numbers, setNumbers] = useState<{ phoneNumberId: string; name: string }[]>([]);
  const [birthdays, setBirthdays] = useState<Birthday[]>([]);
  const [upcoming, setUpcoming] = useState<Appt[]>([]);
  const [flash, setFlash] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const notify = (type: "ok" | "err", text: string) => {
    setFlash({ type, text });
    setTimeout(() => setFlash(null), 3500);
  };

  const tz = settings?.timezone || "Asia/Kolkata";
  const today = todayIn(tz);

  const loadSettings = useCallback(async () => {
    const data = await api("/api/appointments/settings");
    setSettings(data.settings);
    setNumbers(data.numbers || []);
  }, []);
  const loadBirthdays = useCallback(async () => {
    const data = await api("/api/appointments/birthdays");
    setBirthdays(data.birthdays || []);
  }, []);
  const loadUpcoming = useCallback(async () => {
    const t = todayIn(tz);
    const data = await api(`/api/appointments?from=${t}&to=${addDays(t, 7)}&status=booked`);
    setUpcoming(data.appointments || []);
  }, [tz]);

  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    loadSettings().catch((e) => setLoadError(e.message || "Could not load settings"));
    loadBirthdays().catch(() => {});
  }, []);
  useEffect(() => {
    loadUpcoming().catch(() => {});
  }, [loadUpcoming]);

  const saveSettings = async (patch: Partial<Settings>, okText = "Saved") => {
    try {
      const data = await api("/api/appointments/settings", { method: "PUT", body: JSON.stringify(patch) });
      setSettings(data.settings);
      notify("ok", okText);
      return true;
    } catch (e: any) {
      notify("err", e.message);
      return false;
    }
  };

  const [tm, td] = today.split("-").slice(1).map(Number);
  const todaysBirthdays = birthdays.filter((b) => b.month === tm && b.day === td);
  const todaysAppts = upcoming.filter((a) => a.date === today);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Sidebar />
      <main className="min-w-0 px-4 py-6 sm:px-6 lg:px-8 md:ml-64">
        <div className="mx-auto max-w-[1600px] space-y-6">
          {/* Heading */}
          <div className="relative overflow-hidden rounded-3xl border border-emerald-100 bg-gradient-to-r from-white via-emerald-50 to-green-100/80 p-5 shadow-sm sm:p-7">
            <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full bg-emerald-200/30 blur-3xl" />
            <div className="relative flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
              <div>
                <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white/80 px-3 py-1 text-xs font-semibold text-emerald-700 shadow-sm">
                  <CalendarClock size={14} />
                  APPOINTMENT MANAGEMENT
                </div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Appointments</h1>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
                  Set the days you are busy, let customers book a slot in WhatsApp chat, and keep every booking and
                  birthday in one calendar.
                </p>
              </div>
              <div className="grid w-full grid-cols-3 gap-2 sm:gap-3 lg:w-auto lg:min-w-[420px]">
                <Stat icon={<CalendarDays size={17} />} label="Today" value={todaysAppts.length} tone="emerald" />
                <Stat icon={<Clock size={17} />} label="Next 7 days" value={upcoming.length} tone="teal" />
                <Stat icon={<Cake size={17} />} label="Birthdays today" value={todaysBirthdays.length} tone="pink" />
              </div>
            </div>
          </div>

          {/* Alerts */}
          {(todaysBirthdays.length > 0 || todaysAppts.length > 0) && (
            <div className="grid gap-3 lg:grid-cols-2">
              {todaysAppts.length > 0 && (
                <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
                  <span className="rounded-lg bg-emerald-100 p-2 text-emerald-700">
                    <Bell size={16} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-800">Today&apos;s appointments</p>
                    <p className="mt-1 text-sm text-slate-600">
                      {todaysAppts
                        .slice(0, 6)
                        .map((a) => `${fmtTime(a.time)} – ${a.customerName}`)
                        .join(" · ")}
                      {todaysAppts.length > 6 && ` · +${todaysAppts.length - 6} more`}
                    </p>
                  </div>
                </div>
              )}
              {todaysBirthdays.length > 0 && (
                <div className="flex items-start gap-3 rounded-2xl border border-pink-200 bg-white p-4 shadow-sm">
                  <span className="rounded-lg bg-pink-100 p-2 text-pink-600">
                    <Cake size={16} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-800">Birthdays today 🎂</p>
                    <p className="mt-1 text-sm text-slate-600">
                      {todaysBirthdays.map((b) => `${b.name} (+${b.phone})`).join(" · ")}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      {settings?.birthdayEnabled
                        ? `Wishes go out automatically after ${pad(settings.birthdaySendHour)}:00.`
                        : "Automatic wishes are off. Turn them on in Settings."}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Tabs */}
          <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
            {[
              { id: "calendar", label: "Calendar & busy days", icon: CalendarDays },
              { id: "report", label: "Appointments report", icon: ListChecks },
              { id: "birthdays", label: "Birthdays", icon: Cake },
              { id: "settings", label: "Settings", icon: Settings2 },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setTab(id as any)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                  tab === id ? "bg-emerald-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                <Icon size={15} />
                {label}
              </button>
            ))}
          </div>

          {!settings ? (
            <div className="flex min-h-[300px] flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white text-sm text-slate-500">
              {loadError ? (
                <>
                  <p className="font-semibold text-rose-600">{loadError}</p>
                  <button
                    onClick={() => {
                      setLoadError("");
                      loadSettings().catch((e) => setLoadError(e.message || "Could not load settings"));
                    }}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                  >
                    Try again
                  </button>
                </>
              ) : (
                <span className="flex items-center gap-3">
                  <Loader2 className="h-5 w-5 animate-spin text-emerald-600" /> Loading…
                </span>
              )}
            </div>
          ) : tab === "calendar" ? (
            <CalendarTab
              settings={settings}
              birthdays={birthdays}
              today={today}
              saveSettings={saveSettings}
              notify={notify}
              onChanged={loadUpcoming}
            />
          ) : tab === "report" ? (
            <ReportTab today={today} notify={notify} onChanged={loadUpcoming} />
          ) : tab === "birthdays" ? (
            <BirthdaysTab birthdays={birthdays} today={today} reload={loadBirthdays} notify={notify} />
          ) : (
            <SettingsTab settings={settings} numbers={numbers} saveSettings={saveSettings} />
          )}
        </div>
      </main>

      {flash && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-lg ${
            flash.type === "ok" ? "bg-emerald-600" : "bg-rose-600"
          }`}
        >
          {flash.type === "ok" ? <Check size={16} /> : <X size={16} />}
          {flash.text}
        </div>
      )}
    </div>
  );
}

function Stat({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: number; tone: string }) {
  const tones: Record<string, string> = {
    emerald: "text-emerald-700 bg-emerald-100",
    teal: "text-teal-700 bg-teal-100",
    pink: "text-pink-600 bg-pink-100",
  };
  return (
    <div className="flex min-w-0 flex-col justify-between rounded-2xl border border-white/80 bg-white/85 p-3 shadow-sm backdrop-blur sm:p-4">
      {/* Phones: icon above the label so nothing gets squeezed; wider screens: side by side */}
      <div className="flex flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:gap-2">
        <span className={`shrink-0 rounded-lg p-1.5 sm:p-2 ${tones[tone]}`}>{icon}</span>
        <span className="text-[11px] font-medium leading-tight text-slate-500 sm:text-xs">{label}</span>
      </div>
      <p className="mt-2 text-xl font-bold tabular-nums text-slate-900 sm:mt-3 sm:text-2xl">{value}</p>
    </div>
  );
}

/* =========================================================================
   CALENDAR TAB
   ========================================================================= */
function CalendarTab({
  settings,
  birthdays,
  today,
  saveSettings,
  notify,
  onChanged,
}: {
  settings: Settings;
  birthdays: Birthday[];
  today: string;
  saveSettings: (p: Partial<Settings>, ok?: string) => Promise<boolean>;
  notify: (t: "ok" | "err", s: string) => void;
  onChanged: () => void;
}) {
  const [month, setMonth] = useState(() => {
    const [y, m] = today.split("-").map(Number);
    return new Date(y, m - 1, 1);
  });
  const [appts, setAppts] = useState<Appt[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string>(today);

  const first = keyOf(month);
  const last = keyOf(new Date(month.getFullYear(), month.getMonth() + 1, 0));

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api(`/api/appointments?from=${first}&to=${last}`);
      setAppts(data.appointments || []);
    } catch (e: any) {
      notify("err", e.message);
    } finally {
      setLoading(false);
    }
  }, [first, last]);

  useEffect(() => {
    load();
  }, [load]);

  const days = useMemo(() => {
    const out: (string | null)[] = [];
    for (let i = 0; i < month.getDay(); i++) out.push(null);
    const n = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    for (let d = 1; d <= n; d++) out.push(keyOf(new Date(month.getFullYear(), month.getMonth(), d)));
    while (out.length % 7) out.push(null);
    return out;
  }, [month]);

  const byDate = useMemo(() => {
    const map = new Map<string, Appt[]>();
    appts.forEach((a) => map.set(a.date, [...(map.get(a.date) || []), a]));
    return map;
  }, [appts]);

  const busyFor = (date: string) => settings.busyBlocks.filter((b) => b.date === date);
  const wholeDayBusy = (date: string) => busyFor(date).some((b) => !b.start || !b.end);
  const closed = (date: string) => !settings.workingDays.includes(weekdayOf(date));
  const bdaysFor = (date: string) => {
    const [, m, d] = date.split("-").map(Number);
    return birthdays.filter((b) => b.month === m && b.day === d);
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-emerald-50/80 to-white px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-xl border border-slate-200 bg-white p-1">
              <button
                onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
                className="rounded-lg p-2 text-slate-600 hover:bg-slate-50"
                aria-label="Previous month"
              >
                <ChevronLeft size={18} />
              </button>
              <h2 className="min-w-36 px-2 text-center text-sm font-bold text-slate-800">
                {month.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}
              </h2>
              <button
                onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
                className="rounded-lg p-2 text-slate-600 hover:bg-slate-50"
                aria-label="Next month"
              >
                <ChevronRight size={18} />
              </button>
            </div>
            <button
              onClick={load}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
            <Legend className="bg-emerald-500" label="Booked" />
            <Legend className="bg-sky-500" label="Completed" />
            <Legend className="bg-rose-200" label="Busy day" />
            <Legend className="bg-amber-300" label="Busy hours" />
            <Legend className="bg-slate-200" label="Closed" />
            <span>🎂 Birthday</span>
          </div>
        </div>

        <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/80">
          {WEEKDAYS.map((d) => (
            <div key={d} className="py-2.5 text-center text-[11px] font-bold uppercase tracking-wide text-slate-500">
              {d}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7">
          {days.map((date, i) => {
            if (!date) return <div key={`e${i}`} className="min-h-[110px] border-b border-r border-slate-100 bg-slate-50/40" />;
            const list = (byDate.get(date) || []).filter((a) => a.status !== "cancelled");
            const busy = wholeDayBusy(date);
            const partial = !busy && busyFor(date).length > 0;
            const isClosed = closed(date);
            const bd = bdaysFor(date);
            const isSel = selected === date;
            return (
              <button
                key={date}
                onClick={() => setSelected(date)}
                className={`min-h-[110px] border-b border-r border-slate-100 p-1.5 text-left align-top transition sm:p-2 ${
                  busy ? "bg-rose-50" : isClosed ? "bg-slate-100/70" : "bg-white hover:bg-emerald-50/40"
                } ${isSel ? "ring-2 ring-inset ring-emerald-500" : ""}`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                      date === today ? "bg-emerald-600 text-white" : date < today ? "text-slate-400" : "text-slate-700"
                    }`}
                  >
                    {Number(date.slice(8))}
                  </span>
                  <span className="flex items-center gap-1">
                    {bd.length > 0 && <span title={bd.map((b) => b.name).join(", ")}>🎂</span>}
                    {partial && <span className="h-2 w-2 rounded-full bg-amber-400" title="Busy hours" />}
                  </span>
                </div>
                {busy && <p className="mt-1 truncate text-[10px] font-bold uppercase text-rose-600">Busy</p>}
                {!busy && isClosed && <p className="mt-1 text-[10px] font-semibold uppercase text-slate-400">Closed</p>}
                <div className="mt-1 space-y-0.5">
                  {list.slice(0, 3).map((a) => (
                    <div
                      key={a.id}
                      title={`${a.serviceName} · ${a.customerName}`}
                      className={`truncate rounded border px-1 py-0.5 text-[10px] font-medium ${STATUS_META[a.status].chip}`}
                    >
                      {fmtTime(a.time)} {a.customerName}
                    </div>
                  ))}
                  {list.length > 3 && <p className="text-[10px] font-semibold text-slate-500">+{list.length - 3} more</p>}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <DayPanel
        key={selected}
        date={selected}
        settings={settings}
        appts={byDate.get(selected) || []}
        birthdays={bdaysFor(selected)}
        closed={closed(selected)}
        saveSettings={saveSettings}
        notify={notify}
        reload={() => {
          load();
          onChanged();
        }}
      />
    </div>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-2.5 w-2.5 rounded-full ${className}`} />
      {label}
    </span>
  );
}

function DayPanel({
  date,
  settings,
  appts,
  birthdays,
  closed,
  saveSettings,
  notify,
  reload,
}: {
  date: string;
  settings: Settings;
  appts: Appt[];
  birthdays: Birthday[];
  closed: boolean;
  saveSettings: (p: Partial<Settings>, ok?: string) => Promise<boolean>;
  notify: (t: "ok" | "err", s: string) => void;
  reload: () => void;
}) {
  const blocks = settings.busyBlocks.filter((b) => b.date === date);
  const whole = blocks.find((b) => !b.start || !b.end);
  const ranged = blocks.filter((b) => b.start && b.end);
  const [reason, setReason] = useState("");
  const [range, setRange] = useState({ start: "12:00", end: "14:00", reason: "" });
  const [slots, setSlots] = useState<string[]>([]);
  const [form, setForm] = useState({ customerName: "", phone: "", time: "", notes: "", serviceName: settings.serviceName || "Appointment" });
  const { countries, code, setCode } = useCountries();
  const [saving, setSaving] = useState(false);

  const loadSlots = useCallback(async () => {
    try {
      const data = await api(`/api/appointments/slots?date=${date}`);
      setSlots(data.slots || []);
      setForm((f) => ({ ...f, time: data.slots?.includes(f.time) ? f.time : data.slots?.[0] || "" }));
    } catch {
      setSlots([]);
    }
  }, [date]);
  useEffect(() => {
    loadSlots();
  }, [loadSlots, settings.busyBlocks, appts.length]);

  const others = settings.busyBlocks.filter((b) => b.date !== date);
  const setBlocks = (list: BusyBlock[], ok: string) => saveSettings({ busyBlocks: [...others, ...list] }, ok);

  const book = async () => {
    setSaving(true);
    try {
      await api("/api/appointments", { method: "POST", body: JSON.stringify({ ...form, phone: fullNumber(form.phone, code), date }) });
      notify("ok", "Appointment booked");
      setForm((f) => ({ customerName: "", phone: "", time: "", notes: "", serviceName: f.serviceName }));
      reload();
    } catch (e: any) {
      notify("err", e.message);
    } finally {
      setSaving(false);
    }
  };

  const setStatus = async (id: string, status: string) => {
    try {
      await api("/api/appointments", { method: "PATCH", body: JSON.stringify({ id, status }) });
      reload();
    } catch (e: any) {
      notify("err", e.message);
    }
  };

  return (
    <aside className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="text-base font-bold text-slate-800">{fmtDate(date)}</h3>
        <p className="mt-0.5 text-xs text-slate-500">
          {whole ? "Marked busy: no bookings" : closed ? "Closed (not a working day)" : `${slots.length} free slot(s) left`}
        </p>

        {birthdays.length > 0 && (
          <div className="mt-3 rounded-xl border border-pink-100 bg-pink-50 px-3 py-2 text-xs text-pink-700">
            🎂 {birthdays.map((b) => b.name).join(", ")}
          </div>
        )}

        {/* Busy day */}
        <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50 p-3">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
            <Ban size={13} /> Busy time
          </p>
          {whole ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm text-rose-700">Whole day busy{whole.reason ? `: ${whole.reason}` : ""}</span>
              <button
                onClick={() => setBlocks(ranged, "Day reopened")}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Reopen day
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <input className={inputCls} placeholder="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)} />
              <button
                onClick={() => setBlocks([...ranged, { date, start: "", end: "", reason }], "Day marked busy")}
                className="shrink-0 rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-700"
              >
                Mark day busy
              </button>
            </div>
          )}

          {!whole && (
            <>
              <div className="mt-3 grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                <div>
                  <label className={labelCls}>From</label>
                  <input type="time" className={inputCls} value={range.start} onChange={(e) => setRange({ ...range, start: e.target.value })} />
                </div>
                <div>
                  <label className={labelCls}>To</label>
                  <input type="time" className={inputCls} value={range.end} onChange={(e) => setRange({ ...range, end: e.target.value })} />
                </div>
                <button
                  onClick={() => {
                    if (!range.start || !range.end || range.start >= range.end) return notify("err", "End time must be after start time");
                    setBlocks([...ranged, { date, ...range }], "Busy hours added");
                  }}
                  className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-700 hover:bg-amber-100"
                >
                  Add
                </button>
              </div>
              {ranged.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {ranged.map((b, i) => (
                    <li key={i} className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-xs text-slate-700">
                      <span>
                        {fmtTime(b.start)} – {fmtTime(b.end)} {b.reason && <span className="text-slate-400">· {b.reason}</span>}
                      </span>
                      <button
                        onClick={() => setBlocks(ranged.filter((x) => x !== b), "Busy hours removed")}
                        className="text-slate-400 hover:text-rose-600"
                        aria-label="Remove busy hours"
                      >
                        <Trash2 size={13} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </section>

      {/* Appointments that day */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h4 className="mb-3 text-sm font-bold text-slate-800">Appointments ({appts.length})</h4>
        {appts.length === 0 ? (
          <p className="text-sm text-slate-400">No appointments on this day.</p>
        ) : (
          <ul className="space-y-2">
            {appts.map((a) => (
              <li key={a.id} className="rounded-xl border border-slate-100 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-800">
                      {fmtTime(a.time)} · {a.customerName}
                    </p>
                    <p className="text-xs font-semibold text-emerald-700">{a.serviceName}</p>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                      <Phone size={11} /> +{a.phone} · {a.source === "whatsapp" ? "via WhatsApp" : "added manually"}
                    </p>
                    {a.notes && <p className="mt-1 text-xs text-slate-500">{a.notes}</p>}
                  </div>
                  <select
                    value={a.status}
                    onChange={(e) => setStatus(a.id, e.target.value)}
                    className={`rounded-lg border px-2 py-1 text-xs font-semibold ${STATUS_META[a.status].chip}`}
                  >
                    {Object.entries(STATUS_META).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Manual booking */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h4 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-slate-800">
          <Plus size={15} /> Book manually
        </h4>
        {slots.length === 0 ? (
          <p className="text-sm text-slate-400">No free slots on this day.</p>
        ) : (
          <div className="space-y-2.5">
            <input className={inputCls} placeholder="Customer name" value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} />
            <CountrySelect value={code} onChange={setCode} countries={countries} className={inputCls} />
            <input className={inputCls} placeholder="WhatsApp number" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <select className={inputCls} value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })}>
              {slots.map((s) => (
                <option key={s} value={s}>
                  {fmtTime(s)}
                </option>
              ))}
            </select>
            <input className={inputCls} placeholder="Service, e.g. Consultation" value={form.serviceName} onChange={(e) => setForm({ ...form, serviceName: e.target.value })} />
            <input className={inputCls} placeholder="Notes (optional)" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            <button
              onClick={book}
              disabled={saving}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving && <Loader2 size={15} className="animate-spin" />} Book appointment
            </button>
          </div>
        )}
      </section>
    </aside>
  );
}

/* =========================================================================
   REPORT TAB
   ========================================================================= */
function ReportTab({ today, notify, onChanged }: { today: string; notify: (t: "ok" | "err", s: string) => void; onChanged: () => void }) {
  const [from, setFrom] = useState(today.slice(0, 8) + "01");
  const [to, setTo] = useState(addDays(today, 30));
  const [status, setStatus] = useState("all");
  const [service, setService] = useState("all");
  const [services, setServices] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Appt[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<{ id: string; date: string; time: string; slots: string[] } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams({ from, to, status, q, service });
      const data = await api(`/api/appointments?${p}`);
      setRows(data.appointments || []);
      setServices(data.services || []);
    } catch (e: any) {
      notify("err", e.message);
    } finally {
      setLoading(false);
    }
  }, [from, to, status, q, service]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { booked: 0, completed: 0, cancelled: 0, no_show: 0 };
    rows.forEach((r) => (c[r.status] = (c[r.status] || 0) + 1));
    return c;
  }, [rows]);

  const patch = async (body: any, ok: string) => {
    try {
      await api("/api/appointments", { method: "PATCH", body: JSON.stringify(body) });
      notify("ok", ok);
      setEditing(null);
      load();
      onChanged();
    } catch (e: any) {
      notify("err", e.message);
    }
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this appointment permanently?")) return;
    try {
      await api(`/api/appointments?id=${id}`, { method: "DELETE" });
      load();
      onChanged();
    } catch (e: any) {
      notify("err", e.message);
    }
  };

  const openReschedule = async (a: Appt, date = a.date) => {
    const data = await api(`/api/appointments/slots?date=${date}&excludeId=${a.id}`).catch(() => ({ slots: [] }));
    const slots: string[] = data.slots || [];
    setEditing({ id: a.id, date, time: slots.includes(a.time) ? a.time : slots[0] || "", slots });
  };

  const exportExcel = async () => {
    const XLSX = await import("xlsx");
    const head = ["Date", "Time", "Customer", "Phone", "Service", "Status", "Source", "Notes", "Reminder sent", "Booked on"];
    const data = rows.map((r) => [
      r.date,
      r.time,
      r.customerName || "",
      r.phone || "",
      r.serviceName || "",
      STATUS_META[r.status]?.label || r.status,
      r.source || "",
      r.notes || "",
      r.reminderSentAt ? "Yes" : "No",
      r.createdAt?.slice(0, 10) || "",
    ]);
    const ws = XLSX.utils.aoa_to_sheet([head, ...data]);
    // Column widths sized to the longest value in each column (capped)
    ws["!cols"] = head.map((h, i) => ({
      wch: Math.min(48, Math.max(h.length, ...data.map((row) => String(row[i] ?? "").length)) + 2),
    }));
    // Keep the header row visible while scrolling
    ws["!views"] = [{ state: "frozen", ySplit: 1 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Appointments");
    XLSX.writeFile(wb, `appointments_${from}_to_${to}.xlsx`);
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <div>
            <label className={labelCls}>From</label>
            <input type="date" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>To</label>
            <input type="date" className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>Status</label>
            <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All</option>
              {Object.entries(STATUS_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Service</label>
            <select className={inputCls} value={service} onChange={(e) => setService(e.target.value)}>
              <option value="all">All services</option>
              {services.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Search</label>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input className={`${inputCls} pl-8`} placeholder="Name, phone, notes" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>
        </div>
        <button
          onClick={exportExcel}
          disabled={!rows.length}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
        >
          <Download size={15} /> Export Excel
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 border-b border-slate-100 p-4 sm:grid-cols-4">
        {(Object.keys(STATUS_META) as Appt["status"][]).map((k) => (
          <div key={k} className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <span className={`h-2 w-2 rounded-full ${STATUS_META[k].dot}`} /> {STATUS_META[k].label}
            </p>
            <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">{counts[k] || 0}</p>
          </div>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="bg-slate-50 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">When</th>
              <th className="px-4 py-3">Customer</th>
              <th className="px-4 py-3">Service</th>
              <th className="px-4 py-3">Source</th>
              <th className="px-4 py-3">Reminder</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin text-emerald-600" />
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                  No appointments in this range.
                </td>
              </tr>
            ) : (
              rows.map((a) => (
                <tr key={a.id} className="align-top hover:bg-slate-50/60">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-800">{fmtDate(a.date)}</p>
                    <p className="text-xs text-slate-500">{fmtTime(a.time)}</p>
                    {editing?.id === a.id && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <input
                          type="date"
                          className="rounded-lg border border-slate-200 px-2 py-1 text-xs"
                          value={editing.date}
                          onChange={(e) => openReschedule(a, e.target.value)}
                        />
                        <select
                          className="rounded-lg border border-slate-200 px-2 py-1 text-xs"
                          value={editing.time}
                          onChange={(e) => setEditing({ ...editing, time: e.target.value })}
                        >
                          {editing.slots.length === 0 && <option value="">No free slots</option>}
                          {editing.slots.map((s) => (
                            <option key={s} value={s}>
                              {fmtTime(s)}
                            </option>
                          ))}
                        </select>
                        <button
                          disabled={!editing.time}
                          onClick={() => patch({ id: a.id, date: editing.date, time: editing.time }, "Rescheduled")}
                          className="rounded-lg bg-emerald-600 px-2 py-1 text-xs font-bold text-white disabled:opacity-50"
                        >
                          Save
                        </button>
                        <button onClick={() => setEditing(null)} className="text-xs text-slate-500">
                          Cancel
                        </button>
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-800">{a.customerName}</p>
                    <p className="text-xs text-slate-500">+{a.phone}</p>
                    {a.notes && <p className="mt-1 max-w-xs text-xs text-slate-500">{a.notes}</p>}
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold text-emerald-700">{a.serviceName}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{a.source === "whatsapp" ? "WhatsApp chat" : "Manual"}</td>
                  <td className="px-4 py-3 text-xs">
                    {a.remindersSent && a.remindersSent.length ? (
                      <div className="space-y-0.5">
                        {a.remindersSent.map((r, k) => (
                          <p
                            key={k}
                            title={r.error || (r.skipped ? "Booked after this reminder was due" : "")}
                            className={r.skipped ? "text-slate-400" : r.ok ? "text-emerald-700" : r.ok === false && r.error ? "text-rose-600" : "text-slate-500"}
                          >
                            {r.skipped ? "↷" : r.ok ? "✓" : r.error ? "✗" : "…"} {r.label}
                          </p>
                        ))}
                        {a.reminderError?.startsWith("Insufficient") && <p className="text-amber-600">⚠ {a.reminderError}</p>}
                      </div>
                    ) : a.reminderError ? (
                      <span className={a.reminderError.startsWith("Insufficient") ? "text-amber-600" : "text-rose-600"} title={a.reminderError}>
                        {a.reminderError.startsWith("Insufficient") ? `⚠ ${a.reminderError}` : "Failed"}
                      </span>
                    ) : a.reminderSentAt ? (
                      <span className="text-emerald-700">Sent</span>
                    ) : (
                      <span className="text-slate-400">Pending</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={a.status}
                      onChange={(e) => patch({ id: a.id, status: e.target.value }, "Status updated")}
                      className={`rounded-lg border px-2 py-1 text-xs font-semibold ${STATUS_META[a.status].chip}`}
                    >
                      {Object.entries(STATUS_META).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1.5">
                      <MessageContactButton phone={a.phone} />
                      <button
                        onClick={() => openReschedule(a)}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        Reschedule
                      </button>
                      <button
                        onClick={() => remove(a.id)}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:border-rose-200 hover:text-rose-600"
                        aria-label="Delete appointment"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* =========================================================================
   BIRTHDAYS TAB
   ========================================================================= */
function BirthdaysTab({
  birthdays,
  today,
  reload,
  notify,
}: {
  birthdays: Birthday[];
  today: string;
  reload: () => Promise<void>;
  notify: (t: "ok" | "err", s: string) => void;
}) {
  const [form, setForm] = useState({ name: "", phone: "", day: "", month: "", year: "" });
  const { countries, code, setCode } = useCountries();
  const [q, setQ] = useState("");

  const daysUntil = (b: Birthday) => {
    const [ty, tmo, td] = today.split("-").map(Number);
    const t = Date.UTC(ty, tmo - 1, td);
    let next = Date.UTC(ty, b.month - 1, b.day);
    if (next < t) next = Date.UTC(ty + 1, b.month - 1, b.day);
    return Math.round((next - t) / 86400000);
  };

  const list = useMemo(
    () =>
      birthdays
        .filter((b) => !q || `${b.name} ${b.phone}`.toLowerCase().includes(q.toLowerCase()))
        .map((b) => ({ ...b, until: daysUntil(b) }))
        .sort((a, b) => a.until - b.until),
    [birthdays, q, today]
  );

  const save = async () => {
    try {
      await api("/api/appointments/birthdays", {
        method: "POST",
        body: JSON.stringify({ ...form, phone: fullNumber(form.phone, code), day: Number(form.day), month: Number(form.month), year: form.year ? Number(form.year) : null }),
      });
      notify("ok", "Birthday saved");
      setForm({ name: "", phone: "", day: "", month: "", year: "" });
      reload();
    } catch (e: any) {
      notify("err", e.message);
    }
  };

  const remove = async (id: string) => {
    if (!confirm("Remove this birthday?")) return;
    await api(`/api/appointments/birthdays?id=${id}`, { method: "DELETE" }).catch((e) => notify("err", e.message));
    reload();
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
      <section className="h-fit rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-slate-800">
          <Plus size={15} /> Add or update a birthday
        </h3>
        <div className="space-y-2.5">
          <input className={inputCls} placeholder="Customer name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <CountrySelect value={code} onChange={setCode} countries={countries} className={inputCls} />
          <input className={inputCls} placeholder="WhatsApp number" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <div className="grid grid-cols-3 gap-2">
            <select className={inputCls} value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value })}>
              <option value="">Day</option>
              {Array.from({ length: 31 }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </select>
            <select className={inputCls} value={form.month} onChange={(e) => setForm({ ...form, month: e.target.value })}>
              <option value="">Month</option>
              {MONTH_NAMES.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
            <input className={inputCls} placeholder="Year (opt.)" value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value.replace(/\D/g, "").slice(0, 4) })} />
          </div>
          <button onClick={save} className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700">
            Save birthday
          </button>
          <p className="text-xs leading-5 text-slate-400">
            Customers who book through WhatsApp are also asked for their date of birth (they can skip). Saving an existing number updates it.
          </p>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 p-4">
          <h3 className="text-sm font-bold text-slate-800">Upcoming birthdays ({birthdays.length})</h3>
          <div className="relative w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className={`${inputCls} pl-8`} placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-slate-50 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Birthday</th>
                <th className="px-4 py-3">In</th>
                <th className="px-4 py-3">Last wish</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    No birthdays saved yet.
                  </td>
                </tr>
              ) : (
                list.map((b) => (
                  <tr key={b.id} className={b.until === 0 ? "bg-pink-50/60" : ""}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800">{b.name}</p>
                      <p className="text-xs text-slate-500">+{b.phone}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {b.day} {MONTH_NAMES[b.month - 1]}
                      {b.year ? ` ${b.year}` : ""}
                    </td>
                    <td className="px-4 py-3">
                      {b.until === 0 ? (
                        <span className="rounded-full bg-pink-100 px-2 py-0.5 text-xs font-bold text-pink-700">Today 🎂</span>
                      ) : (
                        <span className="text-xs text-slate-500">{b.until} day{b.until === 1 ? "" : "s"}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {b.lastWishError ? (
                        <span className="text-rose-600" title={b.lastWishError}>
                          Failed ({b.lastWishedYear})
                        </span>
                      ) : b.lastWishedYear ? (
                        <span className="text-emerald-700">Sent {b.lastWishedYear}</span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{b.source === "whatsapp" ? "WhatsApp chat" : "Manual"}</td>
                    <td className="px-4 py-3 text-right">
                      <button onClick={() => remove(b.id)} className="text-slate-400 hover:text-rose-600" aria-label="Remove birthday">
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/* =========================================================================
   SETTINGS TAB
   ========================================================================= */
function SettingsTab({
  settings,
  numbers,
  saveSettings,
}: {
  settings: Settings;
  numbers: { phoneNumberId: string; name: string }[];
  saveSettings: (p: Partial<Settings>, ok?: string) => Promise<boolean>;
}) {
  const [s, setS] = useState<Settings>(settings);
  const [templates, setTemplates] = useState<any[]>([]);
  const [tplError, setTplError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => setS(settings), [settings]);
  useEffect(() => {
    fetch("/api/templates/list", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d.success === false) setTplError(d.message || "Could not load templates");
        setTemplates((d.templates || []).filter((t: any) => String(t.status).toUpperCase() === "APPROVED"));
      })
      .catch(() => setTplError("Could not load templates"));
  }, []);

  const set = (k: keyof Settings, v: any) => setS((prev) => ({ ...prev, [k]: v }));

  const save = async () => {
    setSaving(true);
    const { busyBlocks: _ignored, ...rest } = s;
    void _ignored;
    await saveSettings(rest, "Settings saved");
    setSaving(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-800">
        <Info size={18} className="mt-0.5 shrink-0" />
        <div className="space-y-1">
          <p className="font-semibold">How customers book in chat</p>
          <p>
            Open <b>Workflows</b>, drag the <b>Book Appointment</b> node onto the canvas, give it a service name (for example
            &quot;Consultation&quot;, &quot;Dental Check-up&quot; or &quot;Site Visit&quot;) and connect it, for example from a
            &quot;Book now&quot; button. The assistant asks when the customer is free, suggests open slots, confirms the booking
            and continues to the next connected node. Busy days, closed days and full slots are never offered, and every service
            shares this one calendar.
          </p>
          <p className="text-xs text-sky-700">
            Placeholders you can use in messages: <code>{"{name}"}</code> <code>{"{date}"}</code> <code>{"{time}"}</code>{" "}
            <code>{"{service}"}</code>
          </p>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Booking rules" icon={<CalendarClock size={16} />}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls}>Default service name</label>
              <input className={inputCls} value={s.serviceName} onChange={(e) => set("serviceName", e.target.value)} placeholder="Appointment" />
              <p className="mt-1 text-[11px] text-slate-400">Used for manual bookings and any workflow node without its own name.</p>
            </div>
            <div>
              <label className={labelCls}>Timezone</label>
              <input className={inputCls} value={s.timezone} onChange={(e) => set("timezone", e.target.value)} placeholder="Asia/Kolkata" />
            </div>
          </div>
          <div>
            <label className={labelCls}>Working days</label>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((d, i) => {
                const on = s.workingDays.includes(i);
                return (
                  <button
                    key={d}
                    onClick={() => set("workingDays", on ? s.workingDays.filter((x) => x !== i) : [...s.workingDays, i].sort())}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                      on ? "border-emerald-500 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-500"
                    }`}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls}>Opens at</label>
              <input type="time" className={inputCls} value={s.startTime} onChange={(e) => set("startTime", e.target.value)} />
            </div>
            <div>
              <label className={labelCls}>Closes at</label>
              <input type="time" className={inputCls} value={s.endTime} onChange={(e) => set("endTime", e.target.value)} />
            </div>
            <div>
              <label className={labelCls}>Slot length (minutes)</label>
              <input type="number" min={5} className={inputCls} value={s.slotMinutes} onChange={(e) => set("slotMinutes", Number(e.target.value))} />
            </div>
            <div>
              <label className={labelCls}>Bookings per slot</label>
              <input type="number" min={1} className={inputCls} value={s.capacityPerSlot} onChange={(e) => set("capacityPerSlot", Number(e.target.value))} />
            </div>
            <div>
              <label className={labelCls}>How far ahead customers can book (days)</label>
              <input type="number" min={1} max={90} className={inputCls} value={s.bookingWindowDays} onChange={(e) => set("bookingWindowDays", Number(e.target.value))} />
            </div>
            <div>
              <label className={labelCls}>Minimum notice (minutes)</label>
              <input type="number" min={0} className={inputCls} value={s.minNoticeMinutes} onChange={(e) => set("minNoticeMinutes", Number(e.target.value))} />
            </div>
          </div>
        </Card>

        <Card title="Chat messages" icon={<Phone size={16} />}>
          <Toggle checked={s.askDob} onChange={(v) => set("askDob", v)} label="Ask for date of birth while booking (customer can skip)" />
          <div>
            <label className={labelCls}>Booking confirmation</label>
            <textarea rows={3} className={inputCls} value={s.confirmationMessage} onChange={(e) => set("confirmationMessage", e.target.value)} />
            <p className="mt-1 text-xs text-slate-400">
              Sent with two buttons: <b>🕒 Change time</b> and <b>❌ Cancel booking</b>. When the customer taps one, the booking assistant reschedules or cancels it for them.
            </p>
          </div>
          <div>
            <label className={labelCls}>When no slots are free</label>
            <textarea rows={2} className={inputCls} value={s.noSlotsMessage} onChange={(e) => set("noSlotsMessage", e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>Send reminders and wishes from</label>
            <select className={inputCls} value={s.defaultPhoneNumberId || ""} onChange={(e) => set("defaultPhoneNumberId", e.target.value || null)}>
              <option value="">Same number the customer booked on (or the first connected number)</option>
              {numbers.map((n) => (
                <option key={n.phoneNumberId} value={n.phoneNumberId}>
                  {n.name}
                </option>
              ))}
            </select>
          </div>
        </Card>

        <div className="xl:col-span-2">
          <RemindersEditor
            reminders={s.reminders || []}
            onChange={(list) => set("reminders", list)}
            templates={templates}
            tplError={tplError}
          />
        </div>

        <Card title="Birthday wishes" icon={<Cake size={16} />}>
          <Toggle checked={s.birthdayEnabled} onChange={(v) => set("birthdayEnabled", v)} label="Send a WhatsApp wish on the customer's birthday" />
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls}>Send after (hour of day)</label>
              <select className={inputCls} value={s.birthdaySendHour} onChange={(e) => set("birthdaySendHour", Number(e.target.value))}>
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>
                    {fmtTime(`${pad(h)}:00`)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <TemplateEditor
            value={s.birthdayTemplate}
            onChange={(v) => set("birthdayTemplate", v)}
            templates={templates}
            tplError={tplError}
            defaults={["{name}"]}
          />
          <div>
            <label className={labelCls}>Plain-text wish (used when no template is selected)</label>
            <textarea rows={2} className={inputCls} value={s.birthdayMessage} onChange={(e) => set("birthdayMessage", e.target.value)} />
          </div>
        </Card>
      </div>

      <div className="sticky bottom-4 flex justify-end">
        <button
          onClick={save}
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-emerald-200 hover:bg-emerald-700 disabled:opacity-50"
        >
          {saving && <Loader2 size={15} className="animate-spin" />} Save settings
        </button>
      </div>
    </div>
  );
}

/* =========================================================================
   TEMPLATE EDITOR (header text/media, body and URL-button variables)
   ========================================================================= */
const MEDIA_ACCEPT: Record<string, string> = {
  IMAGE: ".jpg,.jpeg,.png",
  VIDEO: ".mp4,.3gp",
  DOCUMENT: ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt",
};
const VAR_EXAMPLES: Record<string, string> = {
  "{name}": "Ravi",
  "{date}": "Sat, 06 Dec, 2026",
  "{time}": "11:00 AM",
  "{service}": "Consultation",
  "{phone}": "919876543210",
};

function analyzeTemplate(t: any) {
  const comps: any[] = t?.components || [];
  const header = comps.find((c) => c.type === "HEADER");
  const body = comps.find((c) => c.type === "BODY");
  const buttons: any[] = comps.find((c) => c.type === "BUTTONS")?.buttons || [];
  const countVars = (text: string) => new Set((String(text || "").match(/\{\{\s*\d+\s*\}\}/g) || []).map((m) => m.replace(/\D/g, ""))).size;
  return {
    headerType: header ? String(header.format || "TEXT").toUpperCase() : "",
    headerText: header?.text || "",
    headerVars: header && String(header.format || "TEXT").toUpperCase() === "TEXT" ? countVars(header.text) : 0,
    bodyText: body?.text || "",
    bodyVars: countVars(body?.text),
    urlButtons: buttons
      .map((b, index) => ({ index, text: b.text, url: b.url || "" }))
      .filter((b) => b.url && /\{\{\s*1\s*\}\}/.test(b.url) && buttons[b.index]?.type === "URL"),
  };
}

function fillExample(text: string, values: string[]) {
  return String(text || "").replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n) => {
    const v = values[Number(n) - 1] || "";
    return v ? v.replace(/\{\w+\}/g, (k) => VAR_EXAMPLES[k] || k) : `{{${n}}}`;
  });
}

function TemplateEditor({
  value,
  onChange,
  templates,
  tplError,
  defaults,
}: {
  value: TemplateRef;
  onChange: (v: TemplateRef) => void;
  templates: any[];
  tplError: string;
  defaults: string[];
}) {
  const v: TemplateRef = value || { name: "", language: "en", params: [] };
  const tpl = templates.find((t) => t.name === v.name && t.language === v.language);
  const info = tpl
    ? analyzeTemplate(tpl)
    : {
        headerType: v.headerType || "",
        headerText: "",
        headerVars: (v.headerParams || []).length,
        bodyText: "",
        bodyVars: (v.params || []).length,
        urlButtons: (v.buttonParams || []).map((b) => ({ index: b.index, text: `Button ${b.index + 1}`, url: "" })),
      };
  const isMedia = ["IMAGE", "VIDEO", "DOCUMENT"].includes(info.headerType);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [linkMode, setLinkMode] = useState(!!v.media?.url && !v.media?.file);

  const pick = (key: string) => {
    if (!key) return onChange({ name: "", language: "en", params: [], headerType: "", headerParams: [], buttonParams: [], media: null });
    const [name, language] = key.split("|");
    const t = templates.find((x) => x.name === name && x.language === language);
    const a = analyzeTemplate(t);
    onChange({
      name,
      language,
      category: String(t?.category || "").toUpperCase(),
      headerType: a.headerType,
      headerParams: a.headerVars ? ["{service}"] : [],
      params: Array.from({ length: a.bodyVars }, (_, i) => defaults[i] || ""),
      buttonParams: a.urlButtons.map((b) => ({ index: b.index, value: "" })),
      media: null,
    });
  };

  const upload = async (file: File) => {
    setUploadError("");
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("kind", info.headerType);
      const res = await fetch("/api/appointments/media", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Upload failed");
      onChange({ ...v, headerType: info.headerType, media: { file: data.file, url: "", filename: data.filename } });
    } catch (e: any) {
      setUploadError(e.message);
    } finally {
      setUploading(false);
    }
  };

  const mediaSrc = v.media?.file ? `/api/appointments/media?file=${encodeURIComponent(v.media.file)}` : v.media?.url || "";

  return (
    <div className="space-y-3">
      <div>
        <label className={labelCls}>WhatsApp template (needed to message customers outside the 24-hour window)</label>
        <select className={inputCls} value={v.name ? `${v.name}|${v.language}` : ""} onChange={(e) => pick(e.target.value)}>
          <option value="">No template: plain text, only if the customer messaged in the last 24h</option>
          {v.name && !tpl && (
            <option value={`${v.name}|${v.language}`}>
              {v.name} ({v.language})
            </option>
          )}
          {templates.map((t) => (
            <option key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>
              {t.name} ({t.language}) · {t.category}
            </option>
          ))}
        </select>
        {tplError && <p className="mt-1 text-xs text-amber-600">{tplError}</p>}
      </div>

      {v.name && (
        <div className="space-y-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3">
          {/* Header media */}
          {isMedia && (
            <div>
              <label className={labelCls}>
                Header {info.headerType.toLowerCase()} <span className="font-normal text-rose-500">(required by this template)</span>
              </label>
              {v.media?.file || v.media?.url ? (
                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-2">
                  {info.headerType === "IMAGE" ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={mediaSrc} alt="" className="h-14 w-14 rounded-lg object-cover" />
                  ) : info.headerType === "VIDEO" ? (
                    <video src={mediaSrc} className="h-14 w-20 rounded-lg bg-black object-cover" muted />
                  ) : (
                    <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-slate-100 text-lg">📄</span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-700">{v.media?.filename || v.media?.url}</p>
                    <p className="text-xs text-slate-400">{v.media?.file ? "Uploaded" : "Link"}</p>
                  </div>
                  <button onClick={() => onChange({ ...v, media: null })} className="text-slate-400 hover:text-rose-600" aria-label="Remove media">
                    <Trash2 size={15} />
                  </button>
                </div>
              ) : linkMode ? (
                <div className="flex gap-2">
                  <input
                    className={inputCls}
                    placeholder="https://… (public link to the file)"
                    onBlur={(e) => e.target.value && onChange({ ...v, headerType: info.headerType, media: { file: "", url: e.target.value.trim(), filename: "" } })}
                  />
                  <button onClick={() => setLinkMode(false)} className="shrink-0 text-xs font-semibold text-slate-500">
                    Upload instead
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-emerald-300 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-50">
                    {uploading ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
                    Upload {info.headerType.toLowerCase()}
                    <input
                      type="file"
                      accept={MEDIA_ACCEPT[info.headerType]}
                      className="hidden"
                      disabled={uploading}
                      onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
                    />
                  </label>
                  <button onClick={() => setLinkMode(true)} className="text-xs font-semibold text-slate-500 hover:text-slate-700">
                    or paste a link
                  </button>
                </div>
              )}
              {uploadError && <p className="mt-1 text-xs text-rose-600">{uploadError}</p>}
            </div>
          )}

          {/* Header text variable */}
          {info.headerVars > 0 && (
            <div>
              <label className={labelCls}>Header variable {"{{1}}"}</label>
              <input
                className={inputCls}
                value={(v.headerParams || [])[0] ?? ""}
                placeholder="{service}"
                onChange={(e) => onChange({ ...v, headerParams: [e.target.value] })}
              />
            </div>
          )}

          {/* Body variables */}
          {info.bodyVars > 0 && (
            <div className="grid gap-2 sm:grid-cols-2">
              {Array.from({ length: info.bodyVars }, (_, i) => (
                <div key={i}>
                  <label className={labelCls}>{`Body variable {{${i + 1}}}`}</label>
                  <input
                    className={inputCls}
                    value={v.params[i] ?? ""}
                    placeholder="{name} / {date} / {time} / {service}"
                    onChange={(e) => {
                      const params = [...(v.params || [])];
                      params[i] = e.target.value;
                      onChange({ ...v, params });
                    }}
                  />
                </div>
              ))}
            </div>
          )}

          {/* URL button variables */}
          {info.urlButtons.map((b) => {
            const current = (v.buttonParams || []).find((x) => x.index === b.index)?.value || "";
            return (
              <div key={b.index}>
                <label className={labelCls}>
                  Button &quot;{b.text}&quot; link ending {b.url && <span className="font-normal text-slate-400">({b.url})</span>}
                </label>
                <input
                  className={inputCls}
                  value={current}
                  placeholder="e.g. {phone} or a booking code"
                  onChange={(e) => {
                    const rest = (v.buttonParams || []).filter((x) => x.index !== b.index);
                    onChange({ ...v, buttonParams: [...rest, { index: b.index, value: e.target.value }].sort((x, y) => x.index - y.index) });
                  }}
                />
              </div>
            );
          })}

          {/* Preview */}
          {info.bodyText && (
            <div className="rounded-xl bg-[#e5ddd5] p-2.5">
              <div className="max-w-[90%] rounded-lg rounded-tl-none bg-white px-3 py-2 text-xs leading-relaxed text-slate-800 shadow-sm">
                {isMedia && (
                  <p className="mb-1.5 rounded bg-slate-100 py-3 text-center text-[11px] text-slate-500">
                    {v.media?.file || v.media?.url ? `📎 ${info.headerType.toLowerCase()}` : `⚠️ add a ${info.headerType.toLowerCase()} above`}
                  </p>
                )}
                {info.headerType === "TEXT" && info.headerText && <p className="mb-1 font-bold">{fillExample(info.headerText, v.headerParams || [])}</p>}
                <p className="whitespace-pre-line">{fillExample(info.bodyText, v.params || [])}</p>
              </div>
              <p className="mt-1 text-center text-[10px] text-slate-500">Preview with example values</p>
            </div>
          )}
          {info.headerVars === 0 && info.bodyVars === 0 && !isMedia && info.urlButtons.length === 0 && (
            <p className="text-xs text-slate-400">This template has no variables to fill.</p>
          )}
        </div>
      )}
    </div>
  );
}

/* =========================================================================
   REMINDERS EDITOR (any number, before/after, minutes/hours/days)
   ========================================================================= */
const REMINDER_PRESETS: { label: string; r: Partial<Reminder> }[] = [
  { label: "1 day before", r: { amount: 1, unit: "days", direction: "before" } },
  { label: "2 hours before", r: { amount: 2, unit: "hours", direction: "before" } },
  { label: "30 min before", r: { amount: 30, unit: "minutes", direction: "before" } },
  {
    label: "1 day after (feedback)",
    r: { amount: 1, unit: "days", direction: "after", message: "Thanks for visiting, {name}! 🙏 How was your {service}? We'd love your feedback." },
  },
  {
    label: "Follow-up: message + staff call",
    r: {
      amount: 2, unit: "days", direction: "after", onlyCompleted: true,
      message: "Hi {name}, hope you liked your {service}! 😊 Reply here if you'd like to book your next visit.",
      staffTask: { enabled: true, leadTypeId: "", note: "Call {name} about their {service} on {date}" },
    },
  },
];

const newReminder = (r: Partial<Reminder> = {}): Reminder => ({
  id: `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
  enabled: true,
  amount: 1,
  unit: "days",
  direction: "before",
  message: "⏰ Reminder: your {service} is on *{date}* at *{time}*. See you soon, {name}!",
  template: { name: "", language: "en", params: [] },
  ...r,
});

function RemindersEditor({
  reminders,
  onChange,
  templates,
  tplError,
}: {
  reminders: Reminder[];
  onChange: (list: Reminder[]) => void;
  templates: any[];
  tplError: string;
}) {
  const update = (i: number, patch: Partial<Reminder>) => onChange(reminders.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const [leadTypes, setLeadTypes] = useState<{ _id: string; name: string }[]>([]);
  useEffect(() => {
    fetch("/api/lead-types").then((r) => r.json()).then((d) => setLeadTypes(d.leadTypes || [])).catch(() => {});
  }, []);

  return (
    <Card title={`Reminders & follow-ups (${reminders.filter((r) => r.enabled).length} active)`} icon={<Bell size={16} />}>
      <p className="text-xs leading-5 text-slate-500">
        Add as many as you like: before the appointment (e.g. 1 day and 2 hours before) or after it (e.g. a feedback message the
        next day). Each one can use its own template. A &quot;before&quot; reminder whose time had already passed when the
        customer booked is skipped, since they just got the confirmation.
      </p>

      {reminders.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-sm text-slate-400">No reminders. Add one below.</div>
      )}

      <div className="space-y-3">
        {reminders.map((r, i) => (
          <div key={r.id} className={`rounded-2xl border p-4 ${r.enabled ? "border-emerald-200 bg-white" : "border-slate-200 bg-slate-50 opacity-70"}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-700">{i + 1}</span>
              <span className="text-sm text-slate-600">Send</span>
              <input
                type="number"
                min={0}
                className="w-20 rounded-xl border border-slate-200 px-2.5 py-1.5 text-sm"
                value={r.amount}
                onChange={(e) => update(i, { amount: Math.max(0, Number(e.target.value)) })}
              />
              <select className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-sm" value={r.unit} onChange={(e) => update(i, { unit: e.target.value as Reminder["unit"] })}>
                <option value="minutes">minutes</option>
                <option value="hours">hours</option>
                <option value="days">days</option>
              </select>
              <select
                className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-sm"
                value={r.direction}
                onChange={(e) => update(i, { direction: e.target.value as Reminder["direction"] })}
              >
                <option value="before">before</option>
                <option value="after">after</option>
              </select>
              <span className="text-sm text-slate-600">the appointment {r.direction === "after" ? "ends" : "starts"}</span>
              <div className="ml-auto flex items-center gap-3">
                <Toggle checked={r.enabled} onChange={(v) => update(i, { enabled: v })} label="" />
                <button onClick={() => onChange(reminders.filter((_, k) => k !== i))} className="text-slate-400 hover:text-rose-600" aria-label="Remove reminder">
                  <Trash2 size={16} />
                </button>
              </div>
            </div>

            {r.direction === "after" && (
              <div className="mt-3 space-y-2 rounded-xl border border-sky-100 bg-sky-50/50 p-3 text-sm text-slate-700">
                <p className="text-xs font-bold uppercase tracking-wider text-sky-700">Follow-up options</p>
                <label className="flex items-start gap-2">
                  <input type="checkbox" className="mt-0.5" checked={!!r.onlyCompleted} onChange={(e) => update(i, { onlyCompleted: e.target.checked })} />
                  <span>Only if the appointment is marked <b>Completed</b> <span className="text-xs text-slate-500">(not for no-shows; waits up to a day for you to mark it)</span></span>
                </label>
                <label className="flex items-start gap-2">
                  <input type="checkbox" className="mt-0.5" checked={r.sendMessage !== false} onChange={(e) => update(i, { sendMessage: e.target.checked })} />
                  <span>Send the customer a WhatsApp message</span>
                </label>
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={!!r.staffTask?.enabled}
                    onChange={(e) => update(i, { staffTask: { leadTypeId: r.staffTask?.leadTypeId || leadTypes[0]?._id || "", note: r.staffTask?.note || "Call {name} about their {service} on {date}", enabled: e.target.checked } })}
                  />
                  <span>Create a follow-up reminder for the team <span className="text-xs text-slate-500">(adds the customer to a lead pipeline and shows a reminder in the bell)</span></span>
                </label>
                {r.staffTask?.enabled && (
                  <div className="grid gap-2 pl-6 sm:grid-cols-2">
                    <select
                      className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-sm"
                      value={r.staffTask.leadTypeId}
                      onChange={(e) => update(i, { staffTask: { ...r.staffTask!, leadTypeId: e.target.value } })}
                    >
                      <option value="">Choose lead pipeline…</option>
                      {leadTypes.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
                    </select>
                    <input
                      className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-sm"
                      value={r.staffTask.note}
                      onChange={(e) => update(i, { staffTask: { ...r.staffTask!, note: e.target.value } })}
                      placeholder="Reminder text"
                    />
                    {leadTypes.length === 0 && <p className="text-xs text-amber-600 sm:col-span-2">Create a lead pipeline on the Lead Pipeline page first.</p>}
                    {!r.staffTask.leadTypeId && leadTypes.length > 0 && <p className="text-xs text-amber-600 sm:col-span-2">Pick a pipeline, or the team reminder won&apos;t be saved.</p>}
                  </div>
                )}
              </div>
            )}

            <div className={`mt-3 grid gap-4 lg:grid-cols-2 ${r.direction === "after" && r.sendMessage === false ? "hidden" : ""}`}>
              <TemplateEditor
                value={r.template}
                onChange={(t) => update(i, { template: t })}
                templates={templates}
                tplError={tplError}
                defaults={["{name}", "{date}", "{time}", "{service}"]}
              />
              <div>
                <label className={labelCls}>Plain-text message (used when no template is selected)</label>
                <textarea rows={4} className={inputCls} value={r.message} onChange={(e) => update(i, { message: e.target.value })} />
                <p className="mt-1 text-[11px] text-slate-400">
                  Placeholders: <code>{"{name}"}</code> <code>{"{date}"}</code> <code>{"{time}"}</code> <code>{"{service}"}</code>{" "}
                  <code>{"{phone}"}</code>
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
        <button
          onClick={() => onChange([...reminders, newReminder()])}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-bold text-white hover:bg-emerald-700"
        >
          <Plus size={15} /> Add reminder
        </button>
        <span className="text-xs text-slate-400">Quick add:</span>
        {REMINDER_PRESETS.map((p) => (
          <button
            key={p.label}
            onClick={() => onChange([...reminders, newReminder(p.r)])}
            className="rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-emerald-300 hover:text-emerald-700"
          >
            + {p.label}
          </button>
        ))}
      </div>
    </Card>
  );
}

function Card({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800">
        <span className="rounded-lg bg-emerald-100 p-1.5 text-emerald-700">{icon}</span>
        {title}
      </h3>
      {children}
    </section>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 text-sm text-slate-700">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition ${checked ? "bg-emerald-600" : "bg-slate-300"}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${checked ? "left-[22px]" : "left-0.5"}`} />
      </button>
      {label}
    </label>
  );
}
