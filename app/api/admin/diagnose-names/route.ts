/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Message from "@/models/Message";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    await connectDB();

    // 1. Get 5 sample incoming messages to see what fields they have
    const sampleMessages = await Message.find({ direction: 'in' }).limit(5).lean();

    return NextResponse.json({
      success: true,
      sampleMessages: sampleMessages.map(m => {
        // Remove long text/media fields to keep the response clean
        const { text, mediaUrl, ...rest } = m as any;
        return rest;
      })
    });

  } catch (error: any) {
    console.error("Error:", error);
    return NextResponse.json(
      { success: false, message: error.message || "Server Error" },
      { status: 500 }
    );
  }
}