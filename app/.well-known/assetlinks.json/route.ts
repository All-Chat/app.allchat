/**
 * Tells Android that the AllChat app from Google Play belongs to this website; without it the app shows a browser bar.
 * After the app is made, add to .env.local:
 *   ANDROID_APP_ID=in.allchat.app
 *   ANDROID_APP_SHA256=AA:BB:…,CC:DD:…   (Play Console → App signing; the upload key too, separated by a comma)
 */
export const dynamic = "force-dynamic";
export function GET() {
  const id = (process.env.ANDROID_APP_ID || "").trim(), keys = (process.env.ANDROID_APP_SHA256 || "").split(",").map((k) => k.trim().toUpperCase()).filter((k) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(k));
  return Response.json(id && keys.length ? [{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: id, sha256_cert_fingerprints: keys } }] : []);
}
