/* eslint-disable @typescript-eslint/no-explicit-any */
/* npx tsx scripts/rest-api-customers-test.ts : a key that has customers of its own. Pretend database and pretend site, nothing real is touched. */
process.env.NEXTAUTH_SECRET = "test-only-secret";
process.env.MONGODB_URI = "mongodb://127.0.0.1:1/none";
process.env.PORT = "3999";
import assert from "node:assert/strict";
import mongoose from "mongoose";

const OWNER = "64b7f0c2a1b2c3d4e5f60718", MINE = "64b7f0c2a1b2c3d4e5f60701", TEAM = "64b7f0c2a1b2c3d4e5f60702", OTHER = "64b7f0c2a1b2c3d4e5f60703";
const reply = (v: any) => { const q: any = { select: () => q, sort: () => q, skip: () => q, limit: () => q, lean: async () => v, then: (a: any, b: any) => Promise.resolve(v).then(a, b), catch: (f: any) => Promise.resolve(v).catch(f) }; return q; };

async function main() {
  (mongoose as any).connect = async () => mongoose;
  const { decode } = await import("next-auth/jwt");
  const { sha256 } = await import("../lib/integrations/server");
  const { hashPassword } = await import("../lib/passwords");
  const { gateway } = await import("../lib/integrations/api-gateway");
  await import("../lib/login-throttle");
  const [ApiKey, User, ApiCall, Transaction, ActivityLog] = (await Promise.all([import("../models/ApiKey"), import("../models/User"), import("../models/ApiCall"), import("../models/Transaction"), import("../models/ActivityLog")])).map((m) => m.default as any);
  const Throttle: any = mongoose.models.LoginThrottle;
  Throttle.find = () => reply([]); Throttle.findOne = () => reply(null); Throttle.updateOne = async () => ({}); Throttle.deleteOne = async () => ({});
  // Nobody has a price list or billing details here, and no question waits for a real database
  mongoose.set("bufferTimeoutMS", 300);
  const Profile: any = (await import("../models/BillingProfile")).default; Profile.findOne = () => reply(null);
  const calls: any[] = []; ApiCall.create = async (c: any) => { calls.push(c); };
  Transaction.create = async () => ({}); ActivityLog.create = async () => ({});

  const db: Record<string, any> = {
    [OWNER]: new User({ _id: OWNER, name: "agency", restApi: true, isReseller: true, maxResellerCustomers: 2, balance: 100, priceMarketing: 1, priceUtility: 0.5, priceAuthentication: 0.4, limits: { campaigns: { max: 10, period: "month" } } }),
    [MINE]: new User({ _id: MINE, name: "asha", password: await hashPassword("right password"), resellerId: OWNER, isTenant: true, tenantId: "t1", balance: 5, whatsappAccessToken: "very-secret-token" }),
    [TEAM]: new User({ _id: TEAM, name: "asha-team", parentTenantId: "t1" }),
    [OTHER]: new User({ _id: OTHER, name: "stranger", resellerId: "64b7f0c2a1b2c3d4e5f60799", password: await hashPassword("right password") }),
  };
  /** Only the few kinds of questions that are asked here */
  const fits = (u: any, f: any): boolean => Object.entries(f || {}).every(([k, v]: any) => {
    if (k === "$or") return v.some((x: any) => fits(u, x));
    const is = k === "_id" ? String(u._id) : u[k];
    if (v && typeof v === "object" && !(v instanceof mongoose.Types.ObjectId)) return "$ne" in v ? String(is ?? null) !== String(v.$ne) : "$in" in v ? v.$in.map(String).includes(String(is)) : "$gte" in v ? is >= v.$gte : false;
    return String(is) === String(v);
  });
  const all = (f: any) => Object.values(db).filter((u) => fits(u, f));
  User.findById = (id: any) => reply(db[String(id)] || null);
  User.findOne = (f: any) => reply(all(f)[0] || null);
  User.find = (f: any) => reply(all(f));
  User.exists = async (f: any) => all(f)[0] || null;
  User.countDocuments = async (f: any) => all(f).length;
  User.updateMany = async () => ({});
  User.updateOne = async () => ({});
  User.findOneAndUpdate = (f: any, u: any) => { const x = all(f)[0]; if (x) for (const [k, n] of Object.entries(u.$inc || {})) x[k] = (x[k] || 0) + (n as number); return reply(x || null); };
  User.create = async (d: any) => { const u = new User(d); db[String(u._id)] = u; return u; };
  User.prototype.save = async function () { return this; };

  let key: any = { _id: "k1", userId: OWNER, groups: [], customers: true }, sent: any = null;
  ApiKey.findOneAndUpdate = (f: any) => reply(f.hash === sha256("ac_live_good") ? key : null);
  ApiKey.findOne = () => reply(null);
  globalThis.fetch = (async (url: any, init: any) => { sent = { url: String(url), init }; return Response.json({ success: true }); }) as any;
  const { clearBlockedAppsCache } = await import("../lib/integration-access");
  const go = async (method: string, path: string, body?: any, customer = "") => {
    sent = null; clearBlockedAppsCache();
    const r = await gateway(new Request(`https://app.test/api/v1${path}`, { method, headers: { authorization: "Bearer ac_live_good", "content-type": "application/json", ...(customer ? { "x-customer-id": customer } : {}) }, body: body && JSON.stringify(body) }));
    return { status: r.status, d: await r.json() };
  };
  const signedInAs = async () => ((await decode({ token: /next-auth\.session-token=([^;]+)/.exec(sent.init.headers.cookie)![1], secret: "test-only-secret" })) as any).id;

  // Every address for a customer, and for the people in the customer's account. Never for someone else's
  assert.equal((await go("GET", "/flows")).status, 200); assert.equal(await signedInAs(), OWNER);
  calls.length = 0;
  assert.equal((await go("GET", "/flows", undefined, MINE)).status, 200); assert.equal(await signedInAs(), MINE);
  assert.equal(calls[0].userId, OWNER); assert.equal(calls[0].customerId, MINE);
  assert.equal((await go("GET", "/flows", undefined, TEAM)).status, 200); assert.equal(await signedInAs(), TEAM);
  for (const id of [OTHER, "nonsense", '{"$ne":null}']) { assert.equal((await go("GET", "/flows", undefined, id)).status, 404); assert.equal(sent, null); }
  db[MINE].accountStatus = "suspended"; assert.equal((await go("GET", "/flows", undefined, MINE)).status, 403); assert.equal(sent, null); db[MINE].accountStatus = "active";

  // Only a key the admin made for it, and only while the account is a reseller
  key = { ...key, customers: false };
  assert.equal((await go("GET", "/customers")).status, 403); assert.equal((await go("GET", "/flows", undefined, MINE)).status, 403); assert.equal(sent, null);
  key = { ...key, customers: true, groups: ["Templates"] };
  assert.equal((await go("GET", "/customers")).status, 200); assert.equal((await go("GET", "/flows", undefined, MINE)).status, 403);
  key.groups = []; db[OWNER].isReseller = false; assert.equal((await go("GET", "/customers")).status, 403); db[OWNER].isReseller = true;

  // The list: only their own, and no secrets
  const list = await go("GET", "/customers");
  assert.deepEqual(list.d.customers.map((c: any) => c.id), [MINE]);
  assert.doesNotMatch(JSON.stringify(list.d) + JSON.stringify((await go("GET", `/customers/${MINE}`)).d), /very-secret|\$2[aby]\$/);
  for (const [m, p, b] of [["GET", ""], ["PATCH", "", { status: "suspended" }], ["DELETE", ""], ["POST", "/recharge", { amount: 5 }], ["PUT", "/prices", { priceMarketing: 5 }]] as const) assert.equal((await go(m, `/customers/${OTHER}${p}`, b)).status, 404);

  // Money comes from the owner's balance and never below zero
  for (const amount of [-5, 0, "50", NaN, 1e99]) assert.equal((await go("POST", `/customers/${MINE}/recharge`, { amount })).status, 422);
  const paid = await go("POST", `/customers/${MINE}/recharge`, { amount: 60 });
  assert.deepEqual([paid.status, paid.d.balance, paid.d.yourBalance], [200, 65, 40]);
  assert.equal((await go("POST", `/customers/${MINE}/recharge`, { amount: 60 })).status, 400); assert.equal(db[OWNER].balance, 40); assert.equal(db[MINE].balance, 65);

  // Never cheaper or more than the owner has, and nothing else of the account can be changed
  assert.equal((await go("PUT", `/customers/${MINE}/prices`, { priceMarketing: 0.5 })).status, 400);
  assert.equal((await go("PUT", `/customers/${MINE}/prices`, { priceMarketing: 2, balance: 999, isReseller: true })).status, 200);
  assert.equal(db[MINE].priceMarketing, 2); assert.equal(db[MINE].balance, 65); assert.equal(db[MINE].isReseller, false);
  assert.equal((await go("PUT", `/customers/${MINE}/limits`, { limits: { campaigns: { max: 11, period: "month" } } })).status, 400);
  assert.equal((await go("PUT", `/customers/${MINE}/plan`, { duration: "soon" })).status, 422);
  assert.equal((await go("PATCH", `/customers/${MINE}`, { teamUsers: 5, status: "suspended", reason: "Not paid" })).status, 200);
  assert.deepEqual([db[MINE].maxSubUsers, db[MINE].accountStatus, db[MINE].suspendedReason], [5, "suspended", "Not paid"]);
  assert.equal((await go("PATCH", `/customers/${MINE}`, { status: "active" })).status, 200);

  // Login for their own dashboard
  assert.equal((await go("POST", "/customers/login", { name: "asha", password: "right password" })).d.customer.id, MINE);
  assert.equal((await go("POST", "/customers/login", { name: "asha", password: "wrong" })).status, 401);
  assert.equal((await go("POST", "/customers/login", { name: "stranger", password: "right password" })).status, 401);
  assert.notEqual((await go("POST", "/customers/login", { name: { $ne: null }, password: "right password" })).status, 200);

  // A new one gets the owner's prices, and there is a most
  const made = await go("POST", "/customers", { name: "new-one", password: "long enough" });
  assert.equal(made.status, 200); assert.equal(db[made.d.customer.id].resellerId, OWNER); assert.equal(db[made.d.customer.id].priceMarketing, 1); assert.equal(db[made.d.customer.id].prepaid, true);
  assert.equal((await go("POST", "/customers", { name: "one-more", password: "long enough" })).status, 400);

  // Connect with Meta: the link is for this account only, and is no login
  const link = await go("POST", "/connect-link", { back: "https://my-site.com/done" }, MINE);
  assert.equal(link.status, 200); const [page, hash] = link.d.url.split("#"); assert.ok(page.endsWith("/connect-whatsapp"));
  const { backAddress, makeConnectToken, readConnectToken } = await import("../lib/connect-link");
  assert.deepEqual(await readConnectToken(hash), { userId: MINE, back: "https://my-site.com/done" });
  assert.equal(await decode({ token: hash, secret: "test-only-secret" }).catch(() => null), null);
  const { encode } = await import("next-auth/jwt");
  assert.equal(await readConnectToken(await encode({ token: { connect: OWNER } as any, secret: "test-only-secret" })), null);
  assert.equal(await readConnectToken(await makeConnectToken(MINE, "", -1)), null, "an old link");
  for (const bad of ["javascript:alert(1)", "http://x.com", "nonsense"]) assert.equal(backAddress(bad), "");
  assert.equal((await go("POST", "/connect-link", { back: "javascript:alert(1)" }, MINE)).status, 422);
  const connect = await import("../app/api/connect-whatsapp/route");
  const press = async (token: string, body: any) => { sent = null; return (await connect.POST(new Request("https://app.test/api/connect-whatsapp", { method: "POST", headers: { "x-connect": token }, body: JSON.stringify(body) }))).status; };
  assert.equal(await press(hash, { code: "c", wabaId: "1", userId: OWNER }), 200); assert.equal(await signedInAs(), MINE);
  assert.ok(sent!.url.endsWith("/api/settings/embedded-signup")); assert.deepEqual(JSON.parse(sent!.init.body), { code: "c", wabaId: "1" });
  assert.equal(await press("ac_live_good", { code: "c" }), 401); assert.equal(sent, null);
  const { readSignupMessage } = await import("../lib/meta-signup");
  const said = (event: string) => JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event, data: { waba_id: 5, phone_number_id: "6", catalog_ids: [{ id: "7" }] } });
  assert.deepEqual(readSignupMessage("https://www.facebook.com", said("FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING")), { state: "done", ids: { wabaId: "5", phoneNumberId: "6", businessId: "", catalogId: "7" } });
  assert.equal(readSignupMessage("https://evil.com", said("FINISH")), null); assert.equal(readSignupMessage("https://www.facebook.com", said("CANCEL"))?.state, "cancelled");

  // A number: Meta must know it, and no other account may have it
  const good = { wabaId: "12345", phoneNumberId: "67890", accessToken: "x".repeat(30) };
  assert.equal((await go("POST", `/customers/${MINE}/numbers`, good)).status, 422, "Meta does not know it");
  assert.equal((await go("POST", `/customers/${MINE}/numbers`, { ...good, wabaId: "1/2" })).status, 422); assert.equal(sent, null);
  console.log("ok");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
