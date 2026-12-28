/* eslint-disable @typescript-eslint/no-explicit-any */
/* npx tsx scripts/rest-api-gateway-test.ts : the gateway with a pretend database and a pretend site. Nothing real is touched. */
process.env.NEXTAUTH_SECRET = "test-only-secret";
process.env.MONGODB_URI = "mongodb://127.0.0.1:1/none";
process.env.PORT = "3999";
import assert from "node:assert/strict";
import mongoose from "mongoose";

const ID = "64b7f0c2a1b2c3d4e5f60718", CAMPAIGN = "64b7f0c2a1b2c3d4e5f60799";
const reply = (v: any) => { const q: any = { select: () => q, sort: () => q, lean: async () => v, then: (a: any, b: any) => Promise.resolve(v).then(a, b), catch: (f: any) => Promise.resolve(v).catch(f) }; return q; };

async function main() {
  (mongoose as any).connect = async () => mongoose;
  const { decode } = await import("next-auth/jwt");
  const { sha256 } = await import("../lib/integrations/server");
  const { gateway } = await import("../lib/integrations/api-gateway");
  const { consentToken } = await import("../lib/consent-text");
  const [ApiKey, User, Campaign] = (await Promise.all([import("../models/ApiKey"), import("../models/User"), import("../models/Campaign")])).map((m) => m.default as any);
  const ApiCall = (await import("../models/ApiCall")).default as any, saved: any[] = [];
  ApiCall.create = async (c: any) => { saved.push(c); return c; };
  let groups: string[] = [];
  const user: any = { _id: ID, name: "Test", restApi: true, whatsappNumbers: [{ whatsappPhoneNumberId: "111", whatsappAccessToken: "t", wabaId: "9" }], limits: {}, usage: {} };
  let counted = 0;
  ApiKey.findOneAndUpdate = (f: any) => reply(f.hash === sha256("ac_live_good") ? { _id: "k1", userId: ID, groups } : null);
  ApiKey.findOne = (f: any) => reply(f.hash === sha256("ac_live_old") ? { _id: "k0", userId: ID } : null);
  User.findById = () => reply(user);
  User.findOne = () => reply(null);
  User.updateOne = async () => { counted++; return {}; };
  Campaign.exists = async (f: any) => (f._id === CAMPAIGN && f.userId === ID ? { _id: f._id } : null);

  let sent: { url: string; init: any } | null = null, answer = () => Response.json({ success: true });
  globalThis.fetch = (async (url: any, init: any) => { sent = { url: String(url), init }; return answer(); }) as any;
  const { clearBlockedAppsCache } = await import("../lib/integration-access");
  const go = async (method: string, path: string, body?: any, key = "ac_live_good") => {
    sent = null; clearBlockedAppsCache();
    const form = body instanceof FormData;
    const r = await gateway(new Request(`https://app.test/api/v1${path}`, { method, headers: { authorization: `Bearer ${key}`, host: "app.test", ...(body && !form ? { "content-type": "application/json" } : {}) }, body: form ? body : body && JSON.stringify(body) }));
    return { status: r.status, d: await r.json(), headers: r.headers };
  };

  // Who may come in
  assert.equal((await go("GET", "/flows", undefined, "ac_live_bad")).status, 401);
  assert.equal(sent, null);
  user.restApi = false; assert.equal((await go("GET", "/flows")).status, 401); user.restApi = true;
  user.accountStatus = "suspended"; assert.equal((await go("GET", "/flows")).status, 403); user.accountStatus = "active";
  user.planExpiry = new Date(1000); assert.equal((await go("GET", "/flows")).status, 403); user.planExpiry = null;
  user.limits = { apiCalls: { max: 5, period: "total" } }; user.usage = { apiCalls: { count: 5, resetAt: null } };
  assert.equal((await go("GET", "/flows")).status, 429); user.limits = {}; user.usage = {};
  user.hiddenSidebarLinks = ["category:Messaging"]; assert.equal((await go("GET", "/flows")).status, 403); user.hiddenSidebarLinks = [];
  assert.equal(sent, null);

  // Signed in as the owner of the key, only for a minute
  counted = 0;
  assert.equal((await go("GET", "/flows")).status, 200);
  assert.equal(counted, 1);
  assert.equal(sent!.url, "http://127.0.0.1:3999/api/flows");
  const cookie = /next-auth\.session-token=([^;]+)/.exec(sent!.init.headers.cookie)![1];
  const token: any = await decode({ token: cookie, secret: "test-only-secret" });
  assert.equal(token.id, ID); assert.equal(token.originalId, ID); assert.ok(token.exp - token.iat <= 60);

  // What is sent on
  await go("POST", "/flows/77/publish"); assert.equal(sent!.init.method, "PATCH"); assert.deepEqual(JSON.parse(sent!.init.body), { id: "77", action: "publish" });
  await go("POST", "/messages/buttons", { to: "919876543210", text: "Hi", choices: ["A"] });
  assert.deepEqual(JSON.parse(sent!.init.body), { to: "919876543210", text: "Hi", choices: ["A"], number: "111", phone: "919876543210" });
  await go("POST", "/templates", { name: "x", components: [{ type: "BODY", text: "a" }], legalConsent: true });
  assert.ok(sent!.init.body instanceof FormData); assert.equal(sent!.init.body.get("legalConsent"), consentToken("template")); assert.equal(sent!.init.body.get("components"), '[{"type":"BODY","text":"a"}]');
  await go("POST", "/campaigns", { name: "x" }); assert.equal(JSON.parse(sent!.init.body).legalConsent, undefined, "nobody confirms for the customer");
  const photo = new FormData(); photo.set("photo", new File(["x"], "a.png", { type: "image/png" }));
  await go("POST", "/numbers/n1/photo", photo); assert.equal(sent!.init.body.get("numberId"), "n1"); assert.equal(sent!.init.body.get("photo").name, "a.png");
  // The words of the address win over those in the body
  await go("PATCH", "/template-groups/5", { id: "6", name: "x" }); assert.equal(JSON.parse(sent!.init.body).id, "5");

  // Only the own campaigns and numbers
  assert.equal((await go("GET", `/campaigns/${ID}/report`)).status, 404); assert.equal(sent, null);
  assert.equal((await go("GET", `/campaigns/${CAMPAIGN}/report`)).status, 200);
  assert.equal((await go("GET", "/numbers/222/health")).status, 403); assert.equal(sent, null);
  assert.equal((await go("GET", "/qr-codes?phoneNumberId=222")).status, 403); assert.equal(sent, null);
  await go("GET", "/numbers/111/health"); assert.match(sent!.url, /graph\.facebook\.com\/[^/]+\/111\?/);

  // Mistakes in one shape, and no login cookie ever leaves
  assert.equal((await go("GET", "/nothing")).status, 404);
  assert.equal((await go("PUT", "/flows")).status, 405);
  answer = () => Response.json({ success: false, message: "Choose a name" }, { status: 400, headers: { "set-cookie": "secret=1" } });
  const bad = await go("POST", "/flows", {}); assert.equal(bad.status, 400); assert.equal(bad.d.error, "Choose a name"); assert.equal(bad.headers.get("set-cookie"), null);
  answer = () => Response.json({ success: true }, { headers: { "set-cookie": "secret=1" } });
  assert.equal((await go("GET", "/flows")).headers.get("set-cookie"), null);
  // The report: every call of a known key, with how it went. Unknown keys are nobody's
  saved.length = 0;
  answer = () => Response.json({ success: true, messageId: "wamid.1" });
  await go("POST", "/messages/buttons?token=x", { to: "919876543210", text: "Hi", choices: ["A"] });
  await go("GET", "/nothing"); await go("GET", "/flows", undefined, "ac_live_bad"); assert.equal((await go("GET", "/flows", undefined, "ac_live_old")).status, 401);
  assert.deepEqual(saved.map((c) => [c.keyId, c.method, c.path, c.ok, c.status, c.messageId]), [["k1", "POST", "/messages/buttons", true, 200, "wamid.1"], ["k1", "GET", "/nothing", false, 404, ""], ["k0", "GET", "/flows", false, 401, ""]]);
  assert.ok(saved[1].error);
  assert.ok(!JSON.stringify(saved).includes("Hi"), "what was sent is not saved");
  // A key for some functions only
  groups = ["Templates"]; answer = () => Response.json({ success: true });
  assert.equal((await go("GET", "/flows")).status, 403); assert.equal(sent, null);
  assert.equal((await go("GET", "/template-groups")).status, 403);
  assert.equal((await go("GET", "/templates/library")).status, 200);
  console.log("ok");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
