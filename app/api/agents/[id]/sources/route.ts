import { rightGuard } from "@/lib/rights";
import mongoose from "mongoose";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { MOST_SOURCES, MOST_TEXT, readPdf } from "@/lib/agent-sources";
import { checkLimit, incrementUsage } from "@/lib/limits";
import { readWebsite } from "@/lib/read-website";
import Agent from "@/models/Agent";
import AgentSource from "@/models/AgentSource";

export const maxDuration = 60;
const fail = (error: string, status = 400) => Response.json({ success: false, error }, { status });
type Ctx = { params: Promise<{ id: string }> };

async function mine(ctx: Ctx) {
  const [, session] = await Promise.all([connectDB(), getServerSession(authOptions)]);
  const userId = session?.user?.id;
  const { id } = await ctx.params;
  if (!userId || !mongoose.isValidObjectId(id) || !(await Agent.exists({ _id: id, userId }))) return null;
  return { userId: String(userId), agentId: id };
}
const list = async (who: { userId: string; agentId: string }) =>
  Response.json({ success: true, sources: (await AgentSource.aggregate([{ $match: { agentId: new mongoose.Types.ObjectId(who.agentId), userId: new mongoose.Types.ObjectId(who.userId) } }, { $sort: { createdAt: 1 } }, { $project: { kind: 1, name: 1, url: 1, pages: 1, cut: 1, updatedAt: 1, letters: { $strLenCP: "$text" } } }])) });

export async function GET(_: Request, ctx: Ctx) {
  const who = await mine(ctx);
  return who ? list(who) : fail("Agent not found", 404);
}

/** A PDF as a form with `file`, or { url } for a website. The same website or file name again replaces the old text. */
export async function POST(req: Request, ctx: Ctx) {
  const forbidden = await rightGuard("automation");
  if (forbidden) return forbidden;
  const who = await mine(ctx);
  if (!who) return fail("Agent not found", 404);
  const isFile = String(req.headers.get("content-type")).includes("multipart/");
  let doc: { kind: "pdf" | "web"; name: string; url: string; pages: number; text: string };
  const limit = await checkLimit(who.userId, "aiSources");
  if (!limit.allowed) return fail(limit.message || "Your limit is reached.", 429);
  try {
    if (isFile) {
      const file = (await req.formData()).get("file") as File | null;
      if (!file?.size) return fail("Choose a PDF file");
      if (file.size > 15 * 1024 * 1024) return fail("The PDF is too big. It can have up to 15 MB.");
      const data = new Uint8Array(await file.arrayBuffer());
      if (!Buffer.from(data.subarray(0, 1024)).includes("%PDF-")) return fail("This is not a PDF file");
      doc = { kind: "pdf", name: (file.name || "File.pdf").slice(0, 200), url: "", ...(await readPdf(data)) };
    } else {
      const { url } = await req.json().catch(() => ({}));
      doc = { kind: "web", ...(await readWebsite(String(url || "").slice(0, 500))) };
    }
  } catch (e) {
    return fail((e as Error)?.message || "This could not be read. Please try again.");
  }
  const same = { agentId: who.agentId, userId: who.userId, kind: doc.kind, ...(doc.kind === "web" ? { url: doc.url } : { name: doc.name }) };
  const old = await AgentSource.exists(same);
  if (!old && (await AgentSource.countDocuments({ agentId: who.agentId })) >= MOST_SOURCES) return fail(`One agent can learn from up to ${MOST_SOURCES} files and websites. Please remove one first.`);
  await AgentSource.updateOne(same, { $set: { name: doc.name, pages: doc.pages, text: doc.text.slice(0, MOST_TEXT), cut: doc.text.length > MOST_TEXT } }, { upsert: true, runValidators: true });
  await incrementUsage(who.userId, "aiSources");
  return list(who);
}

export async function DELETE(req: Request, ctx: Ctx) {
  const forbidden = await rightGuard("automation");
  if (forbidden) return forbidden;
  const who = await mine(ctx);
  if (!who) return fail("Agent not found", 404);
  const source = new URL(req.url).searchParams.get("source") || "";
  if (!mongoose.isValidObjectId(source)) return fail("Not found", 404);
  await AgentSource.deleteOne({ _id: source, agentId: who.agentId, userId: who.userId });
  return list(who);
}
