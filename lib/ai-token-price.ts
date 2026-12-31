/** What AI tokens cost. Client-safe: no server imports. */
export const MIN_TOKEN_RUPEES = 500;
/** ₹100 = 10 lakh tokens: 9 lakh to read (input) and 1 lakh to write (output). Every amount has the same rate. */
export const TOKENS_PER_RUPEE = { input: 9_000, output: 1_000 };
/** Listening to a voice note counts this many times what Google counted (decided by AllChat) */
export const VOICE_TIMES = 3;

export const tokensFor = (rupees: number) => ({ input: rupees * TOKENS_PER_RUPEE.input, output: rupees * TOKENS_PER_RUPEE.output });

/** Guesses of what one answer uses, only for "about … replies" on the page. Update them when real counts are known. */
const ONE_REPLY = { short: { input: 700, output: 60 }, long: { input: 1_820, output: 60 }, voice: { input: 4_800, output: 300 } };

/** About how many answers an amount is enough for: with short business details, with a big PDF or website, and to 30-second voice notes */
export function aboutReplies(rupees: number) {
  const t = tokensFor(rupees);
  const count = (r: { input: number; output: number }) => Math.floor(Math.min(t.input / r.input, t.output / r.output) / 10) * 10;
  return { short: count(ONE_REPLY.short), long: count(ONE_REPLY.long), voice: count(ONE_REPLY.voice) };
}

/** A whole number of rupees from the least amount, or what is wrong. There is no most: only the balance limits it. */
export function readTokenRupees(raw: unknown): number | string {
  const n = typeof raw === "number" || (typeof raw === "string" && raw.trim()) ? Number(raw) : NaN;
  if (!Number.isInteger(n) || !Number.isSafeInteger(n * 10_000)) return "Enter a whole amount in rupees";
  return n < MIN_TOKEN_RUPEES ? `The least you can use is ₹${MIN_TOKEN_RUPEES}` : n;
}
