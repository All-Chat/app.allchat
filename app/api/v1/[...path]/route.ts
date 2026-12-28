/** Every address of lib/rest-api.ts that has no file of its own. */
import { gateway } from "@/lib/integrations/api-gateway";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export { gateway as GET, gateway as POST, gateway as PUT, gateway as PATCH, gateway as DELETE };
