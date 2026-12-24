/* eslint-disable @typescript-eslint/no-explicit-any */
/** Which bills the admin wants to see or download: one month (Indian time) and a search word. */
export const monthOk = (m: string) => /^20\d\d-(0[1-9]|1[0-2])$/.test(m);

export function billQuery(month: string, search: string, userIds: string[] = []) {
  const q: any = { status: "paid" };
  if (monthOk(month)) {
    const [y, m] = month.split("-").map(Number);
    const from = (yy: number, mm: number) => new Date(Date.UTC(yy, mm - 1, 1) - 5.5 * 3600_000);
    q.paidAt = { $gte: from(y, m), $lt: from(y, m + 1) };
  }
  const word = search.trim().slice(0, 100);
  if (word) {
    const rx = new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    q.$or = [{ billNo: rx }, { "buyer.name": rx }, { "buyer.gstin": rx }, { paymentId: word }, { userId: { $in: userIds } }];
  }
  return q;
}
