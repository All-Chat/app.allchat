import mongoose, { Schema, models } from "mongoose";

/**
 * A user's own Zoom, Google or Microsoft (Outlook) account, used for appointments.
 *
 * - provider "zoom":    Zoom Server-to-Server OAuth app (account id, client id, client secret).
 * - provider "google":  the user's Google Cloud OAuth app + their refresh token.
 *                       Powers the Google Calendar, Google Meet, Google Contacts and
 *                       Google Drive cards (each asks Google for its own permission).
 * - provider "outlook": Microsoft Entra (Azure) app with Calendars.ReadWrite application
 *                       permission + the mailbox whose calendar is used. Can add Teams links.
 *
 * `credentialsEnc` is the JSON of the credentials, encrypted (lib/totp encryptSecret).
 */
const MeetingConnectionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    provider: { type: String, enum: ["zoom", "google", "outlook"], required: true },
    credentialsEnc: { type: String, required: true },
    /** Shown in the UI: the connected account's email or name. */
    accountLabel: { type: String, default: "" },
    /** Google only: false until the user finishes "Sign in with Google". */
    authorized: { type: Boolean, default: false },

    /** Add each new appointment to this calendar (google / outlook). */
    calendarSync: { type: Boolean, default: false },
    /** Create a meeting link for each new appointment (zoom; google = Meet; outlook = Teams). */
    meetingLinks: { type: Boolean, default: false },
    /** Google calendar id ("primary" by default). */
    calendarId: { type: String, default: "primary" },

    /** Google only: permissions (OAuth scopes) the user has granted. */
    scopes: { type: [String], default: [] },

    /** Google Contacts: re-import automatically once a day. */
    contactsAutoSync: { type: Boolean, default: false },
    contactsTag: { type: String, default: "Google Contacts" },
    contactsDefaultCountryCode: { type: String, default: "91" },
    contactsLastSyncAt: { type: Date, default: null },
    contactsLastResult: {
      created: { type: Number, default: 0 },
      updated: { type: Number, default: 0 },
      skipped: { type: Number, default: 0 },
    },

    lastError: { type: String, default: "" },
    lastUsedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

MeetingConnectionSchema.index({ userId: 1, provider: 1 }, { unique: true });

export default models.MeetingConnection || mongoose.model("MeetingConnection", MeetingConnectionSchema);
