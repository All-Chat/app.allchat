/* eslint-disable @typescript-eslint/no-explicit-any */
import { getChatScope } from "@/lib/chat-scope";
import { countedSince, teamStats } from "@/lib/team-report";
import { ownNumbers } from "@/lib/number-owners";
import { waitingChats } from "@/lib/waiting-chats";
import ChatTransfer from "@/models/ChatTransfer";
import User from "@/models/User";

const DAYS = [1, 7, 30, 90];

/** Start of today in India, minus the days before it */
function startOf(days: number, now = Date.now()) {
  const shift = 5.5 * 3600_000, day = 24 * 3600_000;
  return new Date(Math.floor((now + shift) / day) * day - shift - (days - 1) * day);
}

/** ?days=1|7|30|90, or 0 for lifetime. The main account sees everyone, a user with its own users sees them, everyone else only themselves. */
export async function GET(req: Request) {
  try {
    const scope = await getChatScope();
    if (!scope) return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });
    const asked = new URL(req.url).searchParams.get("days"), wanted = Number(asked);
    const days = asked === "0" || DAYS.includes(wanted) ? wanted : 7;
    const from = days ? startOf(days) : new Date(0), to = new Date();
    const [team, stats, since, given, waiting] = await Promise.all([
      User.find({ _id: { $in: scope.userIds } }).select("name isTenant managerPath").sort({ createdAt: 1 }).lean<any[]>(),
      teamStats(scope.userIds, from, to),
      countedSince(scope.userIds),
      ChatTransfer.aggregate([{ $match: { tenantId: scope.tenantId } }, { $group: { _id: "$transferredTo", n: { $sum: 1 } } }]),
      ownNumbers(scope).then((n) => waitingChats(scope.userIds, n)).catch((e) => (console.error("[team-report] waiting:", e?.message), null)),
    ]);
    const me = team.find((u) => String(u._id) === scope.userId);
    const all = !!me?.isTenant || team.length === 1;
    const visible = team.filter((u) => all || String(u._id) === scope.userId || (u.managerPath || []).includes(scope.userId));
    const byId = new Map(stats.members.map((m) => [m.id, m]));
    const transfers = new Map(given.map((g: any) => [String(g._id), g.n]));
    const empty = { chats: 0, replies: 0, answered: 0, usualMs: null, within5: null };
    const members = visible.map((u) => ({ ...(byId.get(String(u._id)) || empty), id: String(u._id), name: u.name, owner: !!u.isTenant, given: transfers.get(String(u._id)) || 0 }));
    // Someone who left the team, or support that opened this dashboard
    const known = new Set(team.map((u) => String(u._id)));
    const others = all ? stats.members.filter((m) => !known.has(m.id)) : [];
    return Response.json({
      success: true, days, since, cut: stats.cut, everyone: all, members, waiting,
      others: others.length ? { replies: others.reduce((s, m) => s + m.replies, 0) } : null,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e: any) {
    console.error("[team-report]", e?.message);
    return Response.json({ success: false, message: "Could not load the report. Please try again." }, { status: 500 });
  }
}
