import { rightGuard } from "@/lib/rights";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import Agent from "@/models/Agent";
import AgentSource from "@/models/AgentSource";
import { pickAgentFields } from "@/lib/agentFields";

async function currentUserId() {
  const [, session] = await Promise.all([connectDB(), getServerSession(authOptions)]);
  return session?.user?.id || null;
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const forbidden = await rightGuard("automation");
  if (forbidden) return forbidden;
  try {
    const userId = await currentUserId();
    if (!userId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const update = pickAgentFields(await req.json());

    const agent = await Agent.findOne({ _id: id, userId });
    if (!agent) return NextResponse.json({ success: false, error: "Agent not found" }, { status: 404 });

    // Only one agent can be active per user: deactivate the others first.
    if (update.active === true) {
      await Agent.updateMany({ userId, _id: { $ne: id } }, { $set: { active: false } });
    }

    const updatedAgent = await Agent.findOneAndUpdate(
      { _id: id, userId },
      { $set: update },
      { returnDocument: "after", runValidators: true }
    );

    return NextResponse.json({ success: true, agent: updatedAgent });
  } catch (error) {
    return NextResponse.json({ success: false, error: (error as Error).message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const forbidden = await rightGuard("automation");
  if (forbidden) return forbidden;
  try {
    const userId = await currentUserId();
    if (!userId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const deletedAgent = await Agent.findOneAndDelete({ _id: id, userId });

    if (!deletedAgent) return NextResponse.json({ success: false, error: "Agent not found" }, { status: 404 });

    await AgentSource.deleteMany({ agentId: id, userId });
    return NextResponse.json({ success: true, message: "Agent deleted successfully" });
  } catch (error) {
    return NextResponse.json({ success: false, error: (error as Error).message }, { status: 500 });
  }
}
