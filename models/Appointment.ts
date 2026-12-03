import mongoose from "mongoose";

const AppointmentSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    tenantId: { type: String, default: null, index: true },

    phone: { type: String, required: true, index: true },
    customerName: { type: String, default: "Customer" },
    serviceName: { type: String, default: "Appointment" },

    date: { type: String, required: true }, // YYYY-MM-DD (business timezone)
    time: { type: String, required: true }, // HH:mm (business timezone)
    startAt: { type: Date, required: true, index: true },
    durationMinutes: { type: Number, default: 30 },

    status: {
      type: String,
      enum: ["booked", "completed", "cancelled", "no_show"],
      default: "booked",
      index: true,
    },
    source: { type: String, enum: ["whatsapp", "manual"], default: "whatsapp" },
    notes: { type: String, default: "" },

    workflowId: { type: mongoose.Schema.Types.ObjectId, ref: "Workflow", default: null },
    phoneNumberId: { type: String, default: null },

    reminderSentAt: { type: Date, default: null },
    reminderError: { type: String, default: null },
  },
  { timestamps: true }
);

AppointmentSchema.index({ userId: 1, date: 1, time: 1, status: 1 });
AppointmentSchema.index({ status: 1, reminderSentAt: 1, startAt: 1 });

export default mongoose.models.Appointment ||
  mongoose.model("Appointment", AppointmentSchema);
