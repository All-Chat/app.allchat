/* eslint-disable @typescript-eslint/no-explicit-any */
/* Segment condition catalog — shared by the Segments page (client) and the
 * evaluator in lib/segments.ts (server). Keep it free of server imports. */

export type SegmentValueKind =
  | "none"        // operator needs no value (e.g. "is empty")
  | "text"        // free text
  | "number"      // a number
  | "days"        // a number of days
  | "date"        // a calendar date
  | "date_range"  // two calendar dates
  | "number_range"
  | "tags"        // pick tags
  | "options";    // pick from a list (campaigns, drips, statuses, …)

export type OptionSource =
  | "campaigns" | "drips" | "leadTypes" | "forms" | "segments"
  | "messageStatus" | "orderStatus" | "appointmentStatus";

export interface SegmentOperator { id: string; label: string; kind: SegmentValueKind }
export interface SegmentField {
  id: string;
  label: string;
  group: string;
  help?: string;
  operators: SegmentOperator[];
  /** Where "options"/"tags" values come from. */
  options?: OptionSource;
}

export interface SegmentCondition { field: string; operator: string; value?: any; value2?: any }
export interface SegmentGroup { match: "all" | "any"; conditions: SegmentCondition[] }
export interface SegmentDefinition {
  /** everyone / saved contacts / an uploaded list of numbers */
  audience: "everyone" | "contacts" | "upload";
  staticContacts?: { phone: string; name: string }[]; // only for audience "upload"
  baseSegments: string[];      // start from these segments (import) — empty = whole audience
  excludeSegments: string[];   // always remove members of these
  match: "all" | "any";        // how groups combine
  groups: SegmentGroup[];
}

/* ---------- operator sets ---------- */
const TEXT: SegmentOperator[] = [
  { id: "contains", label: "contains", kind: "text" },
  { id: "not_contains", label: "does not contain", kind: "text" },
  { id: "equals", label: "is exactly", kind: "text" },
  { id: "not_equals", label: "is not", kind: "text" },
  { id: "starts_with", label: "starts with", kind: "text" },
  { id: "ends_with", label: "ends with", kind: "text" },
  { id: "is_empty", label: "is empty / unknown", kind: "none" },
  { id: "is_not_empty", label: "is known", kind: "none" },
];

const NUMBER: SegmentOperator[] = [
  { id: "eq", label: "is equal to", kind: "number" },
  { id: "neq", label: "is not equal to", kind: "number" },
  { id: "gt", label: "is more than", kind: "number" },
  { id: "gte", label: "is at least", kind: "number" },
  { id: "lt", label: "is less than", kind: "number" },
  { id: "lte", label: "is at most", kind: "number" },
  { id: "between", label: "is between", kind: "number_range" },
];

const DATE_CORE: SegmentOperator[] = [
  { id: "on", label: "is on", kind: "date" },
  { id: "in_last_days", label: "within the last N days", kind: "days" },
  { id: "not_in_last_days", label: "not within the last N days", kind: "days" },
  { id: "more_than_days_ago", label: "more than N days ago", kind: "days" },
  { id: "after", label: "on or after", kind: "date" },
  { id: "before", label: "on or before", kind: "date" },
  { id: "between", label: "between", kind: "date_range" },
];
const DATE_EVER: SegmentOperator[] = [
  ...DATE_CORE,
  { id: "ever", label: "has ever happened", kind: "none" },
  { id: "never", label: "has never happened", kind: "none" },
];

/* Appointment dates: a contact matches if ANY of their appointments fits. */
const APPT_DATE: SegmentOperator[] = [
  { id: "ever", label: "has one (any date)", kind: "none" },
  { id: "never", label: "has none", kind: "none" },
  { id: "today", label: "is today", kind: "none" },
  { id: "tomorrow", label: "is tomorrow", kind: "none" },
  { id: "in_next_days", label: "is within the next N days", kind: "days" },
  { id: "in_last_days", label: "was within the last N days", kind: "days" },
  { id: "on", label: "is on", kind: "date" },
  { id: "after", label: "is on or after", kind: "date" },
  { id: "before", label: "is on or before", kind: "date" },
  { id: "between", label: "is between", kind: "date_range" },
];

const IN_LIST = (thing: string): SegmentOperator[] => [
  { id: "in_any", label: `is in any of these ${thing}`, kind: "options" },
  { id: "in_all", label: `is in all of these ${thing}`, kind: "options" },
  { id: "in_none", label: `is in none of these ${thing}`, kind: "options" },
  { id: "in_anything", label: `is in at least one ${thing.replace(/s$/, "")}`, kind: "none" },
  { id: "in_nothing", label: `is not in any ${thing.replace(/s$/, "")}`, kind: "none" },
];

const HAS_LIST: SegmentOperator[] = [
  { id: "has_any", label: "has any of", kind: "options" },
  { id: "has_none", label: "has none of", kind: "options" },
];

/* ---------- fields ---------- */
export const SEGMENT_FIELDS: SegmentField[] = [
  // Contact
  { id: "name", label: "Name", group: "Contact", operators: TEXT },
  { id: "phone", label: "Phone number", group: "Contact", help: "Digits only, e.g. starts with 91 for India", operators: TEXT.filter((o) => o.id !== "is_empty" && o.id !== "is_not_empty") },
  {
    id: "tags", label: "Tags", group: "Contact", options: undefined,
    operators: [
      { id: "has_any", label: "has any of", kind: "tags" },
      { id: "has_all", label: "has all of", kind: "tags" },
      { id: "has_none", label: "has none of", kind: "tags" },
      { id: "is_empty", label: "has no tags", kind: "none" },
      { id: "is_not_empty", label: "has at least one tag", kind: "none" },
    ],
  },
  { id: "tag_count", label: "Number of tags", group: "Contact", operators: NUMBER },
  { id: "created_at", label: "Contact added", group: "Contact", operators: DATE_CORE },
  { id: "saved_contact", label: "Saved contact", group: "Contact", help: "Exists in your contact list (not just messaged)", operators: [
    { id: "is_true", label: "yes", kind: "none" }, { id: "is_false", label: "no", kind: "none" },
  ] },
  { id: "opted_out", label: "Opted out", group: "Contact", operators: [
    { id: "is_true", label: "yes — is opted out", kind: "none" }, { id: "is_false", label: "no — not opted out", kind: "none" },
  ] },

  // Messaging
  { id: "last_incoming", label: "Last message received from them", group: "Messaging", operators: DATE_EVER },
  { id: "last_outgoing", label: "Last message sent to them", group: "Messaging", operators: DATE_EVER },
  { id: "last_activity", label: "Last chat activity (any direction)", group: "Messaging", operators: DATE_EVER },
  { id: "incoming_count", label: "Messages received from them", group: "Messaging", operators: NUMBER },
  { id: "outgoing_count", label: "Messages sent to them", group: "Messaging", operators: NUMBER },
  { id: "failed_count", label: "Failed messages to them", group: "Messaging", operators: NUMBER },
  { id: "message_text", label: "They sent a message that", group: "Messaging", operators: [
    { id: "contains", label: "contains", kind: "text" },
    { id: "not_contains", label: "never contained", kind: "text" },
  ] },
  { id: "message_status", label: "Message delivery status", group: "Messaging", options: "messageStatus", help: "Any message ever sent to them", operators: HAS_LIST },

  // Campaigns
  { id: "campaign", label: "Campaign recipient", group: "Campaigns", options: "campaigns", operators: IN_LIST("campaigns") },
  { id: "campaign_delivered", label: "Campaign delivered to them", group: "Campaigns", options: "campaigns", operators: IN_LIST("campaigns") },
  { id: "campaign_read", label: "Read the campaign", group: "Campaigns", options: "campaigns", operators: IN_LIST("campaigns") },
  { id: "campaign_replied", label: "Replied to the campaign", group: "Campaigns", options: "campaigns", operators: IN_LIST("campaigns") },
  { id: "campaign_clicked", label: "Clicked a link in the campaign", group: "Campaigns", options: "campaigns", help: "Needs click tracking on the template button or the campaign", operators: IN_LIST("campaigns") },
  { id: "campaign_failed", label: "Campaign failed for them", group: "Campaigns", options: "campaigns", operators: IN_LIST("campaigns") },
  { id: "campaign_count", label: "Number of campaigns received", group: "Campaigns", operators: NUMBER },
  { id: "campaign_last_reply", label: "Last campaign reply", group: "Campaigns", operators: DATE_EVER },

  // Drip
  { id: "drip", label: "Drip campaign enrolled", group: "Drip campaigns", options: "drips", operators: IN_LIST("drip campaigns") },
  { id: "drip_active", label: "Drip still running for them", group: "Drip campaigns", options: "drips", operators: IN_LIST("drip campaigns") },
  { id: "drip_completed", label: "Finished the drip", group: "Drip campaigns", options: "drips", operators: IN_LIST("drip campaigns") },
  { id: "drip_stopped", label: "Drip stopped for them", group: "Drip campaigns", options: "drips", help: "e.g. they replied or opted out", operators: IN_LIST("drip campaigns") },

  // Leads & forms
  { id: "lead_type", label: "Lead type", group: "Leads & forms", options: "leadTypes", operators: IN_LIST("lead types") },
  { id: "form", label: "Submitted form", group: "Leads & forms", options: "forms", operators: IN_LIST("forms") },

  // Orders
  { id: "order_count", label: "Number of orders", group: "Orders", operators: NUMBER },
  { id: "order_total", label: "Total order value", group: "Orders", operators: NUMBER },
  { id: "last_order", label: "Last order placed", group: "Orders", operators: DATE_EVER },
  { id: "order_status", label: "Has an order that is", group: "Orders", options: "orderStatus", operators: HAS_LIST },

  // Appointments — dates use the appointment's own day (business timezone)
  { id: "appt_any", label: "Has an appointment (any status)", group: "Appointments", operators: APPT_DATE },
  { id: "appt_upcoming", label: "Has an upcoming booked appointment", group: "Appointments", help: "Status booked, time not passed yet", operators: APPT_DATE.filter((o) => o.id !== "in_last_days") },
  { id: "appt_booked", label: "Has a booked appointment", group: "Appointments", help: "Status booked (past or future)", operators: APPT_DATE },
  { id: "appt_completed", label: "Has a completed appointment", group: "Appointments", operators: APPT_DATE },
  { id: "appt_cancelled", label: "Has a cancelled appointment", group: "Appointments", operators: APPT_DATE },
  { id: "appt_no_show", label: "Has a no-show appointment", group: "Appointments", operators: APPT_DATE },
  { id: "appointment_status", label: "Appointment status (any appointment)", group: "Appointments", options: "appointmentStatus", operators: HAS_LIST },
  { id: "appointment_count", label: "Number of appointments", group: "Appointments", help: "Cancelled ones not counted", operators: NUMBER },
  { id: "appointment_service", label: "Appointment service name", group: "Appointments", operators: [
    { id: "contains", label: "contains", kind: "text" },
    { id: "equals", label: "is exactly", kind: "text" },
    { id: "not_contains", label: "no appointment contains", kind: "text" },
  ] },
  { id: "last_appointment", label: "Last booking made (when they booked)", group: "Appointments", operators: DATE_EVER },

  // Segments
  { id: "segment", label: "Member of segment", group: "Segments", options: "segments", operators: IN_LIST("segments").filter((o) => o.id !== "in_anything" && o.id !== "in_nothing") },
];

export const SEGMENT_FIELD_MAP: Record<string, SegmentField> = Object.fromEntries(SEGMENT_FIELDS.map((f) => [f.id, f]));

export const STATIC_OPTIONS: Record<string, { value: string; label: string }[]> = {
  messageStatus: ["sent", "delivered", "read", "failed"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })),
  orderStatus: ["NEW", "CONFIRMED", "SHIPPED", "DELIVERED", "CANCELLED"].map((s) => ({ value: s, label: s[0] + s.slice(1).toLowerCase() })),
  appointmentStatus: [
    { value: "booked", label: "Booked" }, { value: "completed", label: "Completed" },
    { value: "cancelled", label: "Cancelled" }, { value: "no_show", label: "No-show" },
  ],
};

export function emptyDefinition(): SegmentDefinition {
  return { audience: "everyone", staticContacts: [], baseSegments: [], excludeSegments: [], match: "all", groups: [{ match: "all", conditions: [] }] };
}

/** Is this condition filled in enough to run? */
export function conditionReady(c: SegmentCondition): boolean {
  const f = SEGMENT_FIELD_MAP[c.field];
  const op = f?.operators.find((o) => o.id === c.operator);
  if (!f || !op) return false;
  switch (op.kind) {
    case "none": return true;
    case "text": return typeof c.value === "string" && c.value.trim() !== "";
    case "number": case "days": return c.value !== "" && c.value != null && !isNaN(Number(c.value));
    case "number_range": return [c.value, c.value2].every((v) => v !== "" && v != null && !isNaN(Number(v)));
    case "date": return !!c.value;
    case "date_range": return !!c.value && !!c.value2;
    case "tags": case "options": return Array.isArray(c.value) && c.value.length > 0;
  }
}
