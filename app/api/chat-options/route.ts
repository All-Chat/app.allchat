import ChatOptions from "@/models/ChatOptions";
import { getActor } from "@/lib/account-key";
import { teamOf } from "@/lib/assign";
import { fail } from "@/lib/chat-scope";
import { chatOptions } from "@/lib/stop-words";
import { cleanWords } from "@/lib/word";

const FIELDS = ["stopOn", "stopWords", "startWords", "stopReply", "startReply", "ratingOn", "ratingText", "ratingThanks", "ratingLowText", "ratingLink", "ratingReopen", "awayOn", "awayText", "awayZone", "awayDays", "awayUntil",
  "shareOn", "shareMode", "shareTo", "shareOnline", "shareAgain", "readTicks", "showTyping", "autoDoneDays", "ticketHours", "ticketUrgentHours", "capOn", "capMost", "capDays", "dailyOn", "dailyHour", "dailyNote"] as const;
const view = (o: Record<string, unknown>) => Object.fromEntries(FIELDS.map((f) => [f, o[f]]));

export async function GET() {
  const me = await getActor();
  if (!me) return fail("Unauthorized", 401);
  return Response.json({ success: true, options: view(await chatOptions(me.key)), canEdit: me.isMain });
}

/** Saves only the fields that are sent. */
export async function PUT(req: Request) {
  const me = await getActor();
  if (!me) return fail("Unauthorized", 401);
  if (!me.isMain) return fail("Only the main account can change this.", 403);
  const b = await req.json().catch(() => ({}));
  const set: Record<string, unknown> = {};
  for (const f of ["stopOn", "ratingOn", "ratingReopen", "awayOn", "shareOn", "shareOnline", "shareAgain", "readTicks", "showTyping", "capOn", "dailyOn"]) if (f in b) set[f] = b[f] === true;
  for (const [f, most] of [["stopReply", 1000], ["startReply", 1000], ["ratingText", 1000], ["ratingThanks", 1000], ["ratingLowText", 1000], ["ratingLink", 500], ["awayText", 1000]] as const) if (f in b) set[f] = String(b[f] ?? "").trim().slice(0, most);
  for (const f of ["stopWords", "startWords"]) if (f in b) set[f] = cleanWords(b[f]);
  const now = { ...(await chatOptions(me.key)), ...set };
  if (now.stopOn && !now.stopWords.length) return fail("Write at least one word that stops the offers.");
  if (now.stopWords.some((w: string) => now.startWords.includes(w))) return fail("The same word can't stop and start the offers.");
  for (const [f, min, max, what] of [["autoDoneDays", 0, 365, "days for quiet chats"], ["ticketHours", 0, 720, "hours for tickets"], ["ticketUrgentHours", 1, 720, "hours for urgent tickets"], ["capMost", 1, 50, "number of offers"], ["capDays", 1, 90, "days for the offers"], ["dailyHour", 0, 23, "hour of the summary"]] as const) if (f in b) {
    const n = Number(b[f]);
    if (b[f] === "" || !Number.isInteger(n) || n < min || n > max) return fail(`Check the ${what}: from ${min} to ${max}.`);
    set[f] = n;
  }
  if ("shareMode" in b) set.shareMode = b.shareMode === "least" ? "least" : "turn";
  if ("shareTo" in b) { const team = (await teamOf(me.key)).map((m) => m.id); set.shareTo = (Array.isArray(b.shareTo) ? b.shareTo : []).map(String).filter((id: string) => team.includes(id)); }
  if (set.dailyOn === true) set.dailyNote = "";
  if ("awayZone" in b) { try { new Intl.DateTimeFormat("en", { timeZone: String(b.awayZone) }); set.awayZone = String(b.awayZone); } catch { return fail("Choose a time zone."); } }
  if ("awayDays" in b) {
    const time = (v: unknown) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v));
    const days = Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => [d, { enabled: b.awayDays?.[d]?.enabled === true, open: String(b.awayDays?.[d]?.open), close: String(b.awayDays?.[d]?.close) }]));
    if (Object.values(days).some((d) => !time(d.open) || !time(d.close) || (d.enabled && d.open === d.close))) return fail("Check the opening hours.");
    set.awayDays = days;
  }
  if ("awayUntil" in b) {
    const until = b.awayUntil ? new Date(b.awayUntil) : null;
    if (until && isNaN(+until)) return fail("Check the day and time you are back.");
    set.awayUntil = until;
  }
  if (set.ratingLink && !/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(String(set.ratingLink))) return fail("The review link must start with https://");
  if (now.ratingOn && !now.ratingText) return fail("Write the question for the customer.");
  if (now.awayOn && !String(now.awayText).trim()) return fail("Write the away message.");
  await ChatOptions.updateOne({ key: me.key }, { $set: set }, { upsert: true });
  return Response.json({ success: true, options: view(await chatOptions(me.key)) });
}
