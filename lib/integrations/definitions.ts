/**
 * Shared (browser + server) definitions for working integrations.
 * No secrets or server imports here.
 */

export type SetupKind =
  /** Receives leads at an inbound URL (form tools). */
  | "inbound"
  /** Posts AllChat events to a URL the customer gives (generic webhooks). */
  | "outbound"
  /** Posts readable alerts to a chat app's incoming-webhook URL (Slack, Teams). */
  | "notify"
  /** No-code tools: inbound URL + outgoing events + REST API. */
  | "automation"
  /** API keys for the REST API. */
  | "api";

export const EVENTS = [
  { id: "message.received", label: "New incoming WhatsApp message" },
  { id: "message.status", label: "Message delivered / read / failed" },
  { id: "order.created", label: "New WhatsApp order" },
  { id: "form.submitted", label: "Form response submitted" },
  { id: "lead.received", label: "Lead received from a connected app" },
] as const;

export type EventType = (typeof EVENTS)[number]["id"];

export const EVENT_IDS = EVENTS.map((e) => e.id) as EventType[];

/** Apps that can be connected, by catalogue id. */
export const WORKING_APPS: Record<string, SetupKind> = {
  zapier: "automation",
  make: "automation",
  pabbly: "automation",
  n8n: "automation",
  "google-forms": "inbound",
  "google-lead-forms": "inbound",
  typeform: "inbound",
  jotform: "inbound",
  webhooks: "outbound",
  "rest-api": "api",
  slack: "notify",
  "ms-teams": "notify",
};

export function setupKindFor(appId: string): SetupKind | null {
  return WORKING_APPS[appId] ?? null;
}
