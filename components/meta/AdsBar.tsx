/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useEffect, useState } from "react";
import { MetaStatus } from "./MetaUI";

export const PRESETS: [string, string][] = [
  ["today", "Today"],
  ["yesterday", "Yesterday"],
  ["last_7d", "Last 7 days"],
  ["last_14d", "Last 14 days"],
  ["last_30d", "Last 30 days"],
  ["this_month", "This month"],
  ["last_month", "Last month"],
  ["maximum", "Lifetime"],
];

/** The chosen ad account, remembered in the browser. */
export function useAdAccount(status: MetaStatus | null) {
  const [act, setAct] = useState<string | null>(null);
  useEffect(() => {
    if (!status || act) return;
    const saved = typeof window !== "undefined" ? localStorage.getItem("allchat:meta-act") : null;
    const ok = status.adAccounts.find((a) => a.id === saved);
    setAct(ok ? ok.id : status.defaultAdAccountId || status.adAccounts[0]?.id || null);
  }, [status, act]);
  const choose = (id: string) => {
    setAct(id);
    localStorage.setItem("allchat:meta-act", id);
  };
  const account = status?.adAccounts.find((a) => a.id === act) || null;
  return { act, setAct: choose, account };
}

export function AdAccountPicker({ status, act, onChange }: { status: MetaStatus; act: string | null; onChange: (id: string) => void }) {
  if (status.adAccounts.length <= 1) return null;
  return (
    <select
      value={act || ""}
      onChange={(e) => onChange(e.target.value)}
      className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 focus:border-emerald-400 focus:outline-none"
    >
      {status.adAccounts.map((a) => (
        <option key={a.id} value={a.id}>
          {a.name} ({a.currency})
        </option>
      ))}
    </select>
  );
}

export function PresetPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 focus:border-emerald-400 focus:outline-none"
    >
      {PRESETS.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}

export const OBJECTIVE_LABEL: Record<string, string> = {
  OUTCOME_TRAFFIC: "Traffic",
  OUTCOME_AWARENESS: "Awareness",
  OUTCOME_ENGAGEMENT: "Engagement",
  OUTCOME_LEADS: "Leads",
  OUTCOME_SALES: "Sales",
  OUTCOME_APP_PROMOTION: "App promotion",
  LINK_CLICKS: "Traffic",
  CONVERSIONS: "Conversions",
  LEAD_GENERATION: "Leads",
  MESSAGES: "Messages",
  POST_ENGAGEMENT: "Engagement",
  REACH: "Reach",
  BRAND_AWARENESS: "Awareness",
  VIDEO_VIEWS: "Video views",
};

export function effective(s: string): { label: string; cls: string } {
  const m: Record<string, [string, string]> = {
    ACTIVE: ["Active", "bg-emerald-50 text-emerald-700"],
    PAUSED: ["Paused", "bg-slate-100 text-slate-600"],
    CAMPAIGN_PAUSED: ["Paused", "bg-slate-100 text-slate-600"],
    ADSET_PAUSED: ["Ad set paused", "bg-slate-100 text-slate-600"],
    IN_PROCESS: ["Processing", "bg-sky-50 text-sky-700"],
    PENDING_REVIEW: ["In review", "bg-amber-50 text-amber-700"],
    PREAPPROVED: ["Approved", "bg-emerald-50 text-emerald-700"],
    DISAPPROVED: ["Rejected", "bg-rose-50 text-rose-700"],
    WITH_ISSUES: ["Has issues", "bg-rose-50 text-rose-700"],
    PENDING_BILLING_INFO: ["Add payment method", "bg-rose-50 text-rose-700"],
    ARCHIVED: ["Archived", "bg-slate-100 text-slate-500"],
  };
  const [label, cls] = m[s] || [s?.replace(/_/g, " ").toLowerCase() || "—", "bg-slate-100 text-slate-600"];
  return { label, cls };
}
