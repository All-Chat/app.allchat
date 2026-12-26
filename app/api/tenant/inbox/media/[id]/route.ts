/* eslint-disable @typescript-eslint/no-explicit-any */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { fileResponse } from "@/lib/file-response";
import { connectDB } from "@/lib/mongodb";
import { TeamMessage, TeamMessageMedia } from "@/models/TeamMessage";
import User from "@/models/User";

const say = (message: string, status: number) => Response.json({ success: false, message }, { status });

/** A file of the team inbox, for the people who can read its message. &download=1 saves it. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session: any = await getServerSession(authOptions);
    if (!session?.user?.id) return say("Please log in again.", 401);
    const { id } = await params;
    if (!/^[a-f\d]{24}$/i.test(id)) return say("File not found.", 404);
    await connectDB();
    const me = String(session.user.id);
    const user: any = await User.findById(me).select("isTenant tenantId parentTenantId").lean();
    const teamId = user?.isTenant && user.tenantId ? user.tenantId : user?.parentTenantId;
    const message: any = teamId ? await TeamMessage.findOne({ mediaId: id, teamId: String(teamId) }).lean() : null;
    if (!message || (message.recipientId && ![String(message.senderId), String(message.recipientId)].includes(me) && !(await startedBy(message, me)))) return say("File not found.", 404);

    const media: any = await TeamMessageMedia.findById(id).lean();
    if (!media?.data) return say("This file is no longer there.", 404);
    // The database gives a Buffer or its own Binary type
    const bytes = media.data instanceof Uint8Array ? media.data : new Uint8Array(media.data.buffer).subarray(0, media.data.length());
    return fileResponse(bytes, media.mime, message.mediaName || "file", new URL(req.url).searchParams.get("download") === "1", req.headers.get("range"));
  } catch (error) {
    console.error("Error serving team inbox media:", error);
    return say("The file could not be opened. Please try again.", 500);
  }
}

/** A private answer keeps the first message's receiver, so the person who started the conversation is looked up there. */
async function startedBy(message: any, me: string) {
  return !!message.parentMessageId && !!(await TeamMessage.exists({ _id: message.parentMessageId, senderId: me }));
}
