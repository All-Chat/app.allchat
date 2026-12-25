/* eslint-disable @typescript-eslint/no-explicit-any */
import { rightGuard } from "@/lib/rights";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { finishTest, rates, startTest, type Measure } from "@/lib/ab-test";
import { fail } from "@/lib/chat-scope";
import { connectDB } from "@/lib/mongodb";
import AbTest from "@/models/AbTest";
import Campaign from "@/models/Campaign";

const me = async () => {
  await connectDB();
  return (await getServerSession(authOptions))?.user?.id || null;
};
const ID = /^[a-f\d]{24}$/i;

/** The tests of this login, and the saved campaigns that can be tested. */
export async function GET() {
  const userId = await me();
  if (!userId) return fail("Unauthorized", 401);
  const [tests, saved]: any[] = await Promise.all([
    AbTest.find({ userId }).sort({ createdAt: -1 }).limit(50).lean(),
    Campaign.find({ userId, status: "saved" }).sort({ createdAt: -1 }).limit(200).select("name templateName languageCode totalMessages trackLinks").lean(),
  ]);
  const shown = await Promise.all(tests.map(async (t: any) => {
    const live = t.status === "done" ? { a: t.rateA, b: t.rateB } : await rates(t).catch(() => ({ a: t.rateA, b: t.rateB }));
    return { _id: t._id, name: t.name, by: t.by, status: t.status, winner: t.winner, note: t.note, tested: t.tested, rest: t.rest.length, decideAt: t.decideAt, createdAt: t.createdAt, sentRest: !!t.final, a: live.a, b: live.b };
  }));
  return Response.json({ success: true, tests: shown, saved });
}

/** { a, b, percent, hours, by } */
export async function POST(req: Request) {
  const forbidden = await rightGuard("campaigns");
  if (forbidden) return forbidden;
  const userId = await me();
  if (!userId) return fail("Unauthorized", 401);
  const b = await req.json().catch(() => ({}));
  const percent = Number(b.percent), hours = Number(b.hours);
  if (!ID.test(b.a) || !ID.test(b.b)) return fail("Choose two campaigns.");
  if (!(percent >= 10 && percent <= 50)) return fail("Choose from 10 to 50 percent of the people for the test.");
  if (!(hours >= 1 && hours <= 72)) return fail("Choose from 1 to 72 hours.");
  try {
    await startTest({ userId, a: b.a, b: b.b, percent, hours, by: (["read", "reply", "click"].includes(b.by) ? b.by : "read") as Measure });
    return Response.json({ success: true });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "The test could not be started. Please try again.");
  }
}

/** { id, winner: "a" | "b" }: don't wait, send this one to the rest now. */
export async function PATCH(req: Request) {
  const forbidden = await rightGuard("campaigns");
  if (forbidden) return forbidden;
  const userId = await me();
  if (!userId) return fail("Unauthorized", 401);
  const b = await req.json().catch(() => ({}));
  if (!ID.test(b.id) || !["a", "b"].includes(b.winner) || !(await AbTest.exists({ _id: b.id, userId }))) return fail("Test not found", 404);
  const r = await finishTest(b.id, b.winner);
  if (r === "busy") return fail("The rest is already being sent.");
  if (r === "problem") return fail((await AbTest.findById(b.id).select("note").lean<{ note: string }>())?.note || "This did not work.");
  return Response.json({ success: true });
}
