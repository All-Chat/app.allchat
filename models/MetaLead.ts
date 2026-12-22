import mongoose, { Schema, Model } from "mongoose";

/** A Facebook / Instagram Lead Ads form submission. */
export interface IMetaLead {
  userId: string;
  leadgenId: string;
  platform: "facebook" | "instagram";
  isOrganic: boolean;
  pageId: string;
  pageName?: string;
  formId: string;
  formName?: string;
  adId?: string;
  adName?: string;
  adsetName?: string;
  campaignId?: string;
  campaignName?: string;
  fields: Record<string, string>;
  name: string;
  email: string;
  phone: string;
  createdTime: Date;
  whatsapp?: {
    status: "sending" | "sent" | "failed" | null;
    at?: Date | null;
    error?: string | null;
    charged?: number;
    template?: string;
  };
  crm: {
    synced: boolean;
    leadTypeId?: string | null;
    leadTypeName?: string;
    syncedAt?: Date | null;
    error?: string | null;
  };
  createdAt?: Date;
}

const MetaLeadSchema = new Schema<IMetaLead>(
  {
    userId: { type: String, required: true, index: true },
    leadgenId: { type: String, required: true },
    platform: { type: String, enum: ["facebook", "instagram"], default: "facebook" },
    isOrganic: { type: Boolean, default: false },
    pageId: { type: String, default: "", index: true },
    pageName: { type: String, default: "" },
    formId: { type: String, default: "", index: true },
    formName: { type: String, default: "" },
    adId: { type: String, default: "" },
    adName: { type: String, default: "" },
    adsetName: { type: String, default: "" },
    campaignId: { type: String, default: "" },
    campaignName: { type: String, default: "" },
    fields: { type: Schema.Types.Mixed, default: {} },
    name: { type: String, default: "" },
    email: { type: String, default: "" },
    phone: { type: String, default: "" },
    createdTime: { type: Date, default: Date.now, index: true },
    whatsapp: {
      status: { type: String, enum: ["sending", "sent", "failed", null], default: null },
      at: { type: Date, default: null },
      error: { type: String, default: null },
      charged: { type: Number, default: 0 },
      template: { type: String, default: "" },
    },
    crm: {
      synced: { type: Boolean, default: false },
      leadTypeId: { type: String, default: null },
      leadTypeName: { type: String, default: "" },
      syncedAt: { type: Date, default: null },
      error: { type: String, default: null },
    },
  },
  { timestamps: true, minimize: false }
);

MetaLeadSchema.index({ userId: 1, leadgenId: 1 }, { unique: true });

const MetaLead: Model<IMetaLead> =
  (mongoose.models.MetaLead as Model<IMetaLead>) || mongoose.model<IMetaLead>("MetaLead", MetaLeadSchema);

export default MetaLead;
