import mongoose from "mongoose";

/**
 * Per-user configuration for the Appointment / Test Drive booking system.
 * Kept separate from everything else so the existing calendar is untouched.
 */
const TemplateRefSchema = new mongoose.Schema(
  {
    name: { type: String, default: "" },
    language: { type: String, default: "en" },
    // Values for the template body variables {{1}}, {{2}}, ... in order.
    // Placeholders: {name} {date} {time} {service}
    params: { type: [String], default: [] },
  },
  { _id: false }
);

const BusyBlockSchema = new mongoose.Schema(
  {
    date: { type: String, required: true }, // YYYY-MM-DD
    start: { type: String, default: "" }, // HH:mm ("" = whole day)
    end: { type: String, default: "" }, // HH:mm
    reason: { type: String, default: "" },
  },
  { _id: true }
);

const AppointmentSettingsSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true,
    },
    tenantId: { type: String, default: null, index: true },

    serviceName: { type: String, default: "Test Drive" },
    timezone: { type: String, default: "Asia/Kolkata" },

    // 0 = Sunday ... 6 = Saturday
    workingDays: { type: [Number], default: [1, 2, 3, 4, 5, 6] },
    startTime: { type: String, default: "10:00" },
    endTime: { type: String, default: "18:00" },
    slotMinutes: { type: Number, default: 30 },
    capacityPerSlot: { type: Number, default: 1 },
    bookingWindowDays: { type: Number, default: 14 },
    minNoticeMinutes: { type: Number, default: 60 },

    busyBlocks: { type: [BusyBlockSchema], default: [] },

    askDob: { type: Boolean, default: true },
    confirmationMessage: {
      type: String,
      default:
        "✅ Your {service} is booked for *{date}* at *{time}*. We look forward to seeing you, {name}!",
    },
    noSlotsMessage: {
      type: String,
      default:
        "Sorry, there are no free slots right now. Our team will get back to you shortly.",
    },

    // Reminders
    reminderEnabled: { type: Boolean, default: true },
    reminderHoursBefore: { type: Number, default: 24 },
    reminderMessage: {
      type: String,
      default:
        "⏰ Reminder: your {service} is on *{date}* at *{time}*. See you soon, {name}!",
    },
    reminderTemplate: { type: TemplateRefSchema, default: () => ({}) },

    // Birthdays
    birthdayEnabled: { type: Boolean, default: true },
    birthdaySendHour: { type: Number, default: 9 },
    birthdayMessage: {
      type: String,
      default: "🎂 Happy Birthday, {name}! Wishing you a wonderful year ahead.",
    },
    birthdayTemplate: { type: TemplateRefSchema, default: () => ({}) },

    // Number used for reminders/birthdays when the record has none
    defaultPhoneNumberId: { type: String, default: null },
  },
  { timestamps: true }
);

export default mongoose.models.AppointmentSettings ||
  mongoose.model("AppointmentSettings", AppointmentSettingsSchema);
