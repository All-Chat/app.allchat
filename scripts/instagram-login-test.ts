/* eslint-disable @typescript-eslint/no-explicit-any */
/* npx tsx scripts/instagram-login-test.ts : login with Instagram only. Pretend Meta and pretend database. */
Object.assign(process.env, {
  MONGODB_URI: "mongodb://127.0.0.1:1/none", NEXTAUTH_SECRET: "test-only-secret", META_APP_ID: "111", META_APP_SECRET: "s", META_INSTAGRAM_CONFIG_ID: "222",
  NEXTAUTH_URL: "https://x.test", META_PUBLIC_URL: "https://x.test",
});
import assert from "node:assert/strict";
import mongoose from "mongoose";

const calls: { method: string; url: URL; body: string }[] = [];
let shared: any[] = [{ id: "900", username: "shop" }, { id: "901", username: "viapage" }];
let dead = false, pages: any[] = [];
globalThis.fetch = (async (u: any, init: any = {}) => {
  const url = new URL(String(u)), path = url.pathname.replace(/^\/v[\d.]+/, "");
  calls.push({ method: init.method || "GET", url, body: String(init.body || "") });
  const say = (d: any, status = 200) => new Response(JSON.stringify(d), { status });
  if (dead) return say({ error: { code: 190, message: "token dead" } }, 400);
  if (path === "/oauth/access_token") return say({ access_token: "ig-token" });
  if (path === "/me") return say({ id: "login1" });
  if (path === "/me/assigned_instagram_accounts") return say({ data: shared });
  if (path === "/me/accounts") return say({ data: pages });
  if (path === "/900") return say({ id: "900", username: "shop", name: "My Shop", followers_count: 5 });
  return say({ success: true, message_id: "m1" });
}) as any;

async function main() {
  const q = (v: any): any => ({ select: () => q(v), lean: async () => v, sort: () => q(v), then: (a: any, b: any) => Promise.resolve(v).then(a, b) });
  const User: any = (await import("../models/User")).default, Acc: any = (await import("../models/MetaSocialAccount")).default;
  const Conn: any = (await import("../models/MetaConnection")).default;
  const Conv: any = (await import("../models/SocialConversation")).default, Msg: any = (await import("../models/SocialMessage")).default;
  (mongoose as any).connect = async () => mongoose;
  User.findById = () => q({ _id: "u", limits: {} }); User.findOne = () => q(null); User.updateOne = async () => ({});
  const saved: any[] = [];
  Acc.exists = async (f: any) => (f.accountId === "901" && f.igLoginId === null ? { _id: 1 } : null);
  Acc.updateOne = async (f: any, u: any) => { saved.push({ ...f, ...u.$set }); return {}; };
  Acc.countDocuments = async () => 1;
  const m = await import("../lib/meta-social");

  const login = new URL(await m.instagramLoginUrl("ig.abc", "64b7f0c2a1b2c3d4e5f60718"));
  assert.equal(login.searchParams.get("config_id"), "222");
  assert.equal(login.searchParams.get("redirect_uri"), "https://x.test/api/meta/auth/callback");

  const r = await m.connectInstagram("64b7f0c2a1b2c3d4e5f60718", "code");
  assert.deepEqual(r, { added: ["shop"], already: ["viapage"] }); // the one with a Page is left as it was
  assert.equal(saved.length, 1);
  assert.equal(saved[0].pageId, "900");
  assert.equal(saved[0].igLoginId, "login1");
  assert.notEqual(saved[0].accessToken, "ig-token"); // never stored readable
  assert.ok(calls.some((c) => c.method === "POST" && c.url.pathname.endsWith("/900/subscribed_apps")));
  assert.ok(calls.filter((c) => c.url.searchParams.get("access_token")).every((c) => c.url.searchParams.get("appsecret_proof")));

  // A reply goes out through the Instagram account itself
  Conv.findOne = async () => ({ _id: "c", accountId: "900", platform: "instagram", participantId: "77", lastInboundAt: new Date() });
  Conv.updateOne = async () => ({}); Msg.create = async (d: any) => d;
  Acc.findOne = async () => ({ ...saved[0] });
  const sent: any = await (await import("../lib/meta-inbox")).sendReply("c", "u", "hello", { id: "u", name: "n" });
  assert.equal(sent.status, "sent");
  assert.ok(calls.at(-1)!.url.pathname.endsWith("/900/messages"));

  // Disconnecting Facebook keeps it, the admin's disconnect doesn't
  const removed: any[] = [];
  Conn.findOne = async () => null; Conn.deleteOne = async () => ({}); Acc.deleteMany = async (f: any) => { removed.push(f); return {}; };
  await m.disconnect("u"); await m.disconnect("u", true);
  assert.deepEqual(removed, [{ userId: "u", igLoginId: null }, { userId: "u" }]);

  // Disconnecting one account: a Page is remembered so Refresh can't bring it back, an Instagram-only account needs no note
  const notes: any[] = [];
  Conn.updateOne = async (_f: any, u: any) => { if (u.$addToSet) notes.push(u.$addToSet.removedAccounts); return {}; };
  Acc.deleteOne = async () => ({});
  Acc.findOne = async (f: any) => (f.accountId === "none" ? null : { _id: 1, accountId: f.accountId, igLoginId: f.accountId === "900" ? "login1" : null });
  await m.disconnectAccount("u", "900"); await m.disconnectAccount("u", "p1");
  assert.equal(await m.disconnectAccount("u", "none"), null);
  assert.deepEqual(notes, ["p1"]);
  const before = saved.length;
  Conn.findOne = async () => ({ accessToken: m.seal("fb"), scopes: [], removedAccounts: ["p1", "i2"] });
  pages = [{ id: "p1", name: "A", access_token: "t", instagram_business_account: { id: "i1" } }, { id: "p2", name: "B", access_token: "t", instagram_business_account: { id: "i2" } }];
  Acc.find = () => q([]);
  assert.equal((await m.syncAssets("u")).pages, 1);
  assert.deepEqual(saved.slice(before).map((s) => s.accountId), ["i1", "p2"]);

  // A dead login marks the account and doesn't throw
  const doc: any = { ...saved[0], set(v: any) { Object.assign(this, v); }, save: async () => {} };
  Acc.find = async () => [doc]; dead = true;
  await m.refreshInstagramLogins("u");
  assert.equal(doc.status, "ERROR");

  dead = false; shared = [];
  await assert.rejects(m.connectInstagram("64b7f0c2a1b2c3d4e5f60718", "code"), /No Instagram account was shared/);
  console.log("instagram login: all good");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
