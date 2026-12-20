/* eslint-disable @typescript-eslint/no-explicit-any */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { logActivity } from "@/lib/activity";

/** The signed-in user's id (the dashboard they are using). */
export async function sessionUserId(): Promise<string | null> {
  const session: any = await getServerSession(authOptions).catch(() => null);
  return session?.user?.id ? String(session.user.id) : null;
}

/**
 * Wraps a route handler: after it answers, logs success or failure (with the error
 * message from the JSON reply) for the signed-in user. Return "" from describe to skip.
 */
export function withActivity<Args extends any[]>(
  type: string,
  describe: (ok: boolean, data: any, req: Request) => string,
  handler: (req: Request, ...rest: Args) => Promise<Response>
) {
  return async (req: Request, ...rest: Args): Promise<Response> => {
    const res = await handler(req, ...rest);
    try {
      const userId = await sessionUserId();
      if (userId) {
        const data = await res.clone().json().catch(() => null);
        const ok = res.ok && data?.success !== false;
        const message = describe(ok, data, req);
        if (!message) return res; // nothing worth recording (e.g. shown from other data already)
        logActivity({
          userId,
          type,
          status: ok ? "success" : "failed",
          message,
          meta: ok ? {} : { httpStatus: res.status },
        });
      }
    } catch {}
    return res;
  };
}
