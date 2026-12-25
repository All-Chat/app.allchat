/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Which Google Cloud app (OAuth client) to use for Google Sheets and Google Business.
 *
 *   - On a white label domain whose owner added their own Google app (White Label tab),
 *     use theirs: Google's consent screen then shows the client's name, and the user
 *     returns to the client's domain.
 *   - Otherwise use AllChat's (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).
 *
 * Google ties each refresh token to the app that issued it, so every later sheet update
 * must use the same app: the connection stores googleTokens.appOwnerId.
 */
import { google } from "googleapis";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import { decryptSecret } from "@/lib/totp";

export type GoogleApp = { clientId: string; clientSecret: string; redirectUri: string; ownerId: string | null; host: string | null };

const CALLBACK_PATH = "/api/google-sheets/callback";
export const BUSINESS_CALLBACK = "/api/google-business/callback";

function allchatApp(): GoogleApp {
  return {
    clientId: process.env.GOOGLE_CLIENT_ID || "",
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
    redirectUri: `${process.env.NEXTAUTH_URL}${CALLBACK_PATH}`,
    ownerId: null,
    host: null,
  };
}

/** The owner's own Google app, if they added one (secret decrypted). */
function ownerApp(owner: any): GoogleApp | null {
  const g = owner?.whiteLabel?.google;
  const domain = owner?.whiteLabel?.brandUrl;
  if (!owner?.whiteLabel?.enabled || !g?.clientId || !g?.clientSecretEnc || !domain) return null;
  try {
    return {
      clientId: g.clientId,
      clientSecret: decryptSecret(g.clientSecretEnc),
      redirectUri: `https://${domain}${CALLBACK_PATH}`,
      ownerId: String(owner._id),
      host: domain,
    };
  } catch {
    return null;
  }
}

/** For the connect flow: the app for the domain the user is on. */
export async function googleAppForHost(host: string, path = CALLBACK_PATH): Promise<GoogleApp> {
  const app = await appForHost(host);
  return { ...app, redirectUri: app.redirectUri.replace(CALLBACK_PATH, path) };
}
async function appForHost(host: string): Promise<GoogleApp> {
  // Loaded only here (web requests), so background workers don't pull in the white label code
  const { findBrandOwnerByHost } = await import("@/lib/whitelabel");
  const owner = await findBrandOwnerByHost(host).catch(() => null);
  const own = ownerApp(owner);
  if (own) return own;
  // A white label domain without its own app: AllChat's app, but come back to the same
  // domain (the user is logged in there, not on app.allchat.in). Its callback URL must be
  // added to AllChat's Google app (shown in the White Label tab).
  if (owner?.whiteLabel?.brandUrl) {
    const domain = owner.whiteLabel.brandUrl;
    return { ...allchatApp(), redirectUri: `https://${domain}${CALLBACK_PATH}`, host: domain };
  }
  return allchatApp();
}

/** For later sheet updates: the same app that made this user's connection. */
export async function googleAppForUser(user: any): Promise<GoogleApp> {
  const ownerId = user?.googleTokens?.appOwnerId;
  if (!ownerId) return allchatApp();
  await connectDB();
  const owner: any = await User.findById(ownerId).select("_id whiteLabel").lean().catch(() => null);
  return ownerApp(owner) || allchatApp();
}

export function oauthClientFor(app: GoogleApp) {
  return new google.auth.OAuth2(app.clientId, app.clientSecret, app.redirectUri);
}

/** OAuth client for a connected user, with their saved tokens and the right app. */
export async function userOAuthClient(user: any) {
  const client = oauthClientFor(await googleAppForUser(user));
  client.setCredentials({
    access_token: user?.googleTokens?.access_token,
    refresh_token: user?.googleTokens?.refresh_token,
    expiry_date: user?.googleTokens?.expiry_date,
  });
  return client;
}
