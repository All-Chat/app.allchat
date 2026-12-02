/* eslint-disable @typescript-eslint/no-explicit-any */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";

/** Resolves the logged-in user plus the tenant-aware filter used by the appointment APIs. */
export async function getAppointmentAuth() {
  await connectDB();
  const session = await getServerSession(authOptions);
  const id = (session?.user as any)?.id;
  if (!id) return null;

  const user: any = await User.findById(id)
    .select("isTenant tenantId parentTenantId whatsappNumbers whatsappPhoneNumberId name")
    .lean();
  if (!user) return null;

  let tenantId: string | null = null;
  if (user.isTenant) tenantId = user.tenantId ? String(user.tenantId) : String(user._id);
  else if (user.parentTenantId) tenantId = String(user.parentTenantId);

  return {
    user,
    userId: user._id,
    tenantId,
    filter: tenantId ? { tenantId } : { userId: user._id },
  };
}
