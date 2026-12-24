import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Is this login still good? Open pages ask now and then (components/LoginWatch.tsx). Never changes the login cookie. */
export async function GET() {
  const session = await getServerSession(authOptions);
  return Response.json({ alive: !!session?.user });
}
