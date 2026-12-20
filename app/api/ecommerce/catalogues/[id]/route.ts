/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { catalogueOwnerFilter, ownedByUser } from "@/lib/catalogue-owner";
import { getServerSession } from "next-auth";
import mongoose from "mongoose";

import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import Catalogue from "@/models/Catalogue";
import Product from "@/models/Product";
import { deleteCatalogueFromMeta, removeProductsFromMetaCatalogue, findLinkedWhatsAppAccounts } from "@/lib/catalog-sync";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type SessionLike = {
  user?: {
    id?: string;
    tenantId?: string;
    parentTenantId?: string;
  };
} | null;

type RouteContext = {
  params: Promise<{ id: string }>;
};

function getUserId(session: SessionLike) {
  return String(session?.user?.id || "").trim();
}

function getTenantId(session: SessionLike) {
  return String(
    session?.user?.tenantId ||
    session?.user?.parentTenantId ||
    ""
  ).trim();
}

function getOwnerFilter(userId: string, tenantId: string) {
  return catalogueOwnerFilter(userId, tenantId);
}

function makeSlug(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 150);
}

function serializeCatalogue(catalogue: any) {
  const item =
    typeof catalogue?.toObject === "function"
      ? catalogue.toObject()
      : { ...catalogue };

  delete item.coverImageData;

  return {
    ...item,
    _id: String(item._id),
    productIds: Array.isArray(item.productIds)
      ? item.productIds.map(String)
      : [],
  };
}

// GET: Get one catalogue
export async function GET(
  _request: NextRequest,
  context: RouteContext
) {
  try {
    const session = (await getServerSession(
      authOptions
    )) as SessionLike;

    const userId = getUserId(session);

    if (!userId) {
      return NextResponse.json(
        { success: false, message: "Unauthorized." },
        { status: 401 }
      );
    }

    const { id } = await context.params;

    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json(
        { success: false, message: "Invalid catalogue ID." },
        { status: 400 }
      );
    }

    await connectDB();

    const tenantId = getTenantId(session);

    const catalogue = await Catalogue.findOne({
      _id: id,
      ...getOwnerFilter(userId, tenantId),
    })
      .select("-coverImageData")
      .lean();

    if (!catalogue) {
      return NextResponse.json(
        { success: false, message: "Catalogue not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      catalogue: serializeCatalogue(catalogue),
    });
  } catch (error) {
    console.error("GET catalogue error:", error);

    return NextResponse.json(
      { success: false, message: "Failed to load catalogue." },
      { status: 500 }
    );
  }
}

// PUT: Update catalogue
export async function PUT(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const session = (await getServerSession(
      authOptions
    )) as SessionLike;

    const userId = getUserId(session);

    if (!userId) {
      return NextResponse.json(
        { success: false, message: "Unauthorized." },
        { status: 401 }
      );
    }

    const { id } = await context.params;

    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json(
        { success: false, message: "Invalid catalogue ID." },
        { status: 400 }
      );
    }

    await connectDB();

    const tenantId = getTenantId(session);
    const ownerFilter = getOwnerFilter(userId, tenantId);

    const catalogue = await Catalogue.findOne({
      _id: id,
      ...ownerFilter,
    });

    if (!catalogue) {
      return NextResponse.json(
        { success: false, message: "Catalogue not found." },
        { status: 404 }
      );
    }

    const formData = await request.formData();

    const name = String(formData.get("name") || "").trim();
    const description = String(
      formData.get("description") || ""
    ).trim();

    const slugInput = String(formData.get("slug") || "").trim();

    const status = String(
      formData.get("status") || catalogue.status || "DRAFT"
    ).toUpperCase();

    if (!name) {
      return NextResponse.json(
        { success: false, message: "Catalogue name is required." },
        { status: 400 }
      );
    }

    if (name.length > 150 || description.length > 3000) {
      return NextResponse.json(
        {
          success: false,
          message: "Catalogue name or description is too long.",
        },
        { status: 400 }
      );
    }

    if (!["DRAFT", "PUBLISHED"].includes(status)) {
      return NextResponse.json(
        {
          success: false,
          message: "Status must be DRAFT or PUBLISHED.",
        },
        { status: 400 }
      );
    }

    let productIds: string[];

    try {
      const parsed = JSON.parse(
        String(formData.get("productIds") || "[]")
      );

      if (
        !Array.isArray(parsed) ||
        !parsed.every((item) => typeof item === "string")
      ) {
        throw new Error("Invalid product IDs.");
      }

      productIds = [...new Set(parsed)];
    } catch {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid product selection.",
        },
        { status: 400 }
      );
    }

    if (productIds.length > 500) {
      return NextResponse.json(
        {
          success: false,
          message: "A catalogue can contain up to 500 products.",
        },
        { status: 400 }
      );
    }

    if (productIds.some((productId) => !mongoose.isValidObjectId(productId))) {
      return NextResponse.json(
        {
          success: false,
          message: "One or more product IDs are invalid.",
        },
        { status: 400 }
      );
    }

    if (productIds.length) {
      // Products belong to the user who created them (same rule as the Products page and sync).
      // Don't reuse the catalogue filter here: Product.tenantId is a strict ObjectId and "" crashes.
      const ownedProducts = await Product.countDocuments({
        ...ownedByUser(userId),
        _id: { $in: productIds },
      });

      if (ownedProducts !== productIds.length) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Some selected products do not belong to your account.",
          },
          { status: 403 }
        );
      }
    }

    const slug = makeSlug(slugInput || name);

    if (!slug) {
      return NextResponse.json(
        { success: false, message: "Invalid catalogue slug." },
        { status: 400 }
      );
    }

    const duplicate = await Catalogue.findOne({
      ...ownerFilter,
      _id: { $ne: id },
      slug,
    }).select("_id");

    if (duplicate) {
      return NextResponse.json(
        {
          success: false,
          message: "A catalogue with this name or slug already exists.",
        },
        { status: 409 }
      );
    }

    // Products taken out of a synced catalogue are removed from its Meta catalogue first.
    if (catalogue.metaCatalogId) {
      const keep = new Set(productIds.map(String));
      const removed = (catalogue.productIds || []).map(String).filter((pid: string) => !keep.has(pid));
      if (removed.length) {
        try {
          await removeProductsFromMetaCatalogue(String(catalogue.userId), String(catalogue.metaCatalogId), removed);
        } catch (metaError: any) {
          return NextResponse.json(
            {
              success: false,
              message: `Couldn't remove products from the Meta catalogue, so nothing was changed: ${metaError?.message || "Meta error"}`,
            },
            { status: 502 }
          );
        }
      }
    }

    catalogue.name = name;
    catalogue.description = description;
    catalogue.slug = slug;
    catalogue.status = status;
    catalogue.productIds = productIds;

    // Remove the current cover image if requested.
    if (String(formData.get("removeCoverImage")) === "true") {
      catalogue.coverImageData = undefined;
      catalogue.coverImageMimeType = "";
    }

    // Replace cover image if a new image was uploaded.
    const coverImage = formData.get("coverImage");

    if (coverImage instanceof File && coverImage.size > 0) {
      const allowedTypes = [
        "image/jpeg",
        "image/png",
        "image/webp",
      ];

      if (!allowedTypes.includes(coverImage.type)) {
        return NextResponse.json(
          {
            success: false,
            message: "Cover image must be JPG, PNG, or WebP.",
          },
          { status: 400 }
        );
      }

      if (coverImage.size > 5 * 1024 * 1024) {
        return NextResponse.json(
          {
            success: false,
            message: "Cover image must be 5 MB or smaller.",
          },
          { status: 400 }
        );
      }

      catalogue.coverImageData = Buffer.from(
        await coverImage.arrayBuffer()
      );
      catalogue.coverImageMimeType = coverImage.type;
    }

    await catalogue.save();

    return NextResponse.json({
      success: true,
      catalogue: serializeCatalogue(catalogue),
      message: "Catalogue updated successfully.",
    });
  } catch (error: any) {
    console.error("PUT catalogue error:", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error?.code === 11000
            ? "A catalogue with this name or slug already exists."
            : error?.message || "Failed to update catalogue.",
      },
      { status: 500 }
    );
  }
}

// DELETE: Delete catalogue from AllChat
export async function DELETE(
  _request: NextRequest,
  context: RouteContext
) {
  try {
    const session = (await getServerSession(
      authOptions
    )) as SessionLike;

    const userId = getUserId(session);

    if (!userId) {
      return NextResponse.json(
        { success: false, message: "Unauthorized." },
        { status: 401 }
      );
    }

    const { id } = await context.params;

    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json(
        { success: false, message: "Invalid catalogue ID." },
        { status: 400 }
      );
    }

    await connectDB();

    const tenantId = getTenantId(session);

    const existing: any = await Catalogue.findOne({
      _id: id,
      ...getOwnerFilter(userId, tenantId),
    })
      .select("_id userId name metaCatalogId")
      .lean();

    if (!existing) {
      return NextResponse.json(
        { success: false, message: "Catalogue not found." },
        { status: 404 }
      );
    }

    // 1. Delete the Meta catalogue first. If Meta refuses, keep it here too.
    if (existing.metaCatalogId) {
      try {
        await deleteCatalogueFromMeta(String(existing.userId), String(existing.metaCatalogId));
      } catch (metaError: any) {
        const metaMessage = String(metaError?.message || "Meta error");
        // Meta refuses while the catalogue is connected to WhatsApp or a shop. There is no API to
        // disconnect it, so tell the page where it is connected and how to unlink it.
        const linkedAccounts = await findLinkedWhatsAppAccounts(String(existing.userId), String(existing.metaCatalogId)).catch(() => []);
        const looksLinked = linkedAccounts.length > 0 || /whatsapp|link|connect|commerce|shop|sales channel|in use/i.test(metaMessage);
        return NextResponse.json(
          {
            success: false,
            message: `Couldn't delete "${existing.name}" on Meta, so it was not deleted here: ${metaMessage}`,
            needsUnlink: looksLinked,
            metaCatalogId: String(existing.metaCatalogId),
            linkedAccounts,
          },
          { status: 502 }
        );
      }
    }

    // 2. Meta confirmed: delete it here.
    const deleted = await Catalogue.findOneAndDelete({
      _id: id,
      ...getOwnerFilter(userId, tenantId),
    });

    if (!deleted) {
      return NextResponse.json(
        { success: false, message: "Catalogue not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Catalogue deleted successfully.",
    });
  } catch (error) {
    console.error("DELETE catalogue error:", error);

    return NextResponse.json(
      { success: false, message: "Failed to delete catalogue." },
      { status: 500 }
    );
  }
}