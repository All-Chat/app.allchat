/** Counting of a quotation. Safe for the browser, so the page and the server always show the same total. */
export type QuoteItem = { name: string; qty: number; price: number };
const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function quoteTotal(items: QuoteItem[], discount: number, tax: number) {
  const sum = round(items.reduce((a, i) => a + round(i.qty * i.price), 0));
  const off = Math.min(sum, Math.max(0, round(discount || 0)));
  const taxed = round(((sum - off) * (tax || 0)) / 100);
  return { sum, off, taxed, total: round(sum - off + taxed) };
}
export const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
