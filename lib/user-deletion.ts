/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Deleting an account, with or without its data, and bringing it back with the same id.
 *  - Only the account: everything else stays, and the account itself is kept in DeletedUser to restore it.
 *  - All data: every document of that user in AllChat's database is removed as well. Nothing at Meta is touched.
 */
import mongoose from "mongoose";
import User from "@/models/User";
import DeletedUser from "@/models/DeletedUser";
import ActivityLog from "@/models/ActivityLog";
import { logActivity } from "@/lib/activity";
import { stopAutoPay } from "@/lib/autopay";
import { handOverTeam } from "@/lib/shared-numbers";
import { hashPassword, passwordProblem } from "@/lib/passwords";

export class DeletionError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

const db = () => {
  const d = mongoose.connection.db;
  if (!d) throw new Error("No database connection.");
  return d;
};
/** Some collections save the user's id as text, others as an ObjectId */
const idForms = (id: string) => ({ $in: [id, new mongoose.Types.ObjectId(id)] as any[] });

/** Never removed with a user's data: accounts themselves and our own list of deletions */
const KEEP = ["users", "deletedusers"];
/** Team data, saved under the main account's team id instead of a user id */
const TEAM: Record<string, string> = { chatnotes: "tenantId", quickreplies: "tenantId", chattransfers: "tenantId", autoassignments: "tenantId", teammessages: "teamId", teammessagemedias: "teamId" };

/** Nothing may be sent for an account that is gone. A restored user finds these paused and can start them again. */
async function stopSending(userId: string) {
  const of = { userId: idForms(userId) };
  const stop = (name: string, from: string[], to: string) => db().collection(name).updateMany({ ...of, status: { $in: from } }, { $set: { status: to } });
  await Promise.all([
    stop("campaigns", ["running", "scheduled"], "paused"),
    stop("dripcampaigns", ["active"], "paused"),
    stop("sheetcampaigns", ["running", "scheduled"], "stopped"),
    stop("telegrambroadcasts", ["scheduled", "sending"], "stopped"),
    stop("socialposts", ["scheduled"], "draft"),
    stop("scheduledmessages", ["pending"], "cancelled"),
  ]);
}

/** Removes the account. The copy is saved first, so a failure can never lose it. */
export async function removeAccount(userId: string, opts: { mode: "user" | "all"; by: string; message: string }) {
  const account: any = await User.collection.findOne({ _id: new mongoose.Types.ObjectId(userId) });
  if (!account) throw new DeletionError("User not found", 404);

  if (opts.mode === "all") {
    const subs = account.isTenant && account.tenantId ? await User.countDocuments({ parentTenantId: account.tenantId }) : 0;
    if (subs) throw new DeletionError(`This account has ${subs} sub-user${subs === 1 ? "" : "s"}. Delete them first, then delete this account with all data.`);
    const customers = await User.countDocuments({ resellerId: userId });
    if (customers) throw new DeletionError(`This reseller still has ${customers} customer${customers === 1 ? "" : "s"}. Delete them first, then delete this account with all data.`);
  }

  // Nobody may pay for an account that is gone
  if (!(await stopAutoPay(userId))) throw new DeletionError("This client's auto-pay could not be stopped at Razorpay. Please try again in a minute.", 502);

  await DeletedUser.updateOne(
    { userId },
    { $set: { name: account.name, mode: opts.mode, account, wipe: "", wipeError: "", removed: 0, deletedBy: opts.by, deletedAt: new Date() } },
    { upsert: true }
  );
  await stopSending(userId);
  if (account.parentTenantId) await handOverTeam(account);
  // Logged before deleting, so the event is still linked to the right reseller
  await logActivity({ userId, type: "user_deleted", status: "info", actorName: opts.by, message: opts.message });
  await User.deleteOne({ _id: userId });
  if (opts.mode === "all") startWipe(userId);
}

// ------------------------------ Removing the data ------------------------------

const wiping = new Set<string>();

/** Large accounts take minutes, so this goes on after the answer. The list shows how it went. */
export function startWipe(userId: string) {
  if (wiping.has(userId)) return;
  wiping.add(userId);
  void (async () => {
    try {
      await DeletedUser.updateOne({ userId }, { $set: { mode: "all", wipe: "running", wipeError: "" } });
      const removed = await wipeData(userId);
      await DeletedUser.updateOne({ userId }, { $set: { wipe: "done", account: null }, $inc: { removed } });
    } catch (e: any) {
      console.error("[Delete user] removing data failed:", e);
      await DeletedUser.updateOne({ userId }, { $set: { wipe: "failed", wipeError: String(e?.message || "Unknown error").slice(0, 300) } }).catch(() => {});
    } finally {
      wiping.delete(userId);
    }
  })();
}

/** Safe to run again after a failure: what hangs on other documents goes first, those documents last. */
export async function wipeData(userId: string): Promise<number> {
  if (!mongoose.isValidObjectId(userId) || String(userId).length !== 24) throw new Error("Bad user id.");
  if (await User.exists({ _id: userId })) throw new Error("This user exists, so its data is not removed.");
  const saved: any = await DeletedUser.findOne({ userId }).lean();
  const account: any = saved?.account || {};
  const of = { userId: idForms(userId) };
  let removed = 0;
  const drop = async (name: string, filter: any) => {
    removed += (await db().collection(name).deleteMany(filter)).deletedCount || 0;
  };
  const idsOf = async (name: string) => (await db().collection(name).find(of, { projection: { _id: 1 } }).toArray()).map((d) => d._id);

  // Documents that only point to a campaign or a QR code of this user
  const [campaigns, qrs] = await Promise.all([idsOf("campaigns"), idsOf("smartqrs")]);
  if (campaigns.length) {
    await drop("campaignstats", { _id: { $in: campaigns } });
    await drop("trackedlinks", { campaignId: { $in: campaigns } });
  }
  if (qrs.length) for (const name of ["smartqrcodes", "smartqrcustomers", "smartqrevents"]) await drop(name, { qr: { $in: qrs } });

  // Team data, unless the account was part of someone else's team
  if (!account.parentTenantId) {
    const teams = [userId];
    const own = String(account.tenantId || "");
    if (own && !(await User.exists({ $or: [{ tenantId: own }, { parentTenantId: own }] }))) teams.push(own);
    for (const [name, field] of Object.entries(TEAM)) await drop(name, { [field]: { $in: teams } });
  }

  // Chat switches belong to a number: keep them if another account uses the same number
  const numbers = [...new Set([account.whatsappPhoneNumberId, ...(account.whatsappNumbers || []).map((n: any) => n.whatsappPhoneNumberId)].filter(Boolean).map(String))];
  for (const id of numbers) {
    if (!(await User.exists({ $or: [{ whatsappPhoneNumberId: id }, { "whatsappNumbers.whatsappPhoneNumberId": id }] }))) await drop("chatsettings", { phoneNumberId: id });
  }

  await db().collection("sendworkers").updateMany({ userIds: userId }, { $pull: { userIds: userId } } as any);
  await drop("jobs", { "data.userId": idForms(userId) });
  await drop("caches", { key: { $regex: userId } });

  // Everything saved under the user's id, in every collection. Campaigns and QR codes last (see above).
  const all = (await db().listCollections({}, { nameOnly: false }).toArray()).filter((c: any) => c.type !== "view" && !c.name.startsWith("system.") && !KEEP.includes(c.name)).map((c) => c.name);
  const last = ["campaigns", "smartqrs"];
  for (const name of [...all.filter((n) => !last.includes(n)), ...last]) {
    // The note that the account was deleted stays
    await drop(name, name === "activitylogs" ? { ...of, type: { $ne: "user_deleted" } } : of);
  }
  return removed;
}

// ------------------------------ List and restore ------------------------------

export type DeletedRow = { userId: string; name: string; deletedAt: string; deletedBy: string; complete: boolean; wipe: "" | "running" | "failed"; wipeError: string };

export async function listDeleted(): Promise<DeletedRow[]> {
  const saved: any[] = await DeletedUser.find().select("-account").sort({ deletedAt: -1 }).lean();
  const rows: DeletedRow[] = saved
    .filter((d) => d.wipe !== "done")
    .map((d) => {
      const stopped = d.mode === "all" && !wiping.has(d.userId); // e.g. AllChat was restarted halfway
      return { userId: d.userId, name: d.name, deletedAt: new Date(d.deletedAt).toISOString(), deletedBy: d.deletedBy, complete: true, wipe: d.mode === "all" ? (stopped ? "failed" : "running") : "", wipeError: d.wipeError || (stopped ? "It stopped before it was finished." : "") };
    });

  // Deleted before accounts were kept: only the id and name are known, from the activity log
  const known = new Set(saved.map((d) => d.userId));
  const logs: any[] = await ActivityLog.find({ type: "user_deleted" }).sort({ createdAt: -1 }).limit(500).lean();
  const old = logs.filter((l) => mongoose.isValidObjectId(l.userId) && !known.has(l.userId));
  const alive = new Set((await User.find({ _id: { $in: old.map((l) => l.userId) } }).select("_id").lean()).map((u: any) => String(u._id)));
  for (const l of old) {
    if (alive.has(l.userId) || known.has(l.userId)) continue;
    known.add(l.userId);
    rows.push({ userId: l.userId, name: l.userName || "", deletedAt: new Date(l.createdAt).toISOString(), deletedBy: l.actorName || "", complete: false, wipe: "", wipeError: "" });
  }
  return rows;
}

/** Creates the account again under its old id, so all its data belongs to it again. */
export async function restoreAccount(userId: string, body: { name?: unknown; password?: unknown }, by: string) {
  if (!mongoose.isValidObjectId(userId)) throw new DeletionError("User not found", 404);
  const name = String(body.name || "").trim();
  const password = String(body.password || "");
  if (!name || !password) throw new DeletionError("Username and password are required");
  const weak = passwordProblem(password);
  if (weak) throw new DeletionError(weak);
  if (await User.exists({ _id: userId })) throw new DeletionError("This user is already back.");
  if (await User.exists({ name })) throw new DeletionError("Username already exists");

  const saved: any = await DeletedUser.findOne({ userId }).lean();
  if (saved?.mode === "all") throw new DeletionError("The data of this user was removed, so it can't be restored.");
  const hashed = await hashPassword(password);
  const notes: string[] = [];

  if (saved?.account) {
    const a = saved.account;
    if (a.parentTenantId && !(await User.exists({ tenantId: a.parentTenantId, isTenant: true }))) throw new DeletionError("This was a sub-user, and its main account is deleted too. Restore the main account first.");
    const ids = (a.whatsappNumbers || []).map((n: any) => n.whatsappPhoneNumberId).filter(Boolean);
    if (ids.length && (await User.exists({ "whatsappNumbers.whatsappPhoneNumberId": { $in: ids } }))) notes.push("One of its WhatsApp numbers is now also in another account. Remove it from one of them.");
    // The old two-factor code is dropped: the admin gives a new password
    // The user above may be gone, or have moved: take its place in the tree from there
    const manager: any = a.managerId ? await User.findOne({ _id: a.managerId, parentTenantId: a.parentTenantId }).select("managerPath").lean() : null;
    a.managerId = manager ? String(manager._id) : null;
    a.managerPath = manager ? [...(manager.managerPath || []), String(manager._id)] : [];
    const { twoFactor: _old, ...rest } = a;
    void _old;
    await User.collection.insertOne({ ...rest, _id: new mongoose.Types.ObjectId(userId), name, password: hashed, updatedAt: new Date() });
  } else {
    const log: any = await ActivityLog.findOne({ type: "user_deleted", userId }).sort({ createdAt: -1 }).lean();
    if (!log) throw new DeletionError("User not found", 404);
    await User.create({ _id: userId, name, password: hashed, ...(log.resellerId && log.resellerId !== userId ? { resellerId: log.resellerId } : {}) });
    notes.push("It was deleted before AllChat kept a copy, so set its balance, plan and WhatsApp numbers again.");
  }
  await DeletedUser.deleteOne({ userId });
  await logActivity({ userId, type: "user_created", status: "success", actorName: by, message: `Account ${name} restored by ${by}` });
  return { name, note: notes.join(" ") };
}
