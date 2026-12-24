import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { mapCredit, mapTile } from "@/lib/google-map";
import { googleStatus } from "@/lib/places";
import { isPlatformAdmin } from "@/lib/platform-admin";

export const runtime = "nodejs";

/**
 * Google map for Create Ad.
 *  ?type=config                          is Google search and map on?
 *  ?type=tile&z=&x=&y=                   one map picture
 *  ?type=credit&zoom=&north=&south=&east=&west=   copyright line for the visible area
 */
export async function GET(req: Request) {
  const login = await getServerSession(authOptions);
  const me = login?.user as { id?: string; name?: string; originalName?: string } | undefined;
  if (!me?.id) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const p = new URL(req.url).searchParams;
  const type = p.get("type");
  const num = (k: string) => (p.get(k) ? Number(p.get(k)) : NaN);

  if (type === "config") {
    const s = await googleStatus();
    // Only the platform admin can fix the key, so only they see what is wrong
    return Response.json({ google: s.on, problem: isPlatformAdmin(String(me.originalName || me.name || "")) ? s.problem : "" });
  }
  if (!(await googleStatus()).on) return Response.json({ error: "Google map is off." }, { status: 404 });

  try {
    if (type === "tile") {
      const [z, x, y] = [num("z"), num("x"), num("y")];
      const size = 2 ** z;
      if (![z, x, y].every(Number.isInteger) || z < 0 || z > 22 || x < 0 || y < 0 || x >= size || y >= size) return new Response(null, { status: 400 });
      const r = await mapTile(z, x, y);
      if (!r.ok) return new Response(null, { status: 502 });
      return new Response(r.body, { headers: { "Content-Type": r.headers.get("content-type") || "image/png", "Cache-Control": r.headers.get("cache-control") || "private, max-age=0" } });
    }
    if (type === "credit") {
      const [zoom, north, south, east, west] = ["zoom", "north", "south", "east", "west"].map(num);
      if (![zoom, north, south, east, west].every(Number.isFinite)) return Response.json({ error: "Bad area." }, { status: 400 });
      return Response.json({ copyright: await mapCredit(Math.round(zoom), { north, south, east, west }) });
    }
  } catch (e) {
    console.warn("[Google map]", (e as Error)?.message);
    return new Response(null, { status: 502 });
  }
  return Response.json({ error: "Unknown request." }, { status: 400 });
}
