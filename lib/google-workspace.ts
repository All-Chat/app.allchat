/* eslint-disable @typescript-eslint/no-explicit-any */
/* ============================================================================
   GOOGLE CONTACTS + GOOGLE DRIVE (server only)
   ----------------------------------------------------------------------------
   Both use the user's own Google connection (models/MeetingConnection,
   provider "google"), the same one as Google Calendar / Meet. Each feature
   needs its own permission (scope), asked for from its Integrations card.
     - Contacts: import / re-sync Google contacts into AllChat contacts.
     - Drive:    browse files and download one, so it can be used as template
                 or message media through the normal upload flows.
   ============================================================================ */

import mongoose from "mongoose";
import { connectDB } from "./mongodb";
import MeetingConnection from "../models/MeetingConnection";
import Contact from "../models/Contact";
import { decryptCreds, googleToken, hasGoogleScope, ProviderError, friendlyError, type GoogleCreds, type GoogleFeature } from "./meetings";
import { normalizePhone } from "./drip";
import { checkLimit, incrementUsage } from "./limits";
import { isAppBlocked } from "./integration-access";

const TIMEOUT_MS = 20_000;

/** Access token for a user's Google connection, if it has the feature's permission. */
export async function googleAccessFor(userId: any, feature: GoogleFeature) {
  await connectDB();
  const app = feature === "drive" ? "google-drive" : feature === "contacts" ? "google-contacts" : "google-calendar";
  if (feature !== "reviews" && (await isAppBlocked(String(userId), app)))
    throw new ProviderError(`${feature === "drive" ? "Google Drive" : feature === "contacts" ? "Google Contacts" : "Google Calendar"} isn't available on your plan. Contact your admin to turn it on.`, 403);
  const conn: any = await MeetingConnection.findOne({ userId, provider: "google" }).lean();
  if (!conn) throw new ProviderError("Google is not connected. Connect it on the Integrations page.", 412);
  if (feature === "reviews" && !hasGoogleScope(conn, feature)) throw new ProviderError("Google has not allowed AllChat to read your reviews yet. Press “Allow reviews”.", 412);
  if (!hasGoogleScope(conn, feature)) {
    const what = feature === "drive" ? "Google Drive" : feature === "contacts" ? "Google Contacts" : "Google Calendar";
    throw new ProviderError(`${what} access hasn't been allowed yet. Open ${what} on the Integrations page and press “Allow access”.`, 412);
  }
  const token = await googleToken(decryptCreds<GoogleCreds>(conn.credentialsEnc));
  return { token, conn };
}

async function gget(url: string, token: string) {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ProviderError(data?.error?.message || `HTTP ${res.status}`, res.status);
  return data;
}

/* ------------------------------------------------------------------ Contacts */

export interface ContactsSyncResult {
  created: number;
  updated: number;
  skipped: number;
  skippedByLimit: number;
  total: number;
}

/**
 * Import every Google contact that has a phone number. Existing contacts (same number)
 * get the tag and their email; their name is only filled in when it is still "Unknown".
 * New contacts count toward the account's contact limit.
 */
export async function syncGoogleContacts(userId: string): Promise<ContactsSyncResult> {
  const { token, conn } = await googleAccessFor(userId, "contacts");
  const tag = (conn.contactsTag || "").trim();
  const cc = conn.contactsDefaultCountryCode || "91";

  // 1. Read all Google contacts (paged, 1000 at a time).
  const people: { name: string; email: string; phones: string[] }[] = [];
  let pageToken = "";
  for (let page = 0; page < 50; page++) {
    const p = new URLSearchParams({ personFields: "names,phoneNumbers,emailAddresses", pageSize: "1000", sortOrder: "LAST_MODIFIED_DESCENDING" });
    if (pageToken) p.set("pageToken", pageToken);
    const data = await gget(`https://people.googleapis.com/v1/people/me/connections?${p}`, token);
    for (const person of data.connections || []) {
      people.push({
        name: person.names?.[0]?.displayName || "",
        email: person.emailAddresses?.[0]?.value || "",
        phones: (person.phoneNumbers || []).map((n: any) => n.canonicalForm || n.value).filter(Boolean),
      });
    }
    pageToken = data.nextPageToken || "";
    if (!pageToken) break;
  }

  // 2. One entry per phone number.
  let skipped = 0;
  const byPhone = new Map<string, { name: string; email: string }>();
  for (const person of people) {
    if (!person.phones.length) {
      skipped++;
      continue;
    }
    for (const raw of person.phones) {
      const phone = normalizePhone(raw, cc);
      if (!phone || phone.length < 8 || phone.length > 15) {
        skipped++;
        continue;
      }
      if (!byPhone.has(phone)) byPhone.set(phone, { name: person.name, email: person.email });
    }
  }

  // 3. Upsert, respecting the contact limit for new numbers.
  const phones = Array.from(byPhone.keys());
  const existing = await Contact.find({ userId, phone: { $in: phones } }).select("_id phone name").lean<any[]>();
  const existingByPhone = new Map(existing.map((c) => [c.phone, c]));
  const fresh = phones.filter((p) => !existingByPhone.has(p));

  const lim = await checkLimit(userId, "contacts");
  const room = lim.limit === -1 ? Infinity : Math.max(0, lim.remaining);
  const allowedFresh = new Set(fresh.slice(0, room === Infinity ? fresh.length : room));

  const now = new Date();
  const ops: any[] = [];
  for (const [phone, c] of byPhone) {
    const ex = existingByPhone.get(phone);
    if (ex) {
      const set: any = { updatedAt: now };
      if (c.email) set.email = c.email;
      if (c.name && (!ex.name || ex.name === "Unknown")) set.name = c.name;
      ops.push({ updateOne: { filter: { _id: ex._id }, update: { $set: set, ...(tag ? { $addToSet: { tags: tag } } : {}) } } });
    } else if (allowedFresh.has(phone)) {
      ops.push({
        insertOne: {
          document: {
            userId: new mongoose.Types.ObjectId(userId),
            phone,
            name: c.name || "Unknown",
            email: c.email,
            tags: tag ? [tag] : [],
            customFields: {},
            source: "google-contacts",
            createdAt: now,
            updatedAt: now,
          },
        },
      });
    }
  }
  for (let i = 0; i < ops.length; i += 1000) await Contact.bulkWrite(ops.slice(i, i + 1000), { ordered: false });
  if (allowedFresh.size) await incrementUsage(userId, "contacts", allowedFresh.size);

  const result: ContactsSyncResult = {
    created: allowedFresh.size,
    updated: existing.length,
    skipped,
    skippedByLimit: fresh.length - allowedFresh.size,
    total: people.length,
  };
  await MeetingConnection.updateOne(
    { _id: conn._id },
    {
      $set: {
        contactsLastSyncAt: now,
        contactsLastResult: { created: result.created, updated: result.updated, skipped: result.skipped + result.skippedByLimit },
        lastError: "",
      },
    }
  );
  return result;
}

/** Daily auto-sync for accounts that turned it on. Run by the utility worker. */
export async function runDueGoogleContactsSyncs(): Promise<number> {
  await connectDB();
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const due: any[] = await MeetingConnection.find({
    provider: "google",
    authorized: true,
    contactsAutoSync: true,
    $or: [{ contactsLastSyncAt: null }, { contactsLastSyncAt: { $lte: dayAgo } }],
  })
    .select("_id userId")
    .limit(20)
    .lean();
  let done = 0;
  for (const c of due) {
    // Claim it first so a slow or failing account isn't retried every minute.
    const claimed = await MeetingConnection.updateOne(
      { _id: c._id, $or: [{ contactsLastSyncAt: null }, { contactsLastSyncAt: { $lte: dayAgo } }] },
      { $set: { contactsLastSyncAt: new Date() } }
    );
    if (!claimed.modifiedCount) continue;
    try {
      await syncGoogleContacts(String(c.userId));
      done++;
    } catch (e) {
      await MeetingConnection.updateOne({ _id: c._id }, { $set: { lastError: `Contacts sync: ${friendlyError(e)}` } });
    }
  }
  return done;
}

/* ------------------------------------------------------------------ Drive */

export type DriveKind = "all" | "image" | "video" | "document" | "audio";

const KIND_QUERY: Record<Exclude<DriveKind, "all">, string> = {
  image: "(mimeType contains 'image/')",
  video: "(mimeType contains 'video/')",
  audio: "(mimeType contains 'audio/')",
  document:
    "(mimeType = 'application/pdf' or mimeType = 'application/vnd.google-apps.document' or mimeType = 'application/vnd.google-apps.spreadsheet' or mimeType = 'application/vnd.google-apps.presentation' or mimeType contains 'officedocument' or mimeType = 'application/msword' or mimeType = 'text/plain')",
};

const FOLDER = "application/vnd.google-apps.folder";

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size: number | null;
  modifiedTime: string;
  isFolder: boolean;
}

export async function listDriveFiles(userId: string, opts: { q?: string; kind?: DriveKind; folderId?: string; pageToken?: string }) {
  const { token } = await googleAccessFor(userId, "drive");
  const parts = ["trashed = false"];
  const search = (opts.q || "").trim().replace(/\\/g, "\\\\").replace(/'/g, "\\'").slice(0, 100);
  if (search) parts.push(`name contains '${search}'`);
  else if (opts.folderId) parts.push(`'${opts.folderId.replace(/[^\w-]/g, "")}' in parents`);
  const kind = opts.kind && opts.kind !== "all" ? KIND_QUERY[opts.kind] : "";
  // While browsing (not searching), also show folders so the user can open them.
  if (kind) parts.push(search ? kind : `(${kind} or mimeType = '${FOLDER}')`);

  const p = new URLSearchParams({
    q: parts.join(" and "),
    fields: "nextPageToken, files(id, name, mimeType, size, modifiedTime)",
    pageSize: "40",
    orderBy: "folder, modifiedTime desc",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
  });
  if (opts.pageToken) p.set("pageToken", opts.pageToken);
  const data = await gget(`https://www.googleapis.com/drive/v3/files?${p}`, token);
  const files: DriveFile[] = (data.files || []).map((f: any) => ({
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    size: f.size ? Number(f.size) : null,
    modifiedTime: f.modifiedTime,
    isFolder: f.mimeType === FOLDER,
  }));
  return { files, nextPageToken: (data.nextPageToken as string) || null };
}

/** Google Docs/Sheets/Slides can't be downloaded as-is: export them as PDF. */
const EXPORT_AS_PDF = new Set([
  "application/vnd.google-apps.document",
  "application/vnd.google-apps.spreadsheet",
  "application/vnd.google-apps.presentation",
  "application/vnd.google-apps.drawing",
]);

export const DRIVE_MAX_BYTES = 100 * 1024 * 1024;

/** Download a Drive file (Google Docs exported as PDF). */
export async function downloadDriveFile(userId: string, fileId: string) {
  const { token } = await googleAccessFor(userId, "drive");
  const id = fileId.replace(/[^\w-]/g, "");
  const meta = await gget(`https://www.googleapis.com/drive/v3/files/${id}?fields=id,name,mimeType,size&supportsAllDrives=true`, token);
  if (meta.mimeType === FOLDER) throw new ProviderError("That is a folder, not a file.", 400);
  if (meta.size && Number(meta.size) > DRIVE_MAX_BYTES) throw new ProviderError("That file is larger than 100 MB.", 413);

  const exportPdf = EXPORT_AS_PDF.has(meta.mimeType);
  if (!exportPdf && String(meta.mimeType).startsWith("application/vnd.google-apps."))
    throw new ProviderError("This kind of Google file can't be downloaded.", 400);
  const url = exportPdf
    ? `https://www.googleapis.com/drive/v3/files/${id}/export?mimeType=application/pdf`
    : `https://www.googleapis.com/drive/v3/files/${id}?alt=media&supportsAllDrives=true`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    throw new ProviderError(d?.error?.message || `HTTP ${res.status}`, res.status);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length > DRIVE_MAX_BYTES) throw new ProviderError("That file is larger than 100 MB.", 413);
  const name = exportPdf ? `${meta.name}.pdf` : meta.name;
  return { buffer, name: String(name), mimeType: exportPdf ? "application/pdf" : String(meta.mimeType || "application/octet-stream") };
}
