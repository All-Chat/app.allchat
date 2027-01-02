/* eslint-disable @typescript-eslint/no-explicit-any */
/* npx tsx scripts/social-extras-test.ts : product tags, Messenger offers and updates, sales tracking. Pretend Meta and pretend database. */
Object.assign(process.env, { MONGODB_URI: "mongodb://127.0.0.1:1/none", NEXTAUTH_SECRET: "test-only-secret", META_APP_ID: "111", META_APP_SECRET: "s", NEXTAUTH_URL: "https://x.test" });
delete process.env.META_SOCIAL_CONFIG_ID; delete process.env.META_EXTRA_SCOPES;
import assert from "node:assert/strict";
import mongoose from "mongoose";

const calls: { method: string; path: string; url: URL; body: URLSearchParams }[] = [];
let answer: (path: string, body: URLSearchParams) => any = () => null;
globalThis.fetch = (async (u: any, init: any = {}) => {
  const url = new URL(String(u)), path = url.pathname.replace(/^\/v[\d.]+/, ""), body = new URLSearchParams(String(init.body || ""));
  calls.push({ method: init.method || "GET", path, url, body });
  const a = answer(path, body) ?? { id: "1", success: true };
  return new Response(typeof a === "string" ? a : JSON.stringify(a), { status: a.error ? 400 : 200 });
}) as any;
const err = (code: number, message = "no") => ({ error: { code, message } });

async function main() {
  const q = (v: any): any => ({ catch: () => q(v), select: () => q(v), lean: () => q(v), sort: () => q(v), then: (a: any, b: any) => Promise.resolve(v).then(a, b) });
  (mongoose as any).connect = async () => mongoose;
  const load = async (n: string) => (await import(`../models/${n}`)).default as any;
  const [User, Acc, Conn, Offer, Ref, Ev, Track] = await Promise.all(["User", "MetaSocialAccount", "MetaConnection", "MessengerOffer", "AdReferral", "SalesEvent", "SalesTracking"].map(load));
  const { Job } = await import("../lib/queue");
  const m = await import("../lib/meta-social");

  // Permissions that are not approved yet must not break the login
  User.findById = () => q({ _id: "u", limits: {}, whatsappNumbers: [{ whatsappPhoneNumberId: "pn1", whatsappAccessToken: "wa", wabaId: "waba1" }] });
  User.findOne = () => q(null); User.updateOne = async () => ({});
  const scopes = new URL(await m.loginUrl("s", "64b7f0c2a1b2c3d4e5f60718")).searchParams.get("scope")!.split(",");
  assert.ok(scopes.includes("pages_messaging") && !scopes.includes("instagram_manage_contents"));

  // Long product numbers stay exact, and numbers inside a text are left alone
  answer = () => '{"data":[{"product_id":12345678901234567891,"n":5,"name":"a, 12345678901234567891 \\" b"}]}';
  assert.deepEqual((await m.graph("/x", { longIds: true })).data[0], { product_id: "12345678901234567891", n: 5, name: 'a, 12345678901234567891 " b' });
  answer = () => err(10);
  await assert.rejects(m.withPermission("some_permission", () => m.graph("/x")), /needs the permission "some_permission"/);

  // Product tags: once per post, 5 on each of several photos, never on a story or for two shops
  const { validatePost, publishPost } = await import("../lib/meta-publish");
  const P = (n: number, from = 1) => Array.from({ length: n }, (_, i) => ({ id: String(from + i), name: "p", x: 2, y: 0.3 }));
  const img = (products: any) => ({ url: "https://x.test/a.jpg", type: "image", products }), ig = { platform: "instagram" }, fb = { platform: "facebook" };
  const two = validatePost({ media: [img([...P(7), { id: "x" }]), img(P(3, 5))] }, [ig, fb]);
  assert.deepEqual(two.media.map((x: any) => x.products.length), [5, 2]);
  assert.deepEqual(two.media[0].products[0], { id: "1", name: "p", x: 1, y: 0.3 });
  assert.deepEqual(two.errors, []);
  assert.match(validatePost({ media: [img(P(1))] }, [ig, ig]).errors.join(), /only that Instagram account/);
  assert.equal(validatePost({ postType: "story", media: [img(P(1))] }, [ig]).media[0].products.length, 0);
  assert.equal(validatePost({ media: [img(P(1))] }, [fb]).media[0].products.length, 0);

  // … and they reach Meta
  const page = { userId: "u", accountId: "900", pageId: "900", platform: "instagram", accessToken: m.seal("page-token") };
  Acc.findOne = async () => page;
  const post: any = { userId: "u", postType: "feed", caption: "c", media: [{ url: "https://x.test/a.jpg", type: "image", products: [{ id: "77", name: "p", x: 0.2, y: 0.3 }] }], targets: [{ platform: "instagram", accountId: "900", status: "pending" }], markModified() {}, save: async () => {} };
  const Post = await load("SocialPost");
  Post.findOneAndUpdate = async () => post;
  answer = (p) => (p === "/1" ? { status_code: "FINISHED", permalink: "l" } : null);
  await publishPost("p");
  assert.equal(post.targets[0].status, "published");
  assert.deepEqual(JSON.parse(calls.find((c) => c.path === "/900/media")!.body.get("product_tags")!), [{ product_id: "77", x: 0.2, y: 0.3 }]);

  // ---- Messenger offers ----
  const msg = await import("../lib/messenger-messages");
  assert.deepEqual(["hi", "{{1}} {{2}} {{1}}", "{{2}}", "{{name}}"].map(msg.blanks), [0, 2, null, null]);
  Conn.findOne = () => q({ accessToken: m.seal("user-token"), scopes: ["ads_management"], adAccounts: [{ id: "act_1", currency: "INR" }], defaultAdAccountId: "act_1" });
  const jobs: string[] = [];
  Job.updateOne = async (f: any) => { jobs.push(f["data.key"]); return {}; };
  let offer: any;
  const fresh = (total: number) => (offer = { _id: "o1", userId: "u", pageId: "900", adAccountId: "act_1", campaignId: "c1", title: "T", text: "", buttonText: "B", url: "https://x.test", total, sent: 0, skipped: 0, tried: [], status: "sending", createdAt: new Date() });
  Offer.findOne = (f: any) => q(offer.status === f.status ? structuredClone(offer) : null);
  Offer.exists = async (f: any) => offer.status === f.status;
  Offer.updateOne = async (_f: any, u: any) => {
    Object.assign(offer, u.$set || {});
    for (const [k, v] of Object.entries<any>(u.$inc || {})) offer[k] += v;
    if (u.$addToSet) offer.tried = [...new Set([...offer.tried, ...u.$addToSet.tried.$each])];
    if (u.$pull) offer.tried = offer.tried.filter((t: string) => !u.$pull.tried.$in.includes(t));
    return {};
  };
  const to = (b: URLSearchParams) => JSON.parse(b.get("messenger_delivery_data")!).subscription_token;
  const got = () => calls.filter((c) => c.path === "/act_1/messages").map((c) => to(c.body));
  const tokens = (n: number) => ({ data: Array.from({ length: n }, (_, i) => ({ notification_messages_token: `t${i}` })) });

  // 130 people: two parts, one person can't get it, nobody gets it twice
  fresh(130); calls.length = 0;
  answer = (p, b) => (p.endsWith("/notification_message_tokens") ? tokens(130) : p === "/act_1/messages" && to(b) === "t3" ? err(2300035) : null);
  await msg.sendOffer("o1");
  assert.equal(offer.status, "sending"); assert.deepEqual(jobs, ["offer:o1"]);
  await msg.sendOffer("o1");
  assert.deepEqual([offer.status, offer.sent, offer.skipped], ["done", 129, 1]);
  assert.equal(new Set(got()).size, 130); assert.equal(got().length, 130);

  // Meta isn't ready: nobody is lost, it goes back in the line
  fresh(2); jobs.length = 0;
  answer = (p) => (p.endsWith("/notification_message_tokens") ? tokens(2) : p === "/act_1/messages" ? err(2300041) : null);
  await msg.sendOffer("o1", 0);
  assert.deepEqual([offer.status, offer.tried.length, jobs.length], ["sending", 0, 1]);

  // No money: stops at once
  fresh(50); calls.length = 0;
  answer = (p) => (p.endsWith("/notification_message_tokens") ? tokens(50) : p === "/act_1/messages" ? err(2300058, "no balance") : null);
  await msg.sendOffer("o1", 0);
  assert.deepEqual([offer.status, offer.note], ["stopped", "no balance"]); assert.ok(got().length <= 5);

  // ---- Sales ----
  const s = await import("../lib/sales-tracking");
  let on: any = null, click: any = { ctwaClid: "CLID" };
  const events: any[] = [];
  Track.exists = async () => on; Track.findOne = () => q(on); Track.updateOne = async (_f: any, u: any) => { on = u.$set; return {}; };
  Ref.findOne = (f: any) => q(f.phone.test("919876543210") ? click : null);
  Ev.create = async (d: any) => { if (events.some((e) => e.key === d.key)) throw Object.assign(new Error("dup"), { code: 11000 }); const e = { _id: String(events.length), ...d }; events.push(e); return e; };
  Ev.updateOne = async (f: any, u: any) => { Object.assign(events.find((e) => e._id === f._id), u.$set); return {}; };
  const order = { _id: "ord1", userId: "u", phone: "+919876543210", total: 499, currency: "INR", orderNumber: "AC-1", whatsappPhoneNumberId: "pn1" };
  const sentSales = () => calls.filter((c) => c.path.endsWith("/events"));
  calls.length = 0;
  answer = (p) => (p === "/waba1/dataset" ? { id: "ds1" } : null);
  await s.trackOrder(order);
  assert.equal(calls.length, 0); // off until the owner switches it on
  await s.startTracking("u", { channel: "whatsapp", sourceId: "pn1", ownId: "waba1", token: "wa" });
  assert.deepEqual(on, { enabled: true, datasetId: "ds1" });
  click = null; await s.trackOrder(order); assert.equal(sentSales().length, 0); // not from an ad
  click = { ctwaClid: "CLID" };
  await s.trackOrder(order); await s.trackOrder(order); // paid, then delivered
  assert.equal(sentSales().length, 1);
  const sale = JSON.parse(sentSales()[0].body.get("data")!)[0];
  assert.deepEqual([sale.event_name, sale.messaging_channel, sale.user_data, sale.custom_data], ["Purchase", "whatsapp", { whatsapp_business_account_id: "waba1", ctwa_clid: "CLID" }, { currency: "INR", value: 499 }]);
  assert.equal(events[0].status, "sent");
  assert.ok(calls.every((c) => !c.url.searchParams.get("appsecret_proof"))); // the WhatsApp token can be from another app
  answer = () => err(10, "nope");
  await s.trackOrder({ ...order, _id: "ord2" }); // Meta refuses: the order goes on, the sale can be tried again
  assert.equal(events[1].status, "failed");

  console.log("social extras: all good");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
