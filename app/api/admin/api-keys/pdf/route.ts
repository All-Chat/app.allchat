/* eslint-disable @typescript-eslint/no-explicit-any */
/** The guide with the token in it (AllChat admin only): ?ids=one → a PDF, ?ids=one,two → a zip with one PDF per key. */
import JSZip from "jszip";
import mongoose from "mongoose";
import { guideFile } from "@/lib/api-guide-files";
import { connectDB } from "@/lib/mongodb";
import { adminAccess, adminDenied } from "@/lib/platform-admin-server";
import ApiKey from "@/models/ApiKey";
import User from "@/models/User";

export const runtime = "nodejs";
export const maxDuration = 120;
const MOST = 50;

const fail = (message: string, status = 400) => Response.json({ success: false, message }, { status });
const send = (body: Uint8Array, name: string, type: string) =>
  new Response(new Uint8Array(body), { headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "private, no-store" } });

export async function GET(req: Request) {
  const access = await adminAccess();
  if (access !== "ok") return Response.json(adminDenied(access), { status: 403 });
  await connectDB();
  const ids = [...new Set((new URL(req.url).searchParams.get("ids") || "").split(",").filter((x) => mongoose.isValidObjectId(x)))];
  if (!ids.length) return fail("Choose a key first");
  if (ids.length > MOST) return fail(`Choose up to ${MOST} keys at a time`);
  const keys: any[] = await ApiKey.find({ _id: { $in: ids }, revokedAt: null }).select("+secret").lean();
  if (!keys.length) return fail("This key is turned off", 404);
  const users: any[] = await User.find({ _id: { $in: keys.map((k) => k.userId) } }).select("name email loginEmail").lean();

  const files: { name: string; pdf: Buffer }[] = [];
  for (const k of keys) {
    const u = users.find((x) => String(x._id) === String(k.userId));
    const { name, pdf } = await guideFile(k, u, new URL(req.url).origin);
    files.push({ name, pdf });
  }
  if (files.length === 1) return send(files[0].pdf, files[0].name, "application/pdf");
  const zip = new JSZip();
  for (const f of files) zip.file(f.name, f.pdf);
  return send(await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" }), "api-guides.zip", "application/zip");
}
