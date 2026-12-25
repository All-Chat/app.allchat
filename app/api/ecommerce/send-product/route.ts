/* eslint-disable @typescript-eslint/no-explicit-any */
/* ============================================================================
   SESSION PRODUCT MESSAGES (no template, inside the 24h service window)
   POST { phone, kind: "product" | "product_list" | "catalog", catalogueId,
          productIds, headerText?, bodyText?, footerText?, whatsappPhoneNumberId? }
   - product      : one product (single-product message)
   - product_list : up to 30 products grouped by category (multi-product)
   - catalog      : "View catalog" message with a product thumbnail
   ============================================================================ */

import { chargeNormalMessage } from "@/lib/normal-messages";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { connectDB } from "@/lib/mongodb";
import { authOptions } from "@/lib/auth";
import User from "@/models/User";
import Catalogue from "@/models/Catalogue";
import Product from "@/models/Product";
import Category from "@/models/Category";
import Message from "@/models/Message";
import {
  buildCatalogMessage,
  buildMultiProductMessage,
  buildSingleProductMessage,
  graphFetch,
  resolveWhatsAppCredentials,
} from "@/lib/commerce";

void Category;

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function fail(message: string, status = 400) {
  return NextResponse.json({ success: false, message }, { status });
}

export async function POST(request: NextRequest) {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    const userId = (session?.user as any)?.id?.toString();
    if (!userId) return fail("Unauthorized", 401);

    const body = await request.json().catch(() => ({}));
    const phone = String(body.phone || "").replace(/[^\d]/g, "");
    const kind = String(body.kind || "");
    if (!phone) return fail("Phone number is required.");
    if (!["product", "product_list", "catalog"].includes(kind)) return fail("Unknown message type.");

    const user: any = await User.findById(userId).lean();
    const { token, phoneNumberId } = resolveWhatsAppCredentials(user, body.whatsappPhoneNumberId);
    if (!token || !phoneNumberId) return fail("WhatsApp credentials are not configured.");

    const catalogue: any = body.catalogueId
      ? await Catalogue.findOne({ _id: body.catalogueId, userId }).lean()
      : null;
    if (kind !== "catalog" && !catalogue?.metaCatalogId) {
      return fail("Pick a catalogue that is synced to Meta.");
    }

    const allowed = new Set((catalogue?.productIds || []).map((id: any) => String(id)));
    const productIds: string[] = (Array.isArray(body.productIds) ? body.productIds : [])
      .map(String)
      .filter((id: string) => !catalogue || allowed.has(id));

    const bodyText = String(body.bodyText || "").trim();
    const footerText = String(body.footerText || "").trim() || undefined;

    let payload: any;
    let summary = "";

    if (kind === "product") {
      if (!productIds[0]) return fail("Pick a product.");
      payload = buildSingleProductMessage(
        phone,
        catalogue.metaCatalogId,
        productIds[0],
        bodyText || undefined,
        footerText
      );
      const product: any = await Product.findById(productIds[0]).select("name").lean();
      summary = `🛍️ Product: ${product?.name || productIds[0]}`;
    } else if (kind === "product_list") {
      if (!productIds.length) return fail("Pick at least one product.");
      if (productIds.length > 30) return fail("A product list can show at most 30 products.");
      const headerText = String(body.headerText || "").trim();
      if (!headerText) return fail("Header text is required for product lists.");
      if (!bodyText) return fail("Message text is required for product lists.");

      // Group into sections by product category (max 10 sections).
      const products: any[] = await Product.find({ _id: { $in: productIds } })
        .select("name categoryId")
        .populate("categoryId", "name")
        .lean();
      const groups = new Map<string, string[]>();
      for (const id of productIds) {
        const p = products.find((x) => String(x._id) === id);
        const title = String(p?.categoryId?.name || "Products").slice(0, 24);
        groups.set(title, [...(groups.get(title) || []), id]);
      }
      let sections = [...groups.entries()].map(([title, ids]) => ({ title, productIds: ids }));
      if (sections.length > 10) {
        sections = [{ title: "Products", productIds }];
      }
      payload = buildMultiProductMessage(
        phone,
        catalogue.metaCatalogId,
        headerText,
        bodyText,
        sections,
        footerText
      );
      summary = `🛍️ ${headerText} (${productIds.length} products)`;
    } else {
      if (!bodyText) return fail("Message text is required.");
      payload = buildCatalogMessage(phone, bodyText, productIds[0], footerText);
      summary = `🛍️ Catalog: ${bodyText}`;
    }

    const data = await graphFetch(`${phoneNumberId}/messages`, token, {
      method: "POST",
      body: payload,
    });
    const wamid = data?.messages?.[0]?.id || null;

    await Message.create({
      userId,
      phone,
      text: summary,
      direction: "out",
      messageType: "text",
      whatsappMessageId: wamid,
      status: "sent",
      whatsappPhoneNumberId: phoneNumberId,
      sentBy: String((session?.user as any)?.originalId || userId),
    }).catch((e: any) => console.warn("Message save failed:", e?.message));

    await chargeNormalMessage(userId, phone, "Live Chat Product Message Charge", { from: "chat" });
    return NextResponse.json({ success: true, wamid, message: "Sent." });
  } catch (error: any) {
    console.error("send-product error:", error?.meta || error);
    const outsideWindow = error?.meta?.code === 131047;
    return fail(
      outsideWindow
        ? "The customer has not messaged in the last 24 hours. Send a commerce template instead."
        : error?.message || "Could not send the product message."
    );
  }
}
