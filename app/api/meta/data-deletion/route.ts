import { connectDB } from "@/lib/mongodb";
import { appBaseUrl } from "@/lib/meta-social";
import { parseSignedRequest, readSignedRequest, recordRequest, deleteMetaData } from "@/lib/meta-privacy";
import MetaDeletionRequest from "@/models/MetaDeletionRequest";

export const runtime = "nodejs";

/**
 * Data deletion request callback URL (Meta app → App settings → Basic).
 * Meta expects JSON { url, confirmation_code }: the person can open the url to check the status.
 */
export async function POST(req: Request) {
  const data = await parseSignedRequest(await readSignedRequest(req));
  if (!data?.user_id) return Response.json({ error: "Invalid signed_request" }, { status: 400 });
  await connectDB();
  const code = await recordRequest("deletion", String(data.user_id), () => deleteMetaData(String(data.user_id), data.appId));
  return Response.json({ url: `${appBaseUrl()}/meta-data-deletion?code=${code}`, confirmation_code: code });
}

/** Status for the public page: ?code=AC-XXXX. Shows only status and dates, nothing personal. */
export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("code") || "";
  if (!/^AC-[A-F0-9]{12}$/.test(code)) return Response.json({ found: false });
  await connectDB();
  const r = await MetaDeletionRequest.findOne({ code }).select("status kind createdAt completedAt").lean();
  if (!r) return Response.json({ found: false });
  return Response.json({ found: true, status: r.status, kind: r.kind, requestedAt: r.createdAt, completedAt: r.completedAt });
}
