/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * AllChat admin: every user in the database. Only the AllChat admin account (no admin key). The logic lives in lib/admin-users.ts,
 * shared with the reseller panel (app/api/reseller/users).
 */
import { NextResponse } from "next/server";
import { AdminUsersError, createUser, deleteUser, listUsers, updateUser, type Scope } from "@/lib/admin-users";
import { adminAccess, adminDenied, isAdminRequest } from "@/lib/platform-admin-server";

const ADMIN: Scope = { kind: "admin" };
const unauthorized = () => NextResponse.json({ success: false, message: "Only the AllChat admin account can do this." }, { status: 403 });

function errorResponse(error: any, label: string) {
  if (error instanceof AdminUsersError) return NextResponse.json({ success: false, message: error.message }, { status: error.status });
  console.error(label, error);
  return NextResponse.json({ message: "Internal server error" }, { status: 500 });
}

// POST — create a new user
export async function POST(req: Request) {
  try {
    if (!(await isAdminRequest())) return unauthorized();
    const body = await req.json();
    if (body.action === "createUser") {
      const user = await createUser(ADMIN, body);
      return NextResponse.json({ success: true, message: "User created successfully", user });
    }
    return NextResponse.json({ success: false, message: "Unknown action" }, { status: 400 });
  } catch (error) {
    return errorResponse(error, "Error in admin POST:");
  }
}

// GET — list all users with billing/limits/usage for the admin UI
export async function GET() {
  try {
    const access = await adminAccess();
    if (access !== "ok") return NextResponse.json(adminDenied(access), { status: 403 });
    const data = await listUsers(ADMIN);
    return NextResponse.json({ success: true, ...data });
  } catch (error) {
    return errorResponse(error, "Error fetching admin users:");
  }
}

// PUT — update a user (billing, plan, account, credentials, limits, msgBilling, reseller, etc.)
export async function PUT(req: Request) {
  try {
    if (!(await isAdminRequest())) return unauthorized();
    const { user } = await updateUser(ADMIN, await req.json());
    return NextResponse.json({ success: true, message: "User updated successfully", user });
  } catch (error) {
    return errorResponse(error, "Error updating user:");
  }
}

// DELETE ?userId= — remove a user; the data stays and the user can be restored.
// With &data=all&confirm=<username> everything the user has in AllChat is removed too.
export async function DELETE(req: Request) {
  try {
    if (!(await isAdminRequest())) return unauthorized();
    const q = new URL(req.url).searchParams;
    const all = q.get("data") === "all";
    await deleteUser(ADMIN, q.get("userId") || "", all ? { confirm: q.get("confirm") || "" } : undefined);
    return NextResponse.json({ success: true, message: all ? "User deleted. Its data is being removed now." : "User deleted. You can bring it back from Deleted Users." });
  } catch (error) {
    return errorResponse(error, "Error deleting user:");
  }
}
