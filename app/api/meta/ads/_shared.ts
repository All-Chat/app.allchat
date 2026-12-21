import { getConnection, unseal, MetaError } from "@/lib/meta-social";

/** The chosen ad account (or the default one) with the token. Throws when ads permissions are missing. */
export async function adContext(ownerId: string, act?: string | null) {
  const conn = await getConnection(ownerId);
  if (conn!.status === "EXPIRED")
    throw new MetaError("Your Facebook login expired (it lasts 60 days). Click Reconnect in Social Media → Connected Accounts to use Meta Ads again.", 409);
  if (!conn!.scopes.includes("ads_management") && !conn!.scopes.includes("ads_read"))
    throw new MetaError("Ads permissions were not granted. Reconnect Facebook and allow ads access.", 403);
  const id = act || conn!.defaultAdAccountId;
  const account = conn!.adAccounts.find((a) => a.id === id);
  if (!account) throw new MetaError(conn!.adAccounts.length ? "Choose an ad account." : "No ad accounts found on your Facebook login.", 412);
  return { token: unseal(conn!.accessToken), account, canManage: conn!.scopes.includes("ads_management") };
}
