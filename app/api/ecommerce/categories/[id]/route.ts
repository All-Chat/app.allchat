
/* eslint-disable @typescript-eslint/no-explicit-any */

import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { getServerSession } from "next-auth";

import { connectDB } from "@/lib/mongodb";
import { authOptions } from "@/lib/auth";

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

// GET SINGLE CATEGORY
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await connectDB();

    const context = await getUserContext();

    if ("error" in context) {
      return NextResponse.json(
        { success: false, message: context.error },
        { status: context.status }
      );
    }

    const { id } = await params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, message: "Invalid category ID." },
        { status: 400 }
      );
    }

    const category = await Category.findOne({
      _id: id,
      ...context.filter,
    }).lean();

    if (!category) {
      return NextResponse.json(
        { success: false, message: "Category not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      category: {
        ...category,
        _id: String(category._id),
      },
    });
  } catch (error: any) {
    console.error("GET Single Category Error:", error);

    return NextResponse.json(
      { success: false, message: error.message || "Failed to fetch category." },
      { status: 500 }
    );
  }
}

// UPDATE CATEGORY
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await connectDB();

    const context = await getUserContext();

    if ("error" in context) {
      return NextResponse.json(
        { success: false, message: context.error },
        { status: context.status }
      );
    }

    const { id } = await params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, message: "Invalid category ID." },
        { status: 400 }
      );
    }

    const body = await request.json();

    const category = await Category.findOne({
      _id: id,
      ...context.filter,
    });

    if (!category) {
      return NextResponse.json(
        { success: false, message: "Category not found." },
        { status: 404 }
      );
    }

    const name =
      body.name !== undefined
        ? String(body.name).trim()
        : category.name;

    const description =
      body.description !== undefined
        ? String(body.description).trim()
        : category.description;

    const image =
      body.image !== undefined
        ? body.image
        : category.image;

    if (!name) {
      return NextResponse.json(
        { success: false, message: "Category name is required." },
        { status: 400 }
      );
    }

    if (name.length > 100 || description.length > 1000) {
      return NextResponse.json(
        { success: false, message: "Category name or description is too long." },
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

    const duplicate = await Category.findOne({
      ...context.filter,
      _id: { $ne: id },
      name: {
        $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
        $options: "i",
      },
    });

    if (duplicate) {
      return NextResponse.json(
        { success: false, message: "Another category with this name already exists." },
        { status: 409 }
      );
    }

    category.name = name;
    category.description = description;
    category.image = image;

    await category.save();

    return NextResponse.json({
      success: true,
      message: "Category updated successfully.",
      category: {
        ...category.toObject(),
        _id: String(category._id),
      },
    });
  } catch (error: any) {
    console.error("PATCH Category Error:", error);

    return NextResponse.json(
      { success: false, message: error.message || "Failed to update category." },
      { status: 500 }
    );
  }
}

// DELETE CATEGORY
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await connectDB();

    const context = await getUserContext();

    if ("error" in context) {
      return NextResponse.json(
        { success: false, message: context.error },
        { status: context.status }
      );
    }

    const { id } = await params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, message: "Invalid category ID." },
        { status: 400 }
      );
    }

    const deleted = await Category.findOneAndDelete({
      _id: id,
      ...context.filter,
    });

    if (!deleted) {
      return NextResponse.json(
        { success: false, message: "Category not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Category deleted successfully.",
    });
  } catch (error: any) {
    console.error("DELETE Category Error:", error);

    return NextResponse.json(
      { success: false, message: error.message || "Failed to delete category." },
      { status: 500 }
    );
  }
}
