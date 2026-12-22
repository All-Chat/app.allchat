/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardList, Download, RefreshCw, AlertTriangle, Kanban, CheckCircle2, Search, Settings2, ListChecks } from "lucide-react";
import { MetaPage, useMetaStatus, useToast, api, card, btn, input, Spinner, EmptyState, timeAgo, fmtNum } from "@/components/meta/MetaUI";
import { FacebookIcon } from "@/components/meta/BrandIcons";

export default function LeadFormsPage() {
  const { status, loading } = useMetaStatus();
  const [toast, show] = useToast();
  const [forms, setForms] = useState<any[] | null>(null);
  const [errors, setErrors] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState<any | null>(null);
  const [stages, setStages] = useState<any[]>([]);
  const [pulling, setPulling] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [onlyActive, setOnlyActive] = useState(true);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const [f, s] = await Promise.all([api("/api/meta/leads/forms"), api("/api/meta/leads/settings")]);
      setForms(f.forms);
      setErrors(f.errors);
      setSettings(s.settings);
      setStages(s.stages);
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setBusy(false);
    }
  }, [show]);

  useEffect(() => {
    if (status?.connected) load();
  }, [status, load]);

  const pull = async (f: any) => {
    setPulling(f.id);
    try {
      const r = await api("/api/meta/leads", { method: "POST", json: { action: "pull", pageId: f.pageId, formId: f.id } });
      show(r.added ? `${r.added} new lead(s) downloaded from "${f.name}".` : `No new leads — all ${r.total} already in AllChat.`);
      load();
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setPulling(null);
    }
  };

  const setStage = async (formId: string, stageId: string) => {
    const formStages = { ...(settings.formStages || {}) };
    if (stageId) formStages[formId] = stageId;
    else delete formStages[formId];
    try {
      const r = await api("/api/meta/leads/settings", { method: "PUT", json: { ...settings, formStages } });
      setSettings(r.settings);
      show(stageId ? "New leads from this form will go to that stage." : "This form now uses the default stage.");
    } catch (e: any) {
      show(e.message, "error");
    }
  };

  const shown = (forms || []).filter((f) => (!onlyActive || f.status === "ACTIVE") && (!q || f.name.toLowerCase().includes(q.toLowerCase()) || f.pageName.toLowerCase().includes(q.toLowerCase())));
  const defaultStage = stages.find((s) => s.id === settings?.defaultLeadTypeId);

  return (
    <MetaPage
      icon={ClipboardList}
      title="Lead Forms"
      description="Instant forms on your Facebook Pages. Choose which pipeline stage each form's leads go to."
      status={status}
      loading={loading}
      need="leads"
      permission="manageLeads"
      actions={
        <>
          <Link href="/lead-ads/settings" className={btn.secondary}>
            <Settings2 className="h-4 w-4" /> Sync settings
          </Link>
          <button onClick={load} disabled={busy} className={btn.secondary}>
            {busy ? <Spinner /> : <RefreshCw className="h-4 w-4" />} Refresh
          </button>
        </>
      }
    >
      {toast}
      {settings && !settings.defaultLeadTypeId && Object.keys(settings.formStages || {}).length === 0 && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="flex-1">Leads are saved, but they can&apos;t go into your Lead Pipeline until you pick a stage — below per form, or a default in Sync Settings.</span>
          <Link href="/lead-ads/settings" className="font-semibold underline">
            Set default
          </Link>
        </div>
      )}
      {errors.map((e) => (
        <p key={e.page} className="flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
          <AlertTriangle className="h-4 w-4" /> {e.page}: {e.error}
        </p>
      ))}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[240px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search forms or Pages" className={`${input} pl-9`} />
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={onlyActive} onChange={(e) => setOnlyActive(e.target.checked)} className="h-4 w-4 accent-emerald-600" /> Active forms only
        </label>
      </div>

      {forms === null ? (
        <div className={`${card} flex justify-center py-16`}>
          <Spinner className="h-6 w-6 text-emerald-600" />
        </div>
      ) : shown.length === 0 ? (
        <div className={card}>
          <EmptyState
            icon={ClipboardList}
            title={forms.length ? "No forms match" : "No instant forms yet"}
            text={forms.length ? undefined : "Create an instant form in Meta Business Suite → All tools → Instant forms, or while creating a Leads campaign."}
            action={
              !forms.length && (
                <a href="https://business.facebook.com/latest/instant_forms" target="_blank" rel="noreferrer" className={btn.secondary}>
                  Open Instant Forms in Meta
                </a>
              )
            }
          />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {shown.map((f) => {
            const mapped = settings?.formStages?.[f.id] || "";
            return (
              <div key={f.id} className={`${card} flex flex-col p-5`}>
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#1877F2]">
                    <ListChecks className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-slate-900">{f.name}</p>
                    <p className="flex items-center gap-1.5 text-xs text-slate-500">
                      <FacebookIcon className="h-3 w-3 text-[#1877F2]" /> {f.pageName} · created {timeAgo(f.createdAt)}
                    </p>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${f.status === "ACTIVE" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                    {f.status === "ACTIVE" ? "Active" : f.status?.toLowerCase()}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <Box k="Leads in Meta" v={f.metaLeads == null ? "—" : fmtNum(f.metaLeads)} />
                  <Box k="In AllChat" v={fmtNum(f.stored)} />
                  <Box k="Last lead" v={f.lastLeadAt ? timeAgo(f.lastLeadAt) : "—"} />
                </div>

                {f.questions?.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1">
                    {f.questions.slice(0, 6).map((qq: string) => (
                      <span key={qq} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
                        {qq}
                      </span>
                    ))}
                    {f.questions.length > 6 && <span className="text-[11px] text-slate-400">+{f.questions.length - 6}</span>}
                  </div>
                )}

                <div className="mt-auto flex flex-wrap items-end gap-2 pt-4">
                  <div className="min-w-[180px] flex-1">
                    <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                      <Kanban className="h-3 w-3" /> Pipeline stage
                    </label>
                    <select value={mapped} onChange={(e) => setStage(f.id, e.target.value)} className={`${input} py-2`}>
                      <option value="">{defaultStage ? `Default (${defaultStage.name})` : "Default — not set"}</option>
                      {stages.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button onClick={() => pull(f)} disabled={!!pulling} className={btn.secondary} title="Download leads already in Meta (up to 500 newest)">
                    {pulling === f.id ? <Spinner /> : <Download className="h-4 w-4" />} Download leads
                  </button>
                  {f.stored > 0 && (
                    <Link href={`/lead-ads?formId=${f.id}`} className={btn.ghost}>
                      <CheckCircle2 className="h-3.5 w-3.5" /> View
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </MetaPage>
  );
}

function Box({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-2 py-2">
      <p className="text-sm font-bold text-slate-900">{v}</p>
      <p className="text-[10px] text-slate-500">{k}</p>
    </div>
  );
}
