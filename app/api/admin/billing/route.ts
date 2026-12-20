/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * AllChat admin: every user in the database. The logic lives in lib/admin-users.ts,
 * shared with the reseller panel (app/api/reseller/users).
 */
import { NextResponse } from "next/server";
import { AdminUsersError, createUser, deleteUser, listUsers, updateUser, type Scope } from "@/lib/admin-users";

const ADMIN_SECRET = process.env.ADMIN_SECRET_KEY || "admin123";
const ADMIN: Scope = { kind: "admin" };

function validateAdminKey(req: Request): boolean {
  return req.headers.get("x-admin-key") === ADMIN_SECRET;
}
const unauthorized = () => NextResponse.json({ message: "Unauthorized. Invalid admin key." }, { status: 403 });

function errorResponse(error: any, label: string) {
  if (error instanceof AdminUsersError) return NextResponse.json({ success: false, message: error.message }, { status: error.status });
  console.error(label, error);
  return NextResponse.json({ message: "Internal server error" }, { status: 500 });
}

// POST — verify admin key OR create a new user
export async function POST(req: Request) {
  try {
    const body = await req.json();
    if (body.action === "createUser") {
      if (!validateAdminKey(req)) return unauthorized();
      const user = await createUser(ADMIN, body);
      return NextResponse.json({ success: true, message: "User created successfully", user });
    }
    if (body.password === ADMIN_SECRET) return NextResponse.json({ success: true, message: "Admin verified" });
    return NextResponse.json({ success: false, message: "Invalid admin key" }, { status: 403 });
  } catch (error) {
    return errorResponse(error, "Error in admin POST:");
  }
}

// GET — list all users with billing/limits/usage for the admin UI
export async function GET(req: Request) {
  try {
    if (!validateAdminKey(req)) return unauthorized();
    const data = await listUsers(ADMIN);
    return NextResponse.json({ success: true, ...data });
  } catch (error) {
    return errorResponse(error, "Error fetching admin users:");
  }
}

// PUT — update a user (billing, plan, account, credentials, limits, msgBilling, reseller, etc.)
export async function PUT(req: Request) {
  try {
    if (!validateAdminKey(req)) return unauthorized();
    const { user } = await updateUser(ADMIN, await req.json());
    return NextResponse.json({ success: true, message: "User updated successfully", user });
  } catch (error) {
    return errorResponse(error, "Error updating user:");
  }
}

// DELETE — remove a user
export async function DELETE(req: Request) {
  try {
    if (!validateAdminKey(req)) return NextResponse.json({ message: "Unauthorized" }, { status: 403 });
    await deleteUser(ADMIN, new URL(req.url).searchParams.get("userId") || "");
    return NextResponse.json({ success: true, message: "User deleted successfully" });
  } catch (error) {
    return errorResponse(error, "Error deleting user:");
  }
}
