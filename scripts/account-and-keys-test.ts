/* eslint-disable @typescript-eslint/no-explicit-any */
/* npx tsx scripts/account-and-keys-test.ts : showing a key after its password, and logins of deleted accounts. Pretend database. */
process.env.NEXTAUTH_SECRET = "test-only-secret";
process.env.MONGODB_URI = "mongodb://127.0.0.1:1/none";
import assert from "node:assert/strict";
import mongoose from "mongoose";

const ID = "64b7f0c2a1b2c3d4e5f60718", KEY = "64b7f0c2a1b2c3d4e5f60799";
const reply = (v: any) => { const q: any = { select: () => q, lean: async () => v, then: (a: any, b: any) => Promise.resolve(v).then(a, b) }; return q; };

async function main() {
  (mongoose as any).connect = async () => mongoose;
  const { createApiKey, showApiKey } = await import("../lib/integrations/api-auth");
  const { loginEnded } = await import("../lib/session-end");
  await import("../lib/login-throttle");
  const [ApiKey, User] = (await Promise.all([import("../models/ApiKey"), import("../models/User")])).map((m) => m.default as any);
  const Throttle: any = mongoose.models.LoginThrottle, rows = new Map<string, any>();
  Throttle.find = (f: any) => reply([...rows.values()].filter((r) => f.key.$in.includes(r.key) && r.lockedUntil > new Date()));
  Throttle.findOne = (f: any) => reply(rows.get(f.key) || null);
  Throttle.updateOne = async (f: any, u: any) => { rows.set(f.key, { key: f.key, ...u.$set }); };
  Throttle.deleteOne = async (f: any) => { rows.delete(f.key); };
  User.findById = () => reply({ _id: ID, limits: {}, usage: {} });
  User.updateOne = async () => ({});
  let saved: any = null;
  ApiKey.countDocuments = async () => 0;
  ApiKey.create = async (d: any) => (saved = { _id: KEY, ...d });
  ApiKey.findOne = (f: any) => reply(saved && f._id === KEY && (!f.userId || f.userId === saved.userId) ? saved : null);

  const weak: any = await createApiKey(ID, "Website", "short"); assert.equal(weak.status, 400); assert.equal(saved, null);
  const made: any = await createApiKey(ID, "Website", "long enough");
  assert.ok(!JSON.stringify(saved).includes(made.key) && !JSON.stringify(saved).includes("long enough"), "neither the key nor its password is saved as text");
  const req = new Request("https://app.test/x", { headers: { "x-forwarded-for": "203.0.113.5" } });
  const show = async (p: string, user?: string) => { const r = await showApiKey(req, KEY, p, user); return { status: r.status, d: await r.json() }; };
  assert.equal((await show("long enough")).d.key, made.key);
  assert.equal((await show("long enough", "64b7f0c2a1b2c3d4e5f60700")).status, 404, "nobody sees the key of another account");
  for (let i = 0; i < 5; i++) { const r = await show("wrong one"); assert.equal(r.status, 403); assert.equal(r.d.key, undefined); }
  assert.equal((await show("long enough")).status, 429, "locked after five wrong tries");
  saved!.viewPassword = ""; rows.clear(); assert.equal((await show("")).status, 400);

  // Turned off and on again: only when there is room, and only a key that is off
  const { restoreApiKey } = await import("../lib/integrations/api-auth");
  ApiKey.findOne = (f: any) => reply(saved && f._id === KEY && (f.revokedAt === null ? !saved.revokedAt : !!saved.revokedAt) ? saved : null);
  ApiKey.findOneAndUpdate = (_f: any, u: any) => reply(Object.assign(saved!, u.$set));
  assert.equal(((await restoreApiKey(KEY)) as any).status, 404, "it is on already");
  saved!.revokedAt = new Date(); ApiKey.countDocuments = async () => 10;
  assert.equal(((await restoreApiKey(KEY)) as any).status, 400); assert.ok(saved!.revokedAt);
  ApiKey.countDocuments = async () => 0;
  assert.ok("doc" in (await restoreApiKey(KEY))); assert.equal(saved!.revokedAt, null);

  // Logins of a deleted account end everywhere, others go on
  User.collection.findOne = async (f: any) => (String(f._id) === ID ? { _id: f._id } : null);
  assert.equal(await loginEnded(ID, Date.now()), false);
  assert.equal(await loginEnded("64b7f0c2a1b2c3d4e5f60701", Date.now()), true);
  // Chart points of the API report: days, or months for a long lifetime
  const { chartSpots } = await import("../lib/chart-spots"), today = Date.UTC(2026, 11, 28) / 86400_000;
  assert.deepEqual(chartSpots(today, 2), ["2026-12-27", "2026-12-28"]);
  assert.equal(chartSpots(today, 90).length, 90);
  assert.deepEqual(chartSpots(today, 91), ["2026-09", "2026-10", "2026-11", "2026-12"]);
  // The email with a key: token in the plain and the nice text, and nothing typed by someone becomes code in it
  const { keyMail } = await import("../lib/api-key-mail");
  const mail = keyMail({ brand: "Agency One", colour: "#059669", customer: "<b>Asha</b>", keyName: "Website", key: "ac_live_abc", base: "https://app.test", note: "Hi <script>x</script>", customers: false });
  assert.ok(mail.text.includes("ac_live_abc") && mail.html.includes("ac_live_abc"));
  assert.ok(!mail.html.includes("<script>") && !mail.html.includes("<b>Asha"));
  assert.doesNotMatch(mail.subject + mail.text + mail.html, /AllChat|own customers/);
  // Telegram stands under Social Accounts, also with an order saved before it moved
  const { categories } = await import("../components/navConfig"), { orderedMenu } = await import("../lib/menu-order");
  const old = ["Chats", "Customer Support", "Telegram", ...categories.map((c) => c.title).filter((t) => !["Chats", "Customer Support", "Telegram"].includes(t))];
  type Cat = (typeof categories)[number];
  const heads = orderedMenu<Cat["items"][number], Cat>({ top: [], categories, bottom: [] }, { categories: old, links: {}, top: [], bottom: [] }).categories.map((c) => c.under);
  assert.equal(new Set(heads).size, heads.filter((h, i) => h !== heads[i - 1]).length, "every heading stands there once");
  console.log("ok");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
