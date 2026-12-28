/* eslint-disable @typescript-eslint/no-explicit-any */
/** Calls one of the dashboard's own addresses signed in as this account, for one minute and only between this server and itself. */
import { encode } from "next-auth/jwt";
import { sessionFieldsFor } from "@/lib/account-switch";

export async function asUser(user: any, path: string, req: Request, method: string, body?: FormData | string): Promise<Response> {
  const userId = String(user._id), fields = await sessionFieldsFor(user);
  const token = await encode({ token: { ...fields, sub: userId, originalId: userId, originalName: user.name, loginAt: Date.now() } as any, secret: process.env.NEXTAUTH_SECRET!, maxAge: 60 });
  const pass = (k: string) => req.headers.get(k);
  return fetch(`http://127.0.0.1:${process.env.PORT || 3000}${path}`, {
    method,
    headers: {
      // The name depends on whether the site runs on https
      cookie: `next-auth.session-token=${token}; __Secure-next-auth.session-token=${token}`,
      "x-forwarded-host": pass("x-forwarded-host") || pass("host") || "", "x-forwarded-proto": pass("x-forwarded-proto") || "https", "x-forwarded-for": pass("x-forwarded-for") || "", "user-agent": pass("user-agent") || "AllChat REST API",
      ...(typeof body === "string" ? { "content-type": "application/json" } : {}),
    },
    body, redirect: "manual", cache: "no-store",
  });
}
