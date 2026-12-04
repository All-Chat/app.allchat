
/* eslint-disable @typescript-eslint/no-explicit-any */

import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { createHmac, timingSafeEqual } from "crypto";

import { connectDB } from "@/lib/mongodb";
import Product from "@/models/Product";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getSignature(productId: string, index: number) {
  const secret =
    process.env.META_IMAGE_SIGNING_SECRET ||
    process.env.NEXTAUTH_SECRET;

  if (!secret) {
    throw new Error("Image signing secret is not configured.");
  }

  return createHmac("sha256", secret)
    .update(`${productId}:${index}`)
    .digest("hex");
}

function isValidSignature(
  productId: string,
  index: number,
  providedSignature: string
) {
  try {
    if (!/^[a-f0-9]{64}$/i.test(providedSignature)) {
      return false;
    }

    const expected = getSignature(productId, index);
    const expectedBuffer = Buffer.from(expected, "hex");
    const providedBuffer = Buffer.from(providedSignature, "hex");

    if (expectedBuffer.length !== providedBuffer.length) {
      return false;
    }

    return timingSafeEqual(expectedBuffer, providedBuffer);
  } catch {
    return false;
  }
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await connectDB();

    const { id } = await context.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, message: "Invalid product ID." },
        { status: 400 }
      );
    }

    const index = Number(
      request.nextUrl.searchParams.get("index") || "0"
    );

    const signature =
      request.nextUrl.searchParams.get("sig") || "";

    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index > 19 ||
      !isValidSignature(id, index, signature)
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid image link." },
        { status: 403 }
      );
    }

    const product = await Product.findById(id).select(
      "+images.data"
    );

    if (!product) {
      return NextResponse.json(
        { success: false, message: "Product not found." },
        { status: 404 }
      );
    }

    const image = product.images?.[index] as any;

    if (!image?.data) {
      return NextResponse.json(
        { success: false, message: "Product image not found." },
        { status: 404 }
      );
    }

    let imageData = String(image.data).trim();

    let mimeType = String(
      image.mimeType || "image/jpeg"
    ).toLowerCase();

    // Handle data:image/jpeg;base64,... format.
    if (imageData.startsWith("data:")) {
      const match = imageData.match(
        /^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]*)$/
      );

      if (!match) {
        return NextResponse.json(
          { success: false, message: "Invalid image data." },
          { status: 415 }
        );
      }

      mimeType = match[1].toLowerCase();
      imageData = match[2];
    }

    if (!mimeType.startsWith("image/")) {
      return NextResponse.json(
        { success: false, message: "Invalid image format." },
        { status: 415 }
      );
    }

    // ProductImageSchema.data is a Base64 string.
    const buffer = Buffer.from(imageData, "base64");

    if (!buffer.length) {
      return NextResponse.json(
        { success: false, message: "Empty product image." },
        { status: 404 }
      );
    }

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Length": String(buffer.length),
        "Cache-Control": "public, max-age=86400, s-maxage=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("META PRODUCT IMAGE ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Could not load product image.",
      },
      { status: 500 }
    );
  }
}
