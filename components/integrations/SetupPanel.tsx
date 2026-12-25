"use client";

import CountrySelect from "@/components/CountryCode";
import { useCallback, useEffect, useState } from "react";
import { X, Copy, Check, RefreshCw, Send, Loader2, KeyRound, Trash2, AlertTriangle, Plus } from "lucide-react";
import type { Integration } from "@/components/integrations/catalog";
import { useBrand } from "@/components/BrandProvider";
import { rebrandDeep } from "@/lib/brand";
import { EVENTS, setupKindFor, type SetupKind } from "@/lib/integrations/definitions";

interface Connection {
  appId: string;
  kind: SetupKind;
  enabled: boolean;
  inboundUrl: string;
  signingSecret: string;
  googleKey?: string;
  config: {
    url: string;
    events: string[];
    tags: string[];
    leadTypeId: string;
    templateName: string;
    templateLanguage: string;
    phoneNumberId: string;
    defaultCountryCode: string;
  };
  stats: {
    inboundCount?: number;
    outboundCount?: number;
    lastInboundAt?: string | null;
    lastOutboundAt?: string | null;
    lastStatus?: string;
    lastError?: string;
  };
  options: {
    leadTypes: { id: string; name: string }[];
    templates: { name: string; language: string; category: string }[];
  };
}

const input =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/10";
const label = "mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500";
const btn = {
  primary:
    "inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50",
  secondary:
    "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:border-emerald-200 hover:text-emerald-700 disabled:opacity-50",
};

/** Where to paste URLs in each app. */
const INBOUND_STEPS: Record<string, string[]> = {
  zapier: [
    "In your Zap, add the action Webhooks by Zapier → POST.",
    "Paste the inbound URL below as the URL, choose Payload type JSON.",
    "Map fields named phone, name, email (optional: tags, templateName, variables).",
  ],
  make: [
    "Add an HTTP → Make a request module.",
    "Method POST, URL = the inbound URL, Body type Raw, Content type JSON.",
    'Request content: {"phone": "…", "name": "…", "email": "…"}',
  ],
  pabbly: [
    "Add an action step: API (Pabbly) → Execute API Request.",
    "Action event method POST, endpoint = the inbound URL, payload type JSON.",
    "Add fields phone, name, email (optional: tags, templateName).",
  ],
  n8n: [
    "Add an HTTP Request node: method POST, URL = the inbound URL.",
    "Send Body → JSON with phone, name, email (optional: tags, templateName).",
  ],
  typeform: [
    "Open your form → Connect → Webhooks → Add a webhook.",
    "Paste the inbound URL and turn the webhook on.",
    "Use a Phone number question so AllChat can find the number.",
  ],
  jotform: [
    "Open your form → Settings → Integrations → search WebHooks.",
    "Paste the inbound URL and complete the integration.",
    "Name the phone question so it contains “phone”, “mobile” or “whatsapp”.",
  ],
  "google-lead-forms": [
    "In Google Ads, open your campaign's lead form asset (Assets → Lead forms) and edit it.",
    "Under “Lead delivery”, choose Webhook integration.",
    "Paste the inbound URL as the Webhook URL and the Key below as the Key.",
    "Press “Send test data”: AllChat confirms it below as “test lead received”. Then save the form.",
    "Make sure the form asks for a Phone number, otherwise the lead can't get a WhatsApp message.",
  ],
  "google-forms": [
    "Add a question titled “Phone number” (and “Name”) to your form.",
    "In the form, open ⋮ → Script editor (Apps Script) and paste the script below.",
    "In Apps Script, open Triggers → Add trigger → onFormSubmit, event type “On form submit”.",
  ],
};

const OUTBOUND_STEPS: Record<string, string[]> = {
  zapier: ["Create a Zap with the trigger Webhooks by Zapier → Catch Hook.", "Copy the webhook URL Zapier gives you and paste it below."],
  make: ["Create a scenario that starts with Webhooks → Custom webhook.", "Copy the webhook address and paste it below."],
  pabbly: ["Create a workflow with the trigger Webhook by Pabbly.", "Copy the webhook URL and paste it below."],
  n8n: ["Add a Webhook trigger node (method POST).", "Copy its production URL and paste it below."],
  webhooks: ["Paste an https URL on your server.", "Each event is POSTed as JSON with an X-AllChat-Signature header."],
  slack: [
    "In Slack, create an app (api.slack.com/apps) → Incoming Webhooks → turn on.",
    "Add a new webhook to the channel you want, then paste its URL below.",
  ],
  "ms-teams": [
    "In the Teams channel, open ⋯ → Workflows → “Post to a channel when a webhook request is received”.",
    "Finish the setup, copy the URL it gives you and paste it below.",
  ],
};

export default function SetupPanel({
  item,
  onClose,
  onChanged,
}: {
  item: Integration;
  onClose: () => void;
  onChanged: () => void;
}) {
  const kind = setupKindFor(item.id);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[90] flex justify-end">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <aside className="relative flex h-full w-full max-w-xl flex-col bg-white shadow-2xl ac-animate-fade-up">
        <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-5">
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[13px] font-bold text-white"
            style={{ backgroundColor: item.color }}
            aria-hidden
          >
            {item.mark}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-slate-900">{item.name}</h2>
            <p className="text-sm text-slate-500">{item.description}</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-6">
          {kind === "api" ? <ApiKeys onChanged={onChanged} /> : kind ? <ConnectionSetup item={item} kind={kind} onChanged={onChanged} onClose={onClose} /> : null}
        </div>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ connection */

function ConnectionSetup({
  item,
  kind,
  onChanged,
  onClose,
}: {
  item: Integration;
  kind: SetupKind;
  onChanged: () => void;
  onClose: () => void;
}) {
  const brand = useBrand();
  const [conn, setConn] = useState<Connection | null>(null);
  const [draft, setDraft] = useState<Connection["config"] | null>(null);
  const [tagsText, setTagsText] = useState("");
  const [busy, setBusy] = useState<"" | "save" | "test" | "rotate" | "delete" | "toggle">("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const apply = (c: Connection) => {
    setConn(c);
    setDraft(c.config);
    setTagsText(c.config.tags.join(", "));
  };

  useEffect(() => {
    fetch(`/api/integrations/${item.id}`)
      .then((r) => r.json())
      .then((d) => (d.success ? apply(d.connection) : setNotice({ ok: false, text: d.message || "Could not load" })))
      .catch(() => setNotice({ ok: false, text: "Could not load" }));
  }, [item.id]);

  const hasInbound = kind === "inbound" || kind === "automation";
  const hasOutbound = kind === "outbound" || kind === "notify" || kind === "automation";

  const save = async (enabled?: boolean) => {
    if (!draft) return;
    setBusy(enabled === undefined ? "save" : "toggle");
    setNotice(null);
    const res = await fetch(`/api/integrations/${item.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(enabled === undefined ? {} : { enabled }),
        config: { ...draft, tags: tagsText.split(",").map((t) => t.trim()).filter(Boolean) },
      }),
    }).catch(() => null);
    const d = res ? await res.json().catch(() => ({})) : {};
    setBusy("");
    if (d.success) {
      apply(d.connection);
      onChanged();
      setNotice({ ok: true, text: enabled === undefined ? "Saved" : enabled ? `${item.name} is connected` : `${item.name} is turned off` });
    } else setNotice({ ok: false, text: d.message || "Could not save" });
  };

  const action = async (name: "test" | "rotate") => {
    setBusy(name);
    setNotice(null);
    const res = await fetch(`/api/integrations/${item.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: name }),
    }).catch(() => null);
    const d = res ? await res.json().catch(() => ({})) : {};
    setBusy("");
    if (name === "rotate" && d.success) {
      apply(d.connection);
      setNotice({ ok: true, text: "New URL and secret created. Update them in the other app." });
    } else setNotice({ ok: !!d.success, text: d.message || (d.success ? "Done" : "Failed") });
  };

  const disconnect = async () => {
    setBusy("delete");
    await fetch(`/api/integrations/${item.id}`, { method: "DELETE" }).catch(() => null);
    setBusy("");
    onChanged();
    onClose();
  };

  if (!conn || !draft) {
    return notice ? <Notice {...notice} /> : <div className="flex justify-center py-16"><Loader2 className="animate-spin text-emerald-600" /></div>;
  }

  const set = (patch: Partial<Connection["config"]>) => setDraft({ ...draft, ...patch });
  const toggleEvent = (id: string) =>
    set({ events: draft.events.includes(id) ? draft.events.filter((e) => e !== id) : [...draft.events, id] });

  return (
    <div className="space-y-7">
      {/* On / off */}
      <div className={`flex items-center justify-between gap-4 rounded-2xl border px-4 py-3.5 ${conn.enabled ? "border-emerald-200 bg-emerald-50/60" : "border-slate-200 bg-slate-50"}`}>
        <div>
          <p className="text-sm font-bold text-slate-900">{conn.enabled ? "Connected" : "Not connected"}</p>
          <p className="text-xs text-slate-500">
            {conn.enabled ? `${brand.name} is sending and accepting data for this app.` : "Finish the steps below, then turn it on."}
          </p>
        </div>
        <button onClick={() => save(!conn.enabled)} disabled={!!busy} className={conn.enabled ? btn.secondary : btn.primary}>
          {busy === "toggle" && <Loader2 size={15} className="animate-spin" />}
          {conn.enabled ? "Turn off" : "Turn on"}
        </button>
      </div>

      {notice && <Notice {...notice} />}

      {hasInbound && (
        <Section title={kind === "automation" ? `Send leads from ${item.name} to ${brand.name}` : `Receive ${item.name} responses`}>
          <Steps steps={rebrandDeep(INBOUND_STEPS[item.id] || [], brand)} />
          <div>
            <span className={label}>Inbound URL</span>
            <CopyField value={conn.inboundUrl} secret />
            <p className="mt-1.5 text-xs text-slate-500">Keep this URL private: anyone with it can add contacts to your account.</p>
          </div>
          {item.id === "google-lead-forms" && conn.googleKey && (
            <div>
              <span className={label}>Key</span>
              <CopyField value={conn.googleKey} secret />
              <p className="mt-1.5 text-xs text-slate-500">Google sends this with every lead, so only your Google Ads forms can add leads.</p>
            </div>
          )}
          {item.id === "google-forms" && (
            <div>
              <span className={label}>Apps Script</span>
              <CopyField value={googleFormsScript(conn.inboundUrl)} multiline />
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <span className={label}>Tag new contacts with</span>
              <input className={input} value={tagsText} onChange={(e) => setTagsText(e.target.value)} placeholder={`e.g. ${item.name}, New lead`} />
            </div>
            <div>
              <span className={label}>Add to lead stage</span>
              <select className={input} value={draft.leadTypeId} onChange={(e) => set({ leadTypeId: e.target.value })}>
                <option value="">Don&apos;t add</option>
                {conn.options.leadTypes.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            </div>
            <div>
              <span className={label}>Country of numbers without a code</span>
              <CountrySelect className={input} value={String(draft.defaultCountryCode || "91")} onChange={(c) => set({ defaultCountryCode: c })} />
            </div>
            <div className="sm:col-span-2">
              <span className={label}>Send WhatsApp template</span>
              <select
                className={input}
                value={draft.templateName ? `${draft.templateName}|${draft.templateLanguage}` : ""}
                onChange={(e) => {
                  const [name, lang] = e.target.value.split("|");
                  set({ templateName: name || "", templateLanguage: lang || "" });
                }}
              >
                <option value="">Don&apos;t send a message</option>
                {conn.options.templates.map((t) => (
                  <option key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>
                    {t.name} ({t.language}, {t.category.toLowerCase()})
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-slate-500">
                Sent to every new lead and charged from your wallet. {"{{1}}"} is filled with the contact&apos;s name.
              </p>
            </div>
          </div>
        </Section>
      )}

      {hasOutbound && (
        <Section title={kind === "notify" ? `Post alerts to ${item.name}` : kind === "automation" ? `Start ${item.name} from ${brand.name} events` : "Send events to your URL"}>
          <Steps steps={rebrandDeep(OUTBOUND_STEPS[item.id] || [], brand)} />
          <div>
            <span className={label}>{kind === "notify" ? "Incoming webhook URL" : "Webhook URL"}</span>
            <input className={input} value={draft.url} onChange={(e) => set({ url: e.target.value })} placeholder="https://…" />
          </div>
          <div>
            <span className={label}>Events</span>
            <div className="space-y-2">
              {EVENTS.map((e) => (
                <label key={e.id} className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm hover:border-emerald-200">
                  <input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={draft.events.includes(e.id)} onChange={() => toggleEvent(e.id)} />
                  <span className="flex-1 text-slate-700">{e.label}</span>
                  <code className="text-[11px] text-slate-400">{e.id}</code>
                </label>
              ))}
            </div>
          </div>
          {kind !== "notify" && (
            <div>
              <span className={label}>Signing secret</span>
              <CopyField value={conn.signingSecret} secret />
              <p className="mt-1.5 text-xs text-slate-500">
                Each request has <code>X-AllChat-Signature: sha256=&lt;HMAC of the body&gt;</code> so you can check it came from {brand.name}.
              </p>
            </div>
          )}
          <button onClick={() => action("test")} disabled={!!busy || !conn.config.url} className={btn.secondary}>
            {busy === "test" ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Send test event
          </button>
          {!conn.config.url && draft.url && <p className="text-xs text-slate-500">Save first, then send a test.</p>}
        </Section>
      )}

      {kind === "automation" && (
        <Section title={`Send WhatsApp messages from ${item.name}`}>
          <p className="text-sm text-slate-600">
            To send a template or add a contact from {item.name}, call the {brand.name} REST API with an API key. Create a key under{" "}
            <strong>{brand.name} REST API</strong> on the Integrations page.
          </p>
          <CopyField multiline value={apiExample()} />
        </Section>
      )}

      {(conn.stats.inboundCount || conn.stats.outboundCount) ? (
        <Section title="Activity">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <Stat label="Received" value={conn.stats.inboundCount || 0} at={conn.stats.lastInboundAt} />
            <Stat label="Sent" value={conn.stats.outboundCount || 0} at={conn.stats.lastOutboundAt} />
          </div>
          {conn.stats.lastStatus && (
            <p className="text-xs text-slate-500">
              Last result: <strong>{conn.stats.lastStatus}</strong>
              {conn.stats.lastError ? <span className="text-red-600"> · {conn.stats.lastError}</span> : null}
            </p>
          )}
        </Section>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-5">
        <button onClick={() => save()} disabled={!!busy} className={btn.primary}>
          {busy === "save" ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Save settings
        </button>
        {(hasInbound || kind === "outbound") && (
          <button onClick={() => action("rotate")} disabled={!!busy} className={btn.secondary} title="Create a new inbound URL and signing secret">
            {busy === "rotate" ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} New URL &amp; secret
          </button>
        )}
        <div className="flex-1" />
        {confirmDelete ? (
          <span className="flex items-center gap-2 text-sm">
            <span className="text-slate-600">Remove all settings?</span>
            <button onClick={disconnect} disabled={!!busy} className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700">
              Remove
            </button>
            <button onClick={() => setConfirmDelete(false)} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-500">
              Cancel
            </button>
          </span>
        ) : (
          <button onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-400 hover:text-red-600">
            <Trash2 size={14} /> Disconnect
          </button>
        )}
      </div>
    </div>
  );
}

function googleFormsScript(url: string) {
  return `function onFormSubmit(e) {
  var data = {};
  e.response.getItemResponses().forEach(function (r) {
    data[r.getItem().getTitle()] = String(r.getResponse());
  });
  UrlFetchApp.fetch("${url}", {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(data),
    muteHttpExceptions: true
  });
}`;
}

function apiExample() {
  const base = typeof window === "undefined" ? "" : window.location.origin;
  return `POST ${base}/api/v1/messages
Authorization: Bearer <your API key>
Content-Type: application/json

{ "to": "919876543210", "name": "Asha",
  "template": { "name": "welcome", "variables": ["Asha"] } }`;
}

/* ------------------------------------------------------------------ API keys */

interface KeyItem {
  id: string;
  name: string;
  prefix: string;
  lastUsedAt: string | null;
  createdAt: string;
}

function ApiKeys({ onChanged }: { onChanged: () => void }) {
  const [keys, setKeys] = useState<KeyItem[] | null>(null);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revoking, setRevoking] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch("/api/integrations/api-keys")
      .then((r) => r.json())
      .then((d) => setKeys(d.keys || []))
      .catch(() => setKeys([]));
  }, []);

  useEffect(load, [load]);

  const create = async () => {
    setBusy(true);
    setError("");
    const res = await fetch("/api/integrations/api-keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name || "API key" }),
    }).catch(() => null);
    const d = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!d.success) return setError(d.message || "Could not create the key");
    setCreated(d.key);
    setName("");
    load();
    onChanged();
  };

  const revoke = async (id: string) => {
    await fetch(`/api/integrations/api-keys?id=${id}`, { method: "DELETE" }).catch(() => null);
    setRevoking(null);
    load();
    onChanged();
  };

  const base = typeof window === "undefined" ? "" : window.location.origin;

  return (
    <div className="space-y-7">
      <Section title="API keys">
        <p className="text-sm text-slate-600">
          Use a key to send WhatsApp templates and manage contacts from your own software, Zapier, Make, Pabbly or n8n.
        </p>
        {created && (
          <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-amber-800">
              <AlertTriangle size={16} /> Copy this key now. You won&apos;t see it again.
            </p>
            <CopyField value={created} />
          </div>
        )}
        <div className="flex gap-2">
          <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Key name, e.g. Website" maxLength={60} />
          <button onClick={create} disabled={busy} className={`${btn.primary} shrink-0`}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} Create key
          </button>
        </div>
        {error && <Notice ok={false} text={error} />}
        {keys === null ? (
          <Loader2 className="animate-spin text-emerald-600" />
        ) : keys.length === 0 ? (
          <p className="text-sm text-slate-500">No keys yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200">
            {keys.map((k) => (
              <li key={k.id} className="flex items-center gap-3 px-4 py-3">
                <KeyRound size={16} className="shrink-0 text-slate-400" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-800">{k.name}</p>
                  <p className="text-xs text-slate-500">
                    <code>{k.prefix}…</code> · {k.lastUsedAt ? `last used ${new Date(k.lastUsedAt).toLocaleString()}` : "never used"}
                  </p>
                </div>
                {revoking === k.id ? (
                  <span className="flex items-center gap-1">
                    <button onClick={() => revoke(k.id)} className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white">Revoke</button>
                    <button onClick={() => setRevoking(null)} className="px-2 py-1 text-xs font-semibold text-slate-500">Cancel</button>
                  </span>
                ) : (
                  <button onClick={() => setRevoking(k.id)} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" title="Revoke">
                    <Trash2 size={15} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Endpoints">
        <p className="text-sm text-slate-600">
          Send the key as <code>Authorization: Bearer &lt;key&gt;</code>. Phone numbers include the country code.
        </p>
        <div className="space-y-2 text-sm">
          {[
            ["GET", "/api/v1/me", "Check the key and list your WhatsApp numbers"],
            ["GET", "/api/v1/templates", "Approved templates you can send"],
            ["POST", "/api/v1/messages", "Send a template (or text inside the 24-hour window)"],
            ["GET", "/api/v1/contacts", "List contacts (?tag=, ?search=, ?page=)"],
            ["POST", "/api/v1/contacts", "Create or update a contact with tags"],
          ].map(([m, path, text]) => (
            <div key={path + m} className="flex items-start gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5">
              <span className={`mt-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold ${m === "GET" ? "bg-sky-50 text-sky-700" : "bg-emerald-50 text-emerald-700"}`}>{m}</span>
              <div>
                <code className="text-[13px] text-slate-800">{path}</code>
                <p className="text-xs text-slate-500">{text}</p>
              </div>
            </div>
          ))}
        </div>
        <span className={label}>Example</span>
        <CopyField
          multiline
          value={`curl -X POST ${base}/api/v1/messages \\
  -H "Authorization: Bearer <your API key>" \\
  -H "Content-Type: application/json" \\
  -d '{"to":"919876543210","name":"Asha","template":{"name":"welcome","variables":["Asha"]}}'`}
        />
      </Section>
    </div>
  );
}

/* ------------------------------------------------------------------ bits */

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <h3 className="text-sm font-bold text-slate-900">{title}</h3>
      {children}
    </section>
  );
}

function Steps({ steps }: { steps: string[] }) {
  if (!steps.length) return null;
  return (
    <ol className="space-y-2">
      {steps.map((s, i) => (
        <li key={i} className="flex gap-3 text-sm text-slate-600">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[11px] font-bold text-emerald-700">{i + 1}</span>
          <span>{s}</span>
        </li>
      ))}
    </ol>
  );
}

function CopyField({ value, secret, multiline }: { value: string; secret?: boolean; multiline?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [shown, setShown] = useState(!secret);
  const copy = async () => {
    await navigator.clipboard.writeText(value).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="flex items-start gap-2">
      {multiline ? (
        <pre className="max-h-64 flex-1 overflow-auto rounded-xl bg-slate-900 p-3.5 text-[12px] leading-relaxed text-slate-100">{value}</pre>
      ) : (
        <code
          onClick={() => setShown(true)}
          className="flex-1 cursor-text truncate rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[12.5px] text-slate-700"
        >
          {shown ? value : `${value.slice(0, Math.min(36, Math.floor(value.length / 2)))}${"•".repeat(10)}`}
        </code>
      )}
      <button onClick={copy} className="shrink-0 rounded-xl border border-slate-200 p-2.5 text-slate-500 hover:border-emerald-200 hover:text-emerald-700" title="Copy">
        {copied ? <Check size={15} /> : <Copy size={15} />}
      </button>
    </div>
  );
}

function Notice({ ok, text }: { ok: boolean; text: string }) {
  return (
    <div className={`rounded-xl border px-3.5 py-2.5 text-sm ${ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"}`}>{text}</div>
  );
}

function Stat({ label: l, value, at }: { label: string; value: number; at?: string | null }) {
  return (
    <div className="rounded-xl border border-slate-200 px-3.5 py-2.5">
      <p className="text-lg font-bold text-slate-900">{value}</p>
      <p className="text-xs text-slate-500">
        {l}
        {at ? ` · last ${new Date(at).toLocaleString()}` : ""}
      </p>
    </div>
  );
}
