/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Reseller Admin Panel: only the signed-in reseller's own customers and their sub-users.
 * Same logic as the AllChat admin panel (lib/admin-users.ts) plus the reseller rules.
 */
import { NextResponse } from "next/server";
import { AdminUsersError, createUser, deleteUser, listUsers, updateUser } from "@/lib/admin-users";
import { currentReseller } from "@/lib/reseller";

const forbidden = () => NextResponse.json({ success: false, message: "Only reseller accounts can open this panel." }, { status: 403 });

function errorResponse(error: any) {
  if (error instanceof AdminUsersError) return NextResponse.json({ success: false, message: error.message }, { status: error.status });
  console.error("[reseller/users]", error);
  return NextResponse.json({ success: false, message: "Internal server error" }, { status: 500 });
}

export async function GET() {
  try {
    const reseller = await currentReseller();
    if (!reseller) return forbidden();
    return NextResponse.json({ success: true, ...(await listUsers({ kind: "reseller", reseller })) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    const reseller = await currentReseller();
    if (!reseller) return forbidden();
    const user = await createUser({ kind: "reseller", reseller }, await req.json());
    return NextResponse.json({ success: true, message: "Customer created", user });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PUT(req: Request) {
  try {
    const reseller = await currentReseller();
    if (!reseller) return forbidden();
    const { user, resellerBalance } = await updateUser({ kind: "reseller", reseller }, await req.json());
    return NextResponse.json({ success: true, message: "Updated", user, resellerBalance });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: Request) {
  try {
    const reseller = await currentReseller();
    if (!reseller) return forbidden();
    await deleteUser({ kind: "reseller", reseller }, new URL(req.url).searchParams.get("userId") || "");
    return NextResponse.json({ success: true, message: "Customer deleted" });
  } catch (e) {
    return errorResponse(e);
  }
}
