
/* eslint-disable @typescript-eslint/no-explicit-any */

import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { getServerSession } from "next-auth";

import { connectDB } from "@/lib/mongodb";
import { authOptions } from "@/lib/auth";
import { limitGuard, incrementUsage } from "@/lib/limits";

import User from "@/models/User";
import Category from "@/models/Category";

export const dynamic = "force-dynamic";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

async function getUserContext() {
  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    return { error: "Unauthorized", status: 401 };
  }

  const user = await User.findById(session.user.id).lean();

  if (!user) {
    return { error: "User not found", status: 404 };
  }

  let tenantId: string | null = null;

  if (user.isTenant) {
    tenantId = user.tenantId
      ? String(user.tenantId)
      : String(user._id);
  } else if (user.parentTenantId) {
    tenantId = String(user.parentTenantId);
  }

  return {
    user,
    tenantId,
    filter: {
      userId: user._id,
      tenantId,
    },
  };
}

function validateImage(image: string) {
  if (!image || typeof image !== "string") {
    return "Category image is required.";
  }

  if (!/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(image)) {
    return "Only JPG, PNG and WEBP images are allowed.";
  }

  const base64 = image.split(",")[1] || "";

  const size = Math.ceil((base64.length * 3) / 4);

  if (size > MAX_IMAGE_SIZE) {
    return "Image size must not exceed 5 MB.";
  }

  return null;
}

function serializeCategory(category: any) {
  return {
    ...category,
    _id: String(category._id),
    userId: String(category.userId),
    createdBy: category.createdBy
      ? String(category.createdBy)
      : null,
    createdAt: category.createdAt,
    updatedAt: category.updatedAt,
  };
}

// GET ALL CATEGORIES
export async function GET() {
  try {
    await connectDB();

    const context = await getUserContext();

    if ("error" in context) {
      return NextResponse.json(
        { success: false, message: context.error },
        { status: context.status }
      );
    }

    const categories = await Category.find(context.filter)
      .sort({ createdAt: -1 })
      .lean();

    return NextResponse.json({
      success: true,
      categories: categories.map(serializeCategory),
    });
  } catch (error: any) {
    console.error("GET Categories Error:", error);

    return NextResponse.json(
      {
        success: false,
        message: error.message || "Failed to fetch categories.",
      },
      { status: 500 }
    );
  }
}

// CREATE CATEGORY
export async function POST(request: NextRequest) {
  try {
    await connectDB();

    const context = await getUserContext();

    if ("error" in context) {
      return NextResponse.json(
        { success: false, message: context.error },
        { status: context.status }
      );
    }

    const blocked = await limitGuard(String(context.user._id), "categories");
    if (blocked) return blocked;

    const body = await request.json();

    const name = String(body.name || "").trim();
    const description = String(body.description || "").trim();
    const image = body.image;

    if (!name) {
      return NextResponse.json(
        { success: false, message: "Category name is required." },
        { status: 400 }
      );
    }

    if (name.length > 100) {
      return NextResponse.json(
        { success: false, message: "Category name cannot exceed 100 characters." },
        { status: 400 }
      );
    }

    if (description.length > 1000) {
      return NextResponse.json(
        { success: false, message: "Description cannot exceed 1000 characters." },
        { status: 400 }
      );
    }

    const imageError = validateImage(image);

    if (imageError) {
      return NextResponse.json(
        { success: false, message: imageError },
        { status: 400 }
      );
    }

    const existingCategory = await Category.findOne({
      ...context.filter,
      name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
    });

    if (existingCategory) {
      return NextResponse.json(
        {
          success: false,
          message: "A category with this name already exists.",
        },
        { status: 409 }
      );
    }

    const category = await Category.create({
      userId: context.user._id,
      tenantId: context.tenantId,
      createdBy: context.user._id,
      name,
      description,
      image,
    });

    await incrementUsage(String(context.user._id), "categories");

    return NextResponse.json(
      {
        success: true,
        message: "Category created successfully.",
        category: serializeCategory(category),
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("POST Categories Error:", error);

    return NextResponse.json(
      {
        success: false,
        message: error.message || "Failed to create category.",
      },
      { status: 500 }
    );
  }
}
