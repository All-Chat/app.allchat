/**
 * Catalogue of apps shown on /integrations.
 *
 * `kind` says how far each one is built:
 *  - "native":  works today. Either `href` opens the AllChat page that sets it
 *               up (with `statusKey` for a live "Connected" badge), or it is set
 *               up on the Integrations page itself (lib/integrations/definitions).
 *  - "soon":    planned; customers can ask for it from the page.
 */

export type IntegrationKind = "native" | "soon";

export type StatusKey = "whatsapp" | "googleSheets" | "razorpay" | "metaCatalog" | "facebook" | "instagram" | "metaAds" | "metaLeads" | "webWidget" | "telegram";

export interface Integration {
  id: string;
  name: string;
  /** Short monogram shown on the logo tile. */
  mark: string;
  /** Brand-ish colour for the logo tile. */
  color: string;
  category: CategoryId;
  description: string;
  /** What it powers inside AllChat (shown as chips). */
  powers: string[];
  kind: IntegrationKind;
  href?: string;
  statusKey?: StatusKey;
  popular?: boolean;
}

export type CategoryId =
  | "channels"
  | "ecommerce"
  | "payments"
  | "crm"
  | "leads"
  | "data"
  | "calendar"
  | "forms"
  | "ai"
  | "automation"
  | "team";

export const CATEGORIES: { id: CategoryId; name: string; blurb: string }[] = [
  { id: "channels", name: "Messaging Channels", blurb: "Reach customers where they already chat." },
  { id: "ecommerce", name: "E-commerce & Shipping", blurb: "Sync products, orders and delivery updates." },
  { id: "payments", name: "Payments", blurb: "Collect payments inside WhatsApp conversations." },
  { id: "crm", name: "CRM & Sales", blurb: "Keep contacts, leads and deals in sync." },
  { id: "leads", name: "Lead Sources & Ads", blurb: "Pull new leads straight into your pipeline." },
  { id: "data", name: "Sheets & Data", blurb: "Run campaigns from spreadsheets and databases." },
  { id: "calendar", name: "Calendar & Meetings", blurb: "Book appointments and send reminders." },
  { id: "forms", name: "Forms & Surveys", blurb: "Turn form submissions into WhatsApp follow-ups." },
  { id: "ai", name: "AI & Chatbots", blurb: "Answer customers automatically with AI agents." },
  { id: "automation", name: "Automation & Developers", blurb: "Connect thousands of apps with no code." },
  { id: "team", name: "Team & Helpdesk", blurb: "Get alerts and hand chats to your support desk." },
];

export const INTEGRATIONS: Integration[] = [
  /* ---------------- Messaging channels ---------------- */
  {
    id: "whatsapp", name: "WhatsApp Business API", mark: "WA", color: "#25D366", category: "channels",
    description: "Official Meta Cloud API for live chat, templates, campaigns and automation.",
    powers: ["Live Chat", "Campaigns", "Templates"], kind: "native", href: "/settings", statusKey: "whatsapp", popular: true,
  },
  {
    id: "instagram", name: "Instagram", mark: "IG", color: "#E1306C", category: "channels",
    description: "Publish posts, reels, stories and carousels, reply to DMs and comments, and see insights — all from AllChat.",
    powers: ["Social Inbox", "Posts & Reels", "Comments", "Insights"], kind: "native", href: "/social/accounts", statusKey: "instagram", popular: true,
  },
  {
    id: "messenger", name: "Facebook Pages & Messenger", mark: "FB", color: "#1877F2", category: "channels",
    description: "Connect your Pages to publish posts and videos, answer Messenger chats and comments, and track Page insights.",
    powers: ["Social Inbox", "Posts & Videos", "Comments", "Insights"], kind: "native", href: "/social/accounts", statusKey: "facebook", popular: true,
  },
  {
    id: "telegram", name: "Telegram", mark: "TG", color: "#229ED9", category: "channels",
    description: "Connect your Telegram bot to answer customers in a Telegram inbox and send broadcasts from AllChat.",
    powers: ["Telegram Inbox", "Broadcasts"], kind: "native", href: "/telegram/settings", statusKey: "telegram",
  },
  {
    id: "sms", name: "SMS (MSG91 / Twilio)", mark: "SMS", color: "#F22F46", category: "channels",
    description: "Fall back to SMS when a number is not on WhatsApp.",
    powers: ["Campaigns", "OTP"], kind: "soon",
  },
  {
    id: "email", name: "Email (Gmail / SMTP)", mark: "@", color: "#EA4335", category: "channels",
    description: "Send campaign reports and follow-ups by email.",
    powers: ["Follow-ups", "Reports"], kind: "soon",
  },
  {
    id: "web-widget", name: "Website Chat Widget", mark: "</>", color: "#0F766E", category: "channels",
    description: "A WhatsApp chat button and QR for your website that opens a chat with you.",
    powers: ["Leads", "Live Chat", "QR Code"], kind: "native", href: "/web-widget", statusKey: "webWidget",
  },
  {
    id: "rcs", name: "RCS Business Messaging", mark: "RCS", color: "#4285F4", category: "channels",
    description: "Rich branded messages on Android Messages.",
    powers: ["Campaigns"], kind: "soon",
  },

  /* ---------------- E-commerce & shipping ---------------- */
  {
    id: "meta-catalog", name: "Meta Commerce Catalog", mark: "MC", color: "#0866FF", category: "ecommerce",
    description: "Sync your AllChat products to a WhatsApp catalogue and take orders in chat.",
    powers: ["WhatsApp Shop", "Orders"], kind: "native", href: "/ecommerce/whatsapp", statusKey: "metaCatalog", popular: true,
  },
  {
    id: "shopify", name: "Shopify", mark: "S", color: "#5E8E3E", category: "ecommerce",
    description: "Order confirmations, abandoned-cart recovery, COD verification and shipping updates.",
    powers: ["Orders", "Cart Recovery", "Products"], kind: "soon", popular: true,
  },
  {
    id: "woocommerce", name: "WooCommerce", mark: "Woo", color: "#7F54B3", category: "ecommerce",
    description: "Send WhatsApp order and payment updates from your WordPress store.",
    powers: ["Orders", "Cart Recovery"], kind: "soon", popular: true,
  },
  {
    id: "magento", name: "Magento / Adobe Commerce", mark: "M", color: "#EE672F", category: "ecommerce",
    description: "Order notifications and product sync for Magento stores.",
    powers: ["Orders", "Products"], kind: "soon",
  },
  {
    id: "wix", name: "Wix Stores", mark: "Wix", color: "#0C6EFC", category: "ecommerce",
    description: "WhatsApp alerts for new orders and bookings on Wix.",
    powers: ["Orders"], kind: "soon",
  },
  {
    id: "shiprocket", name: "Shiprocket", mark: "SR", color: "#7C3AED", category: "ecommerce",
    description: "Automatic shipped, out-for-delivery and delivered messages with tracking links.",
    powers: ["Order Status", "Tracking"], kind: "soon", popular: true,
  },
  {
    id: "delhivery", name: "Delhivery", mark: "DL", color: "#E11D48", category: "ecommerce",
    description: "Delivery status updates pushed to customers on WhatsApp.",
    powers: ["Order Status", "Tracking"], kind: "soon",
  },

  /* ---------------- Payments ---------------- */
  {
    id: "razorpay", name: "Razorpay", mark: "Rz", color: "#0C2451", category: "payments",
    description: "Send payment links for WhatsApp orders and mark them paid automatically.",
    powers: ["Payment Links", "Orders"], kind: "native", href: "/ecommerce/orders/settings", statusKey: "razorpay", popular: true,
  },
  {
    id: "stripe", name: "Stripe", mark: "St", color: "#635BFF", category: "payments",
    description: "International payment links and receipts over WhatsApp.",
    powers: ["Payment Links"], kind: "soon",
  },
  {
    id: "cashfree", name: "Cashfree", mark: "CF", color: "#6933D3", category: "payments",
    description: "UPI and card payment links with instant confirmation messages.",
    powers: ["Payment Links"], kind: "soon",
  },
  {
    id: "payu", name: "PayU", mark: "PU", color: "#A6C307", category: "payments",
    description: "Collect payments and send status updates in chat.",
    powers: ["Payment Links"], kind: "soon",
  },
  {
    id: "phonepe", name: "PhonePe", mark: "Pe", color: "#5F259F", category: "payments",
    description: "UPI payment requests for orders and appointments.",
    powers: ["Payment Links"], kind: "soon",
  },
  {
    id: "paypal", name: "PayPal", mark: "PP", color: "#003087", category: "payments",
    description: "Global checkout links for international customers.",
    powers: ["Payment Links"], kind: "soon",
  },

  /* ---------------- CRM & sales ---------------- */
  {
    id: "hubspot", name: "HubSpot", mark: "HS", color: "#FF7A59", category: "crm",
    description: "Two-way contact sync and WhatsApp messages logged on the contact timeline.",
    powers: ["Contacts", "Leads", "Chat History"], kind: "soon", popular: true,
  },
  {
    id: "zoho-crm", name: "Zoho CRM", mark: "Z", color: "#E42527", category: "crm",
    description: "Push leads and lead stages from AllChat to Zoho and trigger messages on updates.",
    powers: ["Leads", "Workflows"], kind: "soon", popular: true,
  },
  {
    id: "salesforce", name: "Salesforce", mark: "SF", color: "#00A1E0", category: "crm",
    description: "Sync leads and log WhatsApp conversations to Salesforce records.",
    powers: ["Leads", "Chat History"], kind: "soon",
  },
  {
    id: "leadsquared", name: "LeadSquared", mark: "LS", color: "#0F4C81", category: "crm",
    description: "Send WhatsApp follow-ups when a lead changes stage.",
    powers: ["Leads", "Follow-ups"], kind: "soon",
  },
  {
    id: "pipedrive", name: "Pipedrive", mark: "P", color: "#1A1A1A", category: "crm",
    description: "Create deals from chats and notify on deal movement.",
    powers: ["Leads", "Pipeline"], kind: "soon",
  },
  {
    id: "freshsales", name: "Freshsales", mark: "FS", color: "#F26722", category: "crm",
    description: "Contacts and conversation sync with Freshworks CRM.",
    powers: ["Contacts", "Leads"], kind: "soon",
  },
  {
    id: "bitrix24", name: "Bitrix24", mark: "B24", color: "#2FC6F6", category: "crm",
    description: "Leads and open-line chats synced with Bitrix24.",
    powers: ["Leads", "Live Chat"], kind: "soon",
  },

  /* ---------------- Lead sources & ads ---------------- */
  {
    id: "meta-ads", name: "Meta Ads (Facebook & Instagram)", mark: "Ads", color: "#0866FF", category: "leads",
    description: "Create and run ad campaigns — image, video, carousel or boosted posts — with budgets, audiences, map targeting and live results.",
    powers: ["Ad Campaigns", "Ad Performance", "Billing"], kind: "native", href: "/meta-ads", statusKey: "metaAds", popular: true,
  },
  {
    id: "fb-lead-ads", name: "Facebook & Instagram Lead Ads", mark: "LA", color: "#1877F2", category: "leads",
    description: "New ad leads land in your Lead Pipeline and All Contacts, with an optional instant WhatsApp welcome.",
    powers: ["Lead Pipeline", "Contacts", "WhatsApp"], kind: "native", href: "/lead-ads/settings", statusKey: "metaLeads", popular: true,
  },
  {
    id: "ctwa", name: "Click-to-WhatsApp Ads", mark: "CTW", color: "#128C7E", category: "leads",
    description: "Create ads whose button opens a WhatsApp chat with you — new chats land in Live Chat.",
    powers: ["Live Chat", "Meta Ads"], kind: "native", href: "/meta-ads/create", statusKey: "metaAds",
  },
  {
    id: "google-lead-forms", name: "Google Ads Lead Forms", mark: "G", color: "#FBBC04", category: "leads",
    description: "Capture Google Ads lead form submissions as WhatsApp leads.",
    powers: ["Lead Pipeline"], kind: "native",
  },
  {
    id: "indiamart", name: "IndiaMART", mark: "IM", color: "#2E3192", category: "leads",
    description: "Pull IndiaMART buyer enquiries and reply on WhatsApp in seconds.",
    powers: ["Lead Pipeline", "Auto-assignment"], kind: "soon",
  },
  {
    id: "justdial", name: "JustDial", mark: "JD", color: "#FF6F00", category: "leads",
    description: "JustDial enquiries delivered to your team with auto-assignment.",
    powers: ["Lead Pipeline", "Auto-assignment"], kind: "soon",
  },
  {
    id: "tradeindia", name: "TradeIndia", mark: "TI", color: "#D32F2F", category: "leads",
    description: "B2B buyer leads synced into AllChat.",
    powers: ["Lead Pipeline"], kind: "soon",
  },
  {
    id: "linkedin-lead-gen", name: "LinkedIn Lead Gen Forms", mark: "in", color: "#0A66C2", category: "leads",
    description: "Follow up LinkedIn ad leads on WhatsApp.",
    powers: ["Lead Pipeline"], kind: "soon",
  },

  /* ---------------- Sheets & data ---------------- */
  {
    id: "google-sheets", name: "Google Sheets", mark: "GS", color: "#0F9D58", category: "data",
    description: "Run campaigns from a sheet, keep it synced and write delivery reports back.",
    powers: ["Sheet Sync", "Campaigns", "Reports"], kind: "native", href: "/settings", statusKey: "googleSheets", popular: true,
  },
  {
    id: "excel", name: "Excel / CSV Import", mark: "XL", color: "#107C41", category: "data",
    description: "Upload contact lists for campaigns and drip sequences.",
    powers: ["Campaigns", "Drip Campaigns"], kind: "native", href: "/campaigns/create",
  },
  {
    id: "airtable", name: "Airtable", mark: "AT", color: "#18BFFF", category: "data",
    description: "Use Airtable bases as contact lists and campaign triggers.",
    powers: ["Campaigns", "Workflows"], kind: "soon",
  },
  {
    id: "google-contacts", name: "Google Contacts", mark: "GC", color: "#1A73E8", category: "data",
    description: "Import and sync your Google contacts.",
    powers: ["Contacts"], kind: "native",
  },
  {
    id: "google-drive", name: "Google Drive", mark: "GD", color: "#1FA463", category: "data",
    description: "Pick template media and send files straight from Drive.",
    powers: ["Templates", "Media"], kind: "native",
  },
  {
    id: "notion", name: "Notion", mark: "N", color: "#111111", category: "data",
    description: "Log leads and chat summaries to a Notion database.",
    powers: ["Leads"], kind: "soon",
  },

  /* ---------------- Calendar & meetings ---------------- */
  {
    id: "google-calendar", name: "Google Calendar", mark: "31", color: "#4285F4", category: "calendar",
    description: "Add every booked appointment to your Google Calendar automatically.",
    powers: ["Appointments", "Calendar"], kind: "native", popular: true,
  },
  {
    id: "outlook-calendar", name: "Outlook Calendar", mark: "OL", color: "#0078D4", category: "calendar",
    description: "Sync bookings with Microsoft 365 calendars, with optional Teams links.",
    powers: ["Appointments", "Calendar"], kind: "native",
  },
  {
    id: "calendly", name: "Calendly", mark: "C", color: "#006BFF", category: "calendar",
    description: "WhatsApp confirmations and reminders for Calendly bookings.",
    powers: ["Appointments", "Reminders"], kind: "soon",
  },
  {
    id: "zoom", name: "Zoom", mark: "Zm", color: "#2D8CFF", category: "calendar",
    description: "Create meeting links for appointments and share them on WhatsApp.",
    powers: ["Appointments"], kind: "native",
  },
  {
    id: "google-meet", name: "Google Meet", mark: "GM", color: "#00897B", category: "calendar",
    description: "Attach Google Meet links to bookings and send them on WhatsApp.",
    powers: ["Appointments"], kind: "native",
  },

  /* ---------------- Forms & surveys ---------------- */
  {
    id: "allchat-forms", name: "AllChat Forms", mark: "AF", color: "#059669", category: "forms",
    description: "Built-in forms with shareable links; responses saved to your account.",
    powers: ["Forms", "Leads"], kind: "native", href: "/forms",
  },
  {
    id: "google-forms", name: "Google Forms", mark: "GF", color: "#7248B9", category: "forms",
    description: "Send a WhatsApp message when someone submits your Google Form.",
    powers: ["Leads", "Follow-ups"], kind: "native",
  },
  {
    id: "typeform", name: "Typeform", mark: "Tf", color: "#262627", category: "forms",
    description: "Follow up Typeform responses on WhatsApp.",
    powers: ["Leads", "Follow-ups"], kind: "native",
  },
  {
    id: "jotform", name: "Jotform", mark: "JF", color: "#FF6100", category: "forms",
    description: "Jotform submissions as leads with instant replies.",
    powers: ["Leads"], kind: "native",
  },

  /* ---------------- AI & chatbots ---------------- */
  {
    id: "allchat-ai", name: "AllChat AI Agent", mark: "AI", color: "#10B981", category: "ai",
    description: "Train an agent on your business details to answer customers 24/7.",
    powers: ["AI Agent", "Live Chat"], kind: "native", href: "/agents", popular: true,
  },
  {
    id: "openai", name: "OpenAI (your own key)", mark: "OA", color: "#10A37F", category: "ai",
    description: "Use your own OpenAI key and model for AI replies.",
    powers: ["AI Agent"], kind: "native", href: "/agents#ai-providers",
  },
  {
    id: "claude", name: "Anthropic Claude", mark: "Cl", color: "#D97757", category: "ai",
    description: "Use Claude models to power your WhatsApp AI agent.",
    powers: ["AI Agent"], kind: "native", href: "/agents#ai-providers",
  },
  {
    id: "gemini", name: "Google Gemini", mark: "Ge", color: "#8E75F0", category: "ai",
    description: "Gemini-powered replies and conversation summaries.",
    powers: ["AI Agent"], kind: "native", href: "/agents#ai-providers",
  },
  {
    id: "dialogflow", name: "Dialogflow", mark: "DF", color: "#FF9800", category: "ai",
    description: "Bring an existing Dialogflow bot to WhatsApp.",
    powers: ["Chatbot"], kind: "soon",
  },

  /* ---------------- Automation & developers ---------------- */
  {
    id: "zapier", name: "Zapier", mark: "Zp", color: "#FF4F00", category: "automation",
    description: "Trigger WhatsApp messages from 6,000+ apps, no code needed.",
    powers: ["Workflows", "Templates"], kind: "native", popular: true,
  },
  {
    id: "make", name: "Make (Integromat)", mark: "Mk", color: "#6D00CC", category: "automation",
    description: "Visual scenarios that send and receive WhatsApp messages.",
    powers: ["Workflows"], kind: "native",
  },
  {
    id: "pabbly", name: "Pabbly Connect", mark: "Pb", color: "#2E7BF6", category: "automation",
    description: "Automate WhatsApp from any app Pabbly supports.",
    powers: ["Workflows"], kind: "native",
  },
  {
    id: "n8n", name: "n8n", mark: "n8n", color: "#EA4B71", category: "automation",
    description: "Self-hosted automation workflows with AllChat nodes.",
    powers: ["Workflows"], kind: "native",
  },
  {
    id: "webhooks", name: "Outgoing Webhooks", mark: "WH", color: "#334155", category: "automation",
    description: "Post incoming messages, delivery status and orders to your own URL.",
    powers: ["Messages", "Orders"], kind: "native",
  },
  {
    id: "rest-api", name: "AllChat REST API", mark: "API", color: "#0F172A", category: "automation",
    description: "Send templates and manage contacts from your own software.",
    powers: ["Templates", "Contacts"], kind: "native",
  },

  /* ---------------- Team & helpdesk ---------------- */
  {
    id: "slack", name: "Slack", mark: "Sl", color: "#4A154B", category: "team",
    description: "Alerts in a Slack channel for new messages, leads, orders and form responses.",
    powers: ["Notifications"], kind: "native",
  },
  {
    id: "ms-teams", name: "Microsoft Teams", mark: "MT", color: "#5059C9", category: "team",
    description: "Alerts in a Teams channel for new messages, leads, orders and form responses.",
    powers: ["Notifications"], kind: "native",
  },
  {
    id: "freshdesk", name: "Freshdesk", mark: "Fd", color: "#25C16F", category: "team",
    description: "Turn WhatsApp conversations into support tickets.",
    powers: ["Tickets", "Live Chat"], kind: "soon",
  },
  {
    id: "zendesk", name: "Zendesk", mark: "Zd", color: "#03363D", category: "team",
    description: "Hand chats to Zendesk agents with full history.",
    powers: ["Tickets", "Chat History"], kind: "soon",
  },
];
