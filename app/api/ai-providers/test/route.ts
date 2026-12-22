/* eslint-disable @typescript-eslint/no-explicit-any */
// Test an AI provider connection with a sample customer message.
// Uses the key typed in the form, or the saved key when the form leaves it empty.
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import AiProvider from "@/models/AiProvider";
import Agent from "@/models/Agent";
import { decryptSecret } from "@/lib/totp";
import { PROVIDER_IDS, providerReply, providerErrorMessage, type ProviderId } from "@/lib/ai-providers";
import { isAppBlocked } from "@/lib/integration-access";

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const provider = body?.provider as ProviderId;
    if (!PROVIDER_IDS.includes(provider)) {
      return NextResponse.json({ success: false, error: "Unknown provider" }, { status: 400 });
    }
    if (await isAppBlocked(userId, provider)) return NextResponse.json({ success: false, error: "This app isn't available on your plan. Contact your admin to turn it on." }, { status: 403 });

    await connectDB();
    let apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
    if (!apiKey) {
      const saved: any = await AiProvider.findOne({ userId, provider }).lean();
      if (!saved) return NextResponse.json({ success: false, error: "Please enter your API key." }, { status: 400 });
      apiKey = decryptSecret(saved.apiKeyEnc);
    }
    const model = typeof body.model === "string" ? body.model.trim() : "";
    if (!model) return NextResponse.json({ success: false, error: "Please choose a model." }, { status: 400 });

    const message = typeof body.message === "string" && body.message.trim() ? body.message.trim().slice(0, 1000) : "Hi, what do you do?";

    // Answer with the active agent's business details, so the test matches real replies.
    const agent: any = await Agent.findOne({ userId, active: true }).lean();

    try {
      const reply = await providerReply(
        {
          provider,
          apiKey,
          model,
          systemPrompt: typeof body.systemPrompt === "string" ? body.systemPrompt : "",
          temperature: typeof body.temperature === "number" ? body.temperature : undefined,
          maxTokens: typeof body.maxTokens === "number" ? body.maxTokens : undefined,
        },
        agent,
        message,
      );
      const fallback = agent ? (agent.fallbackMessage || "").replace(/\[email\]/g, agent.supportEmail || "") : "";
      return NextResponse.json({
        success: true,
        reply: reply ?? (fallback || "(The model said it doesn't know. Your fallback message would be sent.)"),
        usedFallback: !reply,
        agentName: agent?.name || null,
      });
    } catch (e: any) {
      return NextResponse.json({ success: false, error: providerErrorMessage(e) }, { status: 400 });
    }
  } catch (error: any) {
    console.error("[AI Provider] Test failed:", error);
    return NextResponse.json({ success: false, error: "Test failed. Please try again." }, { status: 500 });
  }
}
