import mongoose from "mongoose";

const SessionSchema = new mongoose.Schema({
  phone: { type: String, required: true, unique: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  workflowId: { type: mongoose.Schema.Types.ObjectId, ref: "Workflow" },
  currentStepId: { type: String, default: null },
  
  // 🔴 NEW FORM FIELDS
  formId: { type: mongoose.Schema.Types.ObjectId, ref: "Form", default: null },
  formFieldIndex: { type: Number, default: 0 },

  // Appointment booking conversation state (lib/appointments.ts)
  appointment: { type: mongoose.Schema.Types.Mixed, default: null },

  /** Questions of the workflow step "Raise a ticket" (lib/ticket-step.ts) */
  ticket: { type: mongoose.Schema.Types.Mixed, default: null },

  updatedAt: { type: Date, default: Date.now },
});

export default mongoose.models.Session || mongoose.model("Session", SessionSchema);