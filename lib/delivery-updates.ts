/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Sent / delivered / read / failed updates from WhatsApp. The webhook only stores them
 * (storeDeliveryUpdates); the delivery worker saves them in groups (saveDeliveryUpdates).
 */
import { randomUUID } from "crypto";
import Campaign from "@/models/Campaign";
import CampaignReport from "@/models/CampaignReport";
import Message from "@/models/Message";
import StatusUpdate from "@/models/StatusUpdate";
import Transaction from "@/models/Transaction";
import User from "@/models/User";
import { emitEvent } from "@/lib/integrations/server";

const GROUP = 300;
/** A group whose worker stopped half-way is taken again after this. */
const TAKEN_MS = 60_000;
/** An update can arrive before the message itself is saved: look again after these waits. */
const WAITS_MS = [2_000, 5_000, 15_000, 60_000];

/** What a report may be now for each new status, so a late "delivered" never replaces "read". */
const FROM: Record<string, string[]> = {
  sent: ["pending", "queued"],
  delivered: ["pending", "queued", "sent"],
  read: ["pending", "queued", "sent", "delivered"],
  failed: ["pending", "queued", "sent"],
};
const ORDER = ["sent", "delivered", "read", "failed"];

/** Called by the webhook with Meta's `statuses`. */
export async function storeDeliveryUpdates(userId: any, statuses: any[]) {
  const docs = (statuses || [])
    .filter((s) => s?.id && ORDER.includes(s.status))
    .map((s) => ({
      userId: String(userId),
      wamid: String(s.id),
      status: s.status,
      phone: String(s.recipient_id || ""),
      at: s.timestamp ? new Date(parseInt(s.timestamp) * 1000) : new Date(),
      ...(s.errors?.length ? { metaErrors: s.errors } : {}),
    }));
  if (docs.length) await StatusUpdate.insertMany(docs, { ordered: false });
}

async function take(): Promise<{ token: string; rows: any[] }> {
  const now = new Date();
  const free = { notBefore: { $lte: now }, $or: [{ takenBy: null }, { takenAt: { $lt: new Date(now.getTime() - TAKEN_MS) } }] };
  const found: any[] = await StatusUpdate.find(free).sort({ notBefore: 1 }).limit(GROUP).select("_id").lean();
  if (!found.length) return { token: "", rows: [] };
  const token = randomUUID();
  await StatusUpdate.updateMany({ _id: { $in: found.map((f) => f._id) }, ...free }, { $set: { takenBy: token, takenAt: now } });
  return { token, rows: await StatusUpdate.find({ takenBy: token }).lean() };
}

const failText = (errors: any[] | undefined) =>
  [errors?.[0]?.code ? `(${errors[0].code})` : "", errors?.[0]?.title || errors?.[0]?.message || "Failed", errors?.[0]?.error_data?.details || ""]
    .filter(Boolean)
    .join(" ")
    .slice(0, 1000);

/** Saves one group. Returns how many updates it handled. */
export async function saveDeliveryUpdates(onWork?: (working: boolean) => void): Promise<number> {
  const { token, rows } = await take();
  if (!rows.length) return 0;
  onWork?.(true);
  try {
    rows.sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
    const ids = [...new Set(rows.map((r) => r.wamid))];
    const [messages, reports]: [any[], any[]] = await Promise.all([
      Message.find({ whatsappMessageId: { $in: ids } }).select("whatsappMessageId userId").lean(),
      CampaignReport.find({ sentWamid: { $in: ids } }).select("sentWamid").lean(),
    ]);
    // A number can be in several dashboards: the one that sent the message hears about it
    const senderOf = new Map(messages.map((m) => [m.whatsappMessageId, m.userId]));
    const haveMessage = new Set(messages.map((m) => m.whatsappMessageId));
    const reportOf = new Map(reports.map((r) => [r.sentWamid, r._id]));

    const messageOps: any[] = [];
    const reportOps: any[] = [];
    const failed: any[] = [];
    for (const r of rows) {
      if (r.status === "delivered" || r.status === "read")
        messageOps.push({
          updateOne: {
            filter: { whatsappMessageId: r.wamid, ...(r.status === "delivered" ? { status: { $ne: "read" } } : {}) },
            update: { $set: { status: r.status, error: null } },
          },
        });
      else if (r.status === "failed")
        messageOps.push({
          updateOne: { filter: { whatsappMessageId: r.wamid }, update: { $set: { status: "failed", error: failText(r.metaErrors), errorCode: r.metaErrors?.[0]?.code ?? null } } },
        });

      const reportId = reportOf.get(r.wamid);
      if (!reportId) continue;
      if (r.status === "failed") failed.push({ ...r, reportId });
      else {
        reportOps.push({ updateOne: { filter: { _id: reportId, status: { $in: FROM[r.status] } }, update: { $set: { status: r.status, error: null } } } });
        // The time is kept by itself: "delivered" can come after "read", and both after the answer
        const time = r.status === "delivered" ? "deliveredAt" : r.status === "read" ? "readAt" : "";
        if (time) reportOps.push({ updateOne: { filter: { _id: reportId, [time]: null }, update: { $set: { [time]: r.at } } } });
      }
    }
    await Promise.all([
      messageOps.length ? Message.bulkWrite(messageOps) : null,
      reportOps.length ? CampaignReport.bulkWrite(reportOps) : null,
    ]);
    for (const f of failed) await markFailed(f);

    // Connected apps hear about each update once
    for (const r of rows)
      if (!r.tries)
        emitEvent(senderOf.get(r.wamid) || r.userId, "message.status", {
          messageId: r.wamid,
          phone: r.phone,
          status: r.status,
          error: r.status === "failed" ? r.metaErrors?.[0]?.title || r.metaErrors?.[0]?.message || "Failed" : null,
          at: new Date(r.at).toISOString(),
        });

    // No message yet, or (once more, to be sure) no campaign report yet
    const again = rows.filter((r) => (!haveMessage.has(r.wamid) && r.tries < WAITS_MS.length) || (!reportOf.has(r.wamid) && r.tries === 0));
    const againIds = new Set(again.map((r) => String(r._id)));
    if (again.length)
      await StatusUpdate.bulkWrite(
        again.map((r) => ({
          updateOne: { filter: { _id: r._id }, update: { $set: { takenBy: null, takenAt: null, tries: r.tries + 1, notBefore: new Date(Date.now() + WAITS_MS[r.tries]) } } },
        })) as any,
      );
    await StatusUpdate.deleteMany({ _id: { $in: rows.filter((r) => !againIds.has(String(r._id))).map((r) => r._id) }, takenBy: token });
    return rows.length;
  } finally {
    onWork?.(false);
  }
}

/** Marks a campaign message as failed and gives the money back. Only the first time. */
async function markFailed(u: any) {
  const errorText = u.metaErrors?.[0]?.message || "Failed";
  const before: any = await CampaignReport.findOneAndUpdate(
    { _id: u.reportId, status: { $in: FROM.failed } },
    { $set: { status: "failed", error: errorText } },
    { returnDocument: "before" },
  ).lean();
  if (before?.status !== "sent") return;

  const campaign: any = await Campaign.findById(before.campaignId).select("pricePerMessage userId name templateName").lean();
  if (!campaign) return;
  const amount = Number(before.chargedAmount) || Number(campaign.pricePerMessage || 0);
  if (amount <= 0) return;

  let payerId = campaign.userId;
  const owner: any = await User.findById(campaign.userId).select("parentTenantId").lean();
  if (owner?.parentTenantId) {
    const parent: any = await User.findOne({ tenantId: owner.parentTenantId }).select("_id").lean();
    if (parent) payerId = parent._id;
  }
  await User.updateOne({ _id: payerId }, { $inc: { balance: amount } });
  await Campaign.updateOne({ _id: campaign._id }, { $inc: { totalDeducted: -amount } });
  await CampaignReport.updateOne({ _id: before._id }, { $set: { charged: false, chargedAmount: 0 } });
  await Transaction.create({
    userId: payerId,
    type: "refund",
    amount,
    description: "Refund: Message failed to deliver",
    status: "success",
    createdAt: new Date(),
    metadata: { campaignName: campaign.name, templateName: campaign.templateName, phone: before.phone, wamid: u.wamid, reason: errorText },
  });
}
