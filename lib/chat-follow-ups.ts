/* eslint-disable @typescript-eslint/no-explicit-any */
/** Workflow follow-ups: a message to someone who stopped answering. Done by the follow-up worker. */
import Message from '@/models/Message';
import Session from '@/models/Session';
import { Job } from '@/lib/queue';

const META_API_VERSION = process.env.WHATSAPP_GRAPH_API_VERSION || 'v21.0';

/** Sends one that is due. Returns 0 when nothing is waiting. */
export async function sendOneFollowUp(): Promise<number> {
  const job = await Job.findOneAndUpdate(
    {
      queue: 'workflow-inactivity',
      status: 'pending',
      $expr: {
        $lt: [
          { $add: ['$createdAt', { $multiply: [{ $ifNull: ['$data.delaySeconds', 30] }, 1000] }] },
          new Date(),
        ],
      },
    },
    { $set: { status: 'processing', lockedAt: new Date() } },
    { sort: { createdAt: 1 }, returnDocument: 'after' },
  ).lean();

  if (!job) return 0;

  try {
    const data = job.data;
    const session = await Session.findOne({ phone: data.phone, userId: data.userId });
    if (session?.formId) {
      await Job.deleteOne({ _id: job._id });
    } else if (data.sentCount < data.repeatCount) {
      const response = await fetch(`https://graph.facebook.com/${META_API_VERSION}/${data.phoneNumberId}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${data.accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: data.phone,
          type: 'text',
          text: { body: data.message, preview_url: true },
        }),
      });
      if (!response.ok) {
        const errorText = await response.text().catch(() => 'Unknown Meta API error');
        throw new Error(`Inactivity message failed (${response.status}): ${errorText.slice(0, 500)}`);
      }
      const responseData: any = await response.json().catch(() => ({}));
      await Message.create({
        userId: data.userId,
        phone: data.phone,
        text: data.message,
        direction: 'out',
        messageType: 'text',
        status: 'sent',
        whatsappMessageId: responseData?.messages?.[0]?.id,
        whatsappPhoneNumberId: data.phoneNumberId,
      });
      if (data.sentCount + 1 < data.repeatCount) {
        await Job.create({
          queue: 'workflow-inactivity',
          name: 'send-inactivity-message',
          data: { ...data, sentCount: data.sentCount + 1 },
          status: 'pending',
          createdAt: new Date(),
        });
      }
      await Job.deleteOne({ _id: job._id });
    } else {
      await Job.deleteOne({ _id: job._id });
    }
  } catch (err: any) {
    console.error('[workflow-inactivity] job failed:', err?.message || err);
    await Job.updateOne(
      { _id: job._id },
      { $set: { status: 'failed', error: err?.message || 'Inactivity worker error' }, $unset: { lockedAt: 1 } },
    );
  }
  return 1;
}
