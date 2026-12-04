/* eslint-disable @typescript-eslint/no-explicit-any */
/* ============================================================================
   WHATSAPP COMMERCE SETTINGS
   GET  -> catalog connected to the WABA, cart/catalog visibility for the
           phone number, and the user's catalogues that are synced to Meta.
   POST -> { action: "link", metaCatalogId }
           { action: "unlink", metaCatalogId }
           { action: "settings", isCartEnabled, isCatalogVisible }
   A WhatsApp Business Account can have one catalog connected at a time.
   ============================================================================ */

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { connectDB } from "@/lib/mongodb";
import { authOptions } from "@/lib/auth";
import User from "@/models/User";
import Catalogue from "@/models/Catalogue";
import MetaCatalogConnection from "@/models/MetaCatalogConnection";
import { graphFetch, resolveWhatsAppCredentials } from "@/lib/commerce";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function getContext(phoneId?: string) {
  const session = await getServerSession(authOptions);
  const userId = (session?.user as any)?.id?.toString();
  if (!userId) return null;
  const user: any = await User.findById(userId).lean();
  if (!user) return null;
  const tenantId =
    (session?.user as any)?.parentTenantId || (session?.user as any)?.tenantId || null;
  return { userId, user, tenantId, creds: resolveWhatsAppCredentials(user, phoneId) };
}

export async function GET(request: NextRequest) {
  try {
    await connectDB();
    const ctx = await getContext(request.nextUrl.searchParams.get("phoneNumberId") || undefined);
    if (!ctx) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

    const { token, wabaId, phoneNumberId } = ctx.creds;

    const catalogues: any[] = await Catalogue.find({ userId: ctx.userId })
      .select("name metaCatalogId metaSyncStatus metaSyncedAt productIds")
      .sort({ updatedAt: -1 })
      .lean();

    const result: any = {
      success: true,
      wabaId,
      phoneNumberId,
      phoneNumbers: (ctx.user.whatsappNumbers || []).map((n: any) => ({
        phoneNumberId: n.whatsappPhoneNumberId,
        label: n.displayPhoneNumber || n.phoneNumber || n.verifiedName || n.whatsappPhoneNumberId,
      })),
      catalogues: catalogues.map((c) => ({
        _id: String(c._id),
        name: c.name,
        metaCatalogId: c.metaCatalogId || null,
        metaSyncStatus: c.metaSyncStatus,
        metaSyncedAt: c.metaSyncedAt,
        productCount: (c.productIds || []).length,
      })),
      connectedCatalogs: [],
      commerceSettings: null,
      errors: [] as string[],
    };

    if (!token || !wabaId) {
      result.errors.push("WhatsApp credentials are not configured in Settings.");
      return NextResponse.json(result);
    }

    try {
      const data = await graphFetch(`${wabaId}/product_catalogs`, token, {
        query: { fields: "id,name" },
      });
      result.connectedCatalogs = data?.data || [];
    } catch (error: any) {
      result.errors.push(`Connected catalog: ${error.message}`);
    }

    if (phoneNumberId) {
      try {
        const data = await graphFetch(`${phoneNumberId}/whatsapp_commerce_settings`, token);
        const settings = data?.data?.[0] || {};
        result.commerceSettings = {
          isCartEnabled: !!settings.is_cart_enabled,
          isCatalogVisible: !!settings.is_catalog_visible,
        };
      } catch (error: any) {
        result.errors.push(`Commerce settings: ${error.message}`);
      }
    }

    return NextResponse.json(result);
  } catch (error: any) {
    console.error("GET whatsapp-commerce error:", error);
    return NextResponse.json(
      { success: false, message: error?.message || "Could not load commerce settings." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    await connectDB();
    const body = await request.json().catch(() => ({}));
    const ctx = await getContext(body.phoneNumberId || undefined);
    if (!ctx) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

    const { token, wabaId, phoneNumberId } = ctx.creds;
    if (!token || !wabaId) {
      return NextResponse.json(
        { success: false, message: "WhatsApp credentials are not configured in Settings." },
        { status: 400 }
      );
    }

    const action = String(body.action || "");

    if (action === "link" || action === "unlink") {
      const metaCatalogId = String(body.metaCatalogId || "").trim();
      if (!/^\d+$/.test(metaCatalogId)) {
        return NextResponse.json({ success: false, message: "Invalid Meta catalog ID." }, { status: 400 });
      }

      // Only allow catalogues this user synced.
      const owned = await Catalogue.findOne({ userId: ctx.userId, metaCatalogId }).lean();
      if (!owned && action === "link") {
        return NextResponse.json(
          { success: false, message: "That catalog does not belong to your catalogues." },
          { status: 403 }
        );
      }

      if (action === "link") {
        // A WhatsApp Business Account can have only one catalog: disconnect the current one first.
        const current = await graphFetch(`${wabaId}/product_catalogs`, token, { query: { fields: "id" } }).catch(() => null);
        for (const existing of current?.data || []) {
          if (String(existing.id) !== metaCatalogId) {
            await graphFetch(`${wabaId}/product_catalogs`, token, { method: "DELETE", query: { catalog_id: String(existing.id) } });
          }
        }
        await graphFetch(`${wabaId}/product_catalogs`, token, {
          method: "POST",
          query: { catalog_id: metaCatalogId },
        });
        await MetaCatalogConnection.updateOne(
          { userId: ctx.userId, catalogId: metaCatalogId },
          {
            $set: { status: "CONNECTED", lastError: null, tenantId: ctx.tenantId ? String(ctx.tenantId) : null },
          },
          { upsert: true }
        ).catch((e) => console.warn("MetaCatalogConnection save failed:", e?.message));
      } else {
        await graphFetch(`${wabaId}/product_catalogs`, token, {
          method: "DELETE",
          query: { catalog_id: metaCatalogId },
        });
        await MetaCatalogConnection.updateMany(
          { userId: ctx.userId, catalogId: metaCatalogId },
          { $set: { status: "DISCONNECTED" } }
        ).catch(() => {});
      }

      return NextResponse.json({
        success: true,
        message: action === "link" ? "Catalog connected to WhatsApp." : "Catalog disconnected.",
      });
    }

    if (action === "settings") {
      if (!phoneNumberId) {
        return NextResponse.json({ success: false, message: "No WhatsApp phone number found." }, { status: 400 });
      }
      await graphFetch(`${phoneNumberId}/whatsapp_commerce_settings`, token, {
        method: "POST",
        query: {
          is_cart_enabled: String(!!body.isCartEnabled),
          is_catalog_visible: String(!!body.isCatalogVisible),
        },
      });
      return NextResponse.json({ success: true, message: "Commerce settings updated." });
    }

    return NextResponse.json({ success: false, message: "Unknown action." }, { status: 400 });
  } catch (error: any) {
    console.error("POST whatsapp-commerce error:", error?.meta || error);
    return NextResponse.json(
      { success: false, message: error?.message || "Meta request failed." },
      { status: 400 }
    );
  }
}
