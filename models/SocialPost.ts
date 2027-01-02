import mongoose, { Schema, Model } from "mongoose";

export type SocialPostType = "feed" | "reel" | "story" | "video";

export interface ISocialPostTarget {
  accountId: string;
  platform: "facebook" | "instagram";
  name: string;
  /** "deleted" = was published, then deleted from Facebook/Instagram from AllChat. */
  status: "pending" | "published" | "failed" | "deleted";
  remoteId?: string | null;
  permalink?: string | null;
  error?: string | null;
  publishedAt?: Date | null;
  deletedAt?: Date | null;
}

/** A product from the Instagram shop shown on a photo (with a position) or a video (without). */
export type ProductTag = { id: string; name: string; x?: number; y?: number };

/** A post made in the AllChat publisher: drafted, scheduled or published to one or more accounts. */
export interface ISocialPost {
  userId: string;
  createdBy?: string | null;
  createdByName?: string;
  postType: SocialPostType;
  caption: string;
  /** Optional different text per platform; empty = use `caption`. */
  captions?: { facebook?: string; instagram?: string };
  igOptions?: { altText?: string; collaborators?: string[]; shareToFeed?: boolean; coverUrl?: string; thumbOffset?: number };
  link?: string;
  firstComment?: string;
  /** tags: Instagram people tagged on this photo / video. x, y = position on a photo, 0–1 from the top left. */
  media: { url: string; type: "image" | "video"; name?: string; tags?: { username: string; x?: number; y?: number }[]; products?: ProductTag[] }[];
  targets: ISocialPostTarget[];
  status: "draft" | "scheduled" | "publishing" | "published" | "partial" | "failed";
  scheduledAt?: Date | null;
  publishedAt?: Date | null;
  attempts: number;
  createdAt?: Date;
  updatedAt?: Date;
}

const TargetSchema = new Schema<ISocialPostTarget>(
  {
    accountId: { type: String, required: true },
    platform: { type: String, enum: ["facebook", "instagram"], required: true },
    name: { type: String, default: "" },
    status: { type: String, enum: ["pending", "published", "failed", "deleted"], default: "pending" },
    remoteId: { type: String, default: null },
    permalink: { type: String, default: null },
    error: { type: String, default: null },
    publishedAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null },
  },
  { _id: false }
);

const MediaSchema = new Schema(
  {
    url: { type: String, required: true },
    type: { type: String, enum: ["image", "video"], required: true },
    name: { type: String, default: "" },
    tags: { type: [new Schema({ username: { type: String, required: true }, x: Number, y: Number }, { _id: false })], default: [] },
    products: { type: [new Schema({ id: { type: String, required: true }, name: { type: String, default: "" }, x: Number, y: Number }, { _id: false, id: false })], default: [] },
  },
  { _id: false }
);

const SocialPostSchema = new Schema<ISocialPost>(
  {
    userId: { type: String, required: true, index: true },
    createdBy: { type: String, default: null },
    createdByName: { type: String, default: "" },
    postType: { type: String, enum: ["feed", "reel", "story", "video"], default: "feed" },
    caption: { type: String, default: "", maxlength: 63206 },
    captions: {
      facebook: { type: String, default: "", maxlength: 63206 },
      instagram: { type: String, default: "", maxlength: 2200 },
    },
    igOptions: {
      altText: { type: String, default: "", maxlength: 1000 },
      collaborators: { type: [String], default: [] },
      shareToFeed: { type: Boolean, default: true },
      coverUrl: { type: String, default: "" },
      thumbOffset: { type: Number, default: 0 },
    },
    link: { type: String, default: "" },
    firstComment: { type: String, default: "" },
    media: { type: [MediaSchema], default: [] },
    targets: { type: [TargetSchema], default: [] },
    status: {
      type: String,
      enum: ["draft", "scheduled", "publishing", "published", "partial", "failed"],
      default: "draft",
      index: true,
    },
    scheduledAt: { type: Date, default: null, index: true },
    publishedAt: { type: Date, default: null },
    attempts: { type: Number, default: 0 },
  },
  { timestamps: true }
);

SocialPostSchema.index({ status: 1, scheduledAt: 1 });

const SocialPost: Model<ISocialPost> =
  (mongoose.models.SocialPost as Model<ISocialPost>) || mongoose.model<ISocialPost>("SocialPost", SocialPostSchema);

export default SocialPost;
