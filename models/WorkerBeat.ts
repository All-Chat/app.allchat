/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from "mongoose";

/** One record per work category, updated every few seconds by the program that runs it. */
const WorkerBeatSchema = new mongoose.Schema({
  _id: { type: String },
  at: { type: Date, default: null },
  builtIn: { type: Number, default: 0 },
  /** Workers busy right now */
  busy: { type: Number, default: 0 },
  /** Pieces of work finished on `day` (UTC) */
  day: { type: String, default: "" },
  done: { type: Number, default: 0 },
});

export default (mongoose.models.WorkerBeat as mongoose.Model<any>) || mongoose.model("WorkerBeat", WorkerBeatSchema);
