/* eslint-disable @typescript-eslint/no-explicit-any */
import MetaSocialAccount from "@/models/MetaSocialAccount";
import MetaLead from "@/models/MetaLead";
import { metaRoute, accountToken, graphAll, requirePage } from "@/lib/meta-social";

export const runtime = "nodejs";

/** Instant forms on every connected Page, with how many leads AllChat has stored for each. */
export const GET = metaRoute(async (actor) => {
  requirePage(actor, "/lead-ads/forms", "/meta-ads/create");
  const pages = await MetaSocialAccount.find({ userId: actor.ownerId, platform: "facebook", enabled: true }).lean();
  const counts = await MetaLead.aggregate([{ $match: { userId: actor.ownerId } }, { $group: { _id: "$formId", n: { $sum: 1 }, last: { $max: "$createdTime" } } }]);
  const countMap = new Map(counts.map((c) => [c._id, c]));

  const out: any[] = [];
  const errors: { page: string; error: string }[] = [];
  await Promise.all(
    pages.map(async (p) => {
      try {
        const forms = await graphAll(`/${p.accountId}/leadgen_forms`, {
          token: accountToken(p as any),
          params: { fields: "id,name,status,leads_count,created_time,locale,questions{key,label,type}", limit: 100 },
        });
        for (const f of forms) {
          const c: any = countMap.get(f.id);
          out.push({
            id: f.id,
            name: f.name,
            status: f.status,
            metaLeads: f.leads_count ?? null,
            stored: c?.n || 0,
            lastLeadAt: c?.last || null,
            createdAt: f.created_time,
            questions: (f.questions || []).map((q: any) => q.label || q.key),
            pageId: p.accountId,
            pageName: p.name,
            pagePicture: p.picture,
          });
        }
      } catch (e: any) {
        errors.push({ page: p.name, error: e?.message || "Could not load forms" });
      }
    })
  );
  out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return Response.json({ forms: out, errors });
});
