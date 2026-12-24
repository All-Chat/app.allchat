/* eslint-disable @typescript-eslint/no-explicit-any */
/* ============================================================================
   WHATSAPP PROFILE (Settings -> WhatsApp Numbers -> Name & photo)
   What customers see on WhatsApp for one of the user's OWN numbers.
   GET  ?numberId=            -> profile, display name and its review status
   POST multipart             -> numberId, photo: new profile picture
   POST { numberId, action }  -> "label"     name shown inside AllChat only
                                 "profile"   about, description, address, ...
                                 "name"      ask Meta to review a new name
                                 "applyName" switch to the approved name
   ============================================================================ */

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { connectDB } from "@/lib/mongodb";
import { authOptions } from "@/lib/auth";
import User from "@/models/User";
import { graphFetch, uploadTemplateSampleHandle } from "@/lib/commerce";
import { registerWhatsAppNumber } from "@/lib/register-whatsapp-number";
import { NAME_READY, WA_VERTICALS } from "@/lib/whatsapp-profile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROFILE_FIELDS = "about,address,description,email,profile_picture_url,websites,vertical";
const MAX_PHOTO = 5 * 1024 * 1024;
const LIMITS = { about: 139, address: 256, description: 512, email: 128 } as const;

class Problem extends Error {
  constructor(message: string, public status = 400, public extra: Record<string, any> = {}) {
    super(message);
  }
}

const isId = (v: unknown): v is string => typeof v === "string" && /^[a-f\d]{24}$/i.test(v);

/** The number must be in the logged-in user's own list; its own token is used, never a shared one. */
async function ownNumber(numberId: unknown, needMeta = true) {
  const session = await getServerSession(authOptions);
  const userId = (session?.user as any)?.id;
  if (!userId) throw new Problem("Unauthorized", 401);
  if (!isId(numberId)) throw new Problem("Number not found", 404);
  await connectDB();
  const user: any = await User.findById(userId).select("whatsappNumbers").lean();
  const number = (user?.whatsappNumbers || []).find((n: any) => String(n._id) === numberId);
  if (!number) throw new Problem("Number not found", 404);
  if (number.sharedFrom) throw new Problem("This number is shared by your main account. Ask them to change it.", 403);
  if (needMeta && (!number.whatsappPhoneNumberId || !number.whatsappAccessToken)) {
    throw new Problem("This number is not fully connected yet. Add its Phone Number ID and access token first.");
  }
  return {
    userId: String(userId),
    number,
    phoneId: String(number.whatsappPhoneNumberId || ""),
    token: String(number.whatsappAccessToken || ""),
  };
}

const setOnNumber = (userId: string, numberId: string, values: Record<string, any>) =>
  User.updateOne(
    { _id: userId, "whatsappNumbers._id": numberId },
    { $set: Object.fromEntries(Object.entries(values).map(([k, v]) => [`whatsappNumbers.$.${k}`, v])) },
  );

function fail(error: any) {
  if (error instanceof Problem) {
    return NextResponse.json({ success: false, message: error.message, ...error.extra }, { status: error.status });
  }
  console.error("[WhatsApp Profile]", error?.meta || error?.message || error);
  const expired = error?.meta?.code === 190;
  return NextResponse.json(
    {
      success: false,
      message: expired
        ? "WhatsApp says this number's access token is no longer valid. Please reconnect the number."
        : error?.message || "WhatsApp could not complete this request.",
    },
    { status: 400 },
  );
}

export async function GET(request: NextRequest) {
  try {
    const { number, phoneId, token } = await ownNumber(request.nextUrl.searchParams.get("numberId"));
    const [profileRes, phone, review] = await Promise.all([
      graphFetch(`${phoneId}/whatsapp_business_profile`, token, { query: { fields: PROFILE_FIELDS } }),
      graphFetch(phoneId, token, { query: { fields: "display_phone_number,verified_name" } }),
      // Not returned for every number, so it must not break the rest.
      graphFetch(phoneId, token, { query: { fields: "name_status,new_display_name,new_name_status" } }).catch(() => null),
    ]);
    const p = profileRes?.data?.[0] || {};
    return NextResponse.json({
      success: true,
      profile: {
        about: p.about || "",
        address: p.address || "",
        description: p.description || "",
        email: p.email || "",
        websites: p.websites || [],
        vertical: p.vertical || "",
        pictureUrl: p.profile_picture_url || "",
      },
      name: {
        label: number.name || "",
        phone: phone?.display_phone_number || number.displayPhoneNumber || "",
        current: phone?.verified_name || "",
        currentStatus: review?.name_status || "",
        requested: review?.new_display_name || "",
        requestedStatus: review?.new_name_status || "",
        hasPin: /^\d{6}$/.test(number.registrationPin || ""),
      },
    });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    if ((request.headers.get("content-type") || "").includes("multipart/form-data")) {
      return await savePhoto(await request.formData());
    }
    const body = await request.json().catch(() => ({}));
    switch (body?.action) {
      case "label": return await saveLabel(body);
      case "profile": return await saveProfile(body);
      case "name": return await requestName(body);
      case "applyName": return await applyName(body);
      default: throw new Problem("Unknown action.");
    }
  } catch (error) {
    return fail(error);
  }
}

async function savePhoto(form: FormData) {
  const { phoneId, token } = await ownNumber(form.get("numberId"));
  const file = form.get("photo");
  if (!(file instanceof File) || !file.size) throw new Problem("Please choose a photo.");
  if (file.size > MAX_PHOTO) throw new Problem("The photo must be smaller than 5 MB.");

  const buffer = Buffer.from(await file.arrayBuffer());
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng = buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (!isJpeg && !isPng) throw new Problem("The photo must be a JPG or PNG image.");

  // Meta wants the upload on the app the token belongs to; manually added tokens can be from another app.
  const app = await graphFetch("app", token, { query: { fields: "id" } }).catch(() => null);
  const handle = await uploadTemplateSampleHandle(
    token, buffer, isPng ? "profile.png" : "profile.jpg", isPng ? "image/png" : "image/jpeg", app?.id,
  );
  await graphFetch(`${phoneId}/whatsapp_business_profile`, token, {
    method: "POST",
    body: { messaging_product: "whatsapp", profile_picture_handle: handle },
  });
  return NextResponse.json({ success: true, message: "Profile photo updated on WhatsApp." });
}

async function saveLabel(body: any) {
  const { userId } = await ownNumber(body.numberId, false);
  const label = String(body.label || "").trim();
  if (!label || label.length > 60) throw new Problem("Enter a name of up to 60 characters.");
  await setOnNumber(userId, body.numberId, { name: label });
  return NextResponse.json({ success: true, message: "Name in AllChat updated." });
}

/** Only the fields that were sent are changed. */
async function saveProfile(body: any) {
  const { phoneId, token } = await ownNumber(body.numberId);
  const update: Record<string, any> = {};

  for (const [key, max] of Object.entries(LIMITS)) {
    if (typeof body[key] !== "string") continue;
    const value = body[key].trim();
    if (value.length > max) throw new Problem(`The ${key} can have up to ${max} characters.`);
    if (key === "about" && !value) throw new Problem("WhatsApp does not allow an empty About text.");
    if (key === "email" && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Problem("Enter a valid email address.");
    update[key] = value;
  }
  if (Array.isArray(body.websites)) {
    const sites = body.websites.map((w: any) => String(w || "").trim()).filter(Boolean)
      .map((w: string) => (/^https?:\/\//i.test(w) ? w : `https://${w}`));
    if (sites.length > 2) throw new Problem("You can add up to 2 websites.");
    if (sites.some((w: string) => w.length > 256 || !URL.canParse(w))) throw new Problem("Enter a valid website address.");
    update.websites = sites;
  }
  if (body.vertical) {
    if (!WA_VERTICALS.some(([v]) => v === body.vertical)) throw new Problem("Choose a business category from the list.");
    update.vertical = body.vertical;
  }
  if (!Object.keys(update).length) throw new Problem("Nothing to save.");

  await graphFetch(`${phoneId}/whatsapp_business_profile`, token, {
    method: "POST",
    body: { messaging_product: "whatsapp", ...update },
  });
  return NextResponse.json({ success: true, message: "WhatsApp profile updated." });
}

async function requestName(body: any) {
  const { phoneId, token } = await ownNumber(body.numberId);
  const name = String(body.name || "").trim().replace(/\s+/g, " ");
  if (name.length < 3 || name.length > 100) throw new Problem("The WhatsApp name must have at least 3 characters.");
  await graphFetch(phoneId, token, { method: "POST", query: { new_display_name: name } });
  return NextResponse.json({ success: true, message: "New name sent to WhatsApp for review." });
}

/** An approved name only shows to customers after the number is registered again. */
async function applyName(body: any) {
  const { userId, number, phoneId, token } = await ownNumber(body.numberId);
  const typed = String(body.pin || "").trim();
  if (typed && !/^\d{6}$/.test(typed)) throw new Problem("The PIN must be 6 digits.", 400, { needsPin: true });
  const pin = typed || number.registrationPin || "";
  if (!/^\d{6}$/.test(pin)) {
    throw new Problem("Enter the 6-digit two-step verification PIN of this number.", 400, { needsPin: true });
  }

  const phone = await graphFetch(phoneId, token, { query: { fields: "new_name_status,is_on_biz_app" } });
  if (phone?.is_on_biz_app) {
    // Registering it here could disconnect the WhatsApp Business app on the phone.
    throw new Problem("This number is also used in the WhatsApp Business app. Please finish the name change in that app or in WhatsApp Manager.");
  }
  if (!NAME_READY.includes(phone?.new_name_status)) throw new Problem("WhatsApp has not approved the new name yet.");

  try {
    await registerWhatsAppNumber({ phoneNumberId: phoneId, accessToken: token, pin });
  } catch (error: any) {
    throw new Problem(
      `WhatsApp could not switch to the new name: ${error?.message || "unknown error"}. If the PIN is wrong, enter the correct one and try again.`,
      400,
      { needsPin: true },
    );
  }

  const fresh = await graphFetch(phoneId, token, { query: { fields: "verified_name" } }).catch(() => null);
  await setOnNumber(userId, body.numberId, {
    registrationPin: pin,
    ...(fresh?.verified_name ? { verifiedName: fresh.verified_name } : {}),
  });
  return NextResponse.json({ success: true, message: "Your new WhatsApp name is now in use." });
}
