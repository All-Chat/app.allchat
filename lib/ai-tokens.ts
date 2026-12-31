/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * AI tokens: bought from the balance in Settings → Billing, used by every AI answer. They belong to the main account;
 * its sub-users use the same ones. Input (what the AI reads) and output (what it writes) are counted apart, and the AI
 * stops when either of them is finished.
 */
import Transaction from "@/models/Transaction";
import User from "@/models/User";
import { logActivity } from "@/lib/activity";
import { tokensFor } from "@/lib/ai-token-price";
import { getPayer } from "@/lib/billing";

export type Tokens = { input: number; output: number };
export type TokenWallet = Tokens & { usedInput: number; usedOutput: number };

/** Below this the owner is told once */
const LOW = { input: 45_000, output: 5_000 };
const FIELDS = "aiTokens alerts.low";

/** The tokens in an account's record. The free ones of the first days (see tokenWallet) don't count. */
export const readTokens = (u: any): TokenWallet => ({ input: Math.max(0, (u?.aiTokens?.input || 0) - (u?.aiTokens?.free ? 90_000 : 0)), output: Math.max(0, (u?.aiTokens?.output || 0) - (u?.aiTokens?.free ? 10_000 : 0)), usedInput: u?.aiTokens?.usedInput || 0, usedOutput: u?.aiTokens?.usedOutput || 0 });
export const hasTokens = (t: Tokens) => t.input > 0 && t.output > 0;

const now = (field: string) => ({ $ifNull: [`$aiTokens.${field}`, 0] });
const less = (field: string, n: number) => ({ $max: [0, { $subtract: [now(field), n] }] });
const more = (field: string, n: number) => ({ $add: [now(field), n] });

/** The tokens and the balance of the account that pays for this user. */
export async function tokenWallet(userId: string): Promise<{ payerId: string; wallet: TokenWallet; balance: number } | null> {
  const payer: any = await getPayer(userId);
  if (!payer) return null;
  // Free tokens were given for a short time while this was built: taken back once
  const back: any = payer.aiTokens?.free
    ? await User.findOneAndUpdate({ _id: payer._id, "aiTokens.free": true }, [{ $set: { "aiTokens.free": false, "aiTokens.input": less("input", 90_000), "aiTokens.output": less("output", 10_000) } }], { returnDocument: "after", updatePipeline: true }).select(FIELDS).lean()
    : null;
  return { payerId: String(payer._id), wallet: readTokens(back || payer), balance: payer.balance || 0 };
}

/** Takes what one AI answer used. Never below 0: the last answer may use a little more than was left. */
export async function spendTokens(payerId: string, used: Tokens) {
  const after: any = await User.findOneAndUpdate(
    { _id: payerId },
    [{ $set: { "aiTokens.input": less("input", used.input), "aiTokens.output": less("output", used.output), "aiTokens.usedInput": more("usedInput", used.input), "aiTokens.usedOutput": more("usedOutput", used.output) } }],
    { returnDocument: "after", updatePipeline: true },
  ).select(FIELDS).lean();
  if (after) await tellOwner(after).catch((e) => console.error("[AI tokens] alert:", e?.message));
}

/** One alert when they get low and one when they are finished, and again only after buying more. */
async function tellOwner(user: any) {
  const left = readTokens(user), told = user.aiTokens?.told || "";
  const state = !hasTokens(left) ? "empty" : left.input < LOW.input || left.output < LOW.output ? "low" : "";
  if (!state || state === told || told === "empty" || user.alerts?.low === false) return;
  const mine = await User.updateOne({ _id: user._id, "aiTokens.told": told || { $in: [null, ""] } }, { $set: { "aiTokens.told": state } });
  if (!mine.modifiedCount) return;
  const { addAlert } = await import("@/lib/alerts");
  await addAlert([user._id], {
    key: `ai-tokens:${state}:${Date.now()}`,
    kind: "balance",
    level: state === "empty" ? "danger" : "warning",
    title: state === "empty" ? "Your AI tokens are finished" : "Your AI tokens are low",
    text: state === "empty" ? "The AI has stopped answering your customers. Buy more tokens to start it again." : "Buy more tokens soon, so the AI doesn't stop answering your customers.",
    link: "/settings#billing",
  });
}

/** Moves money from the balance into tokens, in one step: a balance that is too small changes nothing (null). */
export async function buyTokens(payerId: string, rupees: number): Promise<TokenWallet | null> {
  const add = tokensFor(rupees);
  const after: any = await User.findOneAndUpdate(
    { _id: payerId, balance: { $gte: rupees } },
    [{ $set: { balance: { $round: [{ $subtract: ["$balance", rupees] }, 2] }, "aiTokens.input": more("input", add.input), "aiTokens.output": more("output", add.output), "aiTokens.told": "" } }],
    { returnDocument: "after", updatePipeline: true },
  ).select(`${FIELDS} name balance`).lean();
  if (!after) return null;
  await Transaction.create({ userId: payerId, type: "debit", amount: rupees, status: "success", description: "AI tokens", metadata: { source: "ai-tokens", inputTokens: add.input, outputTokens: add.output, newBalance: after.balance } }).catch((e) => console.error(`[AI tokens] ₹${rupees} of ${payerId} not in the history:`, e?.message));
  logActivity({ userId: payerId, type: "ai_tokens", status: "success", actorName: after.name, message: `Bought AI tokens for ₹${rupees}` });
  return readTokens(after);
}

/** The AllChat admin gives tokens (or takes them back with a number below 0), shared 9 to 1 like bought ones. Never below 0. */
export async function changeTokens(userId: string, tokens: number): Promise<TokenWallet | null> {
  const w = await tokenWallet(userId); // also settles the free ones of the first days
  if (!w) return null;
  const n = Math.abs(tokens);
  // Taking: what one kind doesn't have comes from the other, so the total is right
  let input = Math.round(n * 0.9), output = n - input;
  if (tokens < 0) {
    if (n > w.wallet.input + w.wallet.output) return null;
    output = Math.min(Math.max(output, n - w.wallet.input), w.wallet.output);
    input = n - output;
  }
  const move = tokens < 0 ? less : more;
  const after: any = await User.findOneAndUpdate({ _id: w.payerId }, [{ $set: { "aiTokens.input": move("input", input), "aiTokens.output": move("output", output), ...(tokens > 0 ? { "aiTokens.told": "" } : {}) } }], { returnDocument: "after", updatePipeline: true }).select(FIELDS).lean();
  return after ? readTokens(after) : null;
}
