/** What the main account can forbid a team member (Team → Users → Rights). Safe for the browser. */
export const RIGHTS = [
  { id: "allChats", group: "Live Chat", label: "See all chats", hint: "Off: only the chats that were given to this person" },
  { id: "assign", group: "Live Chat", label: "Give chats to other people", hint: "" },
  { id: "payments", group: "Live Chat", label: "Send payment links and quotations", hint: "" },
  { id: "calls", group: "Live Chat", label: "Call customers", hint: "Taking calls is always allowed" },
  { id: "block", group: "Live Chat", label: "Block customers", hint: "" },
  { id: "deleteChats", group: "Live Chat", label: "Delete chats and tickets", hint: "" },
  { id: "campaigns", group: "Marketing", label: "Send campaigns", hint: "Also drip, sheet, repeating and test campaigns" },
  { id: "templates", group: "Marketing", label: "Make, change and delete templates", hint: "" },
  { id: "automation", group: "Marketing", label: "Change workflows and the AI Agent", hint: "" },
  { id: "contacts", group: "Customers", label: "Change and delete contacts and tags", hint: "Names and tags in Live Chat too" },
  { id: "export", group: "Customers", label: "Download chats and contacts", hint: "" },
] as const;
export type Right = (typeof RIGHTS)[number]["id"];
export const cleanRights = (v: unknown): Right[] => RIGHTS.map((r) => r.id).filter((id) => Array.isArray(v) && v.includes(id));
