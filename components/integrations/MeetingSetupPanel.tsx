/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

// Setup for Zoom, Google Meet, Google Calendar, Outlook Calendar, Google Contacts and
// Google Drive on /integrations. The user enters their own app credentials; we test them and
// save them encrypted. All Google cards share one Google connection, and each asks Google
// for its own permission.

import CountrySelect from "@/components/CountryCode";
import { useCallback, useEffect, useState } from "react";
import { X, Loader2, Eye, EyeOff, CheckCircle2, AlertTriangle, ExternalLink, Trash2, Copy, Check, RefreshCw, LogIn, Users, HardDrive } from "lucide-react";
import type { Integration } from "@/components/integrations/catalog";

type Provider = "zoom" | "google" | "outlook";

export const MEETING_APP_IDS = ["zoom", "google-meet", "google-calendar", "outlook-calendar", "google-contacts", "google-drive"];

type GoogleFeature = "calendar" | "contacts" | "drive";
const SCOPE: Record<GoogleFeature, string> = {
  calendar: "https://www.googleapis.com/auth/calendar.events",
  contacts: "https://www.googleapis.com/auth/contacts.readonly",
  drive: "https://www.googleapis.com/auth/drive.readonly",
};
export const googleFeatureFor = (appId: string): GoogleFeature =>
  appId === "google-contacts" ? "contacts" : appId === "google-drive" ? "drive" : "calendar";
/** Has the Google connection been given this feature's permission? (Older connections: calendar only.) */
export const googleHas = (c: MeetingConnectionInfo | undefined | null, f: GoogleFeature) =>
  !!c?.authorized && ((c.scopes || []).includes(SCOPE[f]) || (f === "calendar" && !(c.scopes || []).length));
export const providerForApp = (id: string): Provider =>
  id === "zoom" ? "zoom" : id === "outlook-calendar" ? "outlook" : "google";

export interface MeetingConnectionInfo {
  provider: Provider;
  accountLabel: string;
  authorized: boolean;
  calendarSync: boolean;
  meetingLinks: boolean;
  calendarId: string;
  lastError: string;
  clientIdHint: string;
  scopes?: string[];
  contactsAutoSync?: boolean;
  contactsTag?: string;
  contactsDefaultCountryCode?: string;
  contactsLastSyncAt?: string | null;
  contactsLastResult?: { created: number; updated: number; skipped: number };
}

/** Is this catalogue card "connected" (credentials work and its feature is on)? */
export function meetingAppConnected(appId: string, conns: Record<string, MeetingConnectionInfo>) {
  const c = conns[providerForApp(appId)];
  if (!c) return false;
  if (appId === "zoom") return c.meetingLinks;
  if (appId === "google-meet") return googleHas(c, "calendar") && c.meetingLinks;
  if (appId === "google-calendar") return googleHas(c, "calendar") && c.calendarSync;
  if (appId === "google-contacts") return googleHas(c, "contacts");
  if (appId === "google-drive") return googleHas(c, "drive");
  return c.calendarSync || c.meetingLinks; // outlook
}

const FIELDS: Record<Provider, { key: string; label: string; placeholder: string; secret?: boolean }[]> = {
  zoom: [
    { key: "accountId", label: "Account ID", placeholder: "e.g. AbC1dEfGhIjK2" },
    { key: "clientId", label: "Client ID", placeholder: "e.g. xYz123AbC" },
    { key: "clientSecret", label: "Client Secret", placeholder: "••••••••", secret: true },
  ],
  google: [
    { key: "clientId", label: "OAuth Client ID", placeholder: "1234-abc.apps.googleusercontent.com" },
    { key: "clientSecret", label: "OAuth Client Secret", placeholder: "GOCSPX-…", secret: true },
  ],
  outlook: [
    { key: "tenantId", label: "Directory (tenant) ID", placeholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" },
    { key: "clientId", label: "Application (client) ID", placeholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" },
    { key: "clientSecret", label: "Client secret value", placeholder: "••••••••", secret: true },
    { key: "mailbox", label: "Calendar email", placeholder: "bookings@yourcompany.com" },
  ],
};

const inputCls =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm outline-none transition-all focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500";

function Steps({ provider, redirectUri, feature }: { provider: Provider; redirectUri: string; feature: GoogleFeature }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(redirectUri).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  const link = (href: string, text: string) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 font-semibold text-emerald-700 hover:underline">
      {text} <ExternalLink size={11} />
    </a>
  );
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-[13px] leading-relaxed text-slate-600">
      <p className="mb-2 font-bold text-slate-800">How to get your credentials</p>
      {provider === "zoom" && (
        <ol className="list-decimal space-y-1 pl-4">
          <li>Open the {link("https://marketplace.zoom.us/develop/create", "Zoom App Marketplace")} and create a <b>Server-to-Server OAuth</b> app.</li>
          <li>Under <b>Scopes</b>, add <code>meeting:write:meeting:admin</code> (or <code>meeting:write:admin</code>) and <code>user:read:user:admin</code>.</li>
          <li>Activate the app, then copy the <b>Account ID</b>, <b>Client ID</b> and <b>Client Secret</b> here.</li>
        </ol>
      )}
      {provider === "google" && (
        <ol className="list-decimal space-y-1 pl-4">
          <li>
            In Google Cloud, enable the API for each Google card you want to use:{" "}
            {link("https://console.cloud.google.com/apis/library/calendar-json.googleapis.com", "Google Calendar API")}
            {feature === "calendar" ? " (needed for Calendar and Meet)" : ""},{" "}
            {link("https://console.cloud.google.com/apis/library/people.googleapis.com", "People API")}
            {feature === "contacts" ? " (needed for Contacts)" : ""},{" "}
            {link("https://console.cloud.google.com/apis/library/drive.googleapis.com", "Google Drive API")}
            {feature === "drive" ? " (needed for Drive)" : ""}.
          </li>
          <li>Go to <b>APIs &amp; Services → Credentials</b> and create an <b>OAuth client ID</b> (type: Web application).</li>
          <li>
            Add this <b>Authorized redirect URI</b>:
            <span className="mt-1 flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px]">{redirectUri}</code>
              <button type="button" onClick={copy} className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:text-slate-800" aria-label="Copy">
                {copied ? <Check size={13} /> : <Copy size={13} />}
              </button>
            </span>
          </li>
          <li>Paste the Client ID and Secret here, save, then press <b>Sign in with Google</b>.</li>
          <li>If your OAuth consent screen is in testing mode, add your Google account as a test user.</li>
        </ol>
      )}
      {provider === "outlook" && (
        <ol className="list-decimal space-y-1 pl-4">
          <li>In the {link("https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade", "Microsoft Entra admin center")}, register a new app.</li>
          <li>Under <b>API permissions</b>, add Microsoft Graph <b>Application</b> permission <code>Calendars.ReadWrite</code> and press <b>Grant admin consent</b>.</li>
          <li>Under <b>Certificates &amp; secrets</b>, create a client secret and copy its <b>Value</b>.</li>
          <li>Enter the tenant ID, client ID, secret and the email whose calendar should get the bookings.</li>
          <li>Needs a Microsoft 365 <b>work or school</b> account. Personal Outlook.com / Hotmail calendars can&apos;t be connected this way.</li>
        </ol>
      )}
    </div>
  );
}

function Toggle({ on, onChange, disabled, label, hint }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string; hint: string }) {
  return (
    <label className={`flex items-start justify-between gap-4 rounded-xl border border-slate-200 p-4 ${disabled ? "opacity-50" : "cursor-pointer hover:border-emerald-200"}`}>
      <span>
        <span className="block text-sm font-bold text-slate-800">{label}</span>
        <span className="block text-xs text-slate-500">{hint}</span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        disabled={disabled}
        onClick={() => onChange(!on)}
        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-emerald-500" : "bg-slate-300"}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </label>
  );
}

export default function MeetingSetupPanel({
  item,
  onClose,
  onChanged,
}: {
  item: Integration;
  onClose: () => void;
  onChanged: () => void;
}) {
  const provider = providerForApp(item.id);
  const feature = googleFeatureFor(item.id);
  const [conn, setConn] = useState<MeetingConnectionInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [creds, setCreds] = useState<Record<string, string>>({});
  const [show, setShow] = useState<Record<string, boolean>>({});
  const [editCreds, setEditCreds] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [calendarId, setCalendarId] = useState("primary");
  const [redirectUri, setRedirectUri] = useState("");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRedirectUri(`${window.location.origin}/api/meeting-integrations/google/callback`);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/meeting-integrations", { cache: "no-store" });
      const d = await r.json();
      const c = (d.connections || []).find((x: any) => x.provider === provider) || null;
      setConn(c);
      if (c?.calendarId) setCalendarId(c.calendarId);
    } finally {
      setLoading(false);
    }
  }, [provider]);

  useEffect(() => {
    load();
  }, [load]);

  const put = async (body: Record<string, any>) => {
    const r = await fetch("/api/meeting-integrations", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, ...body }),
    });
    return r.json();
  };

  // Turning on the feature this card is about.
  const featureFlag: Record<string, boolean> =
    item.id === "google-calendar" || item.id === "outlook-calendar"
      ? { calendarSync: true }
      : item.id === "google-contacts" || item.id === "google-drive"
        ? {}
        : { meetingLinks: true };

  const saveCreds = async () => {
    const missing = FIELDS[provider].find((f) => !creds[f.key]?.trim() && !(conn && provider === "google"));
    if (missing) {
      setMsg({ ok: false, text: `Please enter the ${missing.label}.` });
      return;
    }
    setSaving(true);
    setMsg(null);
    try {
      // First connection: turn this card's feature on straight away.
      const d = await put({ credentials: creds, ...(!conn ? featureFlag : {}) });
      if (d.success) {
        setCreds({});
        setEditCreds(false);
        setMsg({
          ok: true,
          text: provider === "google" ? "Saved. Now press “Sign in with Google” to finish." : `Connected${d.connection?.accountLabel ? ` as ${d.connection.accountLabel}` : ""}.`,
        });
        await load();
        onChanged();
      } else setMsg({ ok: false, text: d.error || "Could not connect" });
    } catch {
      setMsg({ ok: false, text: "Could not connect. Please try again." });
    } finally {
      setSaving(false);
    }
  };

  const setFlag = async (body: Record<string, any>) => {
    setBusy("flag");
    setMsg(null);
    try {
      const d = await put(body);
      if (d.success) {
        await load();
        onChanged();
      } else setMsg({ ok: false, text: d.error || "Could not save" });
    } finally {
      setBusy(null);
    }
  };

  const signInGoogle = async () => {
    setBusy("google");
    try {
      const r = await fetch(`/api/meeting-integrations/google/auth?feature=${feature}`);
      const d = await r.json();
      if (d.success && d.url) window.location.href = d.url;
      else setMsg({ ok: false, text: d.error || "Could not start Google sign-in" });
    } finally {
      setBusy(null);
    }
  };

  const test = async () => {
    setBusy("test");
    setMsg(null);
    try {
      const r = await fetch("/api/meeting-integrations/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider }),
      });
      const d = await r.json();
      setMsg({ ok: !!d.success, text: d.success ? d.message : d.error });
      await load();
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async () => {
    const what = provider === "google" ? "Google (this turns off Google Calendar, Meet, Contacts and Drive)" : item.name;
    if (!confirm(`Disconnect ${what}? Your saved credentials will be deleted.`)) return;
    setBusy("delete");
    try {
      await fetch(`/api/meeting-integrations?provider=${provider}`, { method: "DELETE" });
      setConn(null);
      setMsg(null);
      onChanged();
    } finally {
      setBusy(null);
    }
  };

  const showForm = !conn || editCreds;
  const ready = !!conn && (provider !== "google" || googleHas(conn, feature));
  const featureName = feature === "contacts" ? "Google Contacts" : feature === "drive" ? "Google Drive" : "Google Calendar";

  const [syncing, setSyncing] = useState(false);
  const [tag, setTag] = useState("");
  const [cc, setCc] = useState("");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTag(conn?.contactsTag ?? "Google Contacts");
    setCc(conn?.contactsDefaultCountryCode || "91");
  }, [conn?.contactsTag, conn?.contactsDefaultCountryCode]);

  const syncContacts = async () => {
    setSyncing(true);
    setMsg(null);
    try {
      const r = await fetch("/api/google-contacts/sync", { method: "POST" });
      const d = await r.json();
      if (d.success) {
        const x = d.result;
        setMsg({
          ok: true,
          text: `Done: ${x.created} new, ${x.updated} updated${x.skipped ? `, ${x.skipped} without a valid phone number skipped` : ""}${x.skippedByLimit ? `, ${x.skippedByLimit} not added (contact limit reached)` : ""}.`,
        });
        await load();
        onChanged();
      } else setMsg({ ok: false, text: d.error || "Sync failed" });
    } catch {
      setMsg({ ok: false, text: "Sync failed. Please try again." });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex justify-end">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <aside className="relative flex h-full w-full max-w-xl flex-col bg-white shadow-2xl ac-animate-fade-up">
        <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[13px] font-bold text-white" style={{ backgroundColor: item.color }} aria-hidden>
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

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-6">
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 size={16} className="animate-spin" /> Loading…
            </div>
          ) : (
            <>
              {/* Status */}
              {conn && (
                <div className={`rounded-xl border p-4 ${ready ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"}`}>
                  <div className="flex items-start gap-2">
                    {ready ? <CheckCircle2 size={18} className="mt-0.5 text-emerald-600" /> : <AlertTriangle size={18} className="mt-0.5 text-amber-600" />}
                    <div className="min-w-0 flex-1 text-sm">
                      <p className={`font-bold ${ready ? "text-emerald-800" : "text-amber-800"}`}>
                        {ready
                          ? `Connected${conn.accountLabel ? `: ${conn.accountLabel}` : ""}`
                          : conn.authorized
                            ? `Google is connected${conn.accountLabel ? ` (${conn.accountLabel})` : ""}. Allow ${featureName} access to finish.`
                            : "Almost done: sign in with Google"}
                      </p>
                      {conn.clientIdHint && <p className="text-xs text-slate-500">Client ID {conn.clientIdHint}</p>}
                      {conn.lastError && <p className="mt-1 text-xs text-red-600">Last error: {conn.lastError}</p>}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {provider === "google" && (
                      <button onClick={signInGoogle} disabled={busy === "google"} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50">
                        {busy === "google" ? <Loader2 size={13} className="animate-spin" /> : <LogIn size={13} />}
                        {!conn.authorized ? "Sign in with Google" : ready ? "Sign in again" : `Allow ${featureName} access`}
                      </button>
                    )}
                    {ready && (
                      <button onClick={test} disabled={busy === "test"} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                        {busy === "test" ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Test connection
                      </button>
                    )}
                    {!editCreds && (
                      <button onClick={() => setEditCreds(true)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50">
                        Change credentials
                      </button>
                    )}
                  </div>
                </div>
              )}

              {msg && (
                <div className={`rounded-xl border px-4 py-3 text-sm ${msg.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"}`}>
                  {msg.text}
                </div>
              )}

              {/* Features */}
              {ready && (
                <div className="space-y-3">
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">What it does</p>
                  {provider === "zoom" && (
                    <Toggle on={conn!.meetingLinks} disabled={busy === "flag"} onChange={(v) => setFlag({ meetingLinks: v })}
                      label="Create a Zoom link for every new appointment"
                      hint="Sent in the WhatsApp booking confirmation. Turning this on turns off Google Meet / Teams links." />
                  )}
                  {provider === "google" && feature === "contacts" && (
                    <>
                      <div className="rounded-xl border border-slate-200 p-4">
                        <div className="flex items-start gap-3">
                          <Users size={18} className="mt-0.5 text-sky-600" />
                          <div className="flex-1 text-sm">
                            <p className="font-bold text-slate-800">Import your Google contacts</p>
                            <p className="text-xs text-slate-500">
                              Contacts with a phone number are added to your Contacts. Existing numbers are updated, not duplicated. New contacts count toward your plan&apos;s contact limit.
                            </p>
                            {conn!.contactsLastSyncAt && (
                              <p className="mt-1 text-[11px] text-slate-400">
                                Last sync {new Date(conn!.contactsLastSyncAt).toLocaleString()}
                                {conn!.contactsLastResult && ` · ${conn!.contactsLastResult.created} new, ${conn!.contactsLastResult.updated} updated`}
                              </p>
                            )}
                          </div>
                        </div>
                        <button onClick={syncContacts} disabled={syncing} className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
                          {syncing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                          {syncing ? "Importing…" : conn!.contactsLastSyncAt ? "Sync now" : "Import contacts now"}
                        </button>
                      </div>
                      <Toggle on={!!conn!.contactsAutoSync} disabled={busy === "flag"} onChange={(v) => setFlag({ contactsAutoSync: v })}
                        label="Sync automatically every day"
                        hint="New Google contacts appear in your Contacts within a day." />
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="mb-1.5 block text-xs font-bold text-slate-600">Tag for imported contacts</label>
                          <input value={tag} onChange={(e) => setTag(e.target.value)} className={inputCls} placeholder="Google Contacts" />
                        </div>
                        <div>
                          <label className="mb-1.5 block text-xs font-bold text-slate-600">Country of numbers without a code</label>
                          <CountrySelect value={cc || "91"} onChange={setCc} className={inputCls} />
                        </div>
                      </div>
                      <p className="-mt-2 text-[11px] text-slate-400">The country code is added to numbers saved without one (e.g. 98765 43210 becomes 91 98765 43210).</p>
                      <button
                        onClick={() => setFlag({ contactsTag: tag, contactsDefaultCountryCode: cc })}
                        disabled={busy === "flag" || (tag === (conn!.contactsTag ?? "Google Contacts") && cc === (conn!.contactsDefaultCountryCode || "91"))}
                        className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-40"
                      >
                        Save settings
                      </button>
                    </>
                  )}
                  {provider === "google" && feature === "drive" && (
                    <div className="rounded-xl border border-slate-200 p-4 text-sm">
                      <div className="flex items-start gap-3">
                        <HardDrive size={18} className="mt-0.5 text-emerald-600" />
                        <div>
                          <p className="font-bold text-slate-800">Google Drive is ready</p>
                          <p className="mt-1 text-xs text-slate-500">Look for the <b>From Google Drive</b> button when you add media:</p>
                          <ul className="mt-1 list-disc pl-4 text-xs text-slate-500">
                            <li>Templates: the header sample image, video or PDF</li>
                            <li>Send Message: the template&apos;s header media</li>
                            <li>Workflows: the media in a message step (the <b>Drive</b> button)</li>
                          </ul>
                          <p className="mt-2 text-[11px] text-slate-400">Access is read-only. A file is only downloaded when you pick it.</p>
                        </div>
                      </div>
                    </div>
                  )}
                  {provider === "google" && feature === "calendar" && (
                    <>
                      <Toggle on={conn!.calendarSync} disabled={busy === "flag"} onChange={(v) => setFlag({ calendarSync: v })}
                        label="Add appointments to Google Calendar"
                        hint="Each booking becomes a calendar event. Cancelled bookings are removed." />
                      <Toggle on={conn!.meetingLinks} disabled={busy === "flag"} onChange={(v) => setFlag({ meetingLinks: v })}
                        label="Create a Google Meet link for every new appointment"
                        hint="Sent in the WhatsApp booking confirmation. Turning this on turns off Zoom / Teams links." />
                      <div>
                        <label className="mb-1.5 block text-xs font-bold text-slate-600">Calendar ID</label>
                        <div className="flex gap-2">
                          <input value={calendarId} onChange={(e) => setCalendarId(e.target.value)} className={inputCls} placeholder="primary" />
                          <button onClick={() => setFlag({ calendarId })} disabled={busy === "flag" || calendarId === (conn!.calendarId || "primary")}
                            className="shrink-0 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white disabled:opacity-40">
                            Save
                          </button>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-400">“primary” is your main calendar. Use another calendar&apos;s ID from its Google Calendar settings.</p>
                      </div>
                    </>
                  )}
                  {provider === "outlook" && (
                    <>
                      <Toggle on={conn!.calendarSync} disabled={busy === "flag"} onChange={(v) => setFlag({ calendarSync: v })}
                        label="Add appointments to Outlook Calendar"
                        hint="Each booking becomes an event in this mailbox's calendar. Cancelled bookings are removed." />
                      <Toggle on={conn!.meetingLinks} disabled={busy === "flag"} onChange={(v) => setFlag({ meetingLinks: v })}
                        label="Create a Microsoft Teams link for every new appointment"
                        hint="Needs a Microsoft 365 work account. Turning this on turns off Zoom / Google Meet links." />
                    </>
                  )}
                  {feature === "calendar" && <p className="text-[11px] text-slate-400">
                    Tip: put <code>{"{meeting_link}"}</code> in your booking confirmation message to choose where the link goes. Otherwise it is added at the end.
                  </p>}
                </div>
              )}

              {/* Credentials form */}
              {showForm && (
                <div className="space-y-4">
                  <Steps provider={provider} redirectUri={redirectUri} feature={feature} />
                  {FIELDS[provider].map((f) => (
                    <div key={f.key}>
                      <label className="mb-1.5 block text-xs font-bold text-slate-600">{f.label}</label>
                      <div className="relative">
                        <input
                          type={f.secret && !show[f.key] ? "password" : "text"}
                          autoComplete="off"
                          value={creds[f.key] || ""}
                          onChange={(e) => setCreds({ ...creds, [f.key]: e.target.value })}
                          placeholder={conn && provider === "google" ? "Leave empty to keep the saved value" : f.placeholder}
                          className={`${inputCls} font-mono ${f.secret ? "pr-10" : ""}`}
                        />
                        {f.secret && (
                          <button type="button" onClick={() => setShow({ ...show, [f.key]: !show[f.key] })} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600">
                            {show[f.key] ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  <p className="text-[11px] text-slate-400">Stored encrypted and never shown again.{provider !== "google" && " We test the credentials before saving."}</p>
                  <div className="flex gap-2">
                    <button onClick={saveCreds} disabled={saving} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
                      {saving && <Loader2 size={14} className="animate-spin" />}
                      {provider === "google" ? "Save credentials" : "Test & connect"}
                    </button>
                    {editCreds && (
                      <button onClick={() => { setEditCreds(false); setCreds({}); }} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50">
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {conn && (
          <div className="border-t border-slate-100 px-6 py-4">
            <button onClick={disconnect} disabled={busy === "delete"} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold text-red-600 hover:bg-red-50 disabled:opacity-50">
              <Trash2 size={13} /> Disconnect
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
