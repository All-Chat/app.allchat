import { NextRequest, NextResponse } from "next/server";
import { requestOrigin } from "@/lib/request-origin";
import { PROOF_COOKIE, readGoogle, sealProof, STATE_COOKIE } from "@/lib/signup";

/** Google sends the person back here. The proof goes into a signed cookie; /signup shows the next step. */
export async function GET(req: NextRequest) {
  const origin = requestOrigin(req);
  const q = req.nextUrl.searchParams;
  const state = req.cookies.get(STATE_COOKIE)?.value;
  let res: NextResponse;
  if (q.get("error")) res = NextResponse.redirect(`${origin}/signup?problem=stopped`);
  else if (!state || state !== q.get("state") || !q.get("code")) res = NextResponse.redirect(`${origin}/signup?problem=again`);
  else {
    try {
      const proof = await readGoogle(String(q.get("code")), origin);
      res = NextResponse.redirect(`${origin}/signup`);
      res.cookies.set(PROOF_COOKIE, sealProof(proof), { httpOnly: true, sameSite: "lax", secure: origin.startsWith("https"), path: "/", maxAge: 1800 });
    } catch (e) {
      console.error("[signup] Google:", (e as Error)?.message);
      res = NextResponse.redirect(`${origin}/signup?problem=google`);
    }
  }
  res.cookies.delete({ name: STATE_COOKIE, path: "/api/signup" });
  return res;
}
