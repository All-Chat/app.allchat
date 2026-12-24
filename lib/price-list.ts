/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * The price list for every country (Admin Panel → Prices). A country without an own price costs what Meta charges.
 * Prices are looked up very often and without waiting, so the changes of the admin are kept in memory for a minute.
 */
import BillingProfile from "@/models/BillingProfile";
import { COUNTRIES, type Country, metaPrice, OTHER, type Price } from "@/lib/meta-rates";

type Changed = Record<string, Price>;
const KEEP_MS = 60_000;
const g = globalThis as { __priceList?: { changed: Changed; at: number; loading: Promise<void> | null } };
const mem = (g.__priceList ||= { changed: {}, at: 0, loading: null });

/** Wait for this before charging, so a changed price also counts for the first message of a new process. */
export function priceListReady(force = false): Promise<void> {
  if (!force && Date.now() - mem.at < KEEP_MS) return Promise.resolve();
  mem.loading ||= (async () => {
    try {
      const p: any = await BillingProfile.findById("allchat").select("prices").lean();
      mem.changed = p?.prices || {};
      mem.at = Date.now();
    } finally {
      mem.loading = null;
    }
  })();
  return mem.loading;
}

export function listPrice(c: Country, now = Date.now()): Price {
  // Old by now: this answer uses what is known, the next one the new prices
  if (Date.now() - mem.at >= KEEP_MS) priceListReady().catch((e) => console.error("[prices]", e?.message));
  return mem.changed[c.iso] || metaPrice(c, now);
}

export async function savePrices(changes: Record<string, Price | null>) {
  const set: Record<string, any> = {}, unset: Record<string, ""> = {};
  for (const [iso, p] of Object.entries(changes)) {
    if (p) set[`prices.${iso}`] = p;
    else unset[`prices.${iso}`] = "";
  }
  await BillingProfile.updateOne({ _id: "allchat" }, { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) }, { upsert: true });
  await priceListReady(true);
}

/** Every country with Meta's price and ours */
export async function fullList() {
  await priceListReady(true);
  return [...COUNTRIES.filter((c) => c.iso === "IN"), ...COUNTRIES.filter((c) => c.iso !== "IN"), OTHER].map((c) => ({ iso: c.iso, name: c.name, code: c.codes[0] || "", meta: metaPrice(c), own: mem.changed[c.iso] || null }));
}
