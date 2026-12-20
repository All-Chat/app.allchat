/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * "Sync with Meta": read the user's catalogues and products from Meta and bring
 * AllChat in line with them.
 *  - every Meta catalogue gets an AllChat catalogue (matched by metaCatalogId);
 *  - every Meta product gets an AllChat product (matched by retailer_id), with
 *    name, description, price, stock and brand taken from Meta;
 *  - a product's category comes from its Meta product type / category;
 *  - each catalogue's product list is set to what Meta has in it;
 *  - AllChat catalogues whose Meta catalogue no longer exists are flagged.
 */
import mongoose from "mongoose";
import User from "@/models/User";
import Catalogue from "@/models/Catalogue";
import Product from "@/models/Product";
import Category from "@/models/Category";
import { catalogTokenForUser, explainMetaError } from "@/lib/catalog-sync";

const GRAPH_VERSION = process.env.META_GRAPH_API_VERSION || "v27.0";
const PRODUCT_FIELDS =
  "id,retailer_id,name,description,price,sale_price,currency,availability,inventory,image_url,additional_image_urls,brand,product_type,category,visibility";

async function graphGet(path: string, token: string, query: Record<string, string> = {}) {
  const url = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/${path}`);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  url.searchParams.set("access_token", token);
  const res = await fetch(url, { cache: "no-store" });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok || json?.error) {
    throw new Error(explainMetaError(String(json?.error?.error_user_msg || json?.error?.message || `Meta error (HTTP ${res.status})`)));
  }
  return json;
}

/** All pages of a Graph list edge (capped). */
async function graphList(path: string, token: string, query: Record<string, string>, maxPages = 40) {
  const out: any[] = [];
  let after = "";
  for (let i = 0; i < maxPages; i++) {
    const json = await graphGet(path, token, { limit: "250", ...query, ...(after ? { after } : {}) });
    out.push(...(json?.data || []));
    after = json?.paging?.cursors?.after || "";
    if (!json?.paging?.next || !after) break;
  }
  return out;
}

/** "₹1,299.00" / "1299.00 INR" / "12.5" → 1299 / 12.5 */
function parsePrice(value: any): number {
  const n = Number(String(value ?? "").replace(/,/g, "").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
}

function categoryName(p: any) {
  const raw = String(p.product_type || p.category || "").split(">")[0].trim();
  return raw.slice(0, 80) || "Uncategorized";
}

const objectIdOrNull = (v: any) => (v && mongoose.isValidObjectId(String(v)) ? new mongoose.Types.ObjectId(String(v)) : null);

/** Download the main image so it keeps working when Meta's link expires. */
async function fetchImage(url: string) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    const type = (res.headers.get("content-type") || "").split(";")[0].trim();
    if (!["image/jpeg", "image/png", "image/webp"].includes(type)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 5 * 1024 * 1024) return null;
    return { data: `data:${type};base64,${buf.toString("base64")}`, mimeType: type };
  } catch {
    return null;
  }
}

/** Meta catalogues this account can see: business-owned, client, and the ones linked to its WhatsApp accounts. */
async function listMetaCatalogues(user: any, token: string) {
  const found = new Map<string, { id: string; name: string }>();
  // Only product ("commerce") catalogues work with WhatsApp; skip travel, hotel, vehicle... ones.
  const add = (c: any) => {
    if (c?.vertical && String(c.vertical).toLowerCase() !== "commerce") return;
    found.set(String(c.id), { id: String(c.id), name: c.name || "Meta catalogue" });
  };
  const businessIds = new Set<string>(
    [user.metaCatalogBusinessId, ...(user.whatsappNumbers || []).map((n: any) => n.businessId)]
      .map((v) => String(v || "").trim())
      .filter(Boolean)
  );
  const wabaIds = new Set<string>(
    [user.wabaId, ...(user.whatsappNumbers || []).map((n: any) => n.wabaId)].map((v) => String(v || "").trim()).filter(Boolean)
  );
  const errors: string[] = [];
  for (const b of businessIds) {
    for (const edge of ["owned_product_catalogs", "client_product_catalogs"]) {
      try {
        for (const c of await graphList(`${encodeURIComponent(b)}/${edge}`, token, { fields: "id,name,vertical" }, 5)) add(c);
      } catch (e: any) {
        if (edge === "owned_product_catalogs") errors.push(e.message);
      }
    }
  }
  for (const w of wabaIds) {
    try {
      for (const c of await graphList(`${encodeURIComponent(w)}/product_catalogs`, token, { fields: "id,name,vertical" }, 2)) add(c);
    } catch {
      // not every WhatsApp account has a catalogue linked
    }
  }
  if (!found.size && errors.length) throw new Error(errors[0]);
  return [...found.values()];
}

export type MetaImportResult = {
  catalogues: { created: number; updated: number; missingOnMeta: number };
  products: { created: number; updated: number };
  categories: { created: number };
  errors: string[];
};

export async function importFromMeta(userId: string): Promise<MetaImportResult> {
  const result: MetaImportResult = {
    catalogues: { created: 0, updated: 0, missingOnMeta: 0 },
    products: { created: 0, updated: 0 },
    categories: { created: 0 },
    errors: [],
  };

  const user: any = await User.findById(userId).lean();
  if (!user) throw new Error("User not found");
  const token = await catalogTokenForUser(userId);
  if (!token) throw new Error("Meta access token is missing. Reconnect WhatsApp or set META_CATALOG_ACCESS_TOKEN.");

  // Same tenant rules the e-commerce pages use
  const productTenant = objectIdOrNull(user.isTenant ? user.tenantId || user._id : user.parentTenantId);
  const categoryTenant = user.isTenant ? String(user.tenantId || user._id) : user.parentTenantId ? String(user.parentTenantId) : null;
  const catalogueTenant = objectIdOrNull(user.tenantId || user.parentTenantId);
  const uid = new mongoose.Types.ObjectId(userId);

  const metaCatalogues = await listMetaCatalogues(user, token);
  const metaIds = new Set(metaCatalogues.map((c) => c.id));

  // Categories by name (created on demand)
  const catByName = new Map<string, any>();
  for (const c of await Category.find({ userId: uid }).select("_id name").lean<any[]>()) catByName.set(String(c.name).toLowerCase(), c._id);
  const categoryFor = async (name: string) => {
    const key = name.toLowerCase();
    if (catByName.has(key)) return catByName.get(key);
    const created = await Category.create({ userId: uid, tenantId: categoryTenant, createdBy: uid, name, description: "Imported from Meta" });
    result.categories.created++;
    catByName.set(key, created._id);
    return created._id;
  };

  for (const mc of metaCatalogues) {
    let items: any[] = [];
    try {
      items = await graphList(`${encodeURIComponent(mc.id)}/products`, token, { fields: PRODUCT_FIELDS });
    } catch (e: any) {
      // Backup for when Meta didn't report the type: not a product catalogue, nothing to import.
      if (/only for catalogues of type|only for catalogs of type/i.test(String(e?.message || ""))) continue;
      result.errors.push(`${mc.name}: ${e.message}`);
      continue;
    }

    const productIds: mongoose.Types.ObjectId[] = [];
    for (const p of items) {
      try {
        const retailerId = String(p.retailer_id || p.id);
        // Products sent from AllChat use the AllChat id as retailer_id; imported ones keep Meta's.
        const existing: any =
          (mongoose.isValidObjectId(retailerId) && (await Product.findOne({ _id: retailerId, userId: uid }))) ||
          (await Product.findOne({ userId: uid, metaRetailerId: retailerId }));

        const price = parsePrice(p.price);
        const sale = parsePrice(p.sale_price);
        const inventory = Number(p.inventory);
        const fromMeta: any = {
          name: String(p.name || "Untitled product").slice(0, 150),
          description: String(p.description || "").slice(0, 3000),
          price: sale && sale < price ? sale : price,
          compareAtPrice: sale && sale < price ? price : 0,
          vendor: String(p.brand || "").slice(0, 100),
          productType: String(p.product_type || p.category || "").slice(0, 200),
          status: String(p.availability || "").toLowerCase().includes("out of stock") && !Number.isFinite(inventory) ? "INACTIVE" : "ACTIVE",
          categoryId: await categoryFor(categoryName(p)),
        };
        const cur = String(p.currency || "").toUpperCase();
        if (["INR", "USD", "EUR", "GBP"].includes(cur)) fromMeta.currency = cur;
        if (Number.isFinite(inventory)) {
          fromMeta.inventoryQuantity = Math.max(0, inventory);
          fromMeta.trackInventory = true;
        }

        if (existing) {
          Object.assign(existing, fromMeta);
          if (String(existing._id) !== retailerId) existing.metaRetailerId = retailerId;
          if (!existing.images?.length && !existing.imageUrl && p.image_url) {
            const img = await fetchImage(p.image_url);
            if (img) {
              existing.images = [{ data: img.data, alt: existing.name, mimeType: img.mimeType }];
              existing.imageUrl = img.data;
            } else existing.imageUrl = p.image_url;
          }
          await existing.save();
          productIds.push(existing._id);
          result.products.updated++;
        } else {
          const img = p.image_url ? await fetchImage(p.image_url) : null;
          const created = await Product.create({
            ...fromMeta,
            userId: uid,
            tenantId: productTenant,
            metaRetailerId: retailerId,
            images: img ? [{ data: img.data, alt: fromMeta.name, mimeType: img.mimeType }] : [],
            imageUrl: img ? img.data : String(p.image_url || ""),
          });
          productIds.push(created._id);
          result.products.created++;
        }
      } catch (e: any) {
        result.errors.push(`${mc.name}: ${p?.name || p?.retailer_id}: ${e.message}`);
      }
    }

    // The AllChat catalogue for this Meta catalogue
    const catalogue: any = await Catalogue.findOne({ userId: uid, metaCatalogId: mc.id });
    if (catalogue) {
      catalogue.productIds = productIds;
      catalogue.metaSyncStatus = "SYNCED";
      catalogue.metaSyncError = null;
      catalogue.metaSyncedAt = new Date();
      await catalogue.save();
      result.catalogues.updated++;
    } else {
      const base = String(mc.name || "meta-catalogue").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "meta-catalogue";
      let slug = base;
      for (let n = 2; await Catalogue.exists({ userId: uid, slug }); n++) slug = `${base}-${n}`;
      await Catalogue.create({
        userId: uid,
        tenantId: catalogueTenant,
        name: String(mc.name).slice(0, 120),
        description: "Imported from Meta",
        slug,
        status: "PUBLISHED",
        productIds,
        metaCatalogId: mc.id,
        metaSyncStatus: "SYNCED",
        metaSyncError: null,
        metaSyncedAt: new Date(),
      });
      result.catalogues.created++;
    }
  }

  // AllChat catalogues pointing at a Meta catalogue we didn't see: ask Meta directly whether it still exists
  const others: any[] = await Catalogue.find({ userId: uid, metaCatalogId: { $nin: [null, "", ...metaIds] } }).select("_id metaCatalogId").lean();
  for (const c of others) {
    try {
      await graphGet(encodeURIComponent(c.metaCatalogId), token, { fields: "id" });
    } catch (e: any) {
      if (/does not exist|cannot be loaded|Unsupported get request/i.test(e.message)) {
        await Catalogue.updateOne({ _id: c._id }, { $set: { metaSyncStatus: "ERROR", metaSyncError: "This catalogue no longer exists on Meta." } });
        result.catalogues.missingOnMeta++;
      }
    }
  }
  return result;
}
