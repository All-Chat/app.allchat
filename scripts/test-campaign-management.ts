/* Unit tests for the Campaign Management correction engine (no database).
 * Run: npx tsx scripts/test-campaign-management.ts
 */
import assert from "node:assert/strict";
import {
  countReports, costOf, deriveMetrics, effectiveStatus, planReconcile, planTargets, reverseChanges, planFingerprint,
  ReportLite, ReportEvidence, addCounts, emptyCounts,
} from "../lib/campaign-management/plan";

let passed = 0;
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log("  ✓", name); } catch (e) { console.error("  ✗", name); throw e; }
}

const PRICE = 0.9;
const priceFor = () => PRICE;
const r = (id: string, status: string, extra: Partial<ReportLite> = {}): ReportLite => ({
  _id: id, phone: `9100000${id}`, status,
  sentWamid: ["sent", "delivered", "read", "replied", "failed", "invalid"].includes(status) ? `wamid.${id}` : null,
  charged: ["sent", "delivered", "read", "replied"].includes(status),
  chargedAmount: ["sent", "delivered", "read", "replied"].includes(status) ? PRICE : 0,
  ...extra,
});

// 10 recipients: 3 sent, 2 delivered, 1 read, 1 replied (real reply), 1 failed (sent then failed: refunded), 1 failed at send (no wamid), 1 pending
const reports: ReportLite[] = [
  r("01", "sent"), r("02", "sent"), r("03", "sent"),
  r("04", "delivered"), r("05", "delivered"),
  r("06", "read"),
  r("07", "read", { replies: ["Yes please"] }),
  r("08", "failed"),
  r("09", "failed", { sentWamid: null }),
  r("10", "pending"),
];

console.log("Campaign Management engine");

test("effective status: a real reply wins over the stored status", () => {
  assert.equal(effectiveStatus(reports[6]), "replied");
  assert.equal(effectiveStatus({ status: "Weird" }), "pending");
});

test("counts are exclusive buckets that add up to the recipients", () => {
  const c = countReports(reports);
  assert.deepEqual(c, { sent: 3, delivered: 2, read: 1, replied: 1, failed: 2, invalid: 0, pending: 1, duplicate: 0 });
  assert.equal(Object.values(c).reduce((a, b) => a + b, 0), reports.length);
});

test("cost = sum of charged amounts (refunded failures are 0)", () => {
  assert.equal(costOf(reports), 6.3); // 7 billable × 0.90
});

test("derived metrics: cumulative delivered and consistent rates", () => {
  const m = deriveMetrics(countReports(reports), 2); // 2 recipients with no record yet
  assert.equal(m.total, 12);
  assert.equal(m.pending, 3);
  assert.equal(m.deliveredCum, 4); // delivered 2 + read 1 + replied 1
  assert.equal(m.readCum, 2);
  assert.equal(m.attempted, 9); // 7 accepted + 2 failed
  assert.equal(m.deliveryRate, 44.44);
  assert.equal(m.readRate, 50);
  assert.equal(m.replyRate, 25);
  assert.equal(m.failureRate, 22.22);
});

test("combined stats add counts, not percentages", () => {
  const a = { ...emptyCounts(), delivered: 1, failed: 9 };
  const b = { ...emptyCounts(), delivered: 90, failed: 0 };
  const m = deriveMetrics(addCounts(a, b));
  assert.equal(m.deliveryRate, 91); // 91/100, not the average of 10% and 100%
});

const evidence = new Map<string, ReportEvidence>([
  ["01", { receiptStatus: "delivered" }], // receipt says delivered
  ["02", { receiptStatus: "failed" }], // receipt says failed → refund
  ["03", { receiptStatus: "sent" }], // agrees
  ["04", { receiptStatus: "sent" }], // older receipt: never move backwards
  ["05", { receiptStatus: "read", hasInboundAfterSend: true }],
  ["07", { receiptStatus: "read" }], // replied: left alone
]);

test("reconcile: only receipt-backed moves, forward or to failure, never backwards", () => {
  const p = planReconcile(reports, evidence, priceFor);
  const moves = p.changes.map((c) => `${c.reportId}:${c.from}>${c.to}`).sort();
  assert.deepEqual(moves, ["01:sent>delivered", "02:sent>failed", "05:delivered>read"]);
  assert.ok(p.changes.every((c) => c.evidence.type === "provider_receipt"));
  assert.equal(p.delta, -0.9); // 02 refunded
  assert.equal(p.costAfter, 5.4);
  assert.equal(p.errors.length, 0);
});

test("targets: total must stay the same", () => {
  const p = planTargets(reports, { delivered: 5 }, evidence, priceFor, null);
  assert.equal(p.changes.length, 0);
  assert.match(p.errors[0], /add up to 10/);
});

test("targets: plain admin edit saves directly; records with a receipt are used first", () => {
  // sent 3→1, delivered 2→4: needs 2 moves sent→delivered. Only 01 has a delivered receipt.
  const p = planTargets(reports, { sent: 1, delivered: 4 }, evidence, priceFor, null);
  assert.equal(p.errors.length, 0);
  assert.equal(p.changes.length, 2);
  assert.equal(p.changes[0].evidence.type, "provider_receipt");
  assert.equal(p.changes[1].evidence.type, "admin_correction");
  assert.deepEqual(p.after, { ...p.before, sent: 1, delivered: 4 });
});

test("targets: a reconciliation reference covers the rest, labelled as such", () => {
  const p = planTargets(reports, { sent: 1, delivered: 4 }, evidence, priceFor, "META-EXPORT-2026-12");
  assert.equal(p.errors.length, 0);
  assert.equal(p.changes.length, 2);
  assert.equal(p.changes[0].evidence.type, "provider_receipt");
  assert.equal(p.changes[1].evidence.type, "reconciliation_doc");
  assert.equal(p.delta, 0); // sent→delivered keeps the original charge
  assert.deepEqual(p.after, { ...p.before, sent: 1, delivered: 4 });
});

test("targets: a record with real reply text can never leave Reply", () => {
  const p = planTargets(reports, { replied: 0, read: 2 }, evidence, priceFor, "TICKET-1");
  assert.ok(p.errors.length > 0);
  assert.equal(p.changes.length, 0);
});

test("targets: a record never sent (no message id) can't become billable", () => {
  // failed 2→0, sent 3→5: 08 has a wamid (ok, re-charged), 09 never sent (blocked)
  const p = planTargets(reports, { failed: 0, sent: 5 }, new Map(), priceFor, "TICKET-2");
  assert.ok(p.errors.length > 0);
  assert.equal(p.shortfalls[0].missing, 1);
});

test("pricing: moving a refunded failure back to delivered charges the current price once", () => {
  const p = planTargets(reports, { failed: 1, delivered: 3 }, new Map(), () => 1.15, "TICKET-3");
  assert.equal(p.errors.length, 0);
  assert.equal(p.changes[0].reportId, "08");
  assert.equal(p.changes[0].toChargedAmount, 1.15);
  assert.equal(p.delta, 1.15);
});

test("pricing: delivered → invalid refunds exactly the original charge", () => {
  const custom = [r("A", "delivered", { chargedAmount: 0.73 }), r("B", "sent")];
  const p = planTargets(custom, { delivered: 0, invalid: 1 }, new Map(), priceFor, "TICKET-4");
  assert.equal(p.delta, -0.73);
});

test("rollback restores the exact original values and reverses the money", () => {
  const p = planTargets(reports, { failed: 1, delivered: 3 }, new Map(), () => 1.15, "TICKET-3");
  const back = reverseChanges(p.changes);
  assert.equal(back[0].to, "failed");
  assert.equal(back[0].toChargedAmount, 0);
  assert.equal(back[0].toCharged, false);
  assert.equal(back[0].fromStoredStatus, "delivered");
  const d = back.reduce((s, c) => s + c.toChargedAmount - c.fromChargedAmount, 0);
  assert.equal(Math.round(d * 100) / 100, -1.15);
});

test("fingerprint changes when the plan changes", () => {
  const a = planReconcile(reports, evidence, priceFor);
  const b = planReconcile(reports, new Map([["01", { receiptStatus: "delivered" }]]), priceFor);
  assert.equal(planFingerprint(a), planFingerprint(planReconcile(reports, evidence, priceFor)));
  assert.notEqual(planFingerprint(a), planFingerprint(b));
});

console.log(`\n${passed} tests passed`);
