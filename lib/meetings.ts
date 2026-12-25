/* eslint-disable @typescript-eslint/no-explicit-any */
/* ============================================================================
   ZOOM · GOOGLE CALENDAR / MEET · OUTLOOK CALENDAR (server only)
   ----------------------------------------------------------------------------
   Each user connects their own account with their own app credentials
   (models/MeetingConnection). When an appointment is booked:
     - a meeting link is made with the chosen provider (Zoom, Google Meet or Teams),
     - the appointment is added to the connected Google and/or Outlook calendar.
   All of it is best effort: a failing provider never blocks a booking.
   ============================================================================ */

import crypto from "crypto";
import { connectDB } from "./mongodb";
import MeetingConnection from "../models/MeetingConnection";
import { encryptSecret, decryptSecret } from "./totp";
import { blockedApps } from "./integration-access";

export type MeetingProvider = "zoom" | "google" | "outlook";
export const MEETING_PROVIDERS: MeetingProvider[] = ["zoom", "google", "outlook"];

/** Integrations catalogue id → provider. */
export const APP_PROVIDER: Record<string, MeetingProvider> = {
  zoom: "zoom",
  "google-meet": "google",
  "google-calendar": "google",
  "outlook-calendar": "outlook",
};

const TIMEOUT_MS = 15_000;

export interface ZoomCreds { accountId: string; clientId: string; clientSecret: string }
export interface GoogleCreds { clientId: string; clientSecret: string; redirectUri?: string; refreshToken?: string }
export interface OutlookCreds { tenantId: string; clientId: string; clientSecret: string; mailbox: string }

export const encryptCreds = (c: any) => encryptSecret(JSON.stringify(c));
export const decryptCreds = <T = any>(s: string): T => JSON.parse(decryptSecret(s));

export class ProviderError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

async function request(url: string, init: RequestInit & { json?: any; form?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { ...(init.headers as any) };
  let body: any = init.body;
  if (init.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.json);
  } else if (init.form) {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    body = new URLSearchParams(init.form).toString();
  }
  const res = await fetch(url, { ...init, headers, body, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: text };
  }
  if (!res.ok) {
    const msg =
      data?.error_description || data?.error?.message || (typeof data?.error === "string" ? data.error : "") || data?.reason || data?.message || `HTTP ${res.status}`;
    throw new ProviderError(String(msg).slice(0, 300), res.status);
  }
  return data;
}

/** A short, clear error for the dashboard. */
export function friendlyError(e: any): string {
  if (/isn't available on your plan/.test(String(e?.message || ""))) return String(e.message);
  if (e?.name === "TimeoutError" || e?.name === "AbortError") return "The provider took too long to answer. Please try again.";
  const m = String(e?.message || "");
  if (/invalid_client|AADSTS7000215|AADSTS700016|AADSTS700038|AADSTS90002|client was not found|unauthorized_client/i.test(m))
    return "These credentials were rejected. Check the IDs and secret were copied correctly (no extra spaces) and the app is active.";
  if (/invalid_grant/i.test(m)) return "Google access has expired or was removed. Press “Sign in with Google” again.";
  if (/AADSTS65001|AADSTS7000112|consent/i.test(m)) return "Admin consent is missing. In Microsoft Entra, open the app's API permissions and press “Grant admin consent”.";
  if (/ErrorAccessDenied|Access is denied/i.test(m)) return "Access denied. Add the Calendars.ReadWrite application permission and grant admin consent.";
  if (/MailboxNotEnabledForRESTAPI|ResourceNotFound|ErrorInvalidUser/i.test(m)) return "That calendar email wasn't found, or it isn't a Microsoft 365 work mailbox.";
  if (e?.status === 401) return `The credentials were rejected: ${m}`;
  if (e?.status === 403) return `Permission denied. Check the app's permissions/scopes: ${e.message}`;
  return String(e?.message || "Something went wrong").slice(0, 300);
}

/* ------------------------------------------------------------------ Zoom */
// Zoom Server-to-Server OAuth: https://developers.zoom.us/docs/internal-apps/s2s-oauth/

async function zoomToken(c: ZoomCreds): Promise<string> {
  const basic = Buffer.from(`${c.clientId}:${c.clientSecret}`).toString("base64");
  const data = await request(
    `https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(c.accountId)}`,
    { method: "POST", headers: { Authorization: `Basic ${basic}` } }
  );
  return data.access_token;
}

export async function zoomTest(c: ZoomCreds) {
  const token = await zoomToken(c);
  const me = await request("https://api.zoom.us/v2/users/me", { headers: { Authorization: `Bearer ${token}` } });
  return { label: me.email || `${me.first_name || ""} ${me.last_name || ""}`.trim() || "Zoom account" };
}

export async function zoomCreateMeeting(c: ZoomCreds, m: MeetingInput) {
  const token = await zoomToken(c);
  const data = await request("https://api.zoom.us/v2/users/me/meetings", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    json: {
      topic: m.title.slice(0, 200),
      type: 2,
      start_time: m.start.toISOString(),
      duration: m.durationMinutes,
      timezone: m.timezone || "UTC",
      agenda: m.description?.slice(0, 2000),
      settings: { join_before_host: false, waiting_room: true },
    },
  });
  return { joinUrl: data.join_url as string, id: String(data.id) };
}

/* ------------------------------------------------------------------ Google */
// The user's own Google Cloud OAuth client; scope calendar.events (also creates Meet links).

export const GOOGLE_FEATURE_SCOPES = {
  calendar: "https://www.googleapis.com/auth/calendar.events",
  contacts: "https://www.googleapis.com/auth/contacts.readonly",
  drive: "https://www.googleapis.com/auth/drive.readonly",
} as const;
export type GoogleFeature = keyof typeof GOOGLE_FEATURE_SCOPES;

/** Does this Google connection have the permission a feature needs? */
export const hasGoogleScope = (conn: any, feature: GoogleFeature) =>
  !!conn?.authorized && (conn.scopes || []).includes(GOOGLE_FEATURE_SCOPES[feature]);

const stateKey = () => crypto.createHash("sha256").update(`meet-oauth:${process.env.NEXTAUTH_SECRET || ""}`).digest();

/** Signed OAuth state so the callback knows which user started it. Valid 15 minutes. */
export function signState(userId: string, feature = "calendar") {
  const payload = `${userId}.${Date.now()}.${feature}`;
  const sig = crypto.createHmac("sha256", stateKey()).update(payload).digest("base64url");
  return Buffer.from(`${payload}.${sig}`).toString("base64url");
}

export function verifyState(state: string): { userId: string; feature: string } | null {
  try {
    const [userId, ts, feature, sig] = Buffer.from(state, "base64url").toString().split(".");
    const expected = crypto.createHmac("sha256", stateKey()).update(`${userId}.${ts}.${feature}`).digest("base64url");
    if (!sig || sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    if (Date.now() - Number(ts) > 15 * 60_000) return null;
    return { userId, feature };
  } catch {
    return null;
  }
}

/** Ask for the given features' permissions, keeping the ones already granted. */
export function googleAuthUrl(c: GoogleCreds, redirectUri: string, state: string, scopes: string[], chooseAccount = false) {
  const p = new URLSearchParams({
    client_id: c.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: Array.from(new Set(["openid", "email", ...scopes])).join(" "),
    access_type: "offline",
    // To add a second Google account, Google must ask which one
    prompt: chooseAccount ? "select_account consent" : "consent",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

export async function googleExchangeCode(c: GoogleCreds, code: string, redirectUri: string) {
  const data = await request("https://oauth2.googleapis.com/token", {
    method: "POST",
    form: { code, client_id: c.clientId, client_secret: c.clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" },
  });
  let email = "";
  if (data.id_token) {
    try {
      email = JSON.parse(Buffer.from(String(data.id_token).split(".")[1], "base64url").toString()).email || "";
    } catch {
      /* ignore */
    }
  }
  const scopes = String(data.scope || "").split(/\s+/).filter(Boolean);
  return { refreshToken: data.refresh_token as string | undefined, email, scopes };
}

export async function googleToken(c: GoogleCreds): Promise<string> {
  if (!c.refreshToken) throw new ProviderError("Google is not signed in yet. Press “Sign in with Google”.");
  const data = await request("https://oauth2.googleapis.com/token", {
    method: "POST",
    form: { client_id: c.clientId, client_secret: c.clientSecret, refresh_token: c.refreshToken, grant_type: "refresh_token" },
  });
  return data.access_token;
}

export async function googleTest(c: GoogleCreds, calendarId = "primary") {
  const token = await googleToken(c);
  // calendar.events can't read calendar metadata, so list one upcoming event instead.
  await request(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?maxResults=1&timeMin=${encodeURIComponent(new Date().toISOString())}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  return { ok: true };
}

export async function googleCreateEvent(c: GoogleCreds, calendarId: string, m: MeetingInput, opts: { withMeet: boolean; extraLink?: string }) {
  const token = await googleToken(c);
  const end = new Date(m.start.getTime() + m.durationMinutes * 60_000);
  const description = [m.description, opts.extraLink ? `Meeting link: ${opts.extraLink}` : ""].filter(Boolean).join("\n\n");
  const data = await request(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId || "primary")}/events?conferenceDataVersion=${opts.withMeet ? 1 : 0}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      json: {
        summary: m.title,
        description,
        start: { dateTime: m.start.toISOString() },
        end: { dateTime: end.toISOString() },
        ...(opts.extraLink ? { location: opts.extraLink } : {}),
        ...(opts.withMeet
          ? { conferenceData: { createRequest: { requestId: crypto.randomUUID(), conferenceSolutionKey: { type: "hangoutsMeet" } } } }
          : {}),
      },
    }
  );
  const meet =
    data.hangoutLink || (data.conferenceData?.entryPoints || []).find((e: any) => e.entryPointType === "video")?.uri || null;
  return { eventId: String(data.id), meetUrl: meet as string | null };
}

export async function googleDeleteEvent(c: GoogleCreds, calendarId: string, eventId: string) {
  const token = await googleToken(c);
  await request(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId || "primary")}/events/${encodeURIComponent(eventId)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  }).catch((e) => {
    if (e?.status !== 404 && e?.status !== 410) throw e;
  });
}

/* ------------------------------------------------------------------ Outlook (Microsoft Graph) */
// Client-credentials flow: an Entra app with the Calendars.ReadWrite *application* permission
// (admin consent granted). Events go to the given mailbox's calendar.

async function outlookToken(c: OutlookCreds): Promise<string> {
  const data = await request(`https://login.microsoftonline.com/${encodeURIComponent(c.tenantId)}/oauth2/v2.0/token`, {
    method: "POST",
    form: { client_id: c.clientId, client_secret: c.clientSecret, scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" },
  });
  return data.access_token;
}

const graphUser = (c: OutlookCreds) => `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(c.mailbox)}`;

export async function outlookTest(c: OutlookCreds) {
  const token = await outlookToken(c);
  const cal = await request(`${graphUser(c)}/calendar`, { headers: { Authorization: `Bearer ${token}` } });
  return { label: cal?.owner?.address || c.mailbox };
}

const graphTime = (d: Date) => d.toISOString().replace("Z", "");

export async function outlookCreateEvent(c: OutlookCreds, m: MeetingInput, opts: { withTeams: boolean; extraLink?: string }) {
  const token = await outlookToken(c);
  const end = new Date(m.start.getTime() + m.durationMinutes * 60_000);
  const description = [m.description, opts.extraLink ? `Meeting link: ${opts.extraLink}` : ""].filter(Boolean).join("<br><br>");
  const data = await request(`${graphUser(c)}/events`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    json: {
      subject: m.title,
      body: { contentType: "HTML", content: description },
      start: { dateTime: graphTime(m.start), timeZone: "UTC" },
      end: { dateTime: graphTime(end), timeZone: "UTC" },
      ...(opts.extraLink ? { location: { displayName: opts.extraLink } } : {}),
      ...(opts.withTeams ? { isOnlineMeeting: true, onlineMeetingProvider: "teamsForBusiness" } : {}),
    },
  });
  return { eventId: String(data.id), teamsUrl: (data.onlineMeeting?.joinUrl as string) || null };
}

export async function outlookDeleteEvent(c: OutlookCreds, eventId: string) {
  const token = await outlookToken(c);
  await request(`${graphUser(c)}/events/${encodeURIComponent(eventId)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  }).catch((e) => {
    if (e?.status !== 404) throw e;
  });
}

/* ------------------------------------------------------------------ appointments */

export interface MeetingInput {
  title: string;
  description?: string;
  start: Date;
  durationMinutes: number;
  timezone?: string;
}

async function markError(id: any, err: any) {
  await MeetingConnection.updateOne({ _id: id }, { $set: { lastError: friendlyError(err) } }).catch(() => {});
}

/**
 * For a newly booked appointment: make a meeting link (if a provider has meeting links on)
 * and add it to each connected calendar. Saves meetingUrl / calendarEvents on the appointment.
 * Never throws.
 */
export async function syncNewAppointment(appt: any, timezone?: string): Promise<{ meetingUrl: string | null }> {
  try {
    await connectDB();
    const conns: any[] = await MeetingConnection.find({
      userId: appt.userId,
      $or: [{ calendarSync: true }, { meetingLinks: true }],
    }).lean();
    if (!conns.length) return { meetingUrl: null };

    const input: MeetingInput = {
      title: `${appt.serviceName || "Appointment"} with ${appt.customerName || "Customer"}`,
      description: [`Customer: ${appt.customerName || "Customer"}`, `Phone: +${appt.phone}`, appt.notes ? `Notes: ${appt.notes}` : "", "Booked on WhatsApp"]
        .filter(Boolean)
        .join("\n"),
      start: new Date(appt.startAt),
      durationMinutes: Number(appt.durationMinutes) || 30,
      timezone,
    };

    // Apps the admin blocked for this account act as if they were switched off.
    const blocked = await blockedApps(String(appt.userId));
    const byProvider = (p: MeetingProvider) => conns.find((c) => c.provider === p);
    const zoomRaw = byProvider("zoom");
    const zoom = zoomRaw && !blocked.has("zoom") ? zoomRaw : null;
    const googleRaw = byProvider("google");
    const google = googleRaw
      ? { ...googleRaw, calendarSync: googleRaw.calendarSync && !blocked.has("google-calendar"), meetingLinks: googleRaw.meetingLinks && !blocked.has("google-meet") }
      : null;
    const outlook = byProvider("outlook") && !blocked.has("outlook-calendar") ? byProvider("outlook") : null;

    let meetingUrl: string | null = null;
    let meetingProvider: string | null = null;
    const calendarEvents: { provider: string; eventId: string; calendarId?: string }[] = [];

    // 1. Zoom link first, so it can be put into the calendar events.
    if (zoom?.meetingLinks) {
      try {
        const z = await zoomCreateMeeting(decryptCreds<ZoomCreds>(zoom.credentialsEnc), input);
        meetingUrl = z.joinUrl;
        meetingProvider = "zoom";
      } catch (e) {
        console.error("[Meetings] Zoom meeting failed:", e);
        await markError(zoom._id, e);
      }
    }

    // 2. Google Calendar event (and/or Google Meet link).
    const googleCalendarOk = google?.authorized && (!(google.scopes || []).length || hasGoogleScope(google, "calendar"));
    if (googleCalendarOk && (google.calendarSync || (google.meetingLinks && !meetingUrl))) {
      try {
        const wantMeet = google.meetingLinks && !meetingUrl;
        const g = await googleCreateEvent(decryptCreds<GoogleCreds>(google.credentialsEnc), google.calendarId || "primary", input, {
          withMeet: wantMeet,
          extraLink: meetingUrl || undefined,
        });
        calendarEvents.push({ provider: "google", eventId: g.eventId, calendarId: google.calendarId || "primary" });
        if (wantMeet && g.meetUrl) {
          meetingUrl = g.meetUrl;
          meetingProvider = "google-meet";
        }
      } catch (e) {
        console.error("[Meetings] Google Calendar failed:", e);
        await markError(google._id, e);
      }
    }

    // 3. Outlook Calendar event (and/or Teams link).
    if (outlook && (outlook.calendarSync || (outlook.meetingLinks && !meetingUrl))) {
      try {
        const wantTeams = outlook.meetingLinks && !meetingUrl;
        const o = await outlookCreateEvent(decryptCreds<OutlookCreds>(outlook.credentialsEnc), input, {
          withTeams: wantTeams,
          extraLink: meetingUrl || undefined,
        });
        calendarEvents.push({ provider: "outlook", eventId: o.eventId });
        if (wantTeams && o.teamsUrl) {
          meetingUrl = o.teamsUrl;
          meetingProvider = "teams";
        }
      } catch (e) {
        console.error("[Meetings] Outlook Calendar failed:", e);
        await markError(outlook._id, e);
      }
    }

    if (meetingUrl || calendarEvents.length) {
      appt.meetingUrl = meetingUrl;
      appt.meetingProvider = meetingProvider;
      appt.calendarEvents = calendarEvents;
      if (typeof appt.save === "function") await appt.save();
      await MeetingConnection.updateMany(
        { _id: { $in: conns.map((c) => c._id) } },
        { $set: { lastUsedAt: new Date() } }
      ).catch(() => {});
    }
    return { meetingUrl };
  } catch (e) {
    console.error("[Meetings] Sync failed:", e);
    return { meetingUrl: null };
  }
}

/** When an appointment is cancelled: remove its calendar events. Never throws. */
export async function removeAppointmentEvents(appt: any) {
  const events: any[] = appt?.calendarEvents || [];
  if (!events.length) return;
  try {
    await connectDB();
    const conns: any[] = await MeetingConnection.find({ userId: appt.userId, provider: { $in: ["google", "outlook"] } }).lean();
    for (const ev of events) {
      const conn = conns.find((c) => c.provider === ev.provider);
      if (!conn) continue;
      try {
        if (ev.provider === "google") await googleDeleteEvent(decryptCreds(conn.credentialsEnc), ev.calendarId || "primary", ev.eventId);
        if (ev.provider === "outlook") await outlookDeleteEvent(decryptCreds(conn.credentialsEnc), ev.eventId);
      } catch (e) {
        console.error(`[Meetings] Could not remove ${ev.provider} event:`, e);
      }
    }
  } catch (e) {
    console.error("[Meetings] Remove events failed:", e);
  }
}

/** Text added to a booking confirmation when there is a meeting link. */
export const meetingLine = (url: string | null | undefined) => (url ? `\n\n🎥 Join the meeting: ${url}` : "");
