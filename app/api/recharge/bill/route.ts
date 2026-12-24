import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { billPdf } from "@/lib/bills";
import { connectDB } from "@/lib/mongodb";
import { isAdminRequest } from "@/lib/platform-admin-server";
import RechargeOrder from "@/models/RechargeOrder";

export const runtime = "nodejs";

/** The bill as a PDF, for the account that paid or the AllChat admin. ?order= (&download=1 saves it as a file) */
export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return new Response("Please log in", { status: 401 });
  await connectDB();
  const download = new URL(req.url).searchParams.get("download") === "1";
  const order = await RechargeOrder.findOne({ orderId: String(new URL(req.url).searchParams.get("order") || ""), billNo: { $gt: "" } }).lean<{ userId: string; billNo: string }>();
  if (!order || (order.userId !== String(session.user.id) && !(await isAdminRequest()))) return new Response("Bill not found", { status: 404 });
  const file = await billPdf(order);
  return new Response(new Uint8Array(file), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `${download ? "attachment" : "inline"}; filename="Bill-${order.billNo.replace(/[^\w-]/g, "-")}.pdf"`, "Cache-Control": "private, no-store" },
  });
}
