import { NextResponse } from "next/server";
import { getChatScope } from "@/lib/chat-scope";
import { getMessageLimits } from "@/lib/message-limit";

/** Daily WhatsApp limit of each number: { limit, used, left }. */
export async function GET() {
  try {
    const scope = await getChatScope();
    if (!scope) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
    const isMine = scope.numbers.filter((n) => n.ownerId === scope.userId);
    const numbers = await getMessageLimits(isMine);
    return NextResponse.json({ success: true, numbers });
  } catch (error) {
    console.error("Message limit error:", error);
    return NextResponse.json({ success: false, message: "Could not read the message limit" }, { status: 500 });
  }
}
