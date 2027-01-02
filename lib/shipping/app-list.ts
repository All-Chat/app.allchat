/** The shipping apps, as the pages show them. No secrets here, so pages can use it too. */
export type ShipAppId = "shiprocket" | "delhivery" | "nimbuspost" | "ithink";
export type Field = { key: string; label: string; secret?: boolean; hint?: string; optional?: boolean };

const ADDRESS: Field[] = [
  { key: "label", label: "Name of the pickup place" },
  { key: "name", label: "Contact person" },
  { key: "phone", label: "Phone (10 digits)" },
  { key: "address", label: "Address" },
  { key: "city", label: "City" },
  { key: "state", label: "State" },
  { key: "pincode", label: "PIN code" },
];

/** pickup: "list" = chosen from the places saved in the app, otherwise the fields to type */
export const SHIP_APPS: { id: ShipAppId; name: string; mark: string; color: string; about: string; login: Field[]; pickup: "list" | Field[]; pickupNote: string }[] = [
  {
    id: "shiprocket", name: "Shiprocket", mark: "SR", color: "#7C3AED", about: "Compare many couriers and book the one you like.",
    login: [
      { key: "email", label: "API user email", hint: "In Shiprocket: Settings → API → Add New API User. It is not your normal login." },
      { key: "password", label: "API user password", secret: true },
    ],
    pickup: "list", pickupNote: "The courier is asked to pick up by itself.",
  },
  {
    id: "delhivery", name: "Delhivery", mark: "DL", color: "#E11D48", about: "Book directly with Delhivery, with your own rates.",
    login: [{ key: "token", label: "API token", secret: true, hint: "In the Delhivery panel: Settings → API Setup. Or ask your Delhivery manager." }],
    pickup: [
      { key: "label", label: "Warehouse name", hint: "Exactly as in Delhivery, also capital letters." },
      { key: "pincode", label: "PIN code of the warehouse" },
      { key: "gstin", label: "Your GST number", optional: true },
    ],
    pickupNote: "Ask for the pickup in the Delhivery panel, once for all parcels of the day.",
  },
  {
    id: "nimbuspost", name: "NimbusPost", mark: "NP", color: "#F59E0B", about: "Compare many couriers and book the one you like.",
    login: [{ key: "email", label: "NimbusPost email" }, { key: "password", label: "NimbusPost password", secret: true }],
    pickup: ADDRESS, pickupNote: "The courier is asked to pick up by itself.",
  },
  {
    id: "ithink", name: "iThink Logistics", mark: "iT", color: "#2563EB", about: "Compare many couriers and book the one you like.",
    login: [
      { key: "token", label: "Access token", secret: true, hint: "You get both from the iThink Logistics team." },
      { key: "secret", label: "Secret key", secret: true },
    ],
    pickup: "list", pickupNote: "Ask for the pickup in the iThink panel, if it is not automatic for you.",
  },
];
export const shipApp = (id: unknown) => SHIP_APPS.find((a) => a.id === id);

export const STATES = [
  "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa",
  "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya",
  "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
];
