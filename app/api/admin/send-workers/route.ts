/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Workers of every category (AllChat admin only: 2FA on, login < 12 h).
 * GET                                        all workers, their users and what they do now, and the categories
 * GET ?users=1                               every user (id, name), for the dropdowns
 * POST {action:"create", name, category?, userId?}  create; userId (campaign workers only) = only for that user
 * POST {action:"assign", userId, workerId}   add this worker to the user (a user can have several);
 *                                            workerId null = remove all, back to the shared pool
 * POST {action:"unassign", userId, workerId} remove one worker from the user
 * POST {action:"delete", workerId}           its users go back to the shared pool
 */
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { adminAccess, adminDenied } from "@/lib/platform-admin-server";
import { connectDB } from "@/lib/mongodb";
import { WORK_CATEGORIES, categoryById } from "@/lib/work/categories";
import SendWorker from "@/models/SendWorker";
import User from "@/models/User";
import WorkerBeat from "@/models/WorkerBeat";

export const runtime = "nodejs";

const ONLINE_MS = 30_000;
const isId = (v: any) => typeof v === "string" && mongoose.isValidObjectId(v);
const bad = (message: string, status = 400) => NextResponse.json({ success: false, message }, { status });

async function list() {
  const workers: any[] = await SendWorker.find().sort({ createdAt: 1 }).lean();
  const users: any[] = await User.find({ _id: { $in: workers.flatMap((w) => w.userIds).filter(isId) } }).select("name").lean();
  const names = new Map(users.map((u) => [String(u._id), u.name]));
  // A deleted user must not keep a worker reserved.
  const gone = workers.flatMap((w) => w.userIds).filter((id) => !names.has(id));
  if (gone.length) await SendWorker.updateMany({ userIds: { $in: gone } }, { $pullAll: { userIds: gone } });
  return workers.map((w) => {
    const online = !!w.lastSeenAt && Date.now() - new Date(w.lastSeenAt).getTime() < ONLINE_MS;
    return {
      id: String(w._id),
      name: w.name,
      category: w.category || "campaign",
      users: w.userIds.filter((id: string) => names.has(id)).map((id: string) => ({ id, name: names.get(id) })),
      online,
      starting: !w.lastSeenAt && Date.now() - new Date(w.createdAt).getTime() < ONLINE_MS,
      currentCampaign: online ? w.currentCampaign || "" : "",
    };
  });
}

/** Each category: its built-in workers and whether its program is running. */
async function categories() {
  const beats: any[] = await WorkerBeat.find().lean();
  const byId = new Map(beats.map((b) => [b._id, b]));
  const today = new Date().toISOString().slice(0, 10);
  return WORK_CATEGORIES.map(({ id, label, about, builtIn, maxExtra, program }) => {
    const b = byId.get(id);
    const online = !!b?.at && Date.now() - new Date(b.at).getTime() < ONLINE_MS;
    return { id, label, about, maxExtra, program, online, builtIn: online ? b.builtIn : builtIn, busy: online ? b.busy : 0, doneToday: b?.day === today ? b.done : 0 };
  });
}

const everything = async () => {
  const [workers, cats] = await Promise.all([list(), categories()]);
  return NextResponse.json({ success: true, workers, categories: cats });
};

async function assign(userId: string, workerId: string | null) {
  if (workerId) await SendWorker.updateOne({ _id: workerId }, { $addToSet: { userIds: userId } });
  else await SendWorker.updateMany({ userIds: userId }, { $pull: { userIds: userId } });
}

export async function GET(req: Request) {
  const access = await adminAccess();
  if (access !== "ok") return NextResponse.json(adminDenied(access), { status: 403 });
  await connectDB();
  if (new URL(req.url).searchParams.get("users")) {
    const users: any[] = await User.find().select("name").sort({ name: 1 }).lean();
    return NextResponse.json({ success: true, users: users.map((u) => ({ id: String(u._id), name: u.name || "No name" })) });
  }
  return everything();
}

export async function POST(req: Request) {
  const access = await adminAccess();
  if (access !== "ok") return NextResponse.json(adminDenied(access), { status: 403 });
  try {
    await connectDB();
    const { action, name, userId, workerId, category = "campaign" } = await req.json().catch(() => ({}));

    if (action !== "delete" && (action !== "create" || userId)) {
      if (!isId(userId) || !(await User.exists({ _id: userId }))) return bad("User not found", 404);
    }
    if (action === "delete" || action === "unassign" || (action === "assign" && workerId !== null)) {
      if (!isId(workerId) || !(await SendWorker.exists({ _id: workerId }))) return bad("Worker not found", 404);
    }
    if (action === "assign" && workerId && (await SendWorker.exists({ _id: workerId, category: { $nin: ["campaign", null] } }))) return bad("Only campaign workers can be kept for one user. The others work for everyone.");

    if (action === "create") {
      const clean = String(name || "").replace(/\s+/g, " ").trim();
      if (clean.length < 2 || clean.length > 40) return bad("Enter a worker name of 2 to 40 letters.");
      const cat = categoryById(category);
      if (!cat) return bad("Choose what the worker does.");
      if (userId && cat.id !== "campaign") return bad("Only campaign workers can be kept for one user. The others work for everyone.");
      const same = cat.id === "campaign" ? { category: { $in: ["campaign", null] } } : { category: cat.id };
      if ((await SendWorker.countDocuments(same)) >= cat.maxExtra) return bad(`You can add up to ${cat.maxExtra} "${cat.label}" workers. Delete one you don't use.`);
      try {
        const w = await SendWorker.create({ name: clean, nameKey: clean.toLowerCase(), category: cat.id });
        if (userId) await assign(userId, String(w._id));
      } catch (e: any) {
        if (e?.code === 11000) return bad("A worker with this name already exists.", 409);
        throw e;
      }
    } else if (action === "assign") {
      await assign(userId, workerId);
    } else if (action === "unassign") {
      await SendWorker.updateOne({ _id: workerId }, { $pull: { userIds: userId } });
    } else if (action === "delete") {
      await SendWorker.deleteOne({ _id: workerId });
    } else return bad("Unknown action");

    return everything();
  } catch (e: any) {
    console.error("[send-workers]", e?.message || e);
    return bad("Something went wrong. Please try again.", 500);
  }
}
