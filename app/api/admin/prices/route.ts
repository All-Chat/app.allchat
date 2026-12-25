/* eslint-disable @typescript-eslint/no-explicit-any */
/** Admin Panel → Prices (AllChat admin only): what a message costs in every country. */
import { connectDB } from "@/lib/mongodb";
import BillingProfile from "@/models/BillingProfile";
import { CARDS, cardAt, COUNTRIES, OTHER, type Price } from "@/lib/meta-rates";
import { adminAccess, adminDenied } from "@/lib/platform-admin-server";
import { fullList, savePrices } from "@/lib/price-list";
import { cleanSearchPrice, searchPriceForAll } from "@/lib/nearby-price";
import { liftCustomerPrices } from "@/lib/reseller-prices";

async function denied() {
  const access = await adminAccess();
  if (access !== "ok") return Response.json(adminDenied(access), { status: 403 });
  await connectDB();
  return null;
}
const answer = async () => {
  const now = cardAt();
  return Response.json({ success: true, countries: await fullList(), nearbySearch: await searchPriceForAll(), card: now.from, next: CARDS.find((c) => c.from > now.from)?.from || null });
};

export async function GET() {
  return (await denied()) || answer();
}

/** { nearbySearch: 5 } = what one nearby search costs; or { prices: { IN: { marketing, utility, authentication } | null } }; null = what Meta charges */
export async function POST(req: Request) {
  const no = await denied();
  if (no) return no;
  const { prices, nearbySearch } = await req.json().catch(() => ({}));
  if (nearbySearch !== undefined) {
    const price = cleanSearchPrice(nearbySearch);
    if (price === null) return Response.json({ success: false, message: "Enter a price from ₹0 to ₹10,000" }, { status: 400 });
    await BillingProfile.updateOne({ _id: "allchat" }, { $set: { nearbySearchPrice: price } }, { upsert: true });
    return answer();
  }
  const known = new Map([...COUNTRIES, OTHER].map((c) => [c.iso, c.name]));
  const clean: Record<string, Price | null> = {};
  for (const [iso, p] of Object.entries((prices && typeof prices === "object" ? prices : {}) as Record<string, any>)) {
    if (!known.has(iso)) return Response.json({ success: false, message: "Country not found" }, { status: 404 });
    if (p === null) {
      clean[iso] = null;
      continue;
    }
    const out = { marketing: 0, utility: 0, authentication: 0 };
    for (const k of ["marketing", "utility", "authentication"] as const) {
      const n = p?.[k] === "" || p?.[k] === undefined || p?.[k] === null ? NaN : Math.round(Number(p[k]) * 100) / 100;
      if (!(n >= 0 && n <= 1000)) return Response.json({ success: false, message: `Enter all three prices for ${known.get(iso)}` }, { status: 400 });
      out[k] = n;
    }
    clean[iso] = out;
  }
  if (!Object.keys(clean).length) return Response.json({ success: false, message: "Nothing to save" }, { status: 400 });
  await savePrices(clean);
  // Customers of resellers never pay less than the list
  await liftCustomerPrices().catch((e) => console.error("[prices] resellers:", e?.message));
  return answer();
}
