/* eslint-disable @typescript-eslint/no-explicit-any */
/** Payment messages made with an "Order details" template: remembered when sent, marked as paid by the webhook. */
import PaymentRequest from "../models/PaymentRequest";

const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");

/** Call after a template was sent. Does nothing for templates without a payment, and never throws: the message is already out. */
export async function rememberPayment(userId: string, phoneNumberId: string, phone: string, templateName: string, components: any[]) {
  const order = components.find((c) => c?.sub_type === "order_details")?.parameters?.[0]?.action?.order_details;
  if (!order) return;
  await PaymentRequest.create({ userId, phoneNumberId, phone: digits(phone), reference: order.reference_id, templateName, amount: order.total_amount.value })
    .catch((e: any) => console.error("[payment request] not saved:", order.reference_id, e?.message));
}

/** The newest payment message this person got from this number */
export async function latestReference(userId: string, phoneNumberId: string, phone: string): Promise<string | null> {
  const last: any = await PaymentRequest.findOne({ userId, phoneNumberId, phone: digits(phone) }).sort({ createdAt: -1 }).select("reference").lean();
  return last?.reference || null;
}

/** Takes the payment news out of the webhook's statuses and returns the rest: a failed payment is not a failed message. */
export async function takePaymentNews(statuses: any[] | undefined): Promise<any[]> {
  const list = statuses || [];
  for (const s of list.filter((x) => x?.type === "payment")) {
    try {
      const reference = String(s.payment?.reference_id || ""), result = String(s.payment?.transaction?.status || "");
      if (!reference) continue;
      if (s.status === "captured") {
        const at = s.timestamp ? new Date(Number(s.timestamp) * 1000) : new Date();
        const p: any = await PaymentRequest.findOneAndUpdate({ reference, status: { $ne: "PAID" } }, { $set: { status: "PAID", paidAt: at, transactionId: String(s.payment?.transaction?.id || "") } }).lean();
        if (p) {
          const { addAlert } = await import("./alerts");
          await addAlert([p.userId], { key: `payment:${reference}`, kind: "message", level: "good", title: "Payment received", text: `+${p.phone} paid ₹${(p.amount / 100).toLocaleString("en-IN")} (${p.templateName}).`, link: "/chat" });
        }
      } else if (s.status === "failed" || result === "failed") await PaymentRequest.updateOne({ reference, status: "PENDING" }, { $set: { status: "FAILED" } });
    } catch (e: any) {
      console.error("[payment request] webhook:", e?.message);
    }
  }
  return list.filter((x) => x?.type !== "payment");
}
