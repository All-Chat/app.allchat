/* eslint-disable @typescript-eslint/no-explicit-any */
/* ============================================================================
   META CATALOG PRODUCT SYNC (shared)
   Used by "Sync to Meta" on a catalogue and automatically whenever a product
   is saved, so WhatsApp always shows the name / description / price / stock
   exactly as entered in AllChat.
   ============================================================================ */

import { createHmac } from "crypto";
import Catalogue from "@/models/Catalogue";
import Product from "@/models/Product";
import Category from "@/models/Category";
import User from "@/models/User";
import { getPublicBaseUrl } from "@/lib/commerce";

void Category;

const GRAPH_VERSION = process.env.META_GRAPH_API_VERSION || "v27.0";

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function getProductImageUrl(
  product: any,
  productId: string,
  index: number,
  baseUrl: string
): string | null {
  const image = product.images?.[index];

  // Prefer an existing public image URL for the first image.
  if (index === 0 && product.imageUrl) {
    const existingUrl = String(product.imageUrl).trim();

    if (isValidHttpUrl(existingUrl)) {
      return existingUrl;
    }
  }

  // No image data means there is no image to send.
  if (!image?.data) {
    return null;
  }

  const secret =
    process.env.META_IMAGE_SIGNING_SECRET ||
    process.env.NEXTAUTH_SECRET;

  if (!secret) {
    throw new Error(
      "META_IMAGE_SIGNING_SECRET or NEXTAUTH_SECRET is required."
    );
  }

  
  const signature = createHmac("sha256", secret)
    .update(`${productId}:${index}`)
    .digest("hex");

  return (
    `${baseUrl}/api/ecommerce/meta/product-image/${productId}` +
    `?index=${index}&sig=${signature}`
  );
}

function getInventory(product: any): number {
  const inventory = Number(
    product.inventoryQuantity ?? product.quantity ?? 0
  );

  return Number.isFinite(inventory)
    ? Math.max(0, inventory)
    : 0;
}

function getMetaAvailability(product: any): string {
  if (product.status !== "ACTIVE") {
    return "out of stock";
  }

  if (product.trackInventory === false) {
    return "in stock";
  }

  return getInventory(product) > 0
    ? "in stock"
    : "out of stock";
}

/**
 * Sync one product to the selected Meta catalogue.
 */
export async function syncOneProduct(
  product: any,
  catalogId: string,
  accessToken: string,
  baseUrl: string
) {
  const productId = String(product._id);

  const images = Array.isArray(product.images)
    ? product.images
    : [];

  const imageUrls: string[] = [];

  const firstImage = getProductImageUrl(
    product,
    productId,
    0,
    baseUrl
  );

  if (!firstImage) {
    throw new Error(
      `Product "${product.name}" does not have a usable image URL or image data.`
    );
  }

  imageUrls.push(firstImage);

  // Add additional product images.
  for (let index = 1; index < images.length; index++) {
    const imageUrl = getProductImageUrl(
      product,
      productId,
      index,
      baseUrl
    );

    if (imageUrl) {
      imageUrls.push(imageUrl);
    }
  }

  const category = product.categoryId as any;

  const categoryName =
    typeof category === "object"
      ? category?.name
      : "";

  const productType = String(
    product.productType || categoryName || ""
  ).trim();

  if (!productType) {
    throw new Error(
      `Product "${product.name}" has no product category.`
    );
  }

  const price = Number(product.price);

  if (!Number.isFinite(price) || price < 0) {
    throw new Error(
      `Product "${product.name}" has an invalid price.`
    );
  }

  const currency = String(
    product.currency || "INR"
  ).toUpperCase();

  const payload: Record<string, string> = {
    retailer_id: String(product.metaRetailerId || productId),
    name: String(product.name).trim(),
    description: String(product.description || "").slice(0, 5000),
    availability: getMetaAvailability(product),
    condition: "new",
    price: String(Math.round(price * 100)),
    currency,
    image_url: imageUrls[0],
    product_type: productType,
    category: productType,
    allow_upsert: "true",
  };

  if (product.vendor) {
    payload.brand = String(product.vendor).slice(0, 100);
  }

  if (product.sku) {
    payload.manufacturer_part_number = String(product.sku);
  }

  if (product.barcode) {
    payload.gtin = String(product.barcode);
  }

  if (product.trackInventory !== false) {
    payload.inventory = String(getInventory(product));
  }

  if (imageUrls.length > 1) {
    payload.additional_image_urls = JSON.stringify(
      imageUrls.slice(1, 21)
    );
  }

  if (
    Number(product.compareAtPrice) > price &&
    Number(product.compareAtPrice) > 0
  ) {
    payload.sale_price = String(
      Math.round(price * 100)
    );
  }

  const endpoint =
    `https://graph.facebook.com/${GRAPH_VERSION}/` +
    `${encodeURIComponent(catalogId)}/products`;

  const body = new URLSearchParams({
    ...payload,
    access_token: accessToken,
  });

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
    cache: "no-store",
  });

  const responseText = await response.text();

  let result: any;

  try {
    result = JSON.parse(responseText);
  } catch {
    result = { rawResponse: responseText };
  }

  if (!response.ok || result?.error) {
    const message =
      result?.error?.error_user_msg ||
      result?.error?.message ||
      result?.message ||
      responseText ||
      "Meta product sync failed.";

    throw new Error(message);
  }

  return {
    productId,
    productName: product.name,
    metaProductId: result?.id || null,
    success: true,
  };
}


/** Turn Meta token errors into something a person can act on. */
export function explainMetaError(message: string): string {
  if (/session has expired|access token|Error validating/i.test(message)) {
    return (
      "Meta access token has expired or is invalid. Connect your WhatsApp number again in Settings."
    );
  }
  if (/catalog_management/i.test(message)) {
    return "Your WhatsApp connection has no catalogue permission yet. Connect your number again in Settings and allow catalogue access.";
  }
  return message;
}

/** The customer's own token and Meta Business ID, as saved when they connected WhatsApp. */
export function pickCatalogAccess(user: any): { token: string; businessId: string } {
  const text = (v: any) => String(v || "").trim();
  const numbers: any[] = (user?.whatsappNumbers || []).filter((n: any) => text(n.whatsappAccessToken));
  const own = numbers.filter((n) => !n.sharedFrom);
  const saved = text(user?.metaCatalogBusinessId);
  // No business saved: only an own number may decide it, never one shared by the main account
  const match = saved
    ? numbers.find((n) => text(n.businessId) === saved)
    : own.find((n) => n.isActive && text(n.businessId)) || own.find((n) => text(n.businessId));
  return {
    token: text(match?.whatsappAccessToken) || text(user?.whatsappAccessToken) || text((own[0] || numbers[0])?.whatsappAccessToken),
    businessId: saved || text(match?.businessId),
  };
}

export async function catalogAccessForUser(userId: string) {
  return pickCatalogAccess(
    await User.findById(userId).select("metaCatalogBusinessId whatsappNumbers whatsappAccessToken").lean()
  );
}

/** Token used for catalog calls (same as the catalogue sync). */
export async function catalogTokenForUser(userId: string): Promise<string> {
  return (await catalogAccessForUser(userId)).token;
}

/**
 * Push the given products to every synced Meta catalogue that contains them.
 * Best effort: returns per-catalogue errors instead of throwing.
 */
export async function pushProductsToMeta(userId: string, productIds: string[]) {
  const result = { updated: 0, catalogues: 0, errors: [] as string[] };
  if (!productIds.length) return result;

  const catalogues: any[] = await Catalogue.find({
    userId,
    productIds: { $in: productIds },
    metaCatalogId: { $ne: null },
  }).lean();
  if (!catalogues.length) return result;

  const baseUrl = getPublicBaseUrl();
  if (!baseUrl?.startsWith("https://")) {
    result.errors.push("APP_URL must be a public https address to sync products to Meta.");
    return result;
  }
  const token = await catalogTokenForUser(userId);
  if (!token) {
    result.errors.push("No Meta access token available for catalog sync.");
    return result;
  }

  const products: any[] = await Product.find({ _id: { $in: productIds }, userId }).populate("categoryId", "name");

  for (const catalogue of catalogues) {
    result.catalogues++;
    const inCatalogue = new Set((catalogue.productIds || []).map(String));
    for (const product of products.filter((p) => inCatalogue.has(String(p._id)))) {
      try {
        await syncOneProduct(product, catalogue.metaCatalogId, token, baseUrl);
        result.updated++;
      } catch (error: any) {
        const message = explainMetaError(error?.message || "Meta product sync failed.");
        result.errors.push(`${catalogue.name}: ${product.name}: ${message}`);
      }
    }
    await Catalogue.updateOne(
      { _id: catalogue._id },
      result.errors.length
        ? { $set: { metaSyncStatus: "ERROR", metaSyncError: result.errors.join(" | ").slice(0, 3000) } }
        : { $set: { metaSyncStatus: "SYNCED", metaSyncError: null, metaSyncedAt: new Date() } }
    );
  }
  return result;
}

// ============================================================================
// DELETING ON META
// Deletes go to Meta first; the database copy is removed only after Meta
// confirms (or reports the item no longer exists there).
// ============================================================================

async function graph(path: string, method: "GET" | "DELETE", token: string, query: Record<string, string> = {}) {
  const url = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/${path}`);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  url.searchParams.set("access_token", token);
  const res = await fetch(url, { method, cache: "no-store" });
  const json: any = await res.json().catch(() => ({}));
  return { ok: res.ok && !json?.error, json, error: json?.error };
}

/** Meta's "this object does not exist (any more)" errors. */
function isGoneError(err: any) {
  return err && (err.code === 100 || err.code === 803) && (err.error_subcode === 33 || /does not exist|cannot be loaded|Unknown path/i.test(String(err.message || "")));
}

function metaMessage(err: any, fallback: string) {
  return explainMetaError(String(err?.error_user_msg || err?.message || fallback));
}

/** Meta product IDs for one AllChat product in one Meta catalogue (matched by retailer_id). */
async function findMetaProducts(catalogId: string, productId: string, token: string): Promise<string[]> {
  const r = await graph(`${encodeURIComponent(catalogId)}/products`, "GET", token, {
    filter: JSON.stringify({ retailer_id: { eq: productId } }),
    fields: "id,retailer_id",
    limit: "25",
  });
  if (!r.ok) {
    if (isGoneError(r.error)) return []; // the whole catalogue is gone
    throw new Error(metaMessage(r.error, "Couldn't look up the product on Meta."));
  }
  return (r.json?.data || []).filter((p: any) => String(p.retailer_id) === productId).map((p: any) => String(p.id));
}

/**
 * Delete one product from every Meta catalogue of this user.
 * Throws (and deletes nothing locally) when Meta refuses.
 */
export async function deleteProductFromMeta(userId: string, productId: string, retailerId: string = productId) {
  // Its owner's Meta catalogues, plus any catalogue (a teammate's) that lists it
  const catalogues: any[] = await Catalogue.find({
    metaCatalogId: { $nin: [null, ""] },
    $or: [{ userId }, { productIds: productId }],
  })
    .select("name metaCatalogId")
    .lean();
  if (!catalogues.length) return { removed: 0 };
  const token = await catalogTokenForUser(userId);
  if (!token) throw new Error("No Meta access token available, so the product can't be removed from Meta.");

  let removed = 0;
  for (const c of catalogues) {
    const ids = await findMetaProducts(c.metaCatalogId, retailerId, token);
    for (const metaId of ids) {
      const r = await graph(encodeURIComponent(metaId), "DELETE", token);
      if (!r.ok && !isGoneError(r.error)) {
        throw new Error(`${c.name}: ${metaMessage(r.error, "Meta refused to delete the product.")}`);
      }
      removed++;
    }
  }
  return { removed };
}

/** Delete a whole Meta catalogue. Throws when Meta refuses. */
export async function deleteCatalogueFromMeta(userId: string, metaCatalogId: string) {
  const token = await catalogTokenForUser(userId);
  if (!token) throw new Error("No Meta access token available, so the catalogue can't be removed from Meta.");
  const r = await graph(encodeURIComponent(metaCatalogId), "DELETE", token);
  if (!r.ok && !isGoneError(r.error)) {
    throw new Error(metaMessage(r.error, "Meta refused to delete the catalogue."));
  }
  return { deleted: r.ok, alreadyGone: !r.ok };
}

/** Remove products from one Meta catalogue (used when a product is taken out of a catalogue). */
export async function removeProductsFromMetaCatalogue(userId: string, metaCatalogId: string, productIds: string[]) {
  if (!productIds.length) return;
  const token = await catalogTokenForUser(userId);
  if (!token) throw new Error("No Meta access token available.");
  const docs: any[] = await Product.find({ _id: { $in: productIds } }).select("_id metaRetailerId").lean();
  const retailerOf = new Map(docs.map((d) => [String(d._id), String(d.metaRetailerId || d._id)]));
  for (const pid of productIds) {
    for (const metaId of await findMetaProducts(metaCatalogId, retailerOf.get(pid) || pid, token)) {
      const r = await graph(encodeURIComponent(metaId), "DELETE", token);
      if (!r.ok && !isGoneError(r.error)) throw new Error(metaMessage(r.error, "Meta refused to remove the product."));
    }
  }
}

/**
 * What is live on Meta right now: each synced catalogue (does it still exist, how many
 * products) and which AllChat products are in which Meta catalogue.
 */
export async function getMetaCatalogState(userId: string) {
  const catalogues: any[] = await Catalogue.find({ userId, metaCatalogId: { $nin: [null, ""] } })
    .select("name metaCatalogId")
    .lean();
  const state = {
    catalogues: {} as Record<string, { onMeta: boolean; metaName?: string; productCount?: number; error?: string }>,
    products: {} as Record<string, string[]>, // AllChat product id -> catalogue names it is live in
    error: "" as string,
  };
  if (!catalogues.length) return state;
  const token = await catalogTokenForUser(userId);
  if (!token) {
    state.error = "No Meta access token available.";
    return state;
  }
  const byRetailer: Record<string, string[]> = {};
  for (const c of catalogues) {
    const id = String(c._id);
    const info = await graph(encodeURIComponent(c.metaCatalogId), "GET", token, { fields: "id,name,product_count" });
    if (!info.ok) {
      state.catalogues[id] = isGoneError(info.error) ? { onMeta: false } : { onMeta: true, error: metaMessage(info.error, "Couldn't read from Meta") };
      continue;
    }
    state.catalogues[id] = { onMeta: true, metaName: info.json.name, productCount: Number(info.json.product_count) || 0 };
    // Page through the catalogue's products (retailer_id = AllChat product id)
    let after = "";
    for (let page = 0; page < 20; page++) {
      const r = await graph(`${encodeURIComponent(c.metaCatalogId)}/products`, "GET", token, {
        fields: "retailer_id",
        limit: "500",
        ...(after ? { after } : {}),
      });
      if (!r.ok) break;
      for (const p of r.json?.data || []) {
        const rid = String(p.retailer_id || "");
        if (rid) (byRetailer[rid] ||= []).push(c.name);
      }
      after = r.json?.paging?.cursors?.after || "";
      if (!r.json?.paging?.next || !after) break;
    }
  }
  // retailer_id is the AllChat product id, or the Meta id kept on imported products
  const imported: any[] = await Product.find({ metaRetailerId: { $in: Object.keys(byRetailer) } }).select("_id metaRetailerId").lean();
  const idOf = new Map(imported.map((p) => [String(p.metaRetailerId), String(p._id)]));
  for (const [rid, names] of Object.entries(byRetailer)) state.products[idOf.get(rid) || rid] = names;
  return state;
}

/**
 * WhatsApp Business accounts this Meta catalogue is connected to. Meta has no API to
 * disconnect a catalogue, so this is used to send the user to the right place in
 * WhatsApp Manager when a delete is refused.
 */
export async function findLinkedWhatsAppAccounts(userId: string, metaCatalogId: string) {
  const user: any = await User.findById(userId).select("wabaId whatsappAccessToken whatsappNumbers").lean();
  if (!user) return [];
  const fallback = await catalogTokenForUser(userId);
  const accounts = new Map<string, { wabaId: string; name: string; token: string }>();
  for (const n of user.whatsappNumbers || []) {
    const w = String(n.wabaId || "").trim();
    if (w && !accounts.has(w)) accounts.set(w, { wabaId: w, name: n.name || n.displayPhoneNumber || w, token: n.whatsappAccessToken || fallback });
  }
  const main = String(user.wabaId || "").trim();
  if (main && !accounts.has(main)) accounts.set(main, { wabaId: main, name: "Main WhatsApp account", token: user.whatsappAccessToken || fallback });

  const linked: { wabaId: string; name: string }[] = [];
  for (const a of accounts.values()) {
    if (!a.token) continue;
    const r = await graph(`${encodeURIComponent(a.wabaId)}/product_catalogs`, "GET", a.token, { fields: "id" });
    if (r.ok && (r.json?.data || []).some((c: any) => String(c.id) === String(metaCatalogId))) {
      linked.push({ wabaId: a.wabaId, name: a.name });
    }
  }
  return linked;
}
