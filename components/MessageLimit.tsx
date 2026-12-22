"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, Clock, Info, Loader2, X } from "lucide-react";
import type { LimitCheck, MessageLimit as Limit } from "@/lib/message-limit";

/** Loads the daily limit of all my numbers once, then every minute. */
export function useMessageLimits(enabled = true) {
  const [limits, setLimits] = useState<Record<string, Limit> | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let stop = false;
    const load = async () => {
      try {
        const res = await fetch("/api/user/message-limit");
        const data = await res.json();
        if (!stop && data.success) setLimits(Object.fromEntries((data.numbers as Limit[]).map((n) => [n.phoneNumberId, n])));
        else if (!stop) setLimits((prev) => prev || {});
      } catch {
        if (!stop) setLimits((prev) => prev || {});
      }
    };
    load();
    const timer = setInterval(() => document.visibilityState === "visible" && load(), 60_000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [enabled]);
  return limits;
}

const n = (v: number) => v.toLocaleString("en-IN");

/** "today, 4:10 pm" / "tomorrow, 9:00 am" */
export function whenText(iso: string) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const day = d.toDateString() === new Date().toDateString() ? "today" : d.toDateString() === tomorrow.toDateString() ? "tomorrow" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return `${day}, ${time}`;
}

/** Red = 10% or less left, amber = 25% or less left. */
export function limitLevel(d?: Limit): "ok" | "medium" | "low" {
  if (!d || d.limit === null || d.left === null) return "ok";
  const share = d.left / d.limit;
  return share <= 0.1 ? "low" : share <= 0.25 ? "medium" : "ok";
}

export default function MessageLimit({ data, loading }: { data?: Limit; loading?: boolean }) {
  if (!data) return <p className="text-xs text-slate-400">{loading ? "Checking today's message limit…" : "Message limit not available"}</p>;

  const pct = data.limit ? Math.min(100, (data.used / data.limit) * 100) : 0;
  const level = limitLevel(data);
  const bar = { low: "bg-red-500", medium: "bg-amber-500", ok: "bg-emerald-500" }[level];
  const text = { low: "text-red-600", medium: "text-amber-600", ok: "text-emerald-700" }[level];

  return (
    <div title="WhatsApp counts different people you message first (with a template) in the last 24 hours. Replies inside an open chat are not counted.">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Daily message limit</p>
        <p className="text-xs font-bold text-gray-700 tabular-nums">
          {n(data.used)} / {data.unlimited ? "Unlimited" : data.limit === null ? "?" : n(data.limit)}
        </p>
      </div>
      {data.limit !== null && (
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-gray-200" role="progressbar" aria-label="Daily message limit used" aria-valuemin={0} aria-valuemax={data.limit} aria-valuenow={Math.min(data.used, data.limit)}>
          <div className={`h-full rounded-full ${bar}`} style={{ width: `${pct}%` }} />
        </div>
      )}
      <p className={`mt-1.5 flex items-center gap-1 text-xs font-semibold ${data.limit === null ? "text-gray-500" : text}`}>
        {level === "low" && <AlertTriangle size={13} className="shrink-0" />}
        {data.unlimited
          ? "No daily limit on this number"
          : data.limit === null
            ? "Sent in the last 24 hours. Meta did not share the limit."
            : data.left === 0
              ? "Limit reached. You can't start new chats right now."
              : `${level === "low" ? "Very low: only " : ""}${n(data.left!)} messages left`}
      </p>
      {data.limit !== null && <ResetTime data={data} />}
      <LimitNote className="mt-2 border-t border-gray-200 pt-2" />
    </div>
  );
}

/** "Why don't the two numbers match?": closed until clicked. */
export function LimitNote({ className = "" }: { className?: string }) {
  return (
    <details className={`group text-xs text-slate-600 ${className}`}>
      <summary className="flex cursor-pointer list-none items-center gap-1.5 font-semibold text-slate-600 hover:text-slate-900 [&::-webkit-details-marker]:hidden">
        <Info size={14} className="shrink-0 text-sky-600" />
        <span className="flex-1">Why is my campaign total higher than the limit used?</span>
        <ChevronDown size={14} className="shrink-0 transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-2 space-y-2 leading-relaxed">
        <p>This is normal. <b>Campaigns count messages. The daily limit counts different people.</b> The numbers can differ because:</p>
        <ul className="list-disc space-y-1 pl-4">
          <li><b>Same person, two campaigns:</b> campaigns show 2 messages, but the limit uses only 1.</li>
          <li><b>Open chat:</b> if the person messaged you in the 24 hours before you sent, it does not use the limit.</li>
          <li><b>Failed messages:</b> they are in the campaign total, but do not use the limit.</li>
          <li><b>Older campaigns:</b> the limit only looks at the last 24 hours.</li>
        </ul>
        <p><b>To compare:</b> add sent, delivered, read and replied for campaigns from the last 24 hours. Leave out failed.</p>
        <p className="text-slate-500">WhatsApp does not share how much is used, so AllChat counts it from your messages. WhatsApp&apos;s own count can be slightly different.</p>
      </div>
    </details>
  );
}

function ResetTime({ data }: { data: Limit }) {
  if (!data.firstBackAt || !data.allBackAt) return <p className="mt-1 text-[11px] text-gray-500">Nothing used in the last 24 hours. Full limit available.</p>;
  const same = data.firstBackAt === data.allBackAt;
  return (
    <p className="mt-1 flex items-start gap-1 text-[11px] text-gray-500" title="WhatsApp has no fixed reset time. Each message comes back 24 hours after it was sent.">
      <Clock size={12} className="mt-0.5 shrink-0" />
      <span>
        {!same && <>Starts coming back <b className="text-gray-700">{whenText(data.firstBackAt)}</b>. </>}
        Full reset <b className="text-gray-700">{whenText(data.allBackAt)}</b> if you send nothing more.
      </span>
    </p>
  );
}

/** Red box shown only when a number is almost out of messages. */
export function LowLimitAlert({ limits, className = "" }: { limits: Record<string, Limit> | null; className?: string }) {
  const low = Object.values(limits || {}).filter((d) => limitLevel(d) === "low");
  if (!low.length) return null;
  return (
    <div role="alert" className={`rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-800 ${className}`}>
      {low.map((d) => (
        <p key={d.phoneNumberId} className="flex items-start gap-2">
          <AlertTriangle size={17} className="mt-0.5 shrink-0" />
          <span>
            <b>{d.left ? `Only ${n(d.left)} messages left today` : "Daily message limit reached"}</b> on {d.name} ({n(d.used)} of {n(d.limit!)} used).
            {d.firstBackAt && <> Starts coming back {whenText(d.firstBackAt)}.</>}
          </span>
        </p>
      ))}
    </div>
  );
}

/** Asks the server if this many people fit in what is left of the limit. */
export async function checkSend(body: { campaignId: string } | { phones: string[] }): Promise<LimitCheck | null> {
  try {
    const res = await fetch("/api/user/message-limit/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json();
    return data.success ? data.check : null;
  } catch {
    return null; // the server checks again when the campaign starts
  }
}

function CheckText({ check }: { check: LimitCheck }) {
  return (
    <>
      <span className="block">{check.message}</span>
      {check.reserved > 0 && <span className="mt-1 block text-xs">{n(check.reserved)} messages are kept for your other running campaigns.</span>}
      {check.status === "over" && (
        <span className="mt-1 block text-xs">
          {check.enoughAt ? `Enough will be back ${whenText(check.enoughAt)}, if you send nothing else.` : check.limit !== null && check.need > check.limit ? `This is more than your whole daily limit of ${n(check.limit)}, so split it into smaller campaigns.` : "Try again after your other campaigns finish and the limit comes back."}
        </span>
      )}
    </>
  );
}

/** On the create/edit campaign page: updates as people are added or removed. */
export function CampaignLimitNotice({ phones }: { phones: string[] }) {
  const [result, setResult] = useState<{ phones: string[]; check: LimitCheck | null } | null>(null);
  useEffect(() => {
    if (!phones.length) return;
    let stop = false;
    const timer = setTimeout(async () => {
      const check = await checkSend({ phones });
      if (!stop) setResult({ phones, check });
    }, 600);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [phones]);

  if (!phones.length) return null;
  if (result?.phones !== phones) return <p className="flex items-center gap-2 text-xs text-slate-400"><Loader2 size={13} className="animate-spin" /> Checking your daily limit…</p>;
  const c = result.check;
  if (!c || c.status === "unknown" || c.limit === null) return null;
  if (c.status === "ok")
    return (
      <p className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
        <CheckCircle2 size={15} className="shrink-0" /> Fits in your daily limit. {n(c.leftAfter)} of {n(c.limit)} will be left after this campaign.
      </p>
    );
  const over = c.status === "over";
  return (
    <div role="alert" className={`flex items-start gap-2 rounded-xl border p-3.5 text-sm ${over ? "border-red-300 bg-red-50 text-red-800" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
      <AlertTriangle size={17} className="mt-0.5 shrink-0" />
      <div>
        <b>{over ? "Too many people for today's limit" : "Your limit is getting low"}</b>
        <CheckText check={c} />
        {over && <span className="mt-1 block text-xs">You can save it now, but it will not start until there is enough limit.</span>}
      </div>
    </div>
  );
}

/** Before starting a campaign: an error when it doesn't fit, a warning when it leaves almost nothing. */
export function LimitDialog({ check, onClose, onContinue }: { check: LimitCheck; onClose: () => void; onContinue: () => void }) {
  const over = check.status === "over";
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div role="alertdialog" aria-modal="true" aria-label={over ? "Not enough daily limit" : "Low daily limit"} onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-start gap-3">
          <span className={`rounded-xl p-2.5 ${over ? "bg-red-100 text-red-600" : "bg-amber-100 text-amber-600"}`}><AlertTriangle size={20} /></span>
          <div className="flex-1 text-sm text-slate-600">
            <h3 className="mb-1 text-base font-bold text-slate-900">{over ? "Too many people for today's limit" : "Your limit is getting low"}</h3>
            <CheckText check={check} />
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className={`rounded-xl px-4 py-2 text-sm font-bold ${over ? "bg-slate-900 text-white hover:bg-slate-700" : "text-slate-600 hover:bg-slate-100"}`}>{over ? "OK" : "Cancel"}</button>
          {!over && <button onClick={onContinue} className="rounded-xl bg-amber-500 px-4 py-2 text-sm font-bold text-white hover:bg-amber-600">Send anyway</button>}
        </div>
      </div>
    </div>
  );
}
