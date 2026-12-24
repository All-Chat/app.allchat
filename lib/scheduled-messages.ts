/* eslint-disable @typescript-eslint/no-explicit-any */
/** "Send later" in Live Chat. Sent by the chat follow-up worker. */
import ScheduledMessage from "@/models/ScheduledMessage";
import User from "@/models/User";
import { addAlert } from "@/lib/alerts";
import { numbersOf } from "@/lib/chat-scope";
import { chatWindowEnd } from "@/lib/chat-window";
import { sendTextForUser } from "@/lib/integrations/server";

const STUCK_MS = 5 * 60_000;

async function failed(job: any, error: string) {
  await ScheduledMessage.updateOne({ _id: job._id }, { $set: { status: "failed", error } });
  await addAlert(
    [job.createdBy || job.userId],
    { key: `later:${job._id}`, kind: "message", title: `Your planned message to +${job.phone} was not sent`, text: error, link: "/chat" },
    { whatsapp: false },
  );
}

/** Sends one message that is due. Returns 0 when nothing is waiting. */
export async function sendOneScheduled(): Promise<number> {
  const now = new Date();
  const job: any = await ScheduledMessage.findOneAndUpdate(
    { status: "pending", sendAt: { $lte: now } },
    { $set: { status: "sending", startedAt: now } },
    { sort: { sendAt: 1 }, returnDocument: "after" },
  ).lean();
  if (!job) {
    // The worker stopped in the middle: never send it a second time
    const stuck: any = await ScheduledMessage.findOne({ status: "sending", startedAt: { $lt: new Date(Date.now() - STUCK_MS) } }).lean();
    if (stuck) await failed(stuck, "The server stopped while sending. Please check the chat before you send it again.");
    return stuck ? 1 : 0;
  }
  try {
    const owner: any = await User.findById(job.userId).select("accountStatus whatsappPhoneNumberId whatsappAccessToken wabaId whatsappNumbers").lean();
    if (!owner || owner.accountStatus === "suspended" || !numbersOf(owner).some((n) => n.phoneNumberId === job.phoneNumberId)) throw new Error("This WhatsApp number is no longer connected.");
    if (!(await chatWindowEnd(job.phoneNumberId, job.phone))) throw new Error("The customer had not written in the last 24 hours, so WhatsApp only allows a template.");
    await sendTextForUser({ userId: job.userId, to: job.phone, text: job.text, phoneNumberId: job.phoneNumberId, source: "chat-later" });
  } catch (e: any) {
    await failed(job, String(e?.message || "WhatsApp did not accept it").slice(0, 300));
    return 1;
  }
  await ScheduledMessage.updateOne({ _id: job._id }, { $set: { status: "sent" } });
  return 1;
}
