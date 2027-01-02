/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Which Meta app to use: the white label client's own app when the AllChat admin saved one (White Label tab),
 * otherwise AllChat's (META_APP_ID / META_APP_SECRET / NEXT_PUBLIC_META_CONFIG_ID).
 *
 * A token works only with the app that made it. WhatsApp tokens are asked at Meta (`tokenAppId`); Facebook tokens
 * carry the app id inside the encrypted text (lib/meta-social.ts, `seal`).
 */
import { createHmac, timingSafeEqual } from "crypto";
import { decryptSecret } from "@/lib/totp";

export type MetaApp = { appId: string; appSecret: string; configId: string; socialConfigId: string; igConfigId: string; ownerId: string | null };

export const allchatAppId = () => process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID || "";

export const allchatMetaApp = (): MetaApp => ({
  appId: allchatAppId(),
  appSecret: process.env.META_APP_SECRET || "",
  configId: process.env.NEXT_PUBLIC_META_CONFIG_ID || "",
  socialConfigId: process.env.META_SOCIAL_CONFIG_ID || "",
  igConfigId: process.env.META_INSTAGRAM_CONFIG_ID || "",
  ownerId: null,
});

const complete = (m: any) => !!(m?.appId && m?.appSecretEnc && m?.configId);

async function ownerWithApp(userId: string): Promise<any | null> {
  const { findBrandOwnerForUser } = await import("@/lib/whitelabel");
  const owner: any = await findBrandOwnerForUser(userId);
  return owner?.whiteLabel?.enabled && complete(owner.whiteLabel.meta) ? owner : null;
}

/** The app for this user's account: their white label owner's own app, or AllChat's. */
export async function metaAppForUser(userId: string): Promise<MetaApp> {
  const owner = await ownerWithApp(userId);
  if (!owner) return allchatMetaApp();
  const m = owner.whiteLabel.meta;
  // A secret that can't be read must show an error, not silently connect the client to AllChat's app
  // shortcut: no Instagram-only login in a client's own app, add a field in the White Label tab when one asks for it
  return { appId: m.appId, appSecret: decryptSecret(m.appSecretEnc), configId: m.configId, socialConfigId: m.socialConfigId || "", igConfigId: "", ownerId: String(owner._id) };
}

/** What the browser needs to open Meta's window. No secret. */
export async function publicMetaApp(userId: string) {
  const m = (await ownerWithApp(userId))?.whiteLabel.meta;
  return m ? { appId: String(m.appId), configId: String(m.configId), own: true } : { appId: allchatAppId(), configId: allchatMetaApp().configId, own: false };
}

// ---------------------------------------------------------------------------
// Secrets of the clients' apps
// ---------------------------------------------------------------------------

let clients: { at: number; list: { appId: string; secret: string }[] } | null = null;

export function clearMetaAppCache() {
  clients = null;
}

export async function clientApps() {
  if (clients && Date.now() - clients.at < 60_000) return clients.list;
  const { connectDB } = await import("@/lib/mongodb");
  const { default: User } = await import("@/models/User");
  await connectDB();
  const rows: any[] = await User.find({ "whiteLabel.meta.appSecretEnc": { $nin: ["", null] } }).select("whiteLabel.meta").lean();
  const list = rows.flatMap((r) => {
    try {
      return [{ appId: String(r.whiteLabel.meta.appId), secret: decryptSecret(r.whiteLabel.meta.appSecretEnc) }];
    } catch {
      return [];
    }
  });
  clients = { at: Date.now(), list };
  return list;
}

/** The secret of the app that made a token. Null when that app was removed. */
export async function secretOfApp(appId: string): Promise<string | null> {
  if (appId === allchatAppId()) return allchatMetaApp().appSecret || null;
  return (await clientApps()).find((a) => a.appId === appId)?.secret || null;
}

/** Finds the app whose secret made this HMAC-SHA256 signature. Null = nobody's. */
export async function appThatSigned(text: string, signature: Buffer): Promise<string | null> {
  const made = (secret: string) => {
    const want = createHmac("sha256", secret).update(text).digest();
    return want.length === signature.length && timingSafeEqual(want, signature);
  };
  const ours = allchatMetaApp();
  if (ours.appSecret && made(ours.appSecret)) return ours.appId;
  return (await clientApps()).find((a) => made(a.secret))?.appId || null;
}

// ---------------------------------------------------------------------------
// WhatsApp tokens
// ---------------------------------------------------------------------------

const known = new Map<string, string>();

/** The app that made a WhatsApp token, asked at Meta. File uploads must go to that app. */
export async function tokenAppId(token: string): Promise<string> {
  const hit = known.get(token);
  if (hit) return hit;
  try {
    const r = await fetch("https://graph.facebook.com/v24.0/app?fields=id", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(10000) });
    const id = String((await r.json())?.id || "");
    if (r.ok && id) {
      if (known.size > 2000) known.clear();
      known.set(token, id);
      return id;
    }
  } catch {
    /* Meta did not answer: use our app, as before */
  }
  return allchatAppId();
}

// ---------------------------------------------------------------------------
// Webhook verify code of a client's app
// ---------------------------------------------------------------------------

export function clientVerifyToken(ownerId: string) {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("NEXTAUTH_SECRET is missing.");
  return `wl-${ownerId}-${createHmac("sha256", secret).update(`meta-webhook|${ownerId}`).digest("hex").slice(0, 32)}`;
}

export function isClientVerifyToken(token: string | null) {
  const id = /^wl-([a-f0-9]{24})-[a-f0-9]{32}$/.exec(token || "")?.[1];
  return !!id && timingSafeEqual(Buffer.from(clientVerifyToken(id)), Buffer.from(token!));
}
