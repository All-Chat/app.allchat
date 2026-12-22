/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  RadioTower, Send, Users, CheckCircle2, XCircle, Ban, Loader2, Megaphone, Save, CalendarClock, Square, Play, BarChart3, Copy, Trash2, Pencil,
  Link2, MousePointerClick, Plus, X, FileEdit, Clock, Undo2, ExternalLink, PieChart, RefreshCw,
} from "lucide-react";
import { api, card, btn, input, Spinner, useToast, fmtDateTime, EmptyState } from "@/components/meta/MetaUI";
import { TelegramShell, useTelegramStatus, TelegramIcon } from "@/components/telegram/TelegramUI";
import RichComposer, { TgFormatted, AttachmentIcon, fmtSize, type TgAttachment } from "@/components/telegram/RichComposer";

type Btn = { type: "url" | "reply"; label: string; url: string };
type Broadcast = {
  id: string;
  text: string;
  media: { kind: TgAttachment["kind"]; name: string; fileName: string; size: number } | null;
  buttons: Btn[];
  clicks: number[];
  status: "draft" | "scheduled" | "sending" | "stopped" | "done" | "failed";
  scheduledAt: string | null;
  total: number;
  sent: number;
  failed: number;
  blocked: number;
  error: string;
  stopRequested: boolean;
  edit: { status: "editing" | "done"; done: number; failed: number; total: number; at: string | null } | null;
  createdByName: string;
  createdAt: string;
  finishedAt: string | null;
};
type Mode = "send" | "schedule";

const STATUS: Record<Broadcast["status"], { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-slate-100 text-slate-600" },
  scheduled: { label: "Scheduled", cls: "bg-sky-50 text-sky-700" },
  sending: { label: "Sending", cls: "bg-amber-50 text-amber-700" },
  stopped: { label: "Stopped", cls: "bg-orange-50 text-orange-700" },
  done: { label: "Sent", cls: "bg-emerald-50 text-emerald-700" },
  failed: { label: "Failed", cls: "bg-rose-50 text-rose-700" },
};
const TABS = [
  { id: "all", label: "All" },
  { id: "draft", label: "Drafts" },
  { id: "scheduled", label: "Scheduled" },
  { id: "sent", label: "Sent" },
] as const;
const SENT = ["sending", "stopped", "done", "failed"];

const toLocalInput = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

export default function TelegramBroadcastsPage() {
  const { status, loading } = useTelegramStatus();
  const [toastNode, toast] = useToast();
  const [list, setList] = useState<Broadcast[] | null>(null);
  const [reach, setReach] = useState(0);
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("all");

  // Composer
  const [editing, setEditing] = useState<Broadcast | null>(null);
  /** Editing a broadcast that was already sent: changes it for everyone who got it */
  const editingSent = !!editing && SENT.includes(editing.status);
  const [text, setText] = useState("");
  const [attachment, setAttachment] = useState<TgAttachment | null>(null);
  const [buttons, setButtons] = useState<Btn[]>([]);
  const [mode, setMode] = useState<Mode>("send");
  const [when, setWhen] = useState(() => toLocalInput(new Date(Date.now() + 60 * 60 * 1000)));
  const [now, setNow] = useState(() => Date.now());
  const [saving, setSaving] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [acting, setActing] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api("/api/telegram/broadcasts");
      setList(r.broadcasts);
      setReach(r.reach);
    } catch {
      setList((l) => l || []);
    }
    setNow(Date.now());
  }, []);

  const busy = !!list?.some((b) => b.status === "sending" || b.edit?.status === "editing" || (b.status === "scheduled" && !!b.scheduledAt && new Date(b.scheduledAt).getTime() <= now));

  // Opened from a report: /telegram/broadcasts?edit=<id>
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("edit");
    if (id && /^[a-f0-9]{24}$/.test(id)) setOpenId(id);
  }, []);

  useEffect(() => {
    if (!status?.connected) return;
    load();
    const iv = setInterval(load, busy ? 2500 : 15000);
    return () => clearInterval(iv);
  }, [status?.connected, load, busy]);

  const reset = () => {
    setEditing(null);
    setText("");
    setAttachment(null);
    setButtons([]);
    setMode("send");
    setConfirm(false);
    setWhen(toLocalInput(new Date(Date.now() + 60 * 60 * 1000)));
  };

  const edit = (b: Broadcast) => {
    setEditing(b);
    setText(b.text);
    setAttachment(b.media ? { name: b.media.name, kind: b.media.kind, fileName: b.media.fileName, size: b.media.size } : null);
    setButtons(b.buttons.map((x) => ({ ...x, url: x.url || "" })));
    setMode(b.status === "scheduled" ? "schedule" : "send");
    if (b.scheduledAt) setWhen(toLocalInput(new Date(b.scheduledAt)));
    setConfirm(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  useEffect(() => {
    if (!openId || !list) return;
    const b = list.find((x) => x.id === openId);
    if (b) edit(b);
    setOpenId(null);
    window.history.replaceState(null, "", "/telegram/broadcasts");
  }, [openId, list]);

  const payload = () => ({
    text,
    media: attachment ? { name: attachment.name, kind: attachment.kind, fileName: attachment.fileName } : null,
    buttons: buttons.filter((b) => b.label.trim()),
  });

  /** Change the text and buttons of a sent broadcast for everyone who got it */
  const updateSent = async () => {
    if (!editing) return;
    setSaving("update");
    try {
      await api(`/api/telegram/broadcasts/${editing.id}`, { method: "POST", json: { action: "edit_sent", text, buttons: buttons.filter((b) => b.label.trim()) } });
      toast(`Updating the message for ${editing.sent.toLocaleString()} ${editing.sent === 1 ? "person" : "people"}…`);
      reset();
      load();
      setTimeout(load, 3000); // the worker has started by then
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setSaving(null);
    }
  };

  /** what: "draft" (save), "send" (send now) or "schedule" */
  const submit = async (what: "draft" | "send" | "schedule") => {
    setSaving(what);
    try {
      const scheduledAt = what === "schedule" ? new Date(when).toISOString() : undefined;
      if (!editing) {
        await api("/api/telegram/broadcasts", { method: "POST", json: { action: what, scheduledAt, ...payload() } });
      } else {
        await api(`/api/telegram/broadcasts/${editing.id}`, { method: "PATCH", json: { ...payload(), scheduledAt } });
        if (what === "send") await api(`/api/telegram/broadcasts/${editing.id}`, { method: "POST", json: { action: "run" } });
        else if (what === "schedule") await api(`/api/telegram/broadcasts/${editing.id}`, { method: "POST", json: { action: "schedule", scheduledAt } });
        else if (editing.status === "scheduled") await api(`/api/telegram/broadcasts/${editing.id}`, { method: "POST", json: { action: "unschedule" } });
      }
      toast(
        what === "draft"
          ? "Saved as a draft. Send or schedule it whenever you're ready."
          : what === "schedule"
            ? `Scheduled for ${new Date(when).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}.`
            : `Sending to ${reach.toLocaleString()} ${reach === 1 ? "person" : "people"}…`
      );
      reset();
      load();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setSaving(null);
    }
  };

  const act = async (b: Broadcast, action: string, okMsg: string) => {
    setActing(`${b.id}:${action}`);
    try {
      if (action === "delete") await api(`/api/telegram/broadcasts/${b.id}`, { method: "DELETE" });
      else {
        const r = await api(`/api/telegram/broadcasts/${b.id}`, { method: "POST", json: { action } });
        if (action === "duplicate" && r.broadcast) edit(r.broadcast);
      }
      if (editing?.id === b.id && action === "delete") reset();
      toast(okMsg);
      load();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setActing(null);
    }
  };

  const tooLong = text.length > (attachment ? 1024 : 4096);
  const empty = !text.trim() && !attachment;
  const badButton = buttons.some((b) => b.label.trim() && b.type === "url" && !/^https?:\/\/\S+\.\S+/.test(b.url.trim()));
  const whenOk = new Date(when).getTime() > now + 60 * 1000;

  const inTab = (b: Broadcast, id: string) => id === "all" || (id === "sent" ? SENT.includes(b.status) : b.status === id);
  const shown = useMemo(() => (list || []).filter((b) => inTab(b, tab)), [list, tab]);
  const tabCount = (id: string) => (list || []).filter((b) => inTab(b, id)).length;

  return (
    <TelegramShell
      icon={RadioTower}
      title="Telegram Broadcasts"
      description="Send one message to everyone who has started your Telegram bot: offers, news or reminders. Save drafts, schedule them, add buttons and see who replied."
      status={status}
      loading={loading}
    >
      {toastNode}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          {/* Composer */}
          <div className={`${card} p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                {editing ? (
                  <>
                    <FileEdit className="h-4 w-4 text-sky-600" /> Editing {editingSent ? "sent broadcast" : editing.status === "scheduled" ? "scheduled broadcast" : "draft"}
                    <button onClick={reset} className="ml-1 text-xs font-semibold text-slate-400 hover:text-slate-700">
                      · Start a new one
                    </button>
                  </>
                ) : (
                  "New broadcast"
                )}
              </h3>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700">
                <Users className="h-3.5 w-3.5" /> Reaches {reach.toLocaleString()} {reach === 1 ? "person" : "people"}
              </span>
            </div>
            <div className="mt-3">
              <RichComposer
                value={text}
                onChange={(v) => {
                  setText(v);
                  setConfirm(false);
                }}
                attachment={attachment}
                onAttachment={(a) => {
                  setAttachment(a);
                  setConfirm(false);
                }}
                onError={(m) => toast(m, "error")}
                lockAttachment={editingSent}
                placeholder={"Hi {first_name} 👋\n*Weekend offer!* 20% off all cakes this Saturday and Sunday.\nUse code `CAKE20` — reply to this message to order."}
              />
            </div>

            <ButtonsEditor buttons={buttons} setButtons={setButtons} />

            {editingSent && editing ? (
              <div className="mt-4 rounded-xl bg-amber-50 p-3">
                <p className="text-xs text-amber-900">
                  This changes the message in the chats of the <b>{editing.sent.toLocaleString()}</b> {editing.sent === 1 ? "person" : "people"} who already got it. Text and buttons can change; the photo, video or file stays the same. Telegram shows a small “edited” label.
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                  <button onClick={reset} className={btn.ghost}>
                    Cancel
                  </button>
                  {!confirm ? (
                    <button onClick={() => setConfirm(true)} disabled={!!saving || empty || tooLong || badButton} className={btn.primary}>
                      <RefreshCw className="h-4 w-4" /> Update for everyone
                    </button>
                  ) : (
                    <span className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-700">Change it for {editing.sent.toLocaleString()} people?</span>
                      <button onClick={() => setConfirm(false)} className={btn.ghost}>
                        No
                      </button>
                      <button onClick={updateSent} disabled={!!saving} className={btn.primary}>
                        {saving === "update" ? <Spinner /> : <RefreshCw className="h-4 w-4" />} Yes, update
                      </button>
                    </span>
                  )}
                </div>
              </div>
            ) : (
            <div className="mt-4 rounded-xl bg-slate-50 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg bg-white p-0.5 ring-1 ring-slate-200">
                  {(
                    [
                      ["send", Send, "Send now"],
                      ["schedule", CalendarClock, "Schedule"],
                    ] as const
                  ).map(([m, Icon, label]) => (
                    <button
                      key={m}
                      onClick={() => {
                        setMode(m);
                        setConfirm(false);
                        setNow(Date.now());
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${mode === m ? "bg-slate-900 text-white" : "text-slate-500 hover:text-slate-800"}`}
                    >
                      <Icon className="h-3.5 w-3.5" /> {label}
                    </button>
                  ))}
                </div>
                {mode === "schedule" && (
                  <input
                    type="datetime-local"
                    value={when}
                    min={toLocalInput(new Date(now + 2 * 60 * 1000))}
                    onChange={(e) => {
                      setWhen(e.target.value);
                      setNow(Date.now());
                    }}
                    className={`${input} w-auto py-1.5 text-xs ${whenOk ? "" : "border-rose-300"}`}
                  />
                )}
                {mode === "schedule" && !whenOk && <span className="text-[11px] text-rose-600">Pick a time at least a minute from now.</span>}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <button onClick={() => submit("draft")} disabled={!!saving || empty || tooLong || badButton} className={btn.secondary}>
                  {saving === "draft" ? <Spinner /> : <Save className="h-4 w-4" />} {editing ? "Save as draft" : "Save as draft"}
                </button>
                {mode === "schedule" ? (
                  <button onClick={() => submit("schedule")} disabled={!!saving || empty || tooLong || badButton || !whenOk} className={btn.primary}>
                    {saving === "schedule" ? <Spinner /> : <CalendarClock className="h-4 w-4" />} {editing?.status === "scheduled" ? "Update schedule" : "Schedule"}
                  </button>
                ) : !confirm ? (
                  <button onClick={() => setConfirm(true)} disabled={!!saving || empty || tooLong || badButton || !reach || busy} className={btn.primary}>
                    <Send className="h-4 w-4" /> Send now
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-600">Send to {reach.toLocaleString()} now?</span>
                    <button onClick={() => setConfirm(false)} className={btn.ghost}>
                      Cancel
                    </button>
                    <button onClick={() => submit("send")} disabled={!!saving} className={btn.primary}>
                      {saving === "send" ? <Spinner /> : <Send className="h-4 w-4" />} Yes, send
                    </button>
                  </div>
                )}
              </div>
              {busy && mode === "send" && <p className="mt-2 text-xs text-amber-700">A broadcast is sending right now. Save this as a draft, schedule it, or wait for it to finish.</p>}
              {!reach && list !== null && <p className="mt-2 text-xs text-slate-500">Nobody has started your bot yet. Share your bot link from Bot Settings.</p>}
            </div>
            )}
          </div>

          {/* List */}
          <div className={card}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
              <h3 className="flex items-center gap-3 text-sm font-bold text-slate-900">
                Your broadcasts
                <Link href="/telegram/broadcasts/reports" className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100">
                  <PieChart className="h-3.5 w-3.5" /> All reports
                </Link>
              </h3>
              <div className="flex gap-1">
                {TABS.map((t) => (
                  <button key={t.id} onClick={() => setTab(t.id)} className={`rounded-full px-3 py-1 text-xs font-semibold ${tab === t.id ? "bg-slate-900 text-white" : "text-slate-500 hover:bg-slate-100"}`}>
                    {t.label}
                    {tabCount(t.id) ? <span className="opacity-70"> · {tabCount(t.id)}</span> : null}
                  </button>
                ))}
              </div>
            </div>
            {list === null ? (
              <div className="flex justify-center py-10 text-slate-400">
                <Spinner />
              </div>
            ) : shown.length === 0 ? (
              <EmptyState icon={Megaphone} title={tab === "draft" ? "No drafts" : tab === "scheduled" ? "Nothing scheduled" : "No broadcasts yet"} text="Your drafts, scheduled and sent broadcasts show up here." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {shown.map((b) => (
                  <Row key={b.id} b={b} acting={acting} act={act} edit={edit} editingId={editing?.id} />
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Phone preview */}
        <div className={`${card} h-fit p-5 lg:sticky lg:top-6`}>
          <h3 className="text-sm font-bold text-slate-900">Preview</h3>
          <p className="text-xs text-slate-500">How it looks in Telegram. Variables show a sample person (Riya Sharma).</p>
          <div className="mx-auto mt-4 w-full max-w-[300px] overflow-hidden rounded-[1.75rem] border-[6px] border-slate-800 bg-[#cfe3f2]">
            <div className="flex items-center gap-2 bg-white px-3 py-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#229ED9] text-white">
                <TelegramIcon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">{status?.bot?.firstName || "Your bot"}</p>
                <p className="text-[11px] text-slate-400">bot</p>
              </div>
            </div>
            <div className="min-h-[300px] p-3">
              {!empty ? (
                <div className="max-w-[92%]">
                  <div className="overflow-hidden rounded-2xl rounded-tl-md bg-white text-sm text-slate-900 shadow-sm">
                    {attachment?.localUrl && (attachment.kind === "photo" || attachment.kind === "animation") && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={attachment.localUrl} alt="" className="max-h-64 w-full object-cover" />
                    )}
                    {attachment?.localUrl && attachment.kind === "video" && <video src={attachment.localUrl} muted autoPlay loop playsInline className="max-h-64 w-full bg-black object-cover" />}
                    {attachment && (!attachment.localUrl || attachment.kind === "document") && (
                      <div className="flex items-center gap-2.5 px-3 pt-2.5">
                        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#229ED9] text-white">
                          <AttachmentIcon kind={attachment.kind} className="h-5 w-5" />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-semibold">{attachment.fileName}</span>
                          <span className="text-[11px] text-slate-400">{fmtSize(attachment.size)}</span>
                        </span>
                      </div>
                    )}
                    <div className="px-3 py-2">
                      {text.trim() && <TgFormatted text={text} />}
                      <p className="mt-0.5 text-right text-[10px] text-slate-400">{new Date(now).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</p>
                    </div>
                  </div>
                  {buttons.filter((x) => x.label.trim()).length > 0 && (
                    <div className="mt-1 space-y-1">
                      {buttons
                        .filter((x) => x.label.trim())
                        .map((x, i) => (
                          <div key={i} className="relative rounded-lg bg-white/70 px-3 py-2 text-center text-[13px] font-medium text-[#168acd] backdrop-blur">
                            {x.label}
                            {x.type === "url" && <ExternalLink className="absolute right-1.5 top-1.5 h-3 w-3" />}
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              ) : (
                <p className="pt-24 text-center text-xs text-slate-500">Start typing to see your message here.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </TelegramShell>
  );
}

/* ------------------------------ Buttons under the message ------------------------------ */

function ButtonsEditor({ buttons, setButtons }: { buttons: Btn[]; setButtons: (b: Btn[]) => void }) {
  const set = (i: number, patch: Partial<Btn>) => setButtons(buttons.map((b, k) => (k === i ? { ...b, ...patch } : b)));
  const add = (type: Btn["type"]) => setButtons([...buttons, { type, label: "", url: type === "url" ? "https://" : "" }]);
  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-slate-600">
          Buttons <span className="font-normal text-slate-400">(optional, up to 8)</span>
        </p>
        {buttons.length < 8 && (
          <div className="flex gap-1.5">
            <button type="button" onClick={() => add("url")} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:border-sky-200 hover:bg-sky-50 hover:text-sky-700">
              <Plus className="h-3 w-3" /> Link button
            </button>
            <button type="button" onClick={() => add("reply")} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:border-sky-200 hover:bg-sky-50 hover:text-sky-700">
              <Plus className="h-3 w-3" /> Reply button
            </button>
          </div>
        )}
      </div>
      {buttons.length === 0 ? (
        <p className="mt-1.5 text-[11px] text-slate-400">Link buttons open a website (shop, menu, booking). Reply buttons are tapped (e.g. “Yes, I&apos;m interested”), and each tap shows in the report and the inbox.</p>
      ) : (
        <div className="mt-2 space-y-2">
          {buttons.map((b, i) => {
            const urlBad = b.type === "url" && b.label.trim() && !/^https?:\/\/\S+\.\S+/.test(b.url.trim());
            return (
              <div key={i} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2">
                <span className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold ${b.type === "url" ? "bg-sky-50 text-sky-700" : "bg-violet-50 text-violet-700"}`}>
                  {b.type === "url" ? <Link2 className="h-3 w-3" /> : <MousePointerClick className="h-3 w-3" />} {b.type === "url" ? "Link" : "Reply"}
                </span>
                <input value={b.label} maxLength={64} onChange={(e) => set(i, { label: e.target.value })} placeholder={b.type === "url" ? "Button text, e.g. Order now" : "Button text, e.g. Yes, I'm interested"} className={`${input} min-w-[160px] flex-1 py-1.5 text-xs`} />
                {b.type === "url" && (
                  <input value={b.url} onChange={(e) => set(i, { url: e.target.value })} placeholder="https://yourshop.com" className={`${input} min-w-[180px] flex-1 py-1.5 text-xs ${urlBad ? "border-rose-300" : ""}`} />
                )}
                <button type="button" onClick={() => setButtons(buttons.filter((_, k) => k !== i))} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove button">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ One broadcast in the list ------------------------------ */

function Row({
  b,
  acting,
  act,
  edit,
  editingId,
}: {
  b: Broadcast;
  acting: string | null;
  act: (b: Broadcast, action: string, ok: string) => void;
  edit: (b: Broadcast) => void;
  editingId?: string;
}) {
  const [sure, setSure] = useState<string | null>(null);
  const done = b.sent + b.failed + b.blocked;
  const pct = b.total ? Math.min(100, Math.round((done / b.total) * 100)) : 0;
  const is = (a: string) => acting === `${b.id}:${a}`;
  const taps = (b.clicks || []).reduce((n, x) => n + (x || 0), 0);
  const small = "inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition disabled:opacity-50";

  return (
    <li className={`px-5 py-4 ${editingId === b.id ? "bg-sky-50/50" : ""}`}>
      <div className="min-w-0">
        <div className="mb-1 flex flex-wrap items-center gap-1.5">
          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${STATUS[b.status].cls}`}>
            {b.status === "sending" && <Loader2 className="h-3 w-3 animate-spin" />}
            {b.status === "scheduled" && <Clock className="h-3 w-3" />}
            {STATUS[b.status].label}
            {b.status === "sending" ? ` ${pct}%` : ""}
          </span>
          {b.media && (
            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
              <AttachmentIcon kind={b.media.kind} className="h-3 w-3" /> {b.media.fileName}
            </span>
          )}
          {b.buttons.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-md bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700">
              <MousePointerClick className="h-3 w-3" /> {b.buttons.length} button{b.buttons.length > 1 ? "s" : ""}
            </span>
          )}
        </div>
        {b.text ? (
          <p className="line-clamp-2 text-sm text-slate-800">
            <TgFormatted text={b.text} sample={false} />
          </p>
        ) : (
          <p className="text-sm italic text-slate-400">No text</p>
        )}
      </div>

      {b.status === "sending" && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-sky-500 transition-all" style={{ width: `${pct}%` }} />
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
        {b.status === "scheduled" && b.scheduledAt && (
          <span className="inline-flex items-center gap-1 font-semibold text-sky-700">
            <CalendarClock className="h-3.5 w-3.5" /> Goes out {fmtDateTime(b.scheduledAt)}
          </span>
        )}
        {SENT.includes(b.status) && (
          <>
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" /> {b.sent.toLocaleString()} delivered
            </span>
            {b.blocked > 0 && (
              <span className="inline-flex items-center gap-1" title="These people stopped or blocked your bot">
                <Ban className="h-3.5 w-3.5" /> {b.blocked.toLocaleString()} blocked
              </span>
            )}
            {b.failed > 0 && (
              <span className="inline-flex items-center gap-1 text-rose-600">
                <XCircle className="h-3.5 w-3.5" /> {b.failed.toLocaleString()} failed
              </span>
            )}
            {taps > 0 && (
              <span className="inline-flex items-center gap-1 text-violet-700">
                <MousePointerClick className="h-3.5 w-3.5" /> {taps.toLocaleString()} taps
              </span>
            )}
            <span>of {b.total.toLocaleString()}</span>
          </>
        )}
        <span>
          {b.status === "draft" ? "Saved" : "Created"} {fmtDateTime(b.createdAt)}
          {b.createdByName ? ` · by ${b.createdByName}` : ""}
        </span>
      </div>
      {b.error && <p className="mt-1.5 text-xs text-orange-700">{b.error}</p>}
      {b.edit?.status === "editing" && (
        <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
          <Loader2 className="h-3 w-3 animate-spin" /> Updating for everyone… {b.edit.done.toLocaleString()} of {b.edit.total.toLocaleString()}
        </p>
      )}
      {b.edit?.status === "done" && (
        <p className="mt-1.5 text-xs text-slate-500">
          ✏️ Edited {b.edit.at ? fmtDateTime(b.edit.at) : ""} · updated for {b.edit.done.toLocaleString()} {b.edit.done === 1 ? "person" : "people"}
          {b.edit.failed ? ` · ${b.edit.failed.toLocaleString()} couldn't be updated` : ""}
        </p>
      )}

      {/* Actions */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {(b.status === "draft" || b.status === "scheduled" || (["done", "stopped", "failed"].includes(b.status) && b.sent > 0)) && (
          <button
            onClick={() => edit(b)}
            disabled={b.edit?.status === "editing"}
            title={SENT.includes(b.status) ? "Change the text or buttons for everyone who got it" : undefined}
            className={`${small} bg-slate-100 text-slate-700 hover:bg-slate-200`}
          >
            <Pencil className="h-3.5 w-3.5" /> Edit
          </button>
        )}
        {(b.status === "draft" || b.status === "scheduled") &&
          (sure === "run" ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2 py-1 text-xs">
              <span className="font-semibold text-emerald-800">Send now to everyone?</span>
              <button onClick={() => setSure(null)} className="font-semibold text-slate-500 hover:underline">
                No
              </button>
              <button onClick={() => act(b, "run", "Sending now…")} disabled={is("run")} className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 font-semibold text-white">
                {is("run") ? <Spinner className="h-3 w-3" /> : <Send className="h-3 w-3" />} Yes
              </button>
            </span>
          ) : (
            <button onClick={() => setSure("run")} className={`${small} bg-emerald-600 text-white hover:bg-emerald-700`}>
              <Play className="h-3.5 w-3.5" /> Send now
            </button>
          ))}
        {b.status === "scheduled" && (
          <button onClick={() => act(b, "unschedule", "Moved back to drafts.")} disabled={is("unschedule")} className={`${small} bg-slate-100 text-slate-700 hover:bg-slate-200`}>
            {is("unschedule") ? <Spinner className="h-3.5 w-3.5" /> : <Undo2 className="h-3.5 w-3.5" />} Unschedule
          </button>
        )}
        {b.status === "sending" && (
          <button onClick={() => act(b, "stop", "Stopping… people already reached keep the message.")} disabled={is("stop") || b.stopRequested} className={`${small} bg-rose-600 text-white hover:bg-rose-700`}>
            {is("stop") || b.stopRequested ? <Spinner className="h-3.5 w-3.5" /> : <Square className="h-3.5 w-3.5" />} {b.stopRequested ? "Stopping…" : "Stop"}
          </button>
        )}
        {b.status === "stopped" && (
          <button onClick={() => act(b, "run", "Resuming: sending to the people not reached yet…")} disabled={is("run")} className={`${small} bg-emerald-600 text-white hover:bg-emerald-700`}>
            {is("run") ? <Spinner className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />} Resume ({Math.max(0, b.total - done).toLocaleString()} left)
          </button>
        )}
        {SENT.includes(b.status) && (
          <Link href={`/telegram/broadcasts/${b.id}`} className={`${small} bg-sky-600 text-white hover:bg-sky-700`}>
            <BarChart3 className="h-3.5 w-3.5" /> Report
          </Link>
        )}
        {(
          <button onClick={() => act(b, "duplicate", "Copied into a new draft. Change it and send.")} disabled={is("duplicate")} className={`${small} bg-slate-100 text-slate-700 hover:bg-slate-200`}>
            {is("duplicate") ? <Spinner className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} Duplicate
          </button>
        )}
        {b.status !== "sending" &&
          (sure === "delete" ? (
            <span className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-rose-50 px-2 py-1 text-xs">
              <span className="font-semibold text-rose-700">Delete{["done", "stopped", "failed"].includes(b.status) ? " from this list (messages already sent stay)" : ""}?</span>
              <button onClick={() => setSure(null)} className="font-semibold text-slate-500 hover:underline">
                No
              </button>
              <button onClick={() => act(b, "delete", "Deleted.")} disabled={is("delete")} className="rounded-md bg-rose-600 px-2 py-1 font-semibold text-white">
                Yes
              </button>
            </span>
          ) : (
            <button onClick={() => setSure("delete")} className={`${small} ml-auto text-rose-600 hover:bg-rose-50`}>
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </button>
          ))}
      </div>
    </li>
  );
}
