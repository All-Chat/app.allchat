/* eslint-disable @typescript-eslint/no-explicit-any */
/** AI tokens with a pretend database and a pretend Google.  Run: npx tsx scripts/ai-tokens-test.ts */
import assert from "node:assert/strict";

process.env.MONGODB_URI = "mongodb://127.0.0.1:1/never-used"; // never the real one
process.env.GEMINI_API_KEY = "test-key";
process.env.OPENAI_API_KEY = "openai-test-key"; // both are there: Gemini is used
(globalThis as any).mongooseCache = { conn: {}, promise: null };

const get = (o: any, path: string) => path.split(".").reduce((x, k) => x?.[k], o);
const put = (o: any, path: string, v: any) => { const k = path.split("."), last = k.pop()!; k.reduce((x, p) => (x[p] ??= {}), o)[last] = v; };
/** The few MongoDB sums that lib/ai-tokens.ts uses */
const calc = (e: any, d: any): any => {
  if (typeof e === "string" && e[0] === "$") return get(d, e.slice(1));
  if (!e || typeof e !== "object") return e;
  const [op, raw] = Object.entries(e)[0] as [string, any], a = raw.map((x: any) => calc(x, d));
  if (op === "$ifNull") return a[0] ?? a[1];
  if (op === "$add") return a[0] + a[1];
  if (op === "$subtract") return a[0] - a[1];
  if (op === "$max") return Math.max(...a);
  if (op === "$round") return Number(a[0].toFixed(a[1]));
  throw new Error(op);
};
const fits = (d: any, q: any) => Object.entries(q).every(([k, w]: any) => { const v = get(d, k); return k === "_id" ? String(v) === String(w) : w?.$ne !== undefined ? v !== w.$ne : w?.$gte !== undefined ? v >= w.$gte : w?.$in ? w.$in.includes(v ?? null) : v === w; });
const chain = (v: any): any => ({ catch: () => chain(v), select: () => chain(v), lean: () => chain(v), then: (ok: any, no: any) => Promise.resolve(v && structuredClone(v)).then(ok, no) });

async function main() {
  const { aboutReplies, readTokenRupees, tokensFor } = await import("../lib/ai-token-price");
  const User = (await import("../models/User")).default as any;
  const Transaction = (await import("../models/Transaction")).default as any;
  const AccountAlert = (await import("../models/AccountAlert")).default as any;
  const ActivityLog = (await import("../models/ActivityLog")).default as any;
  const { buyTokens, spendTokens, tokenWallet } = await import("../lib/ai-tokens");
  const { agentReply, aiReady, askAi, buildSystemPrompt, soundSeconds } = await import("../lib/ai");
  const { withSources } = await import("../lib/agent-sources");

  // Price: ₹100 = 10 lakh in all, the same rate for every amount, no most
  assert.deepEqual(tokensFor(100), { input: 900_000, output: 100_000 });
  assert.equal(tokensFor(500).input + tokensFor(500).output, 5_000_000);
  for (const bad of [499, 100, 0, -100, 100.5, "", " ", "abc", null, undefined, NaN, Infinity, {}, [500], true]) assert.equal(typeof readTokenRupees(bad), "string", String(bad));
  assert.equal(readTokenRupees("500"), 500);
  assert.deepEqual(aboutReplies(500), { short: 6420, long: 2470, voice: 930 });
  assert.equal(readTokenRupees(10_000_000), 10_000_000);

  const main: any = { _id: "main", name: "Shop", tenantId: "t1", balance: 150.1 };
  const sub: any = { _id: "sub", name: "Helper", parentTenantId: "t1", balance: 0 };
  const users = [main, sub], history: any[] = [], alerts: any[] = [];
  User.findById = (id: any) => chain(users.find((u) => u._id === String(id)));
  User.findOne = (q: any) => chain(users.find((u) => fits(u, q)));
  User.find = () => chain([main]);
  User.findOneAndUpdate = (q: any, p: any) => {
    const u = users.find((x) => fits(x, q));
    if (!u) return chain(null);
    const before = structuredClone(u);
    for (const [k, e] of Object.entries(p[0].$set)) put(u, k, calc(e, before));
    return chain(u);
  };
  User.updateOne = async (q: any, p: any) => { const u = users.find((x) => fits(x, q)); if (u) { for (const [k, v] of Object.entries(p.$set || {})) put(u, k, v); for (const [k, v] of Object.entries(p.$inc || {}) as any) put(u, k, (get(u, k) || 0) + v); } return { modifiedCount: u ? 1 : 0 }; };
  Transaction.create = async (t: any) => void history.push(t);
  AccountAlert.create = async (a: any) => (alerts.push(a), { _id: "a" });
  ActivityLog.create = async () => ({});

  // Nothing bought = 0 tokens and no AI. A sub-user uses those of the main account
  const none = { input: 0, output: 0, usedInput: 0, usedOutput: 0 };
  assert.deepEqual(await tokenWallet("sub"), { payerId: "main", wallet: none, balance: 150.1 });
  assert.equal(await aiReady("main"), false);
  // The free ones of the first days are taken back, once
  main.aiTokens = { input: 90_000, output: 10_000, free: true };
  assert.deepEqual((await tokenWallet("main"))!.wallet, none);
  assert.equal(main.aiTokens.free, false);
  assert.equal(sub.aiTokens, undefined);

  // Buying: too little balance changes nothing
  assert.equal(await buyTokens("main", 200), null);
  assert.equal(main.balance, 150.1);
  assert.equal(history.length, 0);
  assert.deepEqual(await buyTokens("main", 100), { input: 900_000, output: 100_000, usedInput: 0, usedOutput: 0 });
  assert.equal(main.balance, 50.1);
  assert.equal(history[0].amount, 100);

  // A reply: Google's count is taken, thinking counts as output
  let sent: any, calls = 0, answer = "We open at 10.";
  globalThis.fetch = (async (url: any, o: any) => {
    assert(String(url).startsWith("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:"));
    calls++;
    sent = JSON.parse(o.body);
    return Response.json({ candidates: [{ content: { parts: [{ text: "hm", thought: true }, { text: answer }] } }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 50, thoughtsTokenCount: 10 } });
  }) as any;
  const agent = { name: "Riya", details: "Open from 10 to 7.", instructions: "Be brief.", greeting: "Welcome!" };
  assert.equal(await agentReply("sub", agent, "When do you open?"), "We open at 10.");
  assert(sent.systemInstruction.parts[0].text.startsWith("Be brief.") && sent.systemInstruction.parts[0].text.includes("Welcome!"));
  assert.deepEqual([main.aiTokens.input, main.aiTokens.output, main.aiTokens.usedInput, main.aiTokens.usedOutput], [899_000, 99_940, 1000, 60]);
  answer = "NO_ANSWER.";
  assert.equal(await agentReply("main", agent, "?"), null);

  // Listening to a voice note counts three times
  const before = { ...main.aiTokens };
  await askAi("main", { text: "Write it down", sound: { mimeType: "audio/ogg", data: "AAAA" }, times: 3 });
  assert.deepEqual([before.input - main.aiTokens.input, before.output - main.aiTokens.output], [3000, 180]);

  // Google fails: nothing is taken
  const good = globalThis.fetch, left = main.aiTokens.input;
  globalThis.fetch = (async () => Response.json({ error: { message: "busy" } }, { status: 503 })) as any;
  await assert.rejects(askAi("main", { text: "x" }), (e: any) => e.status === 502);
  assert.equal(main.aiTokens.input, left);
  globalThis.fetch = good;

  // No Gemini key: OpenAI answers. Voice is counted by its length, like Gemini counts it
  process.env.GEMINI_API_KEY = " ";
  let to = "", form: any;
  globalThis.fetch = (async (url: any, o: any) => {
    to = String(url);
    assert.equal(o.headers.Authorization, "Bearer openai-test-key");
    if (o.body instanceof FormData) { form = o.body; return Response.json({ text: " Namaste ", usage: { type: "tokens", input_tokens: 5, output_tokens: 2 } }); }
    sent = JSON.parse(o.body);
    return Response.json({ output: [{ type: "reasoning" }, { type: "message", content: [{ type: "output_text", text: "From OpenAI." }] }], usage: { input_tokens: 700, output_tokens: 20 } });
  }) as any;
  let was = { ...main.aiTokens };
  const took = () => { const d = [was.input - main.aiTokens.input, was.output - main.aiTokens.output]; was = { ...main.aiTokens }; return d; };
  assert(await aiReady("main"));
  assert.equal(await agentReply("main", agent, "When do you open?"), "From OpenAI.");
  assert.equal(to, "https://api.openai.com/v1/responses");
  assert.deepEqual([sent.model, sent.input, sent.reasoning.effort, sent.store], ["gpt-6-luna", "When do you open?", "none", false]);
  assert(sent.instructions.includes("Open from 10 to 7."));
  assert.deepEqual(took(), [700, 20]);
  const ogg = Buffer.alloc(200);
  ogg.write("OggS", 0); ogg.write("OpusHead", 28); ogg.write("OggS", 100); ogg.writeBigInt64LE(BigInt(10 * 48_000), 106);
  assert.equal(await askAi("main", { text: "Write it down", sound: { mimeType: "audio/ogg", data: ogg.toString("base64") }, times: 3 }), "Namaste");
  assert.deepEqual([to, form.get("model"), form.get("file").name], ["https://api.openai.com/v1/audio/transcriptions", "gpt-transcribe", "voice.ogg"]);
  assert.deepEqual(took(), [10 * 32 * 3, 2 * 3]);
  assert.equal(soundSeconds(Buffer.alloc(16_000)), 2);
  // No key at all: the AI is off and nothing is taken
  process.env.OPENAI_API_KEY = "";
  assert.equal(await aiReady("main"), false);
  await assert.rejects(askAi("main", { text: "x" }), (e: any) => e.status === 503);
  assert.deepEqual(took(), [0, 0]);
  process.env.GEMINI_API_KEY = "test-key";
  globalThis.fetch = good;

  // Low, then finished: told once each, never below 0, and the AI stops when only one kind is finished
  await spendTokens("main", { input: main.aiTokens.input - 40_000, output: 0 });
  await spendTokens("main", { input: 1000, output: 0 });
  assert.equal(alerts.length, 1);
  assert(await aiReady("main"));
  await spendTokens("main", { input: 99_000, output: 0 });
  await spendTokens("main", { input: 5, output: 0 });
  assert.equal(main.aiTokens.input, 0);
  assert(main.aiTokens.output > 0);
  assert.deepEqual(alerts.map((a) => a.level), ["warning", "danger"]);
  assert.equal(await aiReady("sub"), false);
  const asked = calls;
  await assert.rejects(agentReply("main", agent, "Hello"), (e: any) => e.status === 402);
  assert.equal(calls, asked);

  // Buying starts it again
  main.balance = 100;
  await buyTokens("main", 100);
  assert.equal(main.balance, 0);
  assert(await aiReady("main"));
  assert.equal(main.aiTokens.told, "");

  // The admin gives and takes back balance: the history shows only what is left of it
  let lines: any[] = [];
  Transaction.find = (q: any) => ({ sort: () => chain(lines.filter((l) => fits(l, q)).reverse()) });
  Transaction.updateOne = async (q: any, p: any) => { const l = lines.find((x) => fits(x, q)); if (l) Object.assign(l, p.$set); return { modifiedCount: l ? 1 : 0 }; };
  Transaction.deleteOne = async (q: any) => { const n = lines.length; lines = lines.filter((x) => !fits(x, q)); return { deletedCount: n - lines.length }; };
  Transaction.create = async (t: any) => void lines.push(t);
  const { takeBackBalance } = await import("../lib/admin-wallet");
  const given = (id: string, amount: number, method = "admin") => ({ _id: id, userId: "main", type: "recharge", status: "success", amount, metadata: { method } });
  const seen = () => lines.map((l) => `${l.type} ${l.amount}`);
  lines = [given("a", 1000)];
  Object.assign(main, { balance: 1000, totalRecharged: 1000 });
  assert.equal((await takeBackBalance("main", 500))!.balance, 500);
  assert.deepEqual([seen(), main.balance, main.totalRecharged], [["recharge 500"], 500, 500]);
  assert.equal(await takeBackBalance("main", 500.01), null); // more than they have
  assert.deepEqual([seen(), main.balance], [["recharge 500"], 500]);
  await takeBackBalance("main", 500);
  assert.deepEqual([seen(), main.balance, main.totalRecharged], [[], 0, 0]);
  // Newest first, paise stay right, and money paid online is never changed
  lines = [given("p", 300, "razorpay"), given("b", 200.1), given("c", 100)];
  Object.assign(main, { balance: 600.1, totalRecharged: 600.1 });
  await takeBackBalance("main", 150.05);
  assert.deepEqual(seen(), ["recharge 300", "recharge 150.05"]);
  await takeBackBalance("main", 250.05);
  assert.deepEqual([seen(), main.balance], [["recharge 300", "debit 100"], 200]);
  assert.equal(Math.round(main.totalRecharged * 100), 30000);

  // The admin gives and takes AI tokens: the total is always right, never more than there is
  const { changeTokens, readTokens } = await import("../lib/ai-tokens");
  main.aiTokens = {};
  const two = (w: any) => [w.input, w.output];
  assert.deepEqual(two(await changeTokens("main", 1_000_000)), [900_000, 100_000]);
  assert.deepEqual(two(await changeTokens("main", -500_000)), [450_000, 50_000]);
  assert.equal(await changeTokens("main", -500_001), null);
  main.aiTokens = { input: 10, output: 90 };
  assert.deepEqual(two(await changeTokens("main", -50)), [0, 50]);
  main.aiTokens = { input: 100, output: 2 };
  assert.deepEqual(two(await changeTokens("main", -100)), [2, 0]);
  assert.deepEqual(two(readTokens({ aiTokens: { input: 95_000, output: 9_000, free: true } })), [5_000, 0]);
  main.aiTokens = { input: 0, output: 0, usedInput: 0, usedOutput: 0 };
  Transaction.create = async (t: any) => void history.push(t);

  // A long knowledge base: only the parts that fit the question are sent
  const long = Array.from({ length: 200 }, (_, i) => `Topic ${i}: ${"some other words here ".repeat(8)}`).join("\n\n") + "\n\nParking: free parking behind the shop.";
  const cut = await withSources({ details: long }, "Is there parking?");
  assert(cut.details.length <= 6500 && cut.details.includes("free parking"));

  // Not found there: it reads more once, and both reads are counted. Short information is never read twice
  main.balance = 500;
  await buyTokens("main", 500);
  const start = main.aiTokens.usedInput;
  let asks = 0;
  answer = "NO_ANSWER";
  const google = globalThis.fetch;
  globalThis.fetch = (async (u: any, o: any) => { if (++asks === 2) answer = "Found it."; return google(u, o); }) as any;
  assert.equal(await agentReply("main", { details: long }, "कुछ और?"), "Found it.");
  assert.equal(asks, 2);
  assert(sent.systemInstruction.parts[0].text.length > 15_000 && sent.systemInstruction.parts[0].text.length < 21_000);
  assert.equal(main.aiTokens.usedInput - start, 2000);
  answer = "NO_ANSWER";
  asks = 5;
  assert.equal(await agentReply("main", { details: long }, "Unknown?"), null);
  assert.equal(asks, 7);
  assert.equal(await agentReply("main", agent, "Unknown?"), null);
  assert.equal(asks, 8);
  assert(buildSystemPrompt(null).length > 0);
  console.log("ok");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
