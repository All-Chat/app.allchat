/**
 * Apps the admin can allow or block per customer (Admin Panel → Integrations).
 * Ids are the Integrations catalogue ids. Client-safe: no server imports.
 * The REST API has its own switch there (User.restApi), because it is hidden at first.
 * Apps managed elsewhere (WhatsApp, Google Sheets, Razorpay, Meta…) are controlled from the Sidebar tab.
 */
export const CONTROLLED_APPS: { id: string; name: string; group: string }[] = [
  { id: "shopify", name: "Shopify", group: "E-commerce" },
  { id: "woocommerce", name: "WooCommerce", group: "E-commerce" },
  { id: "openai", name: "OpenAI (own key)", group: "AI" },
  { id: "claude", name: "Anthropic Claude", group: "AI" },
  { id: "gemini", name: "Google Gemini", group: "AI" },
  { id: "zoom", name: "Zoom", group: "Calendar & Meetings" },
  { id: "google-meet", name: "Google Meet", group: "Calendar & Meetings" },
  { id: "google-calendar", name: "Google Calendar", group: "Calendar & Meetings" },
  { id: "outlook-calendar", name: "Outlook Calendar", group: "Calendar & Meetings" },
  { id: "google-contacts", name: "Google Contacts", group: "Google" },
  { id: "google-drive", name: "Google Drive", group: "Google" },
  { id: "google-lead-forms", name: "Google Ads Lead Forms", group: "Leads & Forms" },
  { id: "google-forms", name: "Google Forms", group: "Leads & Forms" },
  { id: "typeform", name: "Typeform", group: "Leads & Forms" },
  { id: "jotform", name: "Jotform", group: "Leads & Forms" },
  { id: "zapier", name: "Zapier", group: "Automation" },
  { id: "make", name: "Make", group: "Automation" },
  { id: "pabbly", name: "Pabbly Connect", group: "Automation" },
  { id: "n8n", name: "n8n", group: "Automation" },
  { id: "webhooks", name: "Webhooks", group: "Automation" },
  { id: "slack", name: "Slack", group: "Team alerts" },
  { id: "ms-teams", name: "Microsoft Teams", group: "Team alerts" },
];

export const CONTROLLED_APP_IDS = new Set(CONTROLLED_APPS.map((a) => a.id));
