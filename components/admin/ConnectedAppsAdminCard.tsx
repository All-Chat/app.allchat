/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

// Admin Panel → Integrations: what one customer has connected. Platform admin only (hidden otherwise).

import { useEffect, useState } from "react";
import { Loader2, Plug } from "lucide-react";

const AI_NAMES: Record<string, string> = { openai: "OpenAI", claude: "Anthropic Claude", gemini: "Google Gemini" };
const MEET_NAMES: Record<string, string> = { zoom: "Zoom", google: "Google", outlook: "Outlook / Microsoft 365" };
const HOOK_NAMES: Record<string, string> = {
  zapier: "Zapier", make: "Make", pabbly: "Pabbly Connect", n8n: "n8n", "google-forms": "Google Forms", typeform: "Typeform", jotform: "Jotform",
  webhooks: "Webhooks", slack: "Slack", "ms-teams": "Microsoft Teams", "google-lead-forms": "Google Ads Lead Forms",
};

const Pill = ({ on, children }: { on: boolean; children: React.ReactNode }) => (
  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${on ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{children}</span>
);

export default function ConnectedAppsAdminCard({ userId }: { userId: string }) {
  const [d, setD] = useState<any | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    setD(null);
    fetch(`/api/admin/connected-apps?userId=${userId}`, { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 403) return setHidden(true);
        setD(await r.json().catch(() => ({})));
      })
      .catch(() => setD({}));
  }, [userId]);

  if (hidden) return null;
  if (!d)
    return (
      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-400">
        <Loader2 size={14} className="animate-spin" /> Loading connected apps…
      </div>
    );

  const none = !d.stores?.length && !d.ai?.length && !d.meetings?.length && !d.hooks?.length && !d.apiKeys;

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <p className="flex items-center gap-2 text-sm font-bold text-gray-900">
        <Plug size={15} className="text-slate-400" /> Connected apps
      </p>
      {none && <p className="text-xs text-slate-400">This customer hasn&apos;t connected any of these apps yet.</p>}

      {d.stores?.length > 0 && (
        <Section title="Online stores">
          {d.stores.map((s: any) => (
            <Row key={s.url} name={`${s.platform === "shopify" ? "Shopify" : "WooCommerce"} · ${s.name}`} sub={`${s.orders} orders · ${s.messages} WhatsApp sent · ${s.cartsRecovered} carts recovered · ${s.messagesOn} messages on`} error={s.lastError}>
              <Pill on={s.enabled && s.status === "ACTIVE"}>{!s.enabled ? "Off" : s.status === "ACTIVE" ? "Active" : "Error"}</Pill>
            </Row>
          ))}
        </Section>
      )}
      {d.ai?.length > 0 && (
        <Section title="Own AI keys (AI Agent)">
          {d.ai.map((a: any) => (
            <Row key={a.provider} name={AI_NAMES[a.provider] || a.provider} sub={`${a.model} · key ${a.keyHint}`}>
              <Pill on={a.enabled}>{a.enabled ? "Replying" : "Saved"}</Pill>
            </Row>
          ))}
        </Section>
      )}
      {d.meetings?.length > 0 && (
        <Section title="Calendar, meetings & Google">
          {d.meetings.map((m: any) => (
            <Row
              key={m.provider}
              name={`${MEET_NAMES[m.provider] || m.provider}${m.account ? ` · ${m.account}` : ""}`}
              sub={[m.calendar && "calendar sync", m.meetingLinks && (m.provider === "zoom" ? "Zoom links" : m.provider === "google" ? "Meet links" : "Teams links"), m.contacts && `contacts${m.contactsAutoSync ? " (daily)" : ""}`, m.drive && "Drive"].filter(Boolean).join(" · ") || "nothing turned on"}
              error={m.lastError}
            >
              <Pill on={m.authorized}>{m.authorized ? "Connected" : "Not signed in"}</Pill>
            </Row>
          ))}
        </Section>
      )}
      {(d.hooks?.length > 0 || d.apiKeys > 0) && (
        <Section title="Forms, automation & API">
          {d.hooks.map((h: any) => (
            <Row key={h.appId} name={HOOK_NAMES[h.appId] || h.appId} sub={`${h.received} received · ${h.sent} sent${h.lastStatus ? ` · last: ${h.lastStatus}` : ""}`}>
              <Pill on={h.enabled}>{h.enabled ? "On" : "Off"}</Pill>
            </Row>
          ))}
          {d.apiKeys > 0 && (
            <Row name="REST API keys" sub={`${d.apiKeys} active key${d.apiKeys === 1 ? "" : "s"}`}>
              <Pill on>Active</Pill>
            </Row>
          )}
        </Section>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">{title}</p>
      <div className="divide-y divide-slate-100 rounded-lg border border-slate-100">{children}</div>
    </div>
  );
}

function Row({ name, sub, error, children }: { name: string; sub: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-slate-700">{name}</p>
        <p className="truncate text-[11px] text-slate-400">{sub}</p>
        {error && <p className="truncate text-[11px] text-amber-600">{error}</p>}
      </div>
      {children}
    </div>
  );
}
