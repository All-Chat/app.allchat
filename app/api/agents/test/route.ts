import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { agentReply, AiError } from "@/lib/ai";
import { pickAgentFields } from "@/lib/agentFields";

// Preview how an agent (saved or still being edited) would reply to a customer message.
// Nothing is sent on WhatsApp. It uses AI tokens like a real reply.
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });

    const body = await req.json();
    const message = typeof body?.message === "string" ? body.message.trim().slice(0, 1000) : "";
    if (!message) return NextResponse.json({ success: false, error: "Type a message to test." }, { status: 400 });

    const agent = pickAgentFields(body?.agent);
    const reply = await agentReply(userId, { ...agent, userId, ...(typeof body?.agentId === "string" ? { sourcesFrom: body.agentId } : {}) }, message);

    const fallback = (agent.fallbackMessage || "").replace(/\[email\]/g, agent.supportEmail || "");
    return NextResponse.json({
      success: true,
      reply: reply ?? fallback,
      source: reply ? "ai" : "fallback",
    });
  } catch (error) {
    if (error instanceof AiError) return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    console.error("[AI Agent] Test failed:", error);
    return NextResponse.json({ success: false, error: "The AI could not reply right now. Please try again." }, { status: 500 });
  }
}
