/* eslint-disable @typescript-eslint/no-explicit-any */
/** Balance and AI tokens that the AllChat admin gives to an account or takes back (Admin Panel → Balance and prices). */
import Transaction from "@/models/Transaction";
import User from "@/models/User";

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Takes money back, never more than there is (null). What the admin gave by hand gets smaller in the history, newest first:
 * ₹1,000 given and ₹500 taken back shows as one line of ₹500. Money that was paid online or came from a reseller is never
 * changed there, so the part that is more than the admin gave is a line of its own.
 */
export async function takeBackBalance(userId: string, amount: number): Promise<{ balance: number; hidden: number; own: number } | null> {
  const after: any = await User.findOneAndUpdate({ _id: userId, balance: { $gte: amount } }, [{ $set: { balance: { $round: [{ $subtract: ["$balance", amount] }, 2] } } }], { returnDocument: "after", updatePipeline: true }).select("balance").lean();
  if (!after) return null;
  let left = amount;
  try {
    const given: any[] = await Transaction.find({ userId, type: "recharge", status: "success", "metadata.method": "admin" }).sort({ createdAt: -1 }).select("amount").lean();
    for (const line of given) {
      if (left <= 0) break;
      const cut = Math.min(left, line.amount), rest = round2(line.amount - cut);
      const same = { _id: line._id, amount: line.amount }; // changed meanwhile: leave it
      const done = rest > 0 ? (await Transaction.updateOne(same, { $set: { amount: rest } })).modifiedCount : (await Transaction.deleteOne(same)).deletedCount;
      if (done) left = round2(left - cut);
    }
  } catch (e: any) {
    console.error(`[admin wallet] history of ${userId}:`, e?.message);
  }
  const hidden = round2(amount - left);
  if (hidden > 0) await User.updateOne({ _id: userId }, { $inc: { totalRecharged: -hidden } }).catch((e: any) => console.error(`[admin wallet] total of ${userId}:`, e?.message));
  if (left > 0) await Transaction.create({ userId, type: "debit", amount: left, description: "Balance taken back by admin", status: "success", metadata: { method: "admin", newBalance: after.balance } }).catch((e: any) => console.error(`[admin wallet] ₹${left} of ${userId} not in the history:`, e?.message));
  return { balance: after.balance, hidden, own: left };
}
