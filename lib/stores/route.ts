/* eslint-disable @typescript-eslint/no-explicit-any */
// Route wrapper for the Online Stores APIs: signed-in user and the account owner they work for.
import { getMetaActor, pageAllowed, type MetaActor } from "@/lib/meta-social";
import { StoreError } from "./shopify";

export function storeRoute<A extends any[]>(fn: (actor: MetaActor, ...args: A) => Promise<Response>, opts: { ownerOnly?: boolean } = {}) {
  return async (...args: A): Promise<Response> => {
    try {
      const actor = await getMetaActor();
      if (!actor) return Response.json({ error: "Unauthorized" }, { status: 401 });
      // Online Stores disabled or hidden for this user in the Sidebar settings (admin or tenant).
      if (!pageAllowed(actor, "/stores")) return Response.json({ error: "You don't have access to Online Stores. Ask your admin or account owner." }, { status: 403 });
      if (opts.ownerOnly && !actor.isOwner) return Response.json({ error: "Only the account owner can do this." }, { status: 403 });
      return await fn(actor, ...args);
    } catch (e: any) {
      if (e instanceof StoreError) {
        // A store's 401 means its keys are wrong, not that our user is signed out.
        const status = e.status === 401 ? 400 : e.status && e.status >= 400 && e.status < 600 ? e.status : 400;
        return Response.json({ error: e.message }, { status });
      }
      console.error("[Stores] route error:", e);
      return Response.json({ error: e?.message || "Something went wrong" }, { status: 500 });
    }
  };
}
