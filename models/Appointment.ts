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
    // The "Book Appointment" node that made it: its Rescheduled / Cancelled outputs
    // run when the customer later taps Change time / Cancel booking.
    workflowStepId: { type: String, default: null },
    phoneNumberId: { type: String, default: null },

    // When the date/time was last set (booking or reschedule): reminders that were
    // already due by then are skipped.
    scheduledAt: { type: Date, default: null },
    remindersSent: {
      type: [
        {
          reminderId: String,
          label: String,
          at: Date,
          ok: { type: Boolean, default: null },
          skipped: { type: Boolean, default: false },
          error: { type: String, default: null },
          _id: false,
        },
      ],
      default: [],
    },
    // Zoom / Google Meet / Teams link and the calendar events made for it (lib/meetings.ts).
    meetingUrl: { type: String, default: null },
    meetingProvider: { type: String, default: null },
    calendarEvents: {
      type: [{ provider: String, eventId: String, calendarId: String, _id: false }],
      default: [],
    },
    // Older single-reminder fields
    reminderSentAt: { type: Date, default: null },
    reminderError: { type: String, default: null },
  },
  { timestamps: true }
);

AppointmentSchema.index({ userId: 1, date: 1, time: 1, status: 1 });
AppointmentSchema.index({ status: 1, reminderSentAt: 1, startAt: 1 });

export default mongoose.models.Appointment ||
  mongoose.model("Appointment", AppointmentSchema);
