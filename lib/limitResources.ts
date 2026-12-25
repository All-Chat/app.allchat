/**
 * Single source of truth for every per-user usage limit.
 * Client-safe (no DB imports): used by the User model, lib/limits,
 * the admin API and the admin Limits tab.
 */

export const LIMIT_RESOURCE_DEFS = [
  // Messaging
  { key: "templates", label: "Templates", group: "Messaging", description: "Message template creation (incl. e-commerce templates)" },
  { key: "testMessages", label: "Test Messages", group: "Messaging", description: "Test message sends" },
  { key: "whatsappNumbers", label: "WhatsApp Numbers", group: "Messaging", description: "Multiple WA numbers per user" },
  { key: "webWidgets", label: "Website Chat Widgets", group: "Messaging", description: "WhatsApp chat buttons for websites (Website Chat Widget)" },
  // Live Chat
  { key: "voiceNotes", label: "Voice Notes", group: "Live Chat", description: "Voice notes recorded and sent from Live Chat" },
  { key: "scheduledMessages", label: "Send Later Messages", group: "Live Chat", description: "Live Chat messages planned for a later time" },
  { key: "paymentLinks", label: "Payment Links", group: "Live Chat", description: "Razorpay payment links sent from Live Chat" },
  { key: "chatDownloads", label: "Chat Downloads", group: "Live Chat", description: "Chats downloaded as a text or Excel file" },
  { key: "whatsappAlerts", label: "WhatsApp Alerts", group: "Live Chat", description: "Low balance, number and template alerts sent to this account on WhatsApp" },
  // Telegram
  { key: "telegramBroadcasts", label: "Telegram Broadcasts", group: "Telegram", description: "Broadcasts sent to everyone who started the Telegram bot (drafts are free)" },
  { key: "telegramReplies", label: "Telegram Inbox Replies", group: "Telegram", description: "Replies sent from the Telegram Inbox to people who messaged the bot" },
  // Campaigns
  { key: "campaigns", label: "Campaigns", group: "Campaigns", description: "Campaign creation & launch" },
  { key: "scheduledCampaigns", label: "Planned Campaigns", group: "Campaigns", description: "Campaigns set to start by themselves at a later time" },
  { key: "dripCampaigns", label: "Drip Campaigns", group: "Campaigns", description: "Drip campaign creation" },
  // E-commerce
  { key: "products", label: "Products", group: "E-commerce", description: "Product creation" },
  { key: "categories", label: "Categories", group: "E-commerce", description: "Product category creation" },
  { key: "catalogues", label: "Catalogues", group: "E-commerce", description: "Catalogue creation" },
  { key: "storeConnections", label: "Online Stores", group: "E-commerce", description: "Shopify / WooCommerce stores connected at the same time (use Total)" },
  { key: "storeMessages", label: "Store WhatsApp Messages", group: "E-commerce", description: "Order, COD, shipping and cart messages sent to store customers (wallet is charged as well)" },
  // Automation
  { key: "workflows", label: "Workflows", group: "Automation", description: "Automation workflow creation" },
  { key: "aiAgents", label: "AI Agents", group: "Automation", description: "AI Agent creation" },
  { key: "aiSources", label: "PDFs & Websites for AI", group: "Automation", description: "PDF files and websites an AI Agent reads to learn from" },
  { key: "aiSocialReplies", label: "AI Replies on Instagram & Facebook", group: "Automation", description: "Answers the AI Agent sends on Instagram and Messenger" },
  { key: "aiVoiceNotes", label: "Voice Notes Read by AI", group: "Automation", description: "Customer voice notes the AI Agent listens to" },
  { key: "tags", label: "Tags", group: "Automation", description: "Contact & group tag creation" },
  // Segments
  { key: "segments", label: "Segments", group: "Segments", description: "Contact segment creation" },
  // Contacts
  { key: "contacts", label: "Contacts", group: "Contacts", description: "Contacts added by hand or imported on the Contacts page" },
  { key: "customFields", label: "Custom Fields", group: "Contacts", description: "Custom contact field creation" },
  { key: "optNumbers", label: "Opted-Out Numbers", group: "Contacts", description: "Opted-out contact numbers" },
  { key: "forms", label: "Forms", group: "Contacts", description: "Form creation" },
  // QR Codes
  { key: "smartQrs", label: "Smart QR Codes", group: "QR Codes", description: "Smart QR code creation" },
  // Sheets
  { key: "sheetSyncs", label: "Sheet Configurations", group: "Sheets", description: "Google Sheet sync configs" },
  { key: "sheetCampaigns", label: "Sheet Campaigns", group: "Sheets", description: "Sheet sync campaign creation" },
  // Leads & Appointments
  { key: "leadTypes", label: "Lead Types", group: "Leads", description: "Lead type / pipeline stage creation" },
  { key: "leadAlerts", label: "New Lead Alerts", group: "Leads", description: "Alerts when a new lead comes into a pipeline (leads that come together count as one)" },
  { key: "appointments", label: "Appointments", group: "Appointments", description: "Manually booked appointments" },
  // Social Media & Meta (counted on the account owner; team members share it)
  { key: "socialAccounts", label: "Connected Pages & Instagram", group: "Social & Meta Ads", description: "Facebook Pages + Instagram accounts that can be switched on at the same time (use Total)" },
  { key: "socialPosts", label: "Social Posts", group: "Social & Meta Ads", description: "Posts, reels and stories published or scheduled (drafts are free)" },
  { key: "socialReplies", label: "Inbox & Comment Replies", group: "Social & Meta Ads", description: "Messenger / Instagram DM replies and comment replies sent from AllChat" },
  { key: "commentWorkflows", label: "Instagram & Facebook Workflow Messages", group: "Social & Meta Ads", description: "Messages and comment answers sent by workflows, e.g. comment to message" },
  { key: "metaAdCampaigns", label: "Meta Ad Campaigns", group: "Social & Meta Ads", description: "Facebook & Instagram ad campaigns created from AllChat" },
  { key: "leadWhatsApp", label: "Lead Ads WhatsApp Messages", group: "Social & Meta Ads", description: "Automatic or manual WhatsApp messages sent to Lead Ads leads (wallet is charged as well)" },
] as const;

export type LimitResource = (typeof LIMIT_RESOURCE_DEFS)[number]["key"];

export const LIMIT_RESOURCES: LimitResource[] = LIMIT_RESOURCE_DEFS.map((d) => d.key);

export const LIMIT_PERIODS = ["day", "month", "year", "total", "unlimited"] as const;

export type LimitValue = { max: number; period: string };

export function defaultLimits(): Record<LimitResource, LimitValue> {
  return Object.fromEntries(LIMIT_RESOURCES.map((k) => [k, { max: -1, period: "unlimited" }])) as Record<
    LimitResource,
    LimitValue
  >;
}

export function defaultUsage(): Record<LimitResource, { count: number; resetAt: null }> {
  return Object.fromEntries(LIMIT_RESOURCES.map((k) => [k, { count: 0, resetAt: null }])) as Record<
    LimitResource,
    { count: number; resetAt: null }
  >;
}

/** Next reset date for periodic usage limits (null for total/unlimited). */
export function getNextResetDate(period: string): Date | null {
  const now = new Date();
  switch (period) {
    case "day": {
      const reset = new Date(now);
      reset.setHours(24, 0, 0, 0);
      return reset;
    }
    case "month": {
      const reset = new Date(now);
      reset.setMonth(reset.getMonth() + 1, 1);
      reset.setHours(0, 0, 0, 0);
      return reset;
    }
    case "year": {
      const reset = new Date(now);
      reset.setFullYear(reset.getFullYear() + 1, 0, 1);
      reset.setHours(0, 0, 0, 0);
      return reset;
    }
    default:
      return null;
  }
}
