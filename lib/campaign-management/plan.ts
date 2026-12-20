/**
 * Campaign statistics correction engine: pure functions, no database access.
 *
 * Rules (see docs/campaign-management-plan.md):
 *  - Every recipient has ONE effective status (replied wins over the stored status).
 *  - A correction moves specific recipient records; counts are never written directly.
 *  - Each move needs evidence: a provider receipt, a message record, or a reconciliation reference.
 *  - Billing follows the worker: billable = sent/delivered/read/replied; keep the original charge,
 *    price newly-billable records with the existing pricing function, refund records that stop being billable.
 */

export const BUCKETS = ["sent", "delivered", "read", "replied", "failed", "invalid", "pending", "duplicate"] as const;
export type Bucket = (typeof BUCKETS)[number];
export type Counts = Record<Bucket, number>;

export const BILLABLE: ReadonlySet<string> = new Set(["sent", "delivered", "read", "replied"]);

export type EvidenceType = "provider_receipt" | "message_records" | "reconciliation_doc" | "admin_correction";

/** The parts of a CampaignReport the engine needs. */
export interface ReportLite {
  _id: string;
  phone: string;
  status: string; // stored status
  replies?: string[];
  reply?: string;
  sentWamid?: string | null;
  charged?: boolean;
  chargedAmount?: number;
}

/** Evidence available for one report, gathered by the caller from the database. */
export interface ReportEvidence {
  receiptStatus?: string | null; // Message.status for the report's sentWamid
  hasInboundAfterSend?: boolean; // an inbound message from this phone after the send
}

export interface PlannedChange {
  reportId: string;
  phone: string;
  from: Bucket;
  to: Bucket;
  fromStoredStatus: string;
  fromCharged: boolean;
  fromChargedAmount: number;
  toCharged: boolean;
  toChargedAmount: number;
  evidence: { type: EvidenceType; detail: string };
}

export interface Plan {
  before: Counts;
  after: Counts;
  changes: PlannedChange[];
  costBefore: number;
  costAfter: number;
  delta: number; // positive = customer owes more (debit), negative = credit
  shortfalls: { from: Bucket; to: Bucket; missing: number }[];
  errors: string[];
}

export const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export function emptyCounts(): Counts {
  return { sent: 0, delivered: 0, read: 0, replied: 0, failed: 0, invalid: 0, pending: 0, duplicate: 0 };
}

/** Real reply content (not just a status flag). Such records can never leave "replied". */
export function hasReplyContent(r: Pick<ReportLite, "replies" | "reply">): boolean {
  const list = Array.isArray(r.replies) ? r.replies.filter((x) => String(x ?? "").trim() !== "") : [];
  return list.length > 0 || String(r.reply ?? "").trim() !== "";
}

/** Same rule the campaign list/report routes use. Unknown statuses count as pending. */
export function effectiveStatus(r: Pick<ReportLite, "status" | "replies" | "reply">): Bucket {
  const s = String(r.status ?? "").trim().toLowerCase();
  if (s === "replied" || hasReplyContent(r)) return "replied";
  return (BUCKETS as readonly string[]).includes(s) ? (s as Bucket) : "pending";
}

export function countReports(reports: ReportLite[]): Counts {
  const c = emptyCounts();
  for (const r of reports) c[effectiveStatus(r)]++;
  return c;
}

export function costOf(reports: ReportLite[]): number {
  return round2(reports.reduce((s, r) => s + (Number(r.chargedAmount) || 0), 0));
}

/** Map a provider (Message) status to a report bucket. */
export function receiptBucket(status: unknown): Bucket | null {
  const s = String(status ?? "").toLowerCase();
  if (s === "undelivered") return "failed";
  if (["sent", "delivered", "read", "failed", "invalid"].includes(s)) return s as Bucket;
  return null;
}

/** Derived, mathematically consistent metrics from exclusive bucket counts. */
export function deriveMetrics(c: Counts, extraPending = 0) {
  const pending = c.pending + Math.max(0, extraPending);
  const total = c.sent + c.delivered + c.read + c.replied + c.failed + c.invalid + c.duplicate + pending;
  const accepted = c.sent + c.delivered + c.read + c.replied;
  const deliveredCum = c.delivered + c.read + c.replied;
  const readCum = c.read + c.replied;
  const failedCum = c.failed + c.invalid;
  const attempted = accepted + failedCum;
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 10000) / 100 : 0);
  return {
    total,
    pending,
    accepted,
    deliveredCum,
    readCum,
    failedCum,
    attempted,
    deliveryRate: pct(deliveredCum, attempted),
    readRate: pct(readCum, deliveredCum),
    replyRate: pct(c.replied, deliveredCum),
    failureRate: pct(failedCum, attempted),
  };
}

export function addCounts(a: Counts, b: Counts): Counts {
  const out = emptyCounts();
  for (const k of BUCKETS) out[k] = (a[k] || 0) + (b[k] || 0);
  return out;
}

/**
 * Which evidence supports moving this record into `to`? null = none from the data.
 */
export function evidenceFor(report: ReportLite, to: Bucket, ev: ReportEvidence | undefined): { type: EvidenceType; detail: string } | null {
  if (!ev) return null;
  const rb = receiptBucket(ev.receiptStatus);
  if (rb && rb === to && report.sentWamid) {
    return { type: "provider_receipt", detail: `Provider receipt for ${report.sentWamid} shows "${ev.receiptStatus}"` };
  }
  if (to === "replied" && ev.hasInboundAfterSend) {
    return { type: "message_records", detail: "Inbound message from this number after the campaign send" };
  }
  return null;
}

/** Can this record move at all? */
export function moveBlockedReason(report: ReportLite, from: Bucket, to: Bucket): string | null {
  if (from === to) return "same status";
  if (from === "replied" && hasReplyContent(report)) return "record has real reply content";
  if (BILLABLE.has(to) && !report.sentWamid && !BILLABLE.has(from)) {
    // Never claim a message was accepted by WhatsApp if there is no message id for it.
    return "no WhatsApp message id: it was never sent";
  }
  return null;
}

/** Billing for one move, following the worker + webhook refund rules. */
export function priceMove(report: ReportLite, from: Bucket, to: Bucket, newPrice: number) {
  const fromCharged = !!report.charged && (Number(report.chargedAmount) || 0) > 0;
  const fromChargedAmount = round2(Number(report.chargedAmount) || 0);
  const wasBillable = BILLABLE.has(from);
  const willBeBillable = BILLABLE.has(to);
  if (willBeBillable) {
    if (wasBillable && fromCharged) return { fromCharged, fromChargedAmount, toCharged: true, toChargedAmount: fromChargedAmount };
    const p = round2(Math.max(0, Number(newPrice) || 0));
    return { fromCharged, fromChargedAmount, toCharged: p > 0, toChargedAmount: p };
  }
  return { fromCharged, fromChargedAmount, toCharged: false, toChargedAmount: 0 };
}

function finish(reports: ReportLite[], changes: PlannedChange[], shortfalls: Plan["shortfalls"], errors: string[]): Plan {
  const before = countReports(reports);
  const after = { ...before };
  let costAfter = costOf(reports);
  for (const ch of changes) {
    after[ch.from]--;
    after[ch.to]++;
    costAfter += ch.toChargedAmount - ch.fromChargedAmount;
  }
  const costBefore = costOf(reports);
  costAfter = round2(costAfter);
  return { before, after, changes, costBefore, costAfter, delta: round2(costAfter - costBefore), shortfalls, errors };
}

/**
 * Mode 1: reconcile every record whose stored status disagrees with its provider receipt.
 * Replied records with reply content are left alone; receipts only ever move a record to what the receipt says.
 */
export function planReconcile(
  reports: ReportLite[],
  evidence: Map<string, ReportEvidence>,
  priceFor: (r: ReportLite) => number,
): Plan {
  const changes: PlannedChange[] = [];
  for (const r of reports) {
    const from = effectiveStatus(r);
    const ev = evidence.get(String(r._id));
    const to = receiptBucket(ev?.receiptStatus);
    if (!to || to === from || !r.sentWamid) continue;
    if (from === "replied") continue; // a reply is newer information than any delivery receipt
    // Receipts only move forward through the lifecycle, or to failure.
    const order: Record<string, number> = { pending: 0, sent: 1, delivered: 2, read: 3 };
    if (to in order && from in order && order[to] < order[from]) continue;
    if (moveBlockedReason(r, from, to)) continue;
    const e = evidenceFor(r, to, ev)!;
    changes.push({ reportId: String(r._id), phone: r.phone, from, to, fromStoredStatus: r.status, ...priceMove(r, from, to, priceFor(r)), evidence: e });
  }
  return finish(reports, changes, [], []);
}

/**
 * Mode 2: reach the admin's target counts by moving records. Records with a matching receipt are
 * chosen first; the rest are moved as an admin correction (recorded in the audit trail).
 */
export function planTargets(
  reports: ReportLite[],
  targets: Partial<Counts>,
  evidence: Map<string, ReportEvidence>,
  priceFor: (r: ReportLite) => number,
  reconciliationRef: string | null,
): Plan {
  const before = countReports(reports);
  const errors: string[] = [];
  const target: Counts = { ...before };
  for (const k of BUCKETS) {
    if (targets[k] === undefined || targets[k] === null) continue;
    const v = Number(targets[k]);
    if (!Number.isInteger(v) || v < 0) errors.push(`${k}: must be a whole number of 0 or more`);
    else target[k] = v;
  }
  const sumBefore = BUCKETS.reduce((s, k) => s + before[k], 0);
  const sumAfter = BUCKETS.reduce((s, k) => s + target[k], 0);
  if (sumAfter !== sumBefore) {
    errors.push(`The eight counts must still add up to ${sumBefore} recipients (now ${sumAfter}). A correction moves records between statuses; it can't add or remove recipients.`);
  }
  if (errors.length) return finish(reports, [], [], errors);

  const surplus = BUCKETS.filter((k) => before[k] > target[k]).map((k) => ({ k, n: before[k] - target[k] }));
  const deficit = BUCKETS.filter((k) => target[k] > before[k]).map((k) => ({ k, n: target[k] - before[k] }));

  const used = new Set<string>();
  const changes: PlannedChange[] = [];
  const shortfalls: Plan["shortfalls"] = [];
  const byBucket = new Map<Bucket, ReportLite[]>();
  for (const r of reports) {
    const b = effectiveStatus(r);
    if (!byBucket.has(b)) byBucket.set(b, []);
    byBucket.get(b)!.push(r);
  }

  const take = (from: Bucket, to: Bucket, n: number, needEvidence: boolean) => {
    let moved = 0;
    for (const r of byBucket.get(from) || []) {
      if (moved >= n) break;
      const id = String(r._id);
      if (used.has(id) || moveBlockedReason(r, from, to)) continue;
      const ev = evidenceFor(r, to, evidence.get(id));
      if (needEvidence && !ev) continue;
      const e = ev || (reconciliationRef
        ? { type: "reconciliation_doc" as const, detail: `Reconciliation reference: ${reconciliationRef}` }
        : { type: "admin_correction" as const, detail: "Admin correction" });
      used.add(id);
      changes.push({ reportId: id, phone: r.phone, from, to, fromStoredStatus: r.status, ...priceMove(r, from, to, priceFor(r)), evidence: e });
      moved++;
    }
    return moved;
  };

  // Pass 1: records with a matching receipt. Pass 2: everything else, as an admin correction.
  for (const pass of [true, false]) {
    for (const d of deficit) {
      for (const s of surplus) {
        if (d.n === 0) break;
        if (s.n === 0) continue;
        const moved = take(s.k, d.k, Math.min(s.n, d.n), pass);
        s.n -= moved;
        d.n -= moved;
      }
    }
  }
  for (const d of deficit) {
    if (d.n > 0) {
      const from = surplus.find((s) => s.n > 0)?.k ?? "pending";
      shortfalls.push({ from, to: d.k, missing: d.n });
    }
  }
  if (shortfalls.length) {
    errors.push(
      "Some of these numbers can't be reached: recipients who actually replied always stay under Reply, and messages WhatsApp never accepted can't be counted as Sent/Delivered/Read/Reply.",
    );
  }
  return finish(reports, changes, shortfalls, errors);
}

/** Reverse of a set of applied changes (for rollback). Restores the exact original values. */
export function reverseChanges(changes: PlannedChange[]): PlannedChange[] {
  return changes.map((c) => ({
    ...c,
    from: c.to,
    to: c.from,
    fromStoredStatus: c.to,
    fromCharged: c.toCharged,
    fromChargedAmount: c.toChargedAmount,
    toCharged: c.fromCharged,
    toChargedAmount: c.fromChargedAmount,
    evidence: { type: "reconciliation_doc", detail: "Rollback of an earlier adjustment" },
  }));
}

/** Stable fingerprint of a plan so "apply" can verify it's the same plan the admin reviewed. */
export function planFingerprint(p: Pick<Plan, "changes" | "delta">): string {
  const s = p.changes.map((c) => `${c.reportId}:${c.from}>${c.to}:${c.toChargedAmount}`).sort().join("|") + `#${p.delta}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0") + ":" + p.changes.length;
}
