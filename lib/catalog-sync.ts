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
    retailer_id: productId,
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
      "Meta access token has expired or is invalid. Create a new System User token with " +
      "catalog_management permission and set META_CATALOG_ACCESS_TOKEN (or reconnect WhatsApp)."
    );
  }
  return message;
}

/** Token used for catalog calls (same order as the catalogue sync). */
export async function catalogTokenForUser(userId: string): Promise<string> {
  const user: any = await User.findById(userId)
    .select("metaCatalogBusinessId whatsappNumbers whatsappAccessToken")
    .lean();
  const businessId = String(user?.metaCatalogBusinessId || "").trim();
  const match = businessId
    ? (user?.whatsappNumbers || []).find(
        (n: any) => String(n.businessId || "").trim() === businessId && n.whatsappAccessToken
      )
    : null;
  return String(
    process.env.META_CATALOG_ACCESS_TOKEN || match?.whatsappAccessToken || user?.whatsappAccessToken || ""
  ).trim();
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
