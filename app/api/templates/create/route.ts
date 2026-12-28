/* eslint-disable @typescript-eslint/no-explicit-any */
import { rightGuard } from "@/lib/rights";
import { isTemplateLanguage } from "@/lib/template-languages";
import { tokenAppId } from "@/lib/meta-app";
import { NextResponse } from "next/server";
import { consentGiven, consentMissing, consentRecord } from "@/lib/consent";
import { logActivity } from "@/lib/activity";
import { connectDB } from "@/lib/mongodb";
import { activateTrackedButtons, discardTrackedButtons, prepareTrackedButtons } from "@/lib/link-tracking";
import User from "@/models/User";
import Template from "@/models/Template";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { checkLimit, decrementUsage, incrementUsage } from "@/lib/limits";
import { withActivity } from "@/lib/activity-route";
import { cleanButtons, cleanPayment, codeComponents, CODE_LIFE, FILLED_KINDS, ORDER_STATES } from "@/lib/template-kinds";
import { flowAtMeta } from "@/lib/meta-flow-server";
import {
  EDITABLE_STATUSES,
  findOwnTemplate,
  getMetaTemplateContext,
  metaErrorMessage,
} from "@/lib/meta-templates";

export const runtime = "nodejs";

const GRAPH_API = "https://graph.facebook.com/v25.0";

const MAX_MEDIA_SIZE: Record<string, number> = {
  IMAGE: 5 * 1024 * 1024,
  VIDEO: 16 * 1024 * 1024,
  DOCUMENT: 100 * 1024 * 1024,
};

const MIME_TYPES: Record<string, string[]> = {
  IMAGE: ["image/jpeg", "image/png"],
  VIDEO: ["video/mp4"],
  DOCUMENT: ["application/pdf"],
};

const EXTENSIONS: Record<string, string> = {
  IMAGE: ".jpg",
  VIDEO: ".mp4",
  DOCUMENT: ".pdf",
};

function getMimeTypeFromName(fileName: string): string | null {
  const lower = fileName.toLowerCase();

  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".pdf")) return "application/pdf";

  return null;
}

// ==========================================
// META TEMPLATE SAMPLE RESUMABLE UPLOAD
// ==========================================

async function uploadTemplateSample(
  token: string,
  appId: string,
  fileBuffer: Buffer,
  fileName: string,
  mimeType: string
): Promise<{ handle?: string; error?: string }> {
  try {
    if (!appId) {
      return { error: "META_APP_ID is missing in environment variables." };
    }

    const params = new URLSearchParams({
      file_name: fileName,
      file_length: String(fileBuffer.length),
      file_type: mimeType,
    });

    // STEP 1: Create upload session
    const sessionResponse = await fetch(
      `${GRAPH_API}/${appId}/uploads?${params.toString()}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    const sessionData = await sessionResponse.json();

    console.log("META UPLOAD SESSION:", sessionData);

    if (!sessionResponse.ok || !sessionData.id) {
      return {
        error:
          sessionData?.error?.error_user_msg ||
          sessionData?.error?.message ||
          JSON.stringify(sessionData),
      };
    }

    // STEP 2: Upload binary file
    const uploadResponse = await fetch(
      `${GRAPH_API}/${sessionData.id}`,
      {
        method: "POST",
        headers: {
          Authorization: `OAuth ${token}`,
          file_offset: "0",
          "Content-Type": "application/octet-stream",
        },
        body: new Uint8Array(fileBuffer),
      }
    );

    const uploadData = await uploadResponse.json();

    console.log("META BINARY UPLOAD:", uploadData);

    if (!uploadResponse.ok || !uploadData.h) {
      return {
        error:
          uploadData?.error?.error_user_msg ||
          uploadData?.error?.message ||
          JSON.stringify(uploadData),
      };
    }

    return { handle: uploadData.h };
  } catch (error) {
    console.error("Template sample upload error:", error);

    return {
      error: error instanceof Error ? error.message : "Unknown upload error",
    };
  }
}

// ==========================================
// DOWNLOAD SAMPLE MEDIA FROM URL
// ==========================================

async function downloadSampleFromUrl(
  url: string,
  expectedMimeTypes: string[]
): Promise<{
  buffer?: Buffer;
  mimeType?: string;
  fileName?: string;
  error?: string;
}> {
  try {
    const response = await fetch(url, { redirect: "follow" });

    if (!response.ok) {
      return {
        error: `Could not download sample URL. HTTP ${response.status}`,
      };
    }

    const contentType = (response.headers.get("content-type") || "")
      .split(";")[0]
      .trim()
      .toLowerCase();

    if (contentType && !expectedMimeTypes.includes(contentType)) {
      return {
        error: `URL returned ${contentType}. Expected ${expectedMimeTypes.join(" or ")}.`,
      };
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    const mimeType = contentType || expectedMimeTypes[0];

    let extension = ".jpg";

    if (mimeType === "video/mp4") extension = ".mp4";
    if (mimeType === "application/pdf") extension = ".pdf";
    if (mimeType === "image/png") extension = ".png";

    return {
      buffer,
      mimeType,
      fileName: `template-sample${extension}`,
    };
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? error.message
          : "Failed to download sample URL.",
    };
  }
}

// ==========================================
// CREATE TEMPLATE API
// ==========================================

async function handlePOST(req: Request) {
  const forbidden = await rightGuard("templates");
  if (forbidden) return forbidden;
  try {
    await connectDB();

    // 1. AUTH CHECK
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;

    if (!userId) {
      return NextResponse.json(
        { success: false, message: "Unauthorized" },
        { status: 401 }
      );
    }

    // 4. PARSE FORM DATA (read first: an in-place edit doesn't count against the limit)
    const formData = await req.formData();
    // Template content must be confirmed as lawful and policy-compliant
    if (!consentGiven(formData.get("legalConsent"), "template")) return consentMissing("template");

    const name = String(formData.get("name") || "").trim();
    const category = String(formData.get("category") || "MARKETING").toUpperCase();
    const language = String(formData.get("language") || "en");

    if (!isTemplateLanguage(language) && !formData.get("editId"))
      return NextResponse.json({ success: false, message: "WhatsApp has no templates in this language. Please choose another one." }, { status: 400 });

    const componentsStr = formData.get("components");
    const sampleFile = formData.get("sampleFile");
    const sampleSource = String(formData.get("sampleSource") || "upload");
    const sampleUrl = String(formData.get("sampleUrl") || "").trim();

    // EDIT MODE: the Meta id and name of the template being edited.
    const editId = String(formData.get("editId") || "").trim();
    const editName = String(formData.get("editName") || "").trim();
    let original: any = null;
    let editInPlace = false;

    if (editId) {
      const auth = await getMetaTemplateContext();
      if (!auth.ok) {
        return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
      }
      const found = await findOwnTemplate(auth.ctx, editName, editId);
      if (!found.ok) {
        return NextResponse.json({ success: false, message: found.message }, { status: found.status });
      }
      original = found.template;
      const originalStatus = String(original.status || "").toUpperCase();
      const sameIdentity = name === original.name && language === original.language;
      // Meta can't change the category of an approved template in place.
      const categoryLocked = originalStatus === "APPROVED" && category !== String(original.category).toUpperCase();
      editInPlace = sameIdentity && !categoryLocked;

      if (editInPlace && !EDITABLE_STATUSES.includes(originalStatus)) {
        return NextResponse.json(
          {
            success: false,
            message: `Meta only allows editing approved, rejected or paused templates. This one is ${originalStatus || "in review"}. Change the name to save it as a new template instead.`,
          },
          { status: 400 }
        );
      }
    }

    // 2. TEMPLATE LIMIT CHECK (not for in-place edits)
    const limitCheck = editInPlace
      ? ({ allowed: true } as Awaited<ReturnType<typeof checkLimit>>)
      : await checkLimit(userId, "templates");

    if (!limitCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          message: `Template limit reached. You have used ${limitCheck.currentUsage}/${limitCheck.limit} templates per ${limitCheck.period}. Contact admin to increase your limit.`,
          limitExceeded: true,
          limitInfo: {
            resource: "templates",
            currentUsage: limitCheck.currentUsage,
            limit: limitCheck.limit,
            period: limitCheck.period,
            remaining: limitCheck.remaining,
          },
        },
        { status: 429 }
      );
    }

    // 3. GET USER CREDENTIALS
    const user = await User.findById(userId);

    const META_TOKEN =
      user?.whatsappAccessToken ||
      process.env.META_ACCESS_TOKEN ||
      "";

    const WABA_ID =
      user?.wabaId ||
      process.env.WHATSAPP_BUSINESS_ACCOUNT_ID ||
      "";

    const PHONE_NUMBER_ID =
      user?.whatsappPhoneNumberId ||
      process.env.WHATSAPP_PHONE_NUMBER_ID ||
      "";

    const APP_ID = META_TOKEN ? await tokenAppId(META_TOKEN) : "";

    if (!META_TOKEN || !WABA_ID) {
      return NextResponse.json(
        {
          success: false,
          message: "WhatsApp credentials not configured. Please update Settings.",
        },
        { status: 400 }
      );
    }

    if (PHONE_NUMBER_ID && WABA_ID === PHONE_NUMBER_ID) {
      return NextResponse.json(
        {
          success: false,
          wrongWabaId: true,
          message:
            "WABA ID and Phone Number ID must be different. Use your WhatsApp Business Account ID for template creation.",
        },
        { status: 400 }
      );
    }

    if (!name || typeof componentsStr !== "string") {
      return NextResponse.json(
        { success: false, message: "Name and components are required." },
        { status: 400 }
      );
    }

    let components: any[];

    try {
      components = JSON.parse(componentsStr);

      if (!Array.isArray(components)) {
        throw new Error("Components must be an array.");
      }
    } catch {
      return NextResponse.json(
        { success: false, message: "Invalid components JSON." },
        { status: 400 }
      );
    }

    const safeName = name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_]/g, "_")
      .replace(/__+/g, "_")
      .replace(/^_+|_+$/g, "")
      .substring(0, 40);

    if (!safeName) {
      return NextResponse.json(
        { success: false, message: "Template name is invalid." },
        { status: 400 }
      );
    }

    // ==========================================
    // 5. HANDLE HEADER SAMPLE MEDIA
    // ==========================================

    const headerComp = components.find(
      (component: any) =>
        String(component.type).toUpperCase() === "HEADER"
    );

    const headerFormat = String(headerComp?.format || "").toUpperCase();

    const isMediaHeader = ["IMAGE", "VIDEO", "DOCUMENT"].includes(
      headerFormat
    );

    // Editing a template whose header is the same media type: its current sample can be reused.
    const originalHeader = original?.components?.find((c: any) => c.type === "HEADER");
    const existingSampleUrl: string =
      originalHeader && String(originalHeader.format).toUpperCase() === headerFormat
        ? String(originalHeader.example?.header_handle?.[0] || "")
        : "";

    if (isMediaHeader) {
      const allowedMimeTypes = MIME_TYPES[headerFormat];

      let fileBuffer: Buffer | null = null;
      let fileType = "";
      let fileName = "";

      // SOURCE 1: UPLOADED FILE
      if (
        sampleSource === "upload" &&
        sampleFile instanceof File &&
        sampleFile.size > 0
      ) {
        fileBuffer = Buffer.from(await sampleFile.arrayBuffer());

        fileName =
          sampleFile.name ||
          `template-sample${EXTENSIONS[headerFormat]}`;

        const browserMime = (sampleFile.type || "").toLowerCase();
        const extensionMime = getMimeTypeFromName(fileName);

        fileType = browserMime || extensionMime || "";

        if (
          (!browserMime || browserMime === "application/octet-stream") &&
          extensionMime &&
          allowedMimeTypes.includes(extensionMime)
        ) {
          fileType = extensionMime;
        }

        if (!allowedMimeTypes.includes(fileType)) {
          return NextResponse.json(
            {
              success: false,
              message: `Unsupported ${headerFormat.toLowerCase()} file. Accepted: ${allowedMimeTypes.join(", ")}.`,
              receivedMimeType: browserMime || "unknown",
              fileName,
            },
            { status: 400 }
          );
        }
      }

      // SOURCE 2: PUBLIC URL, or (when editing without a new file) the current sample stored at Meta
      else if ((sampleSource === "url" && sampleUrl) || existingSampleUrl) {
        const downloaded = await downloadSampleFromUrl(
          sampleSource === "url" && sampleUrl ? sampleUrl : existingSampleUrl,
          allowedMimeTypes
        );

        if (!downloaded.buffer || !downloaded.mimeType) {
          return NextResponse.json(
            {
              success: false,
              message:
                downloaded.error || "Could not download sample media.",
            },
            { status: 400 }
          );
        }

        fileBuffer = downloaded.buffer;
        fileType = downloaded.mimeType;
        fileName =
          downloaded.fileName ||
          `template-sample${EXTENSIONS[headerFormat]}`;
      } else {
        return NextResponse.json(
          {
            success: false,
            message: "Media header requires a sample file or URL.",
          },
          { status: 400 }
        );
      }

      if (!fileBuffer || fileBuffer.length === 0) {
        return NextResponse.json(
          { success: false, message: "The selected sample file is empty." },
          { status: 400 }
        );
      }

      // FILE SIZE VALIDATION
      const maxSize = MAX_MEDIA_SIZE[headerFormat];

      if (fileBuffer.length > maxSize) {
        return NextResponse.json(
          {
            success: false,
            message: `${headerFormat} sample exceeds the ${Math.floor(maxSize / (1024 * 1024))} MB limit.`,
          },
          { status: 400 }
        );
      }

      if (!APP_ID) {
        return NextResponse.json(
          {
            success: false,
            message: "META_APP_ID is missing in environment variables.",
          },
          { status: 500 }
        );
      }

      // UPLOAD SAMPLE TO META
      const uploadResult = await uploadTemplateSample(
        META_TOKEN,
        APP_ID,
        fileBuffer,
        fileName,
        fileType
      );

      if (!uploadResult.handle) {
        return NextResponse.json(
          {
            success: false,
            message: `Failed to upload template sample to Meta: ${uploadResult.error || "Unknown error"}`,
          },
          { status: 400 }
        );
      }

      // ATTACH META HANDLE TO HEADER
      headerComp.example = {
        ...(headerComp.example || {}),
        header_handle: [uploadResult.handle],
      };

      console.log("Template header handle attached successfully.");
    }

    // ==========================================
    // 6. VALIDATE BODY VARIABLES
    // ==========================================

    if (category !== "AUTHENTICATION") {
      const bodyComp = components.find(
        (component: any) =>
          String(component.type).toUpperCase() === "BODY"
      );

      if (bodyComp?.text) {
        const variableMatches = bodyComp.text.match(/\{\{(\d+)\}\}/g);

        if (variableMatches?.length) {
          const hasBodyExample =
            Array.isArray(bodyComp.example?.body_text) &&
            bodyComp.example.body_text.length > 0 &&
            Array.isArray(bodyComp.example.body_text[0]) &&
            bodyComp.example.body_text[0].length > 0;

          if (!hasBodyExample) {
            return NextResponse.json(
              {
                success: false,
                message:
                  "Templates with variables {{1}}, {{2}}, etc. require sample values.",
              },
              { status: 400 }
            );
          }
        }
      }
    }

    // ==========================================
    // 7. BUILD META TEMPLATE COMPONENTS
    // ==========================================

    let metaComponents: any[] = [];

    if (category === "AUTHENTICATION") {
      const code = codeComponents(components);
      if (typeof code === "string") return NextResponse.json({ success: false, message: code }, { status: 400 });
      metaComponents = code;
    } else {
      const buttons = cleanButtons(components.find((c: any) => String(c.type).toUpperCase() === "BUTTONS")?.buttons || []);
      if (typeof buttons === "string") return NextResponse.json({ success: false, message: buttons }, { status: 400 });
      metaComponents = components.map((comp: any) => {
        const compType = String(comp.type || "").toUpperCase();
        const metaComp: any = { type: compType };

        if (compType === "HEADER") {
          metaComp.format = comp.format;

          if (comp.text) metaComp.text = comp.text;
          if (comp.example) metaComp.example = comp.example;
        } else if (compType === "BODY") {
          metaComp.text = comp.text;

          if (comp.example) metaComp.example = comp.example;
        } else if (compType === "FOOTER") {
          metaComp.text = comp.text;
        } else if (compType === "BUTTONS") {
          metaComp.buttons = buttons;
        }

        return metaComp;
      });
    }

    // Flows, payments and order updates: Meta gets the button, we keep what every message needs (lib/commerce.ts)
    const kind = String(formData.get("kind") || "");
    let commerce: any = null;
    if (FILLED_KINDS.includes(kind) && category !== "AUTHENTICATION" && !original) {
      const wrong = (message: string) => NextResponse.json({ success: false, message }, { status: 400 });
      let setup: any;
      try { setup = JSON.parse(String(formData.get("setup") || "{}")); } catch { return wrong("Something was wrong with the form. Please try again."); }
      if (kind === "FLOW") {
        const buttons: any[] = metaComponents.find((c) => c.type === "BUTTONS")?.buttons || [];
        const formButton = buttons.findIndex((x) => x.type === "FLOW");
        if (formButton < 0) return wrong("Write the text of the button.");
        let flow: any;
        try { flow = await flowAtMeta({ wabaId: String(WABA_ID), token: META_TOKEN }, setup.flowId); } catch (flowErr: any) { return wrong(flowErr?.message || "Choose one of your flows."); }
        if (flow.status !== "PUBLISHED") return wrong("Publish this flow first, then use it in a template.");
        // Without navigate_screen Meta opens the first screen
        Object.assign(buttons[formButton], { type: "FLOW", flow_id: String(flow.id), flow_action: "navigate" });
        commerce = { kind, flowId: String(flow.id), formButton };
      } else if (kind === "ORDER_DETAILS") {
        const payment = cleanPayment(setup.payment, String(metaComponents.find((c) => c.type === "BODY")?.text || ""));
        if (typeof payment === "string") return wrong(payment);
        commerce = { kind, payment };
        metaComponents = [...metaComponents.filter((c) => c.type !== "BUTTONS"), { type: "BUTTONS", buttons: [{ type: "ORDER_DETAILS", text: "Review and Pay" }] }];
      } else {
        if (category !== "UTILITY") return wrong("Order status templates must be in the Utility category.");
        if (!ORDER_STATES.some((s) => s.id === setup.orderState)) return wrong("Choose the news about the order.");
        commerce = { kind, orderState: setup.orderState };
        metaComponents = metaComponents.filter((c) => c.type === "BODY" || c.type === "FOOTER");
      }
      // A flow can stand next to other buttons, which keep their "Track clicks" and offer code
      if (kind !== "FLOW") components = metaComponents;
    }

    // "Track clicks" on a link button: Meta approves our short address, which forwards to the real link.
    let trackedCodes: string[] = [];
    if (category !== "AUTHENTICATION") {
      try {
        trackedCodes = await prepareTrackedButtons({ components, metaComponents, userId: String(userId), wabaId: String(WABA_ID), name: safeName, language });
      } catch (trackErr: any) {
        return NextResponse.json({ success: false, message: trackErr?.message || "Could not set up click tracking." }, { status: 400 });
      }
    }

    // How long WhatsApp keeps trying to deliver a login code
    const life = Number(formData.get("codeLife"));
    const codeLife = category === "AUTHENTICATION" && CODE_LIFE.includes(life) ? { message_send_ttl_seconds: life } : {};

    const metaPayload = {
      name: safeName,
      category,
      language,
      components: metaComponents,
      ...(commerce?.kind === "ORDER_STATUS" ? { sub_category: "ORDER_STATUS" } : {}),
      ...(commerce?.kind === "ORDER_DETAILS" && category === "MARKETING" ? { display_format: "order_details" } : {}),
      ...codeLife,
    };

    // ==========================================
    // 8. SUBMIT TEMPLATE TO META
    // ==========================================

    console.log("META TEMPLATE PAYLOAD:", JSON.stringify(metaPayload, null, 2));

    // 8a. EDIT IN PLACE: same name and language, so Meta updates the existing template.
    if (editInPlace && original) {
      const categoryChanged = category !== String(original.category).toUpperCase();
      const editResponse = await fetch(`${GRAPH_API}/${original.id}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${META_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          components: metaComponents,
          ...(categoryChanged ? { category } : {}),
          ...codeLife,
        }),
      });
      const editData = await editResponse.json();

      if (!editResponse.ok || editData.error || editData.success === false) {
        console.error("Meta template edit error:", editData.error || editData);
        await discardTrackedButtons(trackedCodes);
        return NextResponse.json(
          {
            success: false,
            message: metaErrorMessage(editData, "Meta rejected the changes."),
            metaError: editData.error || null,
          },
          { status: 400 }
        );
      }

      await activateTrackedButtons({ codes: trackedCodes, wabaId: String(WABA_ID), name: safeName, language });
      await Template.updateMany(
        { userId, metaTemplateId: original.id },
        { $set: { category, components, status: "PENDING" } }
      );

      return NextResponse.json({
        success: true,
        edited: true,
        message: "Template updated and sent to Meta for review.",
      });
    }

    const metaResponse = await fetch(
      `${GRAPH_API}/${WABA_ID}/message_templates`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${META_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(metaPayload),
      }
    );

    const metaData = await metaResponse.json();

    if (!metaResponse.ok || metaData.error) {
      const errorMessage =
        metaData.error?.error_user_msg ||
        metaData.error?.message ||
        "Meta rejected the template.";

      console.error("Meta template creation error:", metaData.error || metaData);
      await discardTrackedButtons(trackedCodes);

      return NextResponse.json(
        {
          success: false,
          message: errorMessage,
          metaError: metaData.error || null,
        },
        { status: 400 }
      );
    }

    await activateTrackedButtons({ codes: trackedCodes, wabaId: String(WABA_ID), name: safeName, language });

    // ==========================================
    // 9. SAVE TEMPLATE IN DATABASE
    // ==========================================

    const tenantId =
      (session.user as any)?.parentTenantId ||
      (session.user as any)?.tenantId ||
      null;

    const template = await Template.create({
      consent: consentRecord(req, "template"),
      userId,
      tenantId,
      createdBy: userId,
      name: safeName,
      category,
      language,
      components,
      commerce,
      status: "submitted",
      metaTemplateId: metaData.id,
    });

    await incrementUsage(userId, "templates");

    // 10. EDIT AS REPLACEMENT: the name, language or locked category changed, which Meta
    //     can't do in place. The new template exists now, so remove the old one.
    if (original) {
      const params = new URLSearchParams({ name: original.name, hsm_id: String(original.id) });
      const delResponse = await fetch(`${GRAPH_API}/${WABA_ID}/message_templates?${params}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${META_TOKEN}` },
      });
      const delData = await delResponse.json().catch(() => ({}));
      if (!delResponse.ok || delData?.success === false) {
        return NextResponse.json({
          success: true,
          replaced: false,
          message: `New template "${safeName}" was submitted, but the old "${original.name}" could not be deleted: ${metaErrorMessage(delData, "unknown error")}. Delete it from View Templates.`,
          meta: metaData,
          template,
        });
      }
      const removed = await Template.deleteMany({ userId, metaTemplateId: String(original.id) });
      if (removed.deletedCount > 0) await decrementUsage(userId, "templates");

      return NextResponse.json({
        success: true,
        replaced: true,
        message: `Saved as new template "${safeName}" (pending Meta approval). The old "${original.name}" was deleted.`,
        meta: metaData,
        template,
      });
    }

    return NextResponse.json({
      success: true,
      message: "Template submitted successfully! Pending Meta approval.",
      meta: metaData,
      template,
    });
  } catch (error) {
    console.error("Error in /api/templates/create:", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : "Internal server error",
      },
      { status: 500 }
    );
  }
}

export const POST = withActivity("template_created", (ok, data) => (ok ? "" : `Template creation failed: ${data?.message || data?.error || "unknown error"}`), handlePOST);
