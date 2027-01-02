/* npx tsx scripts/catalog-token-test.ts : which saved token the catalogue uses. No database. */
process.env.MONGODB_URI = "mongodb://127.0.0.1:1/none";
process.env.META_CATALOG_ACCESS_TOKEN = "env-token";
import assert from "node:assert/strict";

async function main() {
  const { pickCatalogAccess: pick, explainMetaError } = await import("../lib/catalog-sync");
  const a = { whatsappAccessToken: "a", businessId: "1" }, b = { whatsappAccessToken: "b", businessId: "2", isActive: true };
  const shared = { whatsappAccessToken: "s", businessId: "9", sharedFrom: "main" };
  assert.deepEqual(pick({ metaCatalogBusinessId: "1", whatsappAccessToken: "u", whatsappNumbers: [b, a] }), { token: "a", businessId: "1" });
  assert.deepEqual(pick({ whatsappAccessToken: "u", whatsappNumbers: [a, b] }), { token: "b", businessId: "2" });
  assert.deepEqual(pick({ metaCatalogBusinessId: "5", whatsappAccessToken: "u", whatsappNumbers: [a] }), { token: "u", businessId: "5" });
  assert.deepEqual(pick({ whatsappNumbers: [{ ...shared, isActive: true }, a] }), { token: "a", businessId: "1" });
  assert.deepEqual(pick({ whatsappNumbers: [shared] }), { token: "s", businessId: "" });
  assert.deepEqual(pick(null), { token: "", businessId: "" }); // the env token is never used
  assert.match(explainMetaError("(#200) Requires catalog_management permission"), /Connect your number again/);
  console.log("catalogue token: all good");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
