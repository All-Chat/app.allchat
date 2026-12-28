/* eslint-disable @typescript-eslint/no-explicit-any */
/** The PDF guide of a saved key, with the name and address its owner knows: customers of an agency never see ours. */
import { apiGuidePdf } from "@/lib/api-guide-pdf";
import { decryptSecret } from "@/lib/totp";
import { findBrandOwnerForUser, toPublicBrand } from "@/lib/whitelabel";

const word = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "customer";

const addressOf = (brand: { domain?: string | null }, origin: string) => (brand.domain ? `https://${brand.domain}` : (process.env.NEXTAUTH_URL || origin).replace(/\/$/, ""));
/** The website address this account knows: its agency's own, or ours */
export const siteOf = async (userId: string, origin: string) => addressOf(toPublicBrand((await findBrandOwnerForUser(userId))?.whiteLabel), origin);

/** k needs its secret (.select("+secret")); u is the owner of the key */
export async function guideFile(k: any, u: any, origin: string) {
  const brand = toPublicBrand((await findBrandOwnerForUser(String(k.userId)))?.whiteLabel);
  const base = addressOf(brand, origin);
  let key = "";
  // Saved with another NEXTAUTH_SECRET: the guide then says that the key is not in it
  try { if (k.secret) key = decryptSecret(k.secret); } catch (e: any) { console.warn("[api guide] key can't be read:", e?.message); }
  const email = u?.loginEmail || u?.email || "";
  const customer = /[^\x20-\xff]/.test(u?.name || "") && email ? email : u?.name || email || "Customer";
  const pdf = await apiGuidePdf({ customer, name: k.name, prefix: k.prefix, key, groups: k.groups || [], customers: !!k.customers }, brand, base);
  return { name: `api-guide-${word(customer)}-${word(k.name)}-${String(k._id).slice(-4)}.pdf`, pdf, brand, base, key };
}
