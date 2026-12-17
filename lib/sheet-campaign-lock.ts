/* eslint-disable @typescript-eslint/no-explicit-any */
// Sheet campaigns are processed by BOTH instrumentation.ts (Next.js process)
// and workers/sheetWorker.ts. Without a lock, two processes read the same
// "already sent" list at the same time and each sends the message, so the
// same number gets it 2-4 times. This lock lets only one process work on a
// campaign at a time.
import SheetCampaign from "../models/SheetCampaign";

// A lock older than this is treated as dead (process crashed mid-run).
const LOCK_TTL_MS = 5 * 60 * 1000;
// While a run is going, keep the lock fresh so long sheets are not stolen.
const HEARTBEAT_MS = 60 * 1000;

/**
 * Atomically claims a running campaign. Returns the fresh campaign document
 * if this process got the lock, or null if another process already holds it.
 */
export async function claimSheetCampaign(campaignId: any): Promise<any | null> {
  const now = new Date();
  return SheetCampaign.findOneAndUpdate(
    {
      _id: campaignId,
      status: "running",
      $or: [
        { processingLockAt: null },
        { processingLockAt: { $exists: false } },
        { processingLockAt: { $lt: new Date(now.getTime() - LOCK_TTL_MS) } },
      ],
    },
    { $set: { processingLockAt: now } },
    { new: true }
  );
}

export async function releaseSheetCampaign(campaignId: any): Promise<void> {
  await SheetCampaign.updateOne({ _id: campaignId }, { $set: { processingLockAt: null } });
}

/**
 * Claims the campaign, runs `fn` with the fresh document, then releases.
 * Does nothing if another process is already working on this campaign.
 */
export async function withSheetCampaignLock(
  campaignId: any,
  fn: (campaign: any) => Promise<void>
): Promise<void> {
  const claimed = await claimSheetCampaign(campaignId);
  if (!claimed) return;

  const heartbeat = setInterval(() => {
    SheetCampaign.updateOne({ _id: campaignId }, { $set: { processingLockAt: new Date() } }).catch(() => {});
  }, HEARTBEAT_MS);

  try {
    await fn(claimed);
  } finally {
    clearInterval(heartbeat);
    await releaseSheetCampaign(campaignId).catch(() => {});
  }
}
