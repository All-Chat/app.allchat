/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Which catalogues belong to the signed-in account.
 * Older catalogues stored the tenant as an ObjectId, newer ones as text, and accounts
 * without a tenant have null. Searching with "" used to crash ("Cast to ObjectId failed"),
 * so this matches every stored form (of both tenantId and userId).
 */
import mongoose from "mongoose";

export function catalogueTenantId(session: any): string {
  return String(session?.user?.tenantId || session?.user?.parentTenantId || "").trim();
}

export function catalogueOwnerFilter(userId: string, tenantId: string): Record<string, any> {
  // Some older catalogues stored userId as text instead of an ObjectId: compare as text so
  // both forms match ($expr isn't re-cast by Mongoose).
  const sameUser = { $expr: { $eq: [{ $toString: "$userId" }, String(userId)] } };
  if (tenantId) {
    const forms: any[] = [tenantId];
    if (/^[a-f0-9]{24}$/i.test(tenantId)) forms.push(new mongoose.Types.ObjectId(tenantId));
    return { $and: [sameUser, { tenantId: { $in: forms } }] };
  }
  return { $and: [sameUser, { $or: [{ tenantId: null }, { tenantId: "" }, { tenantId: { $exists: false } }] }] };
}

/**
 * Products owned by this user, whether their userId was stored as an ObjectId or as text
 * (older products used text). Use for product ownership checks in catalogues.
 */
export function ownedByUser(userId: string): Record<string, any> {
  return { $expr: { $eq: [{ $toString: "$userId" }, String(userId)] } };
}
