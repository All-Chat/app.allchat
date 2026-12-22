/* eslint-disable @typescript-eslint/no-explicit-any */
// The user's own AI providers (OpenAI, Claude, Gemini) for the AI Agent.
// API keys are encrypted at rest and never returned; only a short hint like "sk-p…a1B2".
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import AiProvider from "@/models/AiProvider";
import { encryptSecret } from "@/lib/totp";
import { PROVIDER_IDS, keyHint, type ProviderId } from "@/lib/ai-providers";
import { isAppBlocked, blockedApps } from "@/lib/integration-access";

const PUBLIC_FIELDS = "provider keyHint model systemPrompt temperature maxTokens enabled lastTestedAt updatedAt";

async function currentUserId() {
  const session = await getServerSession(authOptions);
  return session?.user?.id || null;
}

export async function GET() {
  try {
    const userId = await currentUserId();
    if (!userId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    await connectDB();
    const providers = await AiProvider.find({ userId }).select(PUBLIC_FIELDS).lean();
    const blocked = await blockedApps(userId);
    return NextResponse.json({ success: true, providers, blocked: PROVIDER_IDS.filter((p) => blocked.has(p)) });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

// Connect or update a provider. apiKey may be left out to keep the saved one.
export async function PUT(req: Request) {
  try {
    const userId = await currentUserId();
    if (!userId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const provider = body?.provider as ProviderId;
    if (!PROVIDER_IDS.includes(provider)) {
      return NextResponse.json({ success: false, error: "Unknown provider" }, { status: 400 });
    }
    if (body.enabled !== false && (await isAppBlocked(userId, provider))) return NextResponse.json({ success: false, error: "This app isn't available on your plan. Contact your admin to turn it on." }, { status: 403 });

    await connectDB();
    const existing: any = await AiProvider.findOne({ userId, provider }).lean();

    const update: Record<string, any> = {};
    const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
    if (apiKey) {
      if (apiKey.length < 10 || apiKey.length > 500) {
        return NextResponse.json({ success: false, error: "That API key doesn't look right." }, { status: 400 });
      }
      update.apiKeyEnc = encryptSecret(apiKey);
      update.keyHint = keyHint(apiKey);
    } else if (!existing) {
      return NextResponse.json({ success: false, error: "Please enter your API key." }, { status: 400 });
    }

    if (typeof body.model === "string") {
      const model = body.model.trim().slice(0, 100);
      if (!model) return NextResponse.json({ success: false, error: "Please choose a model." }, { status: 400 });
      update.model = model;
    } else if (!existing) {
      return NextResponse.json({ success: false, error: "Please choose a model." }, { status: 400 });
    }
    if (typeof body.systemPrompt === "string") update.systemPrompt = body.systemPrompt.slice(0, 8000);
    if (typeof body.temperature === "number" && isFinite(body.temperature)) {
      update.temperature = Math.min(1, Math.max(0, body.temperature));
    }
    if (typeof body.maxTokens === "number" && isFinite(body.maxTokens)) {
      update.maxTokens = Math.min(4000, Math.max(50, Math.round(body.maxTokens)));
    }
    if (body.tested === true) update.lastTestedAt = new Date();
    if (typeof body.enabled === "boolean") {
      update.enabled = body.enabled;
      // Only one provider replies at a time.
      if (body.enabled) await AiProvider.updateMany({ userId, provider: { $ne: provider } }, { $set: { enabled: false } });
    }

    const saved = await AiProvider.findOneAndUpdate(
      { userId, provider },
      { $set: update, $setOnInsert: { userId, provider } },
      { upsert: true, returnDocument: "after", runValidators: true },
    )
      .select(PUBLIC_FIELDS)
      .lean();

    return NextResponse.json({ success: true, provider: saved });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

// Disconnect: deletes the saved key.
export async function DELETE(req: Request) {
  try {
    const userId = await currentUserId();
    if (!userId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    const provider = new URL(req.url).searchParams.get("provider") as ProviderId;
    if (!PROVIDER_IDS.includes(provider)) {
      return NextResponse.json({ success: false, error: "Unknown provider" }, { status: 400 });
    }
    await connectDB();
    await AiProvider.deleteOne({ userId, provider });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
