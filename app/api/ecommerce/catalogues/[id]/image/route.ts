/* eslint-disable @typescript-eslint/no-explicit-any */

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import mongoose from "mongoose";

import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import Catalogue from "@/models/Catalogue";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type SessionLike = {
  user?: {
    id?: string;
    tenantId?: string;
    parentTenantId?: string;
  };
} | null;

function getOwnerFilter(userId: string, tenantId: string) {
  if (tenantId) {
    return { userId, tenantId };
  }

  return {
    userId,
    $or: [{ tenantId: null }, { tenantId: "" }],
  };
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = (await getServerSession(
      authOptions
    )) as SessionLike;

    const userId = String(session?.user?.id || "").trim();

    if (!userId) {
      return NextResponse.json(
        { success: false, message: "Unauthorized." },
        { status: 401 }
      );
    }

    const tenantId = String(
      session?.user?.tenantId ||
        session?.user?.parentTenantId ||
        ""
    ).trim();

    const { id } = await context.params;

    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json(
        { success: false, message: "Invalid catalogue ID." },
        { status: 400 }
      );
    }

    await connectDB();

    const catalogue = await Catalogue.findOne({
      _id: id,
      ...getOwnerFilter(userId, tenantId),
    }).select("+coverImageData coverImageMimeType");

    if (!catalogue) {
      return NextResponse.json(
        { success: false, message: "Catalogue not found." },
        { status: 404 }
      );
    }

    const imageData = catalogue.coverImageData;
    const mimeType = catalogue.coverImageMimeType;

    if (!imageData || !mimeType) {
      return NextResponse.json(
        { success: false, message: "Catalogue image not found." },
        { status: 404 }
      );
    }

    const imageBuffer = Buffer.isBuffer(imageData)
      ? imageData
      : Buffer.from(imageData as any);

    if (!imageBuffer.length) {
      return NextResponse.json(
        { success: false, message: "Catalogue image is empty." },
        { status: 404 }
      );
    }

    return new NextResponse(new Uint8Array(imageBuffer), {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Length": String(imageBuffer.length),
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("GET catalogue image error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to load catalogue image.",
      },
      { status: 500 }
    );
  }
}
