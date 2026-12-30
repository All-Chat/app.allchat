/* eslint-disable @typescript-eslint/no-explicit-any */
/** Takes the public WhatsApp onboarding form (/onboarding) with its papers. No login. */
import { clientIp } from "@/lib/login-throttle";
import { connectDB } from "@/lib/mongodb";
import { FILE_FIELDS, fileProblem, MAX_ALL_MB, readAnswers } from "@/lib/onboarding";
import { paperType, removeFiles, saveFiles, type SavedFile } from "@/lib/onboarding-files";
import OnboardingRequest from "@/models/OnboardingRequest";

const PER_HOUR = 5;
const fail = (message: string, status = 400, key = "") => Response.json({ success: false, message, key }, { status });

/** A form with data = { answers, agree: true } as JSON, and one file for each paper */
export async function POST(req: Request) {
  // Before the body is read, or anyone could fill the memory. A little more than the files, for the answers.
  const size = Number(req.headers.get("content-length"));
  if (!size) return fail("The form is empty", 411);
  if (size > (MAX_ALL_MB + 1) * 1024 * 1024) return fail(`All files together can be at most ${MAX_ALL_MB} MB`, 413);
  let saved: SavedFile[] = [];
  try {
    await connectDB();
    const ip = clientIp(req.headers);
    if (ip && (await OnboardingRequest.countDocuments({ ip, createdAt: { $gt: new Date(Date.now() - 3600_000) } })) >= PER_HOUR) return fail("Too many forms were sent from here. Please wait an hour.", 429);

    const form = await req.formData().catch(() => null);
    let b: any = null;
    try { b = JSON.parse(String(form?.get("data"))); } catch { /* answered below */ }
    const r = readAnswers(b?.answers);
    if ("message" in r) return fail(r.message, 400, r.key);
    if (b.agree !== true) return fail("Please confirm that the details are correct", 400, "agree");
    const files = [];
    for (const f of FILE_FIELDS) {
      const file = form!.get(f.key);
      if (!file || typeof file === "string") continue;
      const problem = fileProblem(f, file);
      if (problem) return fail(problem, 400, f.key);
      const bytes = Buffer.from(await file.arrayBuffer()), mime = paperType(bytes);
      if (!mime || (f.type === "image" && mime === "application/pdf")) return fail(`${f.label}: this file can't be read. Please choose another one.`, 400, f.key);
      files.push({ key: f.key, name: file.name, mime, bytes });
    }
    saved = await saveFiles(files);
    await OnboardingRequest.create({ answers: r.answers, files: saved, ip, host: String(req.headers.get("x-forwarded-host") || req.headers.get("host") || "").slice(0, 200) });
  } catch (e) {
    await removeFiles(saved).catch(() => {});
    console.error("[onboarding] not saved:", e);
    return fail("The form could not be saved. Please try again.", 500);
  }
  return Response.json({ success: true });
}
