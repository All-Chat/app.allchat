
/* eslint-disable @typescript-eslint/no-explicit-any */

import { NextRequest, NextResponse } from "next/server";
import { catalogueOwnerFilter, ownedByUser } from "@/lib/catalogue-owner";
import { getServerSession } from "next-auth";
import mongoose from "mongoose";

import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { limitGuard, incrementUsage } from "@/lib/limits";
import Catalogue from "@/models/Catalogue";
import Product from "@/models/Product";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type SessionLike = {
  user?: {
    id?: string;
    tenantId?: string;
    parentTenantId?: string;
  };
} | null;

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

  const id = String(item._id);

  return {
    ...item,
    _id: id,
    productIds: Array.isArray(item.productIds)
      ? item.productIds.map((productId: any) => String(productId))
      : [],
    coverImageUrl: item.coverImageMimeType
      ? `/api/ecommerce/catalogues/${id}/image`
      : null,
  };
}

// GET: Catalogue list
export async function GET() {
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

    await connectDB();

    const tenantId = getTenantId(session);

    const catalogues = await Catalogue.find(
      getOwnerFilter(userId, tenantId)
    )
      .select("-coverImageData")
      .sort({ createdAt: -1 })
      .lean();

    return NextResponse.json({
      success: true,
      catalogues: catalogues.map((item: any) => {
        const id = String(item._id);

        return {
          ...item,
          _id: id,
          productIds: Array.isArray(item.productIds)
            ? item.productIds.map((productId: any) =>
                String(productId)
              )
            : [],
          coverImageUrl: item.coverImageMimeType
            ? `/api/ecommerce/catalogues/${id}/image`
            : null,
        };
      }),
    });
  } catch (error) {
    console.error("GET catalogues error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to load catalogues.",
      },
      { status: 500 }
    );
  }
}

// POST: Create catalogue
export async function POST(request: NextRequest) {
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

    await connectDB();

    const tenantId = getTenantId(session);
    const ownerFilter = getOwnerFilter(userId, tenantId);

    const blocked = await limitGuard(userId, "catalogues");
    if (blocked) return blocked;

    const formData = await request.formData();

    const name = String(formData.get("name") || "").trim();
    const description = String(
      formData.get("description") || ""
    ).trim();

    const slugInput = String(formData.get("slug") || "").trim();

    const status = String(
      formData.get("status") || "DRAFT"
    ).toUpperCase();

    let productIds: string[] = [];

    try {
      const parsed = JSON.parse(
        String(formData.get("productIds") || "[]")
      );

      if (
        !Array.isArray(parsed) ||
        !parsed.every((id: unknown) => typeof id === "string")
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

    if (!name) {
      return NextResponse.json(
        {
          success: false,
          message: "Catalogue name is required.",
        },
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

    if (productIds.length > 500) {
      return NextResponse.json(
        {
          success: false,
          message: "A catalogue can contain up to 500 products.",
        },
        { status: 400 }
      );
    }

    if (productIds.some((id) => !mongoose.isValidObjectId(id))) {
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
        {
          success: false,
          message: "Please provide a valid catalogue name or slug.",
        },
        { status: 400 }
      );
    }

    const duplicate = await Catalogue.findOne({
      ...ownerFilter,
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

    let coverImageData: Buffer | undefined;
    let coverImageMimeType = "";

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

      coverImageData = Buffer.from(
        await coverImage.arrayBuffer()
      );

      coverImageMimeType = coverImage.type;
    }

    const catalogueData: Record<string, any> = {
      userId,
      tenantId: tenantId || null,
      name,
      description,
      slug,
      status,
      productIds,
      metaCatalogId: null,
      metaSyncStatus: "NOT_CONNECTED",
      metaSyncError: null,
      metaSyncedAt: null,
    };

    if (coverImageData) {
      catalogueData.coverImageData = coverImageData;
      catalogueData.coverImageMimeType = coverImageMimeType;
    }

    const catalogue = await Catalogue.create(catalogueData);
    await incrementUsage(userId, "catalogues");

    return NextResponse.json(
      {
        success: true,
        catalogue: serializeCatalogue(catalogue),
        message: "Catalogue created successfully.",
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("POST catalogue error:", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error?.code === 11000
            ? "A catalogue with this name or slug already exists."
            : error?.message || "Failed to create catalogue.",
      },
      { status: 500 }
    );
  }
}
