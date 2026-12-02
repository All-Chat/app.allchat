/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { fetchSheet } from "@/lib/drip-sheet";

// Read a Google Sheet (shared as "Anyone with the link") for the Create Drip Campaign page.
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
    const { url } = await req.json();
    if (!url) return NextResponse.json({ success: false, message: "Paste the Google Sheet link" }, { status: 400 });
    const { headers, rows } = await fetchSheet(String(url));
    if (!headers.length) return NextResponse.json({ success: false, message: "The sheet is empty" }, { status: 400 });
    return NextResponse.json({ success: true, headers, rows });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 400 });
  }
}
