/* eslint-disable @typescript-eslint/no-explicit-any */
/** Admin Panel → Setup → Onboarding forms (AllChat admin only). */
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { removeFiles } from "@/lib/onboarding-files";
import { adminAccess, adminDenied } from "@/lib/platform-admin-server";
import OnboardingRequest from "@/models/OnboardingRequest";

const fail = (message: string, status = 400) => Response.json({ success: false, message }, { status });
async function denied() {
  const access = await adminAccess();
  if (access !== "ok") return Response.json(adminDenied(access), { status: 403 });
  await connectDB();
  return null;
}

export async function GET() {
  const no = await denied();
  if (no) return no;
  // shortcut: only the newest 300 forms are listed, add pages when there are more
  const forms = await OnboardingRequest.find().select("-ip -files.file").sort({ createdAt: -1 }).limit(300).lean();
  return Response.json({ success: true, forms }, { headers: { "Cache-Control": "private, no-store" } });
}

/** { id, done } or { id, remove: true } */
export async function POST(req: Request) {
  const no = await denied();
  if (no) return no;
  const b: any = await req.json().catch(() => ({}));
  if (typeof b?.id !== "string" || !mongoose.isValidObjectId(b.id)) return fail("Form not found", 404);
  if (b.remove === true) {
    const form: any = await OnboardingRequest.findById(b.id).select("files").lean();
    // The papers first: if that fails the form stays, and can be deleted again
    await removeFiles(form?.files || []);
    await OnboardingRequest.deleteOne({ _id: b.id });
  }
  else if (typeof b.done === "boolean") await OnboardingRequest.updateOne({ _id: b.id }, { $set: { done: b.done } });
  else return fail("Nothing to change");
  return Response.json({ success: true });
}
