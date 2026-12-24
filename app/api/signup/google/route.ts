import { NextResponse } from "next/server";
import { requestOrigin } from "@/lib/request-origin";
import { googleUrl, ownSite, STATE_COOKIE } from "@/lib/signup";

/** Sends the person to Google. */
export async function GET(req: Request) {
  const origin = requestOrigin(req);
  if (!(await ownSite(req.headers))) return NextResponse.redirect(`${origin}/`);
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) return NextResponse.redirect(`${origin}/signup?problem=setup`);
  const { url, state } = googleUrl(origin);
  const res = NextResponse.redirect(url);
  res.cookies.set(STATE_COOKIE, state, { httpOnly: true, sameSite: "lax", secure: origin.startsWith("https"), path: "/api/signup", maxAge: 600 });
  return res;
}
