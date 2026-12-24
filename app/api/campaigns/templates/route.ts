/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { showOriginalLinks } from "@/lib/link-tracking";
import User from "@/models/User";
import Template from "@/models/Template";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export async function GET(req: Request) {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

    const user = await User.findById(session.user.id);
    // ?number=<Phone Number ID>: the templates of that number's WhatsApp account. Without it: the active number's.
    const wanted = new URL(req.url).searchParams.get("number");
    const picked: any = wanted ? user?.whatsappNumbers?.find((n: any) => n.whatsappPhoneNumberId === wanted) : null;
    if (wanted && !picked && user?.whatsappPhoneNumberId !== wanted) return NextResponse.json({ success: false, message: "This number is not in your account." }, { status: 404 });
    const token = picked?.whatsappAccessToken || user?.whatsappAccessToken || process.env.META_ACCESS_TOKEN;
    const wabaId = picked?.wabaId || user?.wabaId || process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;

    if (!token || !wabaId) {
      return NextResponse.json({ success: false, message: "WhatsApp credentials not configured." }, { status: 400 });
    }

    const allTemplates: any[] = [];
    // ?all=1 returns every template (approved, in review, rejected…) so pages can show their status.
    const includeAll = new URL(req.url).searchParams.get("all") === "1";
    let url: string | null =
      `https://graph.facebook.com/v21.0/${wabaId}/message_templates?limit=100&fields=id,name,status,category,language,components,rejected_reason` +
      (includeAll ? "" : "&status=APPROVED");

    while (url) {
      const res: Response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();

      if (!res.ok || data.error) {
        console.error("Meta API error:", data.error);
        return NextResponse.json({ success: false, message: data.error?.message || "Failed to fetch from Meta" }, { status: 500 });
      }

      if (data.data) allTemplates.push(...data.data);
      url = data.paging?.next || null;
    }

    // Commerce templates keep their product/card setup in our DB.
    const commerceDocs: any[] = await Template.find({
      userId: session.user.id,
      commerce: { $ne: null },
    })
      .select("name commerce")
      .lean();
    const commerceByName = new Map(commerceDocs.map((d) => [d.name, d.commerce]));

    const templates = (await showOriginalLinks(allTemplates as any[])).map((t: any) => ({
      id: t.id,
      name: t.name,
      category: t.category,
      language: t.language,
      components: t.components,
      status: t.status || "APPROVED",
      rejectedReason: t.rejected_reason && t.rejected_reason !== "NONE" ? t.rejected_reason : null,
      commerce: commerceByName.get(t.name) || null,
    }));

    return NextResponse.json({ success: true, templates });
  } catch (error: any) {
    console.error("❌ Fetch Templates Error:", error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
