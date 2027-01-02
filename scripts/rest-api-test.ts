/* npx tsx scripts/rest-api-test.ts : the list of the REST API, old menu locks, and that no address opens more than it should */
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { allNavLinks, categories } from "../components/navConfig";
import { FEATURE_GROUPS, writtenOut } from "../lib/feature-list";
import { DEFAULT_PLANS, planAccessLists } from "../lib/plan-features";
import { LIMIT_RESOURCES } from "../lib/limitResources";
import { apiGuidePdf, guideGroups } from "../lib/api-guide-pdf";
import { DEFAULT_BRAND } from "../lib/brand";
import { addedTo, API_GROUPS, curlOf, findEndpoint, targetOf } from "../lib/rest-api";
import { currentLocks, effectiveSidebar } from "../lib/sidebar-access";

const all = API_GROUPS.flatMap((g) => g.items);
const direct = readFileSync("lib/integrations/api-direct.ts", "utf8") + readFileSync("lib/integrations/api-customers.ts", "utf8");
for (const e of all) {
  const sample = e.path.replace(/:\w+/g, "abc123");
  assert.equal(findEndpoint(e.m, sample)?.item.path, e.path, `${e.m} ${e.path} is hidden by another one`);
  if (e.to) {
    // The dashboard address exists and has this method
    const dir = `app/api/${e.to.split("?")[0]}`.replace("media/:id", "media/[mediaId]").replace("integrations/webhooks", "integrations/[appId]").replace(/:id/g, "[id]");
    assert.ok(existsSync(`${dir}/route.ts`), `${e.path}: ${dir} is missing`);
    assert.match(readFileSync(`${dir}/route.ts`, "utf8"), new RegExp(`export (async function|const) ${e.via || e.m}\\b`), `${e.path}: ${e.via || e.m} is missing in ${dir}`);
    assert.doesNotMatch(e.to, /^(admin|account|auth|reseller|recharge|plans|settings$|tenant(?!\/users$)|panel|password)/, `${e.path} must not be open`);
  } else if (!["/me", "/messages", "/templates", "/contacts", "/customers", "/customers/login"].includes(e.path)) assert.ok(direct.includes(`"${e.m} ${e.path}"`), `${e.m} ${e.path} does nothing`);
}
for (const g of API_GROUPS) if (g.page) assert.ok(allNavLinks.some((l) => l.href === g.page), `${g.title}: ${g.page} is not in the menu`);
// An account in the address can't be chosen by the caller
assert.equal(findEndpoint("GET", "/campaigns/../admin"), null);
assert.equal(findEndpoint("GET", "/campaigns/a%2Fb"), null);
assert.equal(findEndpoint("GET", "/admin/users"), null);
const at = (m: string, p: string, q = "") => { const f = findEndpoint(m, p)!; return targetOf(f.item, f.params, new URLSearchParams(q)); };
assert.equal(at("GET", "/transactions", "page=2&userId=other"), "/api/user/transactions?page=2");
assert.equal(at("GET", "/campaigns", "id=other&limit=5"), "/api/campaigns/list?limit=5");
assert.equal(at("GET", "/campaigns/abc/report", "id=other&page=3"), "/api/campaigns/list?id=abc&page=3");
assert.ok(findEndpoint("GET", "/campaigns/abc/report")!.item.own);
assert.equal(at("GET", "/flows/answers"), "/api/flows?answers=all");
const stop = findEndpoint("POST", "/flows/77/stop")!;
assert.deepEqual(addedTo(stop.item, stop.params), { id: "77", action: "stop" });

// A lock from before the menu was divided still closes the same pages
const messaging = ["/chat", "/dashboard/templates", "/dashboard/carousel-template", "/dashboard/template-library", "/dashboard/template-groups", "/dashboard/flows", "/dashboard/view-templates", "/send-message", "/test-messages", "/web-widget"];
const contacts = ["/contacts", "/opt-numbers", "/forms", "/forms/responses"];
for (const [old, pages] of [["category:Messaging", messaging], ["category:Contacts", contacts]] as const) {
  const closed = writtenOut(currentLocks([old]));
  for (const p of pages) assert.ok(closed.includes(p), `${p} opened by itself`);
  assert.deepEqual(closed.filter((p) => !(pages as readonly string[]).includes(p) && p !== "/dashboard/flows/responses"), []);
}
// "Social Tools" came out of Social Media: a plan without social closes both, a plan with it opens both again
for (const p of ["/social/inbox", "/social/hashtags", "/social/sales"]) assert.ok(writtenOut(["category:Social Media"]).includes(p), `${p} opened by itself`);
const [basic, , pro] = DEFAULT_PLANS;
const shut = planAccessLists(basic, {});
assert.ok(currentLocks(shut.hiddenSidebarLinks).includes("category:Social Tools"));
assert.ok(!planAccessLists(pro, { hiddenSidebarLinks: currentLocks(shut.hiddenSidebarLinks) }).hiddenSidebarLinks.some((l) => l.includes("Social")));
assert.deepEqual(effectiveSidebar({ hiddenSidebarLinks: ["category:Sheets"], removedSidebarLinks: ["category:Contacts"] }), { hiddenSidebarLinks: ["category:Sheets"], removedSidebarLinks: ["category:Customers", "/forms", "/forms/responses"] });
// Every dropdown is short, and every page and limit can be switched in the admin panel
for (const c of categories) assert.ok(c.items.length <= 7, `${c.title} has too many links`);
const features = FEATURE_GROUPS.flatMap((g) => g.features);
const linked = new Set(features.flatMap((f) => f.links)), limited = new Set(features.flatMap((f) => f.limits));
for (const c of categories) for (const l of c.items) assert.ok(linked.has(l.href), `${l.href} is not in the feature list`);
for (const k of LIMIT_RESOURCES) assert.ok(limited.has(k), `the limit ${k} is not in the feature list`);
// The guide: examples fit in a line of the PDF, and a key for some functions gets only those
for (const e of all) for (const l of curlOf("https://dashboard.example.com", e, `ac_live_${"x".repeat(32)}`).split("\n")) assert.ok(l.length <= 107, `too long for the PDF: ${l}`);
assert.deepEqual(guideGroups(["Templates"]).map((g) => g.title), ["Templates"]);
assert.equal(guideGroups([]).length, API_GROUPS.length - 1, "customers only for keys that may");
assert.deepEqual(guideGroups(["Templates"], true).map((g) => g.title), ["Templates", "Your own customers"]);
async function guide() {
  const { getDocumentProxy, extractText } = await import("unpdf");
  const make = async (brand: typeof DEFAULT_BRAND, groups: string[], customers = false) => { const pdf = await apiGuidePdf({ customer: "Asha Traders", name: "Website", prefix: "ac_live_abcdef", key: "ac_live_secret-token-of-the-usual-length-1", groups, customers }, brand, "https://app.test"); if (process.argv[2] && !brand.isWhiteLabel) writeFileSync(process.argv[2], pdf); return (await extractText(await getDocumentProxy(new Uint8Array(pdf)), { mergePages: true })).text; };
  const [full, agency] = await Promise.all([make(DEFAULT_BRAND, [], true), make({ ...DEFAULT_BRAND, isWhiteLabel: true, name: "Agency One" }, ["Templates"])]);
  assert.ok(full.includes("ac_live_secret-token-of-the-usual-length-1"));
  for (const g of API_GROUPS) assert.ok(full.includes(g.title), g.title);
  assert.ok(full.includes("X-Customer-Id") && !agency.includes("X-Customer-Id"));
  assert.doesNotMatch(agency, /AllChat/, "an agency's customer never sees our name");
  assert.ok(agency.includes("Agency One") && !agency.includes("/api/v1/campaigns"));
  console.log("guide: ok");
}
guide().catch((e) => { console.error(e); process.exit(1); });
console.log(`ok: ${all.length} addresses, ${categories.length} dropdowns`);
