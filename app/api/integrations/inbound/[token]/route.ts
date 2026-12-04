import { NextRequest, NextResponse } from "next/server";
import { handleInbound, readInboundBody } from "@/lib/integrations/server";

/**
 * Public URL that connected apps (Zapier, Make, Pabbly, n8n, Google Forms,
 * Typeform, Jotform…) post leads to. The token in the path identifies the
 * account and app; see lib/integrations/server.ts → handleInbound.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  try {
    const body = await readInboundBody(req);
    const result = await handleInbound(token, body);
    return NextResponse.json({ success: result.ok, ...result }, { status: result.status });
  } catch (err) {
    console.error("[integrations] inbound failed:", err);
    return NextResponse.json({ success: false, message: "Could not process the request" }, { status: 500 });
  }
}

/** Some tools ping the URL with GET before saving it. */
export async function GET() {
  return NextResponse.json({ success: true, message: "AllChat inbound URL. Send leads here with POST." });
}
