
/* eslint-disable @typescript-eslint/no-explicit-any */

import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { withActivity } from "@/lib/activity-route";
import { metaAppForUser } from "@/lib/meta-app";
import { CANT_CONNECT, ruleFor } from "@/lib/number-rule";
import { TRIAL_ID } from "@/lib/plan-features";
import { refreshShared } from "@/lib/shared-numbers";
import DemoUsed from "@/models/DemoUsed";

const META_API_VERSION = "v24.0";

async function metaGet(
  path: string,
  accessToken: string,
  fields?: string
) {
  const params = new URLSearchParams();
  params.set("access_token", accessToken);

  if (fields) params.set("fields", fields);

  const url =
    `https://graph.facebook.com/${META_API_VERSION}${path}?${params.toString()}`;

  // Never log the access token.
  console.log("[Meta GET]", path);

  const response = await fetch(url, {
    method: "GET",
    cache: "no-store",
  });

  const data = await response.json();

  if (!response.ok || data?.error) {
    throw new Error(
      data?.error?.message ||
        `Meta GET request failed: ${response.status}`
    );
  }

  return data;
}

async function handlePOST(req: Request) {
  try {
    await connectDB();

    const session = await getServerSession(authOptions);

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: "Unauthorized" },
        { status: 401 }
      );
    }

    const body = await req.json();

    const {
      code,
      wabaId: frontendWabaId,
      phoneNumberId: frontendPhoneNumberId,
      businessId: frontendBusinessId,

      // New: catalogue details sent by the frontend.
      catalogId: frontendCatalogId,
      catalogName: frontendCatalogName,
    } = body;

    if (!code || typeof code !== "string") {
      return NextResponse.json(
        {
          success: false,
          message: "No authorization code received from Meta.",
        },
        { status: 400 }
      );
    }

    // The white label client's own Meta app, or ours
    const { appId, appSecret } = await metaAppForUser(String(session.user.id));
    if (body.appId && String(body.appId) !== appId) {
      return NextResponse.json({ success: false, message: "The Meta app was changed. Reload this page and connect again." }, { status: 409 });
    }

    if (!appId || !appSecret) {
      return NextResponse.json(
        {
          success: false,
          message: "META_APP_ID or META_APP_SECRET is missing.",
        },
        { status: 500 }
      );
    }

    const user = await User.findById(session.user.id);

    if (!user) {
      return NextResponse.json(
        { success: false, message: "User not found." },
        { status: 404 }
      );
    }

    // Users who must share the number of the account above can't connect their own
    if ((await ruleFor(user)).mode === "shared") return NextResponse.json({ success: false, message: CANT_CONNECT }, { status: 403 });

    // A plan has a number of WhatsApp numbers (checked before Meta's code is used up)
    const most = (user as any).limits?.whatsappNumbers;
    if ((user as any).planId && most?.period === "total" && Number(most.max) >= 0 && (user.whatsappNumbers || []).filter((n: any) => !n.sharedFrom).length >= Number(most.max)) {
      return NextResponse.json({ success: false, message: `Your plan has ${most.max} WhatsApp number${Number(most.max) === 1 ? "" : "s"}. Ask your admin if you need more.` }, { status: 403 });
    }

    // STEP 1: Exchange Embedded Signup authorization code.
    const tokenParams = new URLSearchParams({
      client_id: appId,
      client_secret: appSecret,
      code,
    });

    const tokenResponse = await fetch(
      `https://graph.facebook.com/${META_API_VERSION}/oauth/access_token`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: tokenParams.toString(),
        cache: "no-store",
      }
    );

    const tokenData = await tokenResponse.json();

    if (!tokenResponse.ok || !tokenData?.access_token) {
      return NextResponse.json(
        {
          success: false,
          message:
            tokenData?.error?.message ||
            "Failed to exchange authorization code.",
        },
        { status: 400 }
      );
    }

    let accessToken = tokenData.access_token;

    // STEP 2: Try exchanging for a long-lived token.
    try {
      const longLivedParams = new URLSearchParams({
        grant_type: "fb_exchange_token",
        client_id: appId,
        client_secret: appSecret,
        fb_exchange_token: accessToken,
      });

      const longLivedResponse = await fetch(
        `https://graph.facebook.com/${META_API_VERSION}/oauth/access_token`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: longLivedParams.toString(),
          cache: "no-store",
        }
      );

      const longLivedData = await longLivedResponse.json();

      if (longLivedResponse.ok && longLivedData?.access_token) {
        accessToken = longLivedData.access_token;
      }
    } catch (error) {
      console.warn(
        "[Embedded Signup] Long-lived token exchange skipped:",
        error
      );
    }

    // STEP 3: Resolve WABA ID.
    let wabaId = frontendWabaId
      ? String(frontendWabaId)
      : null;

    if (!wabaId) {
      try {
        const wabaResponse = await metaGet(
          "/me/whatsapp_business_accounts",
          accessToken
        );

        if (wabaResponse?.data?.length) {
          wabaId = String(wabaResponse.data[0].id);
        }
      } catch (error) {
        console.warn(
          "[Embedded Signup] Could not retrieve WABA:",
          error
        );
      }
    }

    if (!wabaId) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Could not determine WABA ID from Embedded Signup.",
        },
        { status: 400 }
      );
    }

    // STEP 4: Resolve Business Portfolio ID.
    let businessId = frontendBusinessId
      ? String(frontendBusinessId)
      : null;

    let businessName: string | null = null;

    if (!businessId) {
      try {
        const wabaInfo = await metaGet(
          `/${wabaId}`,
          accessToken,
          "id,name,owner_business_info,business"
        );

        if (wabaInfo?.owner_business_info?.id) {
          businessId = String(
            wabaInfo.owner_business_info.id
          );
          businessName =
            wabaInfo.owner_business_info.name || null;
        } else if (wabaInfo?.business?.id) {
          businessId = String(wabaInfo.business.id);
          businessName = wabaInfo.business.name || null;
        }
      } catch (error: any) {
        return NextResponse.json(
          {
            success: false,
            message:
              "WABA was found, but Meta did not return Business Portfolio info.",
            wabaId,
            error: error?.message,
          },
          { status: 400 }
        );
      }
    }

    if (!businessId) {
      return NextResponse.json(
        {
          success: false,
          message: "Could not determine Business Portfolio ID.",
          wabaId,
        },
        { status: 400 }
      );
    }

    // STEP 5: Resolve Phone Number.
    let phoneNumberId = frontendPhoneNumberId
      ? String(frontendPhoneNumberId)
      : null;

    let displayPhone = "Unknown";
    let verifiedName = "";
    let phoneStatus = "UNKNOWN";

    if (phoneNumberId) {
      try {
        const phone = await metaGet(
          `/${phoneNumberId}`,
          accessToken,
          "id,display_phone_number,verified_name,status"
        );

        if (phone?.id) {
          phoneNumberId = String(phone.id);
          displayPhone =
            phone.display_phone_number || "Unknown";
          verifiedName = phone.verified_name || "";
          phoneStatus = phone.status || "UNKNOWN";
        }
      } catch {
        phoneNumberId = null;
      }
    }

    if (!phoneNumberId) {
      try {
        const phones = await metaGet(
          `/${wabaId}/phone_numbers`,
          accessToken,
          "id,display_phone_number,verified_name,status"
        );

        if (!phones?.data?.length) {
          return NextResponse.json(
            {
              success: false,
              message:
                "WABA was found, but no phone number was found.",
              wabaId,
              businessId,
            },
            { status: 400 }
          );
        }

        const selectedPhone = phones.data[0];

        phoneNumberId = String(selectedPhone.id);
        displayPhone =
          selectedPhone.display_phone_number || "Unknown";
        verifiedName = selectedPhone.verified_name || "";
        phoneStatus = selectedPhone.status || "UNKNOWN";
      } catch (error: any) {
        return NextResponse.json(
          {
            success: false,
            message: "Could not retrieve phone number from WABA.",
            wabaId,
            businessId,
            error: error?.message,
          },
          { status: 400 }
        );
      }
    }

    // STEP 6: Check for duplicate WhatsApp number.
    const existingNumbers = Array.isArray(user.whatsappNumbers)
      ? user.whatsappNumbers
      : [];

    const duplicate = existingNumbers.some(
      (number: any) =>
        String(number.whatsappPhoneNumberId || "") ===
        String(phoneNumberId)
    );

    // Connected again, for example after it was disconnected in the WhatsApp Business app: new token, and the setup runs again
    const again = existingNumbers.find((n: any) => String(n.whatsappPhoneNumberId || "") === String(phoneNumberId) && !n.sharedFrom && n.source === "embedded_signup");
    if (again) {
      const off = !!again.phoneAppOffAt || String(again.wabaId) !== String(wabaId);
      Object.assign(again, { wabaId, whatsappAccessToken: accessToken, businessId, phoneStatus, autoSetup: true, setupTries: 0, setupStatus: "PROCESSING", setupStartedAt: new Date(), nextSetupAttemptAt: new Date(Date.now() + 2 * 60_000), subscriptionStatus: "PENDING", registrationStatus: "PENDING" });
      if (off) Object.assign(again, { creditLineStatus: "PENDING", pinbotEmbeddedDetailStatus: "PENDING", syncContactsAt: null, syncHistoryAt: null, syncNextAt: null, syncError: null, phoneAppOffAt: null });
      if (user.whatsappPhoneNumberId === String(phoneNumberId)) Object.assign(user, { wabaId, whatsappAccessToken: accessToken });
      if (frontendCatalogId) user.set("metaCatalogId", String(frontendCatalogId));
      if (frontendCatalogName) user.set("metaCatalogName", String(frontendCatalogName));
      if (frontendCatalogId && businessId) user.set("metaCatalogBusinessId", businessId);
      await user.save();
      await refreshShared(user._id);
      return NextResponse.json({ success: true, message: `WhatsApp number ${displayPhone} is connected again. We are setting it up now.`, data: { numberId: String(again._id), wabaId, businessId, phoneNumberId, displayPhone, verifiedName, phoneStatus, setupStatus: "PROCESSING" } });
    }

    if (duplicate) {
      // Save catalogue information even if the WhatsApp
      // number was already connected.
      if (frontendCatalogId) {
        user.set("metaCatalogId", String(frontendCatalogId));
      }

      if (frontendCatalogName) {
        user.set(
          "metaCatalogName",
          String(frontendCatalogName)
        );
      }

      if (frontendCatalogId && businessId) {
        user.set("metaCatalogBusinessId", businessId);
      }

      if (frontendCatalogId) {
        await user.save();
      }

      return NextResponse.json(
        {
          success: false,
          message: `Number ${displayPhone} is already connected.`,
          wabaId,
          phoneNumberId,
          businessId,
          catalogId: frontendCatalogId || null,
        },
        { status: 409 }
      );
    }

    // One free demo per WhatsApp number, also with another Google account
    if ((user as any).planId === TRIAL_ID) {
      const key = `number:${phoneNumberId}`;
      const used: any = await DemoUsed.findOne({ key }).lean();
      const elsewhere = await User.exists({ _id: { $ne: user._id }, "whatsappNumbers.whatsappPhoneNumberId": phoneNumberId });
      if (elsewhere || (used && used.userId !== String(user._id))) {
        return NextResponse.json({ success: false, message: `${displayPhone} was already used in another account, so it can't be used in a free demo. Choose a plan first, or use another number.` }, { status: 409 });
      }
      await DemoUsed.updateOne({ key }, { $setOnInsert: { key, userId: String(user._id), at: new Date() } }, { upsert: true });
    }

    // STEP 7: Create WhatsApp number record.
    const setupStart = new Date();
    const nextSetupAttempt = new Date(
      Date.now() + 2 * 60 * 1000
    );
    const isFirstNumber = existingNumbers.length === 0;

    const newNumber: any = {
      name: verifiedName || `WhatsApp ${displayPhone}`,
      wabaId,
      whatsappPhoneNumberId: phoneNumberId,
      whatsappAccessToken: accessToken,
      displayPhoneNumber: displayPhone,
      verifiedName,
      phoneStatus,
      isActive: isFirstNumber,
      source: "embedded_signup",
      addedAt: setupStart,
      businessId,
      setupStatus: "PROCESSING",
      autoSetup: true,
      creditLineStatus: "PENDING",
      subscriptionStatus: "PENDING",
      registrationStatus: "PENDING",
      pinbotEmbeddedDetailStatus: "PENDING",
      setupStartedAt: setupStart,
      nextSetupAttemptAt: nextSetupAttempt,
    };

    user.whatsappNumbers.push(newNumber);

    if (isFirstNumber) {
      user.wabaId = wabaId;
      user.whatsappPhoneNumberId = phoneNumberId;
      user.whatsappAccessToken = accessToken;
    }

    // STEP 8: Save catalogue information on this user.
    // These values must be sent by the frontend.
    if (frontendCatalogId) {
      user.set("metaCatalogId", String(frontendCatalogId));
    }

    if (frontendCatalogName) {
      user.set("metaCatalogName", String(frontendCatalogName));
    }

    if (frontendCatalogId) {
      user.set("metaCatalogBusinessId", businessId);
    }

    await user.save();

    console.log("[Embedded Signup] Catalogue received:", {
      catalogId: frontendCatalogId
        ? String(frontendCatalogId)
        : null,
      catalogName: frontendCatalogName
        ? String(frontendCatalogName)
        : null,
      businessId,
    });

    // STEP 9: Pinbot, credit line, app and registration run by themselves (lib/number-setup.ts). The page starts
    // them with /api/settings/number-setup; if it is closed, the worker does it.
    const savedNumber = user.whatsappNumbers[user.whatsappNumbers.length - 1] as any;
    return NextResponse.json({
      success: true,
      message: `WhatsApp number ${displayPhone} connected. We are setting it up now.`,
      data: {
        numberId: String(savedNumber._id),
        wabaId,
        businessId,
        businessName,
        phoneNumberId,
        displayPhone,
        verifiedName,
        phoneStatus,
        setupStatus: "PROCESSING",
        catalogId: frontendCatalogId ? String(frontendCatalogId) : null,
        catalogName: frontendCatalogName || null,
      },
    });
  } catch (error: any) {
    console.error(
      "[Embedded Signup] FATAL ERROR:",
      error?.message || error
    );

    return NextResponse.json(
      {
        success: false,
        message:
          error?.message || "Unexpected error occurred.",
      },
      { status: 500 }
    );
  }
}

export const POST = withActivity("embedded_signup", (ok, data) => (ok ? data?.message || "Embedded signup completed" : `Embedded signup failed: ${data?.message || data?.error || "unknown error"}`), handlePOST);
