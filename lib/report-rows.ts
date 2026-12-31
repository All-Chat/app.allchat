/* eslint-disable @typescript-eslint/no-explicit-any */
/** Times and rows of campaign reports. Only real times: a time WhatsApp never sent stays empty. Safe for the browser. */

const good = (d: unknown) => (d && !isNaN(new Date(d as string).getTime()) ? new Date(d as string) : null);
/** The server may run on another clock (UTC), so its reports say India. A browser uses the time of the person who looks. */
const timeZone = typeof window === "undefined" ? "Asia/Kolkata" : undefined;

/** "31 Dec 2026, 12:20 pm" */
export const reportTime = (d: unknown) => good(d)?.toLocaleString("en-IN", { timeZone, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) || "";
/** "2026-12-31 12:20:38": sorts correctly in Excel */
export const excelTime = (d: unknown) => good(d)?.toLocaleString("sv-SE", { timeZone }) || "";

export const repliesOf = (r: any): string[] => (r.replies?.length ? r.replies : r.reply ? [r.reply] : []);
/** When reply number `i` came. Old rows have fewer times than replies: the times belong to the newest ones. */
export function replyTime(r: any, i: number): unknown {
  const n = repliesOf(r).length, times: unknown[] = r.replyTimes || [];
  return times[i - Math.max(0, n - times.length)] || (i === n - 1 ? r.repliedAt : null) || null;
}

export function statusLabel(rawStatus: string, replies: number): string {
  if (replies > 0) return `Replied (${replies})`;
  const status = (rawStatus || "").trim().toLowerCase();
  if (status === "invalid") return "Invalid Number";
  if (!status || status === "queued") return "Pending";
  return status.charAt(0).toUpperCase() + status.slice(1);
}

/** One person of a campaign, for the Google Sheets */
export function sheetRow(item: any, additionalFields: string[]) {
  const replies = repliesOf(item);
  const row: any = {
    name: String(item.name || "").trim() || "N/A",
    phone: String(item.phone || "").trim() || "N/A",
    status: statusLabel(String(item.status || ""), replies.length),
    error: String(item.error || "").trim(),
    tags: Array.isArray(item.tags) ? item.tags.filter(Boolean).join(", ") : "",
    deliveredTime: reportTime(item.deliveredAt),
    readTime: reportTime(item.readAt),
    repliedTime: reportTime(item.repliedAt),
  };
  additionalFields.forEach((field, idx) => (row[field] = item.additionalData?.[idx] || ""));
  for (let i = 0; i < 5; i++) {
    row[`Reply ${i + 1}`] = replies[i] || "";
    row[`Reply ${i + 1} Time`] = replies[i] ? reportTime(replyTime(item, i)) : "";
  }
  return row;
}
