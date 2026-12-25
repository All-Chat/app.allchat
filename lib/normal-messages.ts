/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Charging a message without a template: from a workflow, a form, the AI, or typed in Live Chat. Price and free messages
 * are set for each account in Admin Panel → Normal messages. Called after WhatsApp took the message.
 */
import Transaction from "@/models/Transaction";
import User from "@/models/User";
import { Cache } from "@/lib/queue";

export async function chargeNormalMessage(userId: string, phone: string, description = "Outgoing Message Charge", more: Record<string, unknown> = {}): Promise<number> {
  try {
    // Counted in the same step, so two messages at one moment can't both take the last free one
    const user: any = await User.findOneAndUpdate({ _id: userId }, { $inc: { outgoingMessagesSent: 1 } }, { returnDocument: "before" })
      .select("outgoingMessageBillingEnabled pricePerOutgoingMessage freeOutgoingMessages outgoingMessagesSent parentTenantId")
      .lean();
    if (!user) return 0;
    let enabled = !!user.outgoingMessageBillingEnabled;
    let price = Number(user.pricePerOutgoingMessage || 0);
    let payerId: any = user._id;
    let source = "self";
    if (user.parentTenantId) {
      // A team member pays from the main account; without a price of its own, at the price of the main account
      const parent: any = await User.findOne({ tenantId: user.parentTenantId }).select("outgoingMessageBillingEnabled pricePerOutgoingMessage").lean();
      if (parent) {
        payerId = parent._id;
        source = enabled ? "self (sub-user own)" : "parent (fallback)";
        if (!enabled) {
          enabled = !!parent.outgoingMessageBillingEnabled;
          price = Number(parent.pricePerOutgoingMessage || 0);
        }
      }
    }
    if (!enabled) return 0;

    const free = Number(user.freeOutgoingMessages || 0);
    const sent = Number(user.outgoingMessagesSent || 0);
    const isFree = free > 0 && sent < free;
    if (!isFree && price <= 0) return 0;
    if (!isFree) await User.updateOne({ _id: payerId }, { $inc: { balance: -price } });
    await Transaction.create({
      userId: payerId,
      type: "debit",
      amount: isFree ? 0 : price,
      description: isFree ? `${description} (FREE — quota ${sent + 1}/${free})` : description,
      status: "success",
      createdAt: new Date(),
      metadata: { phone, source, ...(isFree ? { free: true } : { paid: true }), quotaUsed: sent + 1, quotaTotal: free, ...more },
    });
    await Cache.deleteMany({ key: { $in: [`billing:${payerId}`, `dashboard:${payerId}`] } }).catch(() => {});
    return isFree ? 0 : price;
  } catch (e: any) {
    // The message is already with the customer: a problem here must not look like it was not sent
    console.error("[normal messages] charge:", e?.message);
    return 0;
  }
}
