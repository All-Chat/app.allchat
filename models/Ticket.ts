import mongoose from "mongoose";
import { dropOldModel } from "../lib/fresh-model";

/** A question or complaint of a customer that stays open until it is solved (lib/tickets.ts). */
const TicketSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    no: { type: Number, required: true },
    phoneNumberId: { type: String, required: true },
    phone: { type: String, required: true }, // digits only
    name: { type: String, default: "" },
    title: { type: String, required: true },
    status: { type: String, enum: ["open", "waiting", "solved"], default: "open" },
    urgent: { type: Boolean, default: false },
    assignedTo: { type: String, default: "" },
    assignedName: { type: String, default: "" },
    /** What the team wrote, and what was changed (system) */
    notes: { type: [{ _id: false, text: String, byName: String, at: Date, system: Boolean }], default: [] },
    createdByName: { type: String, default: "" },
    /** Open since then: when it was made, or opened again */
    openedAt: { type: Date, default: Date.now },
    /** When the team was told that it takes too long */
    lateAt: { type: Date, default: null },
    solvedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
TicketSchema.index({ key: 1, no: 1 }, { unique: true });
TicketSchema.index({ key: 1, status: 1, updatedAt: -1 });
TicketSchema.index({ key: 1, phone: 1 });
dropOldModel("Ticket", TicketSchema);

export default mongoose.models.Ticket || mongoose.model("Ticket", TicketSchema);
