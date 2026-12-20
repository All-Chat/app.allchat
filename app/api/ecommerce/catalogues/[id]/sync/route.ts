/* eslint-disable @typescript-eslint/no-require-imports */
/* eslint-disable @typescript-eslint/no-explicit-any */

import { NextRequest, NextResponse } from "next/server";
import { ownedByUser } from "@/lib/catalogue-owner";
import { getServerSession } from "next-auth";

import { connectDB } from "@/lib/mongodb";
import { authOptions } from "@/lib/auth";

import User from "@/models/User";
import Catalogue from "@/models/Catalogue";
import Product from "@/models/Product";
import { explainMetaError, syncOneProduct } from "@/lib/catalog-sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GRAPH_VERSION =
  process.env.META_GRAPH_API_VERSION || "v27.0";

function getUserId(session: any): string | null {
  return (
    session?.user?.id?.toString() ||
    session?.user?._id?.toString() ||
    null
  );
}

function getPublicBaseUrl(): string | null {
  const value =
    process.env.APP_URL ||
    process.env.NEXTAUTH_URL ||
    process.env.NEXT_PUBLIC_APP_URL;

  if (!value) return null;

  return value.replace(/\/+$/, "");
}

/**
 * Create a NEW Meta Product Catalogue for the selected
 * AllChat catalogue.
 */
async function createMetaCatalogue(
  businessId: string,
  catalogueName: string,
  accessToken: string
): Promise<{ id: string; name: string }> {
  const endpoint =
    `https://graph.facebook.com/${GRAPH_VERSION}/` +
    `${encodeURIComponent(businessId)}/owned_product_catalogs`;

  const body = new URLSearchParams({
    name: catalogueName.trim(),
    vertical: "commerce",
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

  if (!response.ok || result?.error || !result?.id) {
    const message =
      result?.error?.error_user_msg ||
      result?.error?.message ||
      result?.message ||
      responseText ||
      "Meta catalogue creation failed.";

    throw new Error(message);
  }

  return {
    id: String(result.id),
    name: catalogueName.trim(),
  };
}

/**
 * POST: Sync an AllChat catalogue with its own Meta catalogue.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  let catalogue: any = null;

  try {
    await connectDB();

    // 1. Verify logged-in user.
    const session = await getServerSession(authOptions);
    const userId = getUserId(session);

    if (!userId) {
      return NextResponse.json(
        {
          success: false,
          message: "Please log in to sync this catalogue.",
        },
        { status: 401 }
      );
    }

    // 2. Read AllChat catalogue ID from the URL.
    const { id } = await context.params;

    if (!/^[a-f\d]{24}$/i.test(id)) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid catalogue ID.",
        },
        { status: 400 }
      );
    }

    // 3. Fetch Meta Business ID and access token.
    // IMPORTANT: User.metaCatalogId is NOT used as the destination.
    const metaUser = await User.findById(userId).select(
      "metaCatalogBusinessId whatsappNumbers wabaId whatsappPhoneNumberId whatsappAccessToken"
    );

    if (!metaUser) {
      return NextResponse.json(
        {
          success: false,
          message: "User account not found.",
        },
        { status: 404 }
      );
    }

    const businessId = String(
      metaUser.metaCatalogBusinessId || ""
    ).trim();

    const whatsappNumbers = Array.isArray(metaUser.whatsappNumbers)
      ? metaUser.whatsappNumbers
      : [];

    const matchingWhatsappNumber = businessId
      ? whatsappNumbers.find(
          (number: any) =>
            String(number.businessId || "").trim() === businessId &&
            String(number.whatsappAccessToken || "").trim()
        )
      : null;

    const accessToken = String(
      process.env.META_CATALOG_ACCESS_TOKEN ||
        matchingWhatsappNumber?.whatsappAccessToken ||
        metaUser.whatsappAccessToken ||
        ""
    ).trim();

    if (!accessToken) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Meta access token is missing. Please reconnect your WhatsApp Business account or configure META_CATALOG_ACCESS_TOKEN.",
        },
        { status: 400 }
      );
    }

    // 4. Read public application URL.
    const baseUrl = getPublicBaseUrl();

    if (!baseUrl) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Set APP_URL or NEXTAUTH_URL to your publicly accessible HTTPS application URL.",
        },
        { status: 500 }
      );
    }

    if (!baseUrl.startsWith("https://")) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Your public application URL must use HTTPS so Meta can access product images.",
        },
        { status: 400 }
      );
    }

    // 5. Find the selected AllChat catalogue.
    catalogue = await Catalogue.findOne({
      _id: id,
      userId,
    });

    if (!catalogue) {
      return NextResponse.json(
        {
          success: false,
          message: "Catalogue not found or access denied.",
        },
        { status: 404 }
      );
    }

    // 6. Read and validate products before creating a Meta catalogue.
    const productIds = Array.isArray(catalogue.productIds)
      ? catalogue.productIds
      : [];

    if (productIds.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "This catalogue does not contain any products.",
        },
        { status: 400 }
      );
    }

    const products = await Product.find({
      _id: { $in: productIds },
      ...ownedByUser(String(userId)), // matches userId stored as ObjectId or as text
    }).populate("categoryId", "name");

    if (products.length === 0) {
      catalogue.metaSyncStatus = "ERROR";
      catalogue.metaSyncError =
        "No matching products were found for this catalogue.";

      await catalogue.save();

      return NextResponse.json(
        {
          success: false,
          message: "No matching products were found for this catalogue.",
        },
        { status: 400 }
      );
    }

    catalogue.metaSyncStatus = "PENDING";
    catalogue.metaSyncError = null;

    await catalogue.save();

    // 7. Create a dedicated Meta catalogue for this AllChat catalogue.
    // Reuse the saved Meta ID on later sync requests.
    let catalogId = String(
      catalogue.metaCatalogId || ""
    ).trim();

    if (!catalogId) {
      if (!businessId) {
        throw new Error(
          "Meta Business ID is missing. The connected account must have a Business ID with permission to create product catalogues."
        );
      }

      const newMetaCatalogue = await createMetaCatalogue(
        businessId,
        catalogue.name,
        accessToken
      );

      catalogId = newMetaCatalogue.id;

      // Save the new Meta catalogue ID on THIS AllChat catalogue.
      catalogue.metaCatalogId = catalogId;

      await catalogue.save();

      console.log("[META] Created a dedicated Meta catalogue:", {
        allChatCatalogueId: String(catalogue._id),
        allChatCatalogueName: catalogue.name,
        metaCatalogId: catalogId,
      });
    }

    // 8. Sync products to this catalogue's dedicated Meta catalogue.
    const synced: any[] = [];
    const failed: any[] = [];

    for (const product of products) {
      try {
        const result = await syncOneProduct(
          product,
          catalogId,
          accessToken,
          baseUrl
        );

        synced.push(result);
      } catch (error: any) {
        failed.push({
          productId: String(product._id),
          productName: product.name,
          message: explainMetaError(error?.message || "Product sync failed."),
        });
      }
    }

    // 9. Update AllChat catalogue sync status.
    if (failed.length === 0) {
      catalogue.metaSyncStatus = "SYNCED";
      catalogue.metaSyncError = null;
      catalogue.metaSyncedAt = new Date();

      await catalogue.save();

      return NextResponse.json({
        success: true,
        message: "All products synced successfully with Meta.",
        catalogId,
        totalProducts: products.length,
        syncedCount: synced.length,
        failedCount: 0,
        synced,
        failed: [],
      });
    }

    catalogue.metaSyncStatus = "ERROR";

    catalogue.metaSyncError = failed
      .map(
        (item) =>
          `${item.productName}: ${item.message}`
      )
      .join(" | ")
      .slice(0, 3000);

    if (synced.length > 0) {
      catalogue.metaSyncedAt = new Date();
    }

    await catalogue.save();

    return NextResponse.json(
      {
        success: false,
        message:
          "Some products could not be synced with Meta.",
        catalogId,
        totalProducts: products.length,
        syncedCount: synced.length,
        failedCount: failed.length,
        synced,
        failed,
      },
      { status: 207 }
    );
  } catch (error: any) {
    console.error("META CATALOGUE SYNC ERROR:", error);

    if (catalogue) {
      try {
        catalogue.metaSyncStatus = "ERROR";

        catalogue.metaSyncError = String(
          error?.message || "Catalogue sync failed."
        ).slice(0, 3000);

        await catalogue.save();
      } catch (saveError) {
        console.error(
          "Could not update catalogue sync status:",
          saveError
        );
      }
    }

    return NextResponse.json(
      {
        success: false,
        message:
          explainMetaError(error?.message || "Could not sync catalogue with Meta."),
      },
      { status: 500 }
    );
  }
}