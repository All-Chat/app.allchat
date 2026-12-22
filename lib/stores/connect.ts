/* eslint-disable @typescript-eslint/no-explicit-any */
// Connecting a store: check the keys, save them encrypted, and register our webhooks on it.
import crypto from "crypto";
import StoreConnection from "../../models/StoreConnection";
import StoreOrder from "../../models/StoreOrder";
import StoreCart from "../../models/StoreCart";
import { encryptSecret } from "../totp";
import { getPublicBaseUrl } from "../commerce";
import { StoreError, normalizeShop, shopifyShop, shopifyRegisterWebhooks, shopifyDeleteWebhook, type ShopifyCreds } from "./shopify";
import { normalizeWooUrl, wooConnectCheck, wooRegisterWebhooks, wooDeleteWebhook, type WooCreds } from "./woocommerce";
import { storeCreds } from "./service";
import User from "../../models/User";
import { checkLimit } from "../limits";
import { isAppBlocked } from "../integration-access";

export { StoreError };

function webhookBase() {
  const base = getPublicBaseUrl();
  if (!base || !/^https:\/\//.test(base) || /localhost|127\.0\.0\.1/.test(base))
    throw new StoreError("Stores can only send events to a public https address. Set NEXTAUTH_URL (or APP_URL) to your live site address.", 500);
  return base;
}

const str = (v: any, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Connect (or reconnect) a store for an account owner. */
export async function connectStore(ownerId: string, body: any) {
  const platform = body?.platform;
  if ((platform === "shopify" || platform === "woocommerce") && (await isAppBlocked(ownerId, platform)))
    throw new StoreError(`${platform === "shopify" ? "Shopify" : "WooCommerce"} isn't available on your plan. Contact your admin to turn it on.`, 403);
  const base = webhookBase();

  if (platform === "shopify") {
    const shop = normalizeShop(str(body.storeUrl));
    if (!shop) throw new StoreError("Enter your store address, for example mystore.myshopify.com", 400);
    const creds: ShopifyCreds = { clientId: str(body.clientId, 200), clientSecret: str(body.clientSecret, 300) };
    if (str(body.accessToken)) creds.accessToken = str(body.accessToken, 300);
    if (!creds.clientSecret || (!creds.clientId && !creds.accessToken)) throw new StoreError("Enter the app's Client ID and Client Secret.", 400);
    const info = await shopifyShop(shop, creds);
    return saveAndHook(ownerId, "shopify", `https://${shop}`, creds, info, "", (uri) =>
      shopifyRegisterWebhooks(shop, creds, uri).then((r) => ({ ids: r.ids, warning: r.refused.length ? `Shopify refused some events: ${r.refused.join("; ")}` : "" }))
    );
  }

  if (platform === "woocommerce") {
    const url = normalizeWooUrl(str(body.storeUrl, 500));
    if (!url) throw new StoreError("Enter your store address starting with https://", 400);
    const ck = str(body.consumerKey, 200);
    const cs = str(body.consumerSecret, 200);
    if (!/^ck_/.test(ck) || !/^cs_/.test(cs)) throw new StoreError("Enter the Consumer Key (starts with ck_) and Consumer Secret (starts with cs_).", 400);
    const check = await wooConnectCheck(url, { consumerKey: ck, consumerSecret: cs });
    const creds: WooCreds = { consumerKey: ck, consumerSecret: cs, style: check.style };
    const secret = crypto.randomBytes(24).toString("hex");
    return saveAndHook(ownerId, "woocommerce", url, creds, check, secret, (uri) => wooRegisterWebhooks(url, creds, uri, secret).then((ids) => ({ ids, warning: "" })));
  }

  throw new StoreError("Choose Shopify or WooCommerce.", 400);

  async function saveAndHook(
    owner: string,
    p: "shopify" | "woocommerce",
    storeUrl: string,
    creds: any,
    info: { name: string; currency: string },
    webhookSecret: string,
    register: (uri: string) => Promise<{ ids: string[]; warning: string }>
  ) {
    const existing: any = await StoreConnection.findOne({ userId: owner, platform: p, storeUrl }).select("+webhookToken");
    if (!existing) {
      await syncStoreUsage(owner);
      const lim = await checkLimit(owner, "storeConnections");
      if (!lim.allowed) throw new StoreError(`Your plan allows ${lim.limit} connected store${lim.limit === 1 ? "" : "s"}. Disconnect one, or ask your admin to raise the limit.`, 429);
    }
    const webhookToken = existing?.webhookToken || crypto.randomBytes(24).toString("base64url");
    const uri = `${base}/api/stores/webhook/${webhookToken}`;
    const { ids, warning } = await register(uri);
    if (!ids.length) throw new StoreError(`The store didn't accept AllChat's webhooks. ${warning}`.trim(), 400);
    const conn = await StoreConnection.findOneAndUpdate(
      { userId: owner, platform: p, storeUrl },
      {
        $set: {
          storeName: info.name,
          currency: info.currency,
          credentialsEnc: encryptSecret(JSON.stringify(creds)),
          webhookToken,
          ...(webhookSecret ? { webhookSecret } : {}),
          webhookIds: ids,
          status: "ACTIVE",
          lastError: warning,
          enabled: true,
        },
        $setOnInsert: { userId: owner, platform: p, storeUrl },
      },
      { upsert: true, returnDocument: "after" }
    ).lean();
    await syncStoreUsage(owner);
    return { connection: conn, warning };
  }
}

/** Remove our webhooks from the store (best effort) and delete the store and its data. */
export async function disconnectStore(ownerId: string, id: string) {
  const conn: any = await StoreConnection.findOne({ _id: id, userId: ownerId }).select("+webhookSecret");
  if (!conn) throw new StoreError("Store not found", 404);
  try {
    const creds = storeCreds(conn);
    for (const wid of conn.webhookIds || []) {
      if (conn.platform === "shopify") await shopifyDeleteWebhook(conn.storeUrl.replace(/^https:\/\//, ""), creds, wid).catch(() => {});
      else await wooDeleteWebhook(conn.storeUrl, creds, wid).catch(() => {});
    }
  } catch {
    /* keys no longer valid: nothing to clean up on the store */
  }
  await Promise.all([StoreOrder.deleteMany({ connectionId: String(conn._id) }), StoreCart.deleteMany({ connectionId: String(conn._id) }), conn.deleteOne()]);
  await syncStoreUsage(ownerId);
}

/** "Online Stores" usage = how many stores are connected right now (shown in the admin Limits tab). */
export async function syncStoreUsage(ownerId: string) {
  const count = await StoreConnection.countDocuments({ userId: ownerId });
  await User.updateOne({ _id: ownerId }, { $set: { "usage.storeConnections.count": count } }).catch(() => {});
}
