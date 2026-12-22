/* eslint-disable @typescript-eslint/no-explicit-any */
// Zoom, Google (Calendar + Meet) and Outlook Calendar connections for appointments.
// Credentials are encrypted at rest and never returned to the browser.
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import MeetingConnection from "@/models/MeetingConnection";
import { blockedApps } from "@/lib/integration-access";
import {
  MEETING_PROVIDERS, type MeetingProvider, encryptCreds, decryptCreds, friendlyError,
  zoomTest, outlookTest, type GoogleCreds,
} from "@/lib/meetings";

const PUBLIC =
  "provider accountLabel authorized calendarSync meetingLinks calendarId scopes contactsAutoSync contactsTag contactsDefaultCountryCode contactsLastSyncAt contactsLastResult lastError lastUsedAt updatedAt";

async function uid() {
  const s = await getServerSession(authOptions);
  return s?.user?.id || null;
}

const str = (v: any, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function GET() {
  const userId = await uid();
  if (!userId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  await connectDB();
  const docs: any[] = await MeetingConnection.find({ userId }).select(`${PUBLIC} credentialsEnc`).lean();
  const connections = docs.map(({ credentialsEnc, ...d }) => {
    let clientIdHint = "";
    try {
      const c = decryptCreds(credentialsEnc);
      clientIdHint = c.clientId ? `${String(c.clientId).slice(0, 12)}…` : "";
      if (d.provider === "outlook" && c.mailbox) d.accountLabel = d.accountLabel || c.mailbox;
    } catch {
      /* ignore */
    }
    return { ...d, clientIdHint };
  });
  return NextResponse.json({ success: true, connections });
}

/**
 * Save credentials and/or settings.
 * { provider, credentials?: {...}, calendarSync?, meetingLinks?, calendarId? }
 * Zoom and Outlook credentials are tested before they are saved.
 */
export async function PUT(req: Request) {
  try {
    const userId = await uid();
    if (!userId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const provider = body?.provider as MeetingProvider;
    if (!MEETING_PROVIDERS.includes(provider)) return NextResponse.json({ success: false, error: "Unknown provider" }, { status: 400 });
    {
      const blocked = await blockedApps(userId);
      const wants: string[] = [];
      if (provider === "zoom" && (body.credentials || body.meetingLinks === true)) wants.push("zoom");
      if (provider === "outlook" && (body.credentials || body.calendarSync === true || body.meetingLinks === true)) wants.push("outlook-calendar");
      if (provider === "google") {
        if (body.calendarSync === true) wants.push("google-calendar");
        if (body.meetingLinks === true) wants.push("google-meet");
        if (body.contactsAutoSync === true) wants.push("google-contacts");
      }
      const GOOGLE_APPS = ["google-calendar", "google-meet", "google-contacts", "google-drive"];
      if (provider === "google" && body.credentials && GOOGLE_APPS.every((a) => blocked.has(a))) wants.push("google-calendar");
      if (wants.some((a) => blocked.has(a))) return NextResponse.json({ success: false, error: "This app isn't available on your plan. Contact your admin to turn it on." }, { status: 403 });
    }

    await connectDB();
    const existing: any = await MeetingConnection.findOne({ userId, provider }).lean();
    const update: Record<string, any> = {};

    const c = body.credentials && typeof body.credentials === "object" ? body.credentials : null;
    if (c) {
      try {
        if (provider === "zoom") {
          const creds = { accountId: str(c.accountId, 100), clientId: str(c.clientId, 200), clientSecret: str(c.clientSecret, 300) };
          if (!creds.accountId || !creds.clientId || !creds.clientSecret)
            return NextResponse.json({ success: false, error: "Enter the Account ID, Client ID and Client Secret." }, { status: 400 });
          const t = await zoomTest(creds);
          update.credentialsEnc = encryptCreds(creds);
          update.accountLabel = t.label;
        } else if (provider === "outlook") {
          const creds = { tenantId: str(c.tenantId, 100), clientId: str(c.clientId, 100), clientSecret: str(c.clientSecret, 300), mailbox: str(c.mailbox, 200) };
          if (!creds.tenantId || !creds.clientId || !creds.clientSecret || !creds.mailbox)
            return NextResponse.json({ success: false, error: "Enter the Tenant ID, Client ID, Client Secret and calendar email." }, { status: 400 });
          const t = await outlookTest(creds);
          update.credentialsEnc = encryptCreds(creds);
          update.accountLabel = t.label;
        } else {
          const prev: GoogleCreds | null = existing ? decryptCreds(existing.credentialsEnc) : null;
          const clientId = str(c.clientId, 200) || prev?.clientId || "";
          const clientSecret = str(c.clientSecret, 300) || prev?.clientSecret || "";
          if (!clientId || !clientSecret)
            return NextResponse.json({ success: false, error: "Enter your Google OAuth Client ID and Client Secret." }, { status: 400 });
          const same = prev && prev.clientId === clientId && prev.clientSecret === clientSecret;
          update.credentialsEnc = encryptCreds(same ? prev : { clientId, clientSecret });
          if (!same) {
            update.authorized = false;
            update.accountLabel = "";
            update.scopes = [];
          }
        }
        update.lastError = "";
      } catch (e: any) {
        return NextResponse.json({ success: false, error: friendlyError(e) }, { status: 400 });
      }
    } else if (!existing) {
      return NextResponse.json({ success: false, error: "Enter your credentials first." }, { status: 400 });
    }

    if (typeof body.calendarSync === "boolean" && provider !== "zoom") update.calendarSync = body.calendarSync;
    if (typeof body.meetingLinks === "boolean") {
      update.meetingLinks = body.meetingLinks;
      // One meeting-link provider at a time (Zoom, Google Meet or Teams).
      if (body.meetingLinks) await MeetingConnection.updateMany({ userId, provider: { $ne: provider } }, { $set: { meetingLinks: false } });
    }
    if (provider === "google" && typeof body.calendarId === "string") update.calendarId = str(body.calendarId, 300) || "primary";
    if (provider === "google" && typeof body.contactsAutoSync === "boolean") update.contactsAutoSync = body.contactsAutoSync;
    if (provider === "google" && typeof body.contactsTag === "string") update.contactsTag = str(body.contactsTag, 40);
    if (provider === "google" && typeof body.contactsDefaultCountryCode === "string")
      update.contactsDefaultCountryCode = body.contactsDefaultCountryCode.replace(/\D/g, "").slice(0, 4) || "91";

    const saved = await MeetingConnection.findOneAndUpdate(
      { userId, provider },
      { $set: update, $setOnInsert: { userId, provider } },
      { upsert: true, returnDocument: "after", runValidators: true }
    )
      .select(PUBLIC)
      .lean();
    return NextResponse.json({ success: true, connection: saved });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const userId = await uid();
  if (!userId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const provider = new URL(req.url).searchParams.get("provider") as MeetingProvider;
  if (!MEETING_PROVIDERS.includes(provider)) return NextResponse.json({ success: false, error: "Unknown provider" }, { status: 400 });
  await connectDB();
  await MeetingConnection.deleteOne({ userId, provider });
  return NextResponse.json({ success: true });
}
