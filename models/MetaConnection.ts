import mongoose, { Schema, Model } from "mongoose";

/**
 * One Facebook login per AllChat account (the tenant owner). Holds the long-lived
 * user token (encrypted), the permissions that were granted, the ad accounts the
 * person can use and the Lead Ads → CRM sync settings.
 */
export interface IMetaConnection {
  userId: string;
  fbUserId: string;
  fbUserName?: string;
  fbUserPicture?: string;
  accessToken: string; // encrypted (lib/totp encryptSecret)
  tokenExpiresAt?: Date | null;
  scopes: string[];
  declinedScopes: string[];
  adAccounts: {
    id: string; // act_123
    accountId: string;
    name: string;
    currency: string;
    status: number;
    timezone?: string;
    amountSpent?: string;
  }[];
  defaultAdAccountId?: string | null;
  /** Pages and Instagram accounts disconnected one by one: Refresh must not bring them back. A new Facebook login does. */
  removedAccounts?: string[];
  status: "CONNECTED" | "EXPIRED" | "DISCONNECTED";
  lastError?: string | null;
  lastSyncedAt?: Date | null;
  leadSync: {
    autoSync: boolean;
    defaultLeadTypeId?: string | null;
    formStages: Record<string, string>; // formId -> LeadType id
    addToContacts: boolean;
    tag: string;
    autoAssign: boolean;
    whatsapp?: {
      enabled: boolean;
      template: Record<string, unknown> | null; // TemplateRef (lib/appointment-reminders)
      numberId?: string | null;
      defaultCountryCode: string;
    };
  };
  team: { publish: boolean; engage: boolean; manageAds: boolean; manageLeads: boolean };
  connectedBy?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

const MetaConnectionSchema = new Schema<IMetaConnection>(
  {
    userId: { type: String, required: true, unique: true, index: true },
    fbUserId: { type: String, required: true, index: true },
    fbUserName: { type: String, default: "" },
    fbUserPicture: { type: String, default: "" },
    accessToken: { type: String, required: true },
    tokenExpiresAt: { type: Date, default: null },
    scopes: { type: [String], default: [] },
    declinedScopes: { type: [String], default: [] },
    adAccounts: {
      type: [
        {
          _id: false,
          id: String,
          accountId: String,
          name: String,
          currency: String,
          status: Number,
          timezone: String,
          amountSpent: String,
        },
      ],
      default: [],
    },
    defaultAdAccountId: { type: String, default: null },
    removedAccounts: { type: [String], default: [] },
    status: { type: String, enum: ["CONNECTED", "EXPIRED", "DISCONNECTED"], default: "CONNECTED", index: true },
    lastError: { type: String, default: null },
    lastSyncedAt: { type: Date, default: null },
    leadSync: {
      autoSync: { type: Boolean, default: true },
      defaultLeadTypeId: { type: String, default: null },
      formStages: { type: Schema.Types.Mixed, default: {} },
      addToContacts: { type: Boolean, default: true },
      tag: { type: String, default: "meta-lead" },
      autoAssign: { type: Boolean, default: false },
      whatsapp: {
        enabled: { type: Boolean, default: false },
        template: { type: Schema.Types.Mixed, default: null },
        numberId: { type: String, default: null },
        defaultCountryCode: { type: String, default: "91" },
      },
    },
    team: {
      publish: { type: Boolean, default: true },
      engage: { type: Boolean, default: true },
      manageAds: { type: Boolean, default: false },
      manageLeads: { type: Boolean, default: true },
    },
    connectedBy: { type: String, default: null },
  },
  { timestamps: true, minimize: false }
);

const MetaConnection: Model<IMetaConnection> =
  (mongoose.models.MetaConnection as Model<IMetaConnection>) ||
  mongoose.model<IMetaConnection>("MetaConnection", MetaConnectionSchema);

export default MetaConnection;
