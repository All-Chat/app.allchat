/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCcw, Save, Kanban, BookUser, Tag, Users, Zap, Webhook, CheckCircle2, AlertTriangle, ArrowRight, MessageCircle, Send, Lock } from "lucide-react";
import { MetaPage, useMetaStatus, useToast, api, card, btn, input, Toggle, Spinner } from "@/components/meta/MetaUI";
import LeadTemplateEditor from "@/components/meta/LeadTemplateEditor";

export default function LeadSyncSettingsPage() {
  const { status, loading } = useMetaStatus();
  const [toast, show] = useToast();
  const [s, setS] = useState<any | null>(null);
  const [stages, setStages] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [canEditWa, setCanEditWa] = useState(false);
  const [numbers, setNumbers] = useState<any[]>([]);
  const [testPhone, setTestPhone] = useState("");
  const [testing, setTesting] = useState(false);
  const [confirmTest, setConfirmTest] = useState(false);

  useEffect(() => {
    if (!status?.connected) return;
    api("/api/meta/leads/settings")
      .then((r) => {
        setS(r.settings);
        setStages(r.stages);
        setCanEditWa(!!r.canEditWhatsApp);
      })
      .catch((e) => show(e.message, "error"));
    fetch("/api/user/whatsapp-numbers")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setNumbers((d?.numbers || []).filter((n: any) => n.whatsappPhoneNumberId)))
      .catch(() => {});
  }, [status, show]);

  const wa = s?.whatsapp || {};
  const setWa = (patch: any) => set({ whatsapp: { ...wa, ...patch } });

  const sendTest = async () => {
    setTesting(true);
    try {
      const r = await api("/api/meta/leads", { method: "POST", json: { action: "whatsapp-test", phone: testPhone } });
      show(`Test message sent${r.charged ? ` (₹${Number(r.charged).toFixed(2)} charged)` : ""}. Check that phone.`);
      setConfirmTest(false);
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setTesting(false);
    }
  };

  const set = (patch: any) => {
    setS((cur: any) => ({ ...cur, ...patch }));
    setDirty(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      const r = await api("/api/meta/leads/settings", { method: "PUT", json: s });
      setS(r.settings);
      setDirty(false);
      show("Lead sync settings saved.");
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const pages = (status?.accounts || []).filter((a) => a.platform === "facebook");
  const mappedForms = Object.keys(s?.formStages || {}).length;

  return (
    <MetaPage
      icon={RefreshCcw}
      title="Lead Sync Settings"
      description="Decide what happens the moment someone fills in your Facebook or Instagram lead form."
      status={status}
      loading={loading}
      need="leads"
      permission="manageLeads"
      actions={
        <button onClick={save} disabled={!dirty || saving} className={btn.primary}>
          {saving ? <Spinner /> : <Save className="h-4 w-4" />} Save changes
        </button>
      }
    >
      {toast}
      {!s ? (
        <div className={`${card} flex justify-center py-16`}>
          <Spinner className="h-6 w-6 text-emerald-600" />
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-4">
            {/* Flow picture */}
            <div className={`${card} flex flex-wrap items-center justify-center gap-3 p-5 text-xs font-semibold text-slate-600`}>
              <Step on>Lead form submitted</Step>
              <ArrowRight className="h-4 w-4 text-slate-300" />
              <Step on>Saved in Lead Submissions</Step>
              <ArrowRight className="h-4 w-4 text-slate-300" />
              <Step on={s.autoSync && !!(s.defaultLeadTypeId || mappedForms)}>Added to Lead Pipeline</Step>
              <ArrowRight className="h-4 w-4 text-slate-300" />
              <Step on={s.addToContacts}>Saved in All Contacts</Step>
              <ArrowRight className="h-4 w-4 text-slate-300" />
              <Step on={!!wa.enabled}>WhatsApp message sent</Step>
              {s.autoAssign && (
                <>
                  <ArrowRight className="h-4 w-4 text-slate-300" />
                  <Step on>Assigned to a teammate</Step>
                </>
              )}
            </div>

            <Setting icon={Zap} title="Send new leads to the CRM automatically" text="Off = leads are only saved in Lead Submissions; you add them to the pipeline by hand.">
              <Toggle on={s.autoSync} onChange={(v) => set({ autoSync: v })} />
            </Setting>

            <Setting icon={Kanban} title="Default pipeline stage" text={`Used for every form that doesn't have its own stage${mappedForms ? ` (${mappedForms} form(s) have their own — see Lead Forms)` : ""}.`}>
              <select value={s.defaultLeadTypeId || ""} onChange={(e) => set({ defaultLeadTypeId: e.target.value || null })} className={`${input} w-56`}>
                <option value="">Not set</option>
                {stages.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name} ({st.count})
                  </option>
                ))}
              </select>
            </Setting>
            {stages.length === 0 && (
              <p className="flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
                <AlertTriangle className="h-4 w-4" /> You have no pipeline stages yet.{" "}
                <Link href="/lead-management" className="font-semibold underline">
                  Create one in Lead Pipeline
                </Link>
              </p>
            )}

            <Setting icon={BookUser} title="Also save to All Contacts" text="So you can message leads on WhatsApp, add them to campaigns and segments.">
              <Toggle on={s.addToContacts} onChange={(v) => set({ addToContacts: v })} />
            </Setting>

            <Setting icon={Tag} title="Tag added to the contact" text="Handy for segments and campaigns. Leave empty for no tag.">
              <input value={s.tag || ""} onChange={(e) => set({ tag: e.target.value })} placeholder="meta-lead" className={`${input} w-56`} disabled={!s.addToContacts} />
            </Setting>

            <Setting icon={Users} title="Assign to team members in turn" text="Uses your Auto Assignment rotation from Lead Pipeline (must be switched on there).">
              <Toggle on={s.autoAssign} onChange={(v) => set({ autoAssign: v })} />
            </Setting>

            {/* WhatsApp welcome message */}
            <section className={`${card} overflow-hidden`}>
              <div className="flex flex-wrap items-center gap-4 border-b border-slate-100 bg-gradient-to-r from-emerald-50/80 to-transparent p-5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#25D366] text-white">
                  <MessageCircle className="h-5 w-5" />
                </span>
                <div className="min-w-[200px] flex-1">
                  <p className="font-semibold text-slate-900">Send a WhatsApp message to every new lead</p>
                  <p className="text-xs text-slate-500">
                    Seconds after someone fills your form, they get your approved template from your WhatsApp number. Charged from your wallet like any template message.
                  </p>
                </div>
                <Toggle on={!!wa.enabled} onChange={(v) => setWa({ enabled: v })} disabled={!canEditWa || (!wa.enabled && !wa.template?.name)} />
              </div>
              <div className="space-y-4 p-5">
                {!canEditWa && (
                  <p className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
                    <Lock className="h-3.5 w-3.5" /> Only the account owner can change WhatsApp messages, because they cost money.
                  </p>
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <p className="mb-1 text-xs font-semibold text-slate-600">Send from</p>
                    <select value={wa.numberId || ""} onChange={(e) => setWa({ numberId: e.target.value || null })} disabled={!canEditWa} className={input}>
                      <option value="">Your active WhatsApp number</option>
                      {numbers.map((n) => (
                        <option key={n.whatsappPhoneNumberId} value={n.whatsappPhoneNumberId}>
                          {n.name || n.displayPhoneNumber || n.phoneNumber || n.whatsappPhoneNumberId}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-semibold text-slate-600">Country code for 10-digit numbers</p>
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-slate-500">+</span>
                      <input
                        value={wa.defaultCountryCode ?? "91"}
                        onChange={(e) => setWa({ defaultCountryCode: e.target.value.replace(/\D/g, "").slice(0, 4) })}
                        disabled={!canEditWa}
                        className={`${input} w-24`}
                      />
                      <span className="text-[11px] text-slate-400">used when a lead types only 10 digits</span>
                    </div>
                  </div>
                </div>
                <div>
                  <p className="mb-1 text-xs font-semibold text-slate-600">Template</p>
                  <LeadTemplateEditor value={wa.template || null} onChange={(t) => setWa({ template: t, enabled: t ? wa.enabled : false })} disabled={!canEditWa} />
                </div>
                {canEditWa && wa.template?.name && (
                  <div className="rounded-xl border border-slate-200 p-3">
                    <p className="mb-2 text-xs font-semibold text-slate-600">Send a test (save first)</p>
                    {!confirmTest ? (
                      <div className="flex gap-2">
                        <input value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="Your number with country code, e.g. 919876543210" className={`${input} py-2`} />
                        <button onClick={() => setConfirmTest(true)} disabled={!testPhone.trim() || dirty} className={btn.secondary} title={dirty ? "Save your changes first" : ""}>
                          <Send className="h-4 w-4" /> Test
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 text-xs text-amber-800">
                        This sends a real WhatsApp message to {testPhone} and charges your wallet. Continue?
                        <button onClick={sendTest} disabled={testing} className="rounded-lg bg-emerald-600 px-2.5 py-1.5 font-semibold text-white">
                          {testing ? "Sending…" : "Yes, send"}
                        </button>
                        <button onClick={() => setConfirmTest(false)} className="font-semibold text-slate-500">
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                )}
                <p className="text-[11px] leading-relaxed text-slate-500">
                  Only brand-new leads get the message automatically — leads you download from old forms never do. You can still message any lead by hand from Lead Submissions.
                  Delivery shows in Live Chat and the cost in Transactions.
                </p>
              </div>
            </section>
          </div>

          <aside className="space-y-4">
            <div className={`${card} p-5`}>
              <h3 className="flex items-center gap-2 font-semibold text-slate-900">
                <Webhook className="h-4 w-4 text-slate-500" /> Instant delivery
              </h3>
              <p className="mt-1 text-xs text-slate-500">Pages with live updates on send leads to AllChat within seconds.</p>
              <ul className="mt-3 space-y-2">
                {pages.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate text-slate-700">{p.name}</span>
                    {p.webhookSubscribed ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                        <CheckCircle2 className="h-3.5 w-3.5" /> On
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600">
                        <AlertTriangle className="h-3.5 w-3.5" /> Off
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
                &quot;Off&quot;? Press Refresh in Connected Accounts. If it stays off, give your Facebook user <b>Leads access</b> for that Page in Meta Business Settings.
              </p>
            </div>
            {status?.isPlatformAdmin && (
            <div className={`${card} p-5 text-sm`}>
              <p className="flex items-center gap-2 font-semibold text-slate-900">
                Test it <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700">AllChat admin only</span>
              </p>
              <p className="mt-1 text-xs text-slate-500">Meta&apos;s Lead Ads Testing Tool sends a fake lead to your Page. It should appear in Lead Submissions within a few seconds.</p>
              <a href="https://developers.facebook.com/tools/lead-ads-testing" target="_blank" rel="noreferrer" className={`${btn.secondary} mt-3 w-full`}>
                Open Lead Ads Testing Tool
              </a>
            </div>
            )}
          </aside>
        </div>
      )}
    </MetaPage>
  );
}

function Setting({ icon: Icon, title, text, children }: { icon: any; title: string; text: string; children: React.ReactNode }) {
  return (
    <div className={`${card} flex flex-wrap items-center gap-4 p-5`}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-[200px] flex-1">
        <p className="font-semibold text-slate-900">{title}</p>
        <p className="text-xs text-slate-500">{text}</p>
      </div>
      {children}
    </div>
  );
}

function Step({ on, children }: { on: boolean; children: React.ReactNode }) {
  return <span className={`rounded-full px-3 py-1.5 ${on ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200" : "bg-slate-100 text-slate-400 line-through"}`}>{children}</span>;
}
