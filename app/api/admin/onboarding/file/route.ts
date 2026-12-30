/* eslint-disable @typescript-eslint/no-explicit-any */
/** One paper of an onboarding form (AllChat admin only). GET ?id=<form>&key=<question>&download=1 */
import mongoose from "mongoose";
import { fileResponse } from "@/lib/file-response";
import { connectDB } from "@/lib/mongodb";
import { readPaper, type SavedFile } from "@/lib/onboarding-files";
import { adminAccess, adminDenied } from "@/lib/platform-admin-server";
import OnboardingRequest from "@/models/OnboardingRequest";

export async function GET(req: Request) {
  const access = await adminAccess();
  if (access !== "ok") return Response.json(adminDenied(access), { status: 403 });
  const q = new URL(req.url).searchParams, id = q.get("id") || "";
  await connectDB();
  const form: any = mongoose.isValidObjectId(id) ? await OnboardingRequest.findById(id).select("files").lean() : null;
  const file: SavedFile | undefined = form?.files?.find((f: SavedFile) => f.key === q.get("key"));
  const bytes = file && (await readPaper(file).catch(() => null));
  if (!file || !bytes) return new Response("This file was not found.", { status: 404 });
  const res = fileResponse(bytes, file.mime, file.name, q.get("download") === "1");
  res.headers.set("Cache-Control", "private, no-store");
  res.headers.set("X-Content-Type-Options", "nosniff");
  return res;
}
