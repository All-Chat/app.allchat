/**
 * The kinds of background work. Shown in Admin Panel → Workers and run by workers/*.ts.
 * Every category always has its built-in workers; the admin can add more.
 * Safe for the browser: no server code here.
 */
export interface WorkCategory {
  id: string;
  label: string;
  about: string;
  /** Workers that always run. Change one with an env line, e.g. WORKERS_CAMPAIGN=5 */
  builtIn: number;
  /** Most workers the admin can add. */
  maxExtra: number;
  /** PM2 program it runs in. */
  program: string;
  /** Pause between looks when there is nothing to do. */
  everyMs: number;
}

export const WORK_CATEGORIES: WorkCategory[] = [
  { id: "campaign", label: "Campaign sending", about: "Sends WhatsApp campaigns", builtIn: 3, maxExtra: 20, program: "main-worker", everyMs: 750 },
  { id: "schedule", label: "Scheduled campaigns", about: "Starts campaigns at their planned time", builtIn: 1, maxExtra: 2, program: "utility-worker", everyMs: 30_000 },
  { id: "delivery", label: "Delivery updates", about: "Saves sent, delivered, read and failed updates from WhatsApp", builtIn: 2, maxExtra: 5, program: "stats-worker", everyMs: 700 },
  { id: "stats", label: "Stats loading", about: "Counts the numbers for the dashboard and campaign pages", builtIn: 2, maxExtra: 5, program: "stats-worker", everyMs: 500 },
  { id: "reports", label: "Reports", about: "Writes finished campaign reports to Google Sheets", builtIn: 1, maxExtra: 5, program: "utility-worker", everyMs: 2000 },
  { id: "sheet", label: "Sheet campaigns", about: "Reads Google Sheets and messages new rows", builtIn: 2, maxExtra: 5, program: "sheet-worker", everyMs: 10_000 },
  { id: "drip", label: "Drip campaigns", about: "Sends each drip step when it is due", builtIn: 2, maxExtra: 5, program: "message-worker", everyMs: 30_000 },
  { id: "ecommerce", label: "E-commerce", about: "Shopify and WooCommerce orders, and cart reminders", builtIn: 1, maxExtra: 5, program: "message-worker", everyMs: 1500 },
  { id: "appointments", label: "Appointments", about: "Appointment reminders and birthday wishes", builtIn: 1, maxExtra: 3, program: "message-worker", everyMs: 60_000 },
  { id: "followups", label: "Chat follow-ups", about: "Messages people who stopped answering a workflow, sends live chat messages planned for later, and tells about new leads", builtIn: 1, maxExtra: 5, program: "message-worker", everyMs: 1500 },
  { id: "social", label: "Social media", about: "Publishes Facebook and Instagram posts", builtIn: 2, maxExtra: 5, program: "social-worker", everyMs: 1500 },
  { id: "telegram", label: "Telegram", about: "Sends Telegram broadcasts", builtIn: 3, maxExtra: 5, program: "social-worker", everyMs: 1500 },
  { id: "integrations", label: "Integrations", about: "Sends events to connected apps, syncs Google Contacts, and watches balances and WhatsApp numbers for alerts", builtIn: 2, maxExtra: 5, program: "utility-worker", everyMs: 1500 },
];

export const categoryById = (id: string) => WORK_CATEGORIES.find((c) => c.id === id);
