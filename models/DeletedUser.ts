/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose, { Schema, type Model } from "mongoose";

/** A deleted account: what is needed to bring it back with the same id, or how far removing its data is. */
export interface IDeletedUser {
  userId: string;
  name: string;
  /** "user": the data was kept. "all": the data is being removed too */
  mode: "user" | "all";
  /** The whole account as it was. Emptied once its data is removed */
  account: any;
  wipe: "" | "running" | "done" | "failed";
  wipeError: string;
  removed: number;
  deletedBy: string;
  deletedAt: Date;
}

const schema = new Schema<IDeletedUser>(
  {
    userId: { type: String, required: true, unique: true },
    name: { type: String, default: "" },
    mode: { type: String, enum: ["user", "all"], default: "user" },
    account: { type: Schema.Types.Mixed, default: null },
    wipe: { type: String, enum: ["", "running", "done", "failed"], default: "" },
    wipeError: { type: String, default: "" },
    removed: { type: Number, default: 0 },
    deletedBy: { type: String, default: "" },
    deletedAt: { type: Date, default: Date.now },
  },
  { versionKey: false, minimize: false }
);

const DeletedUser: Model<IDeletedUser> = mongoose.models.DeletedUser || mongoose.model<IDeletedUser>("DeletedUser", schema);
export default DeletedUser;
