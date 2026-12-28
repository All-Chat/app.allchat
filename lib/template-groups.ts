/* eslint-disable @typescript-eslint/no-explicit-any */
export type GroupNumbers = { sent: number; delivered: number; read: number; clicked: number };
export const NUMBER_DAYS = 30;

/** Meta sends one row per group and day. Clicks come as a number or as a list per button, where "unique" ones would count twice. */
export function addNumbers(data: any): Record<string, GroupNumbers> {
  const out: Record<string, GroupNumbers> = {};
  for (const row of (data?.data || []).flatMap((d: any) => d.data_points || [])) {
    const sum = (out[String(row.template_group_id)] ||= { sent: 0, delivered: 0, read: 0, clicked: 0 });
    sum.sent += Number(row.sent) || 0;
    sum.delivered += Number(row.delivered) || 0;
    sum.read += Number(row.read) || 0;
    sum.clicked += Array.isArray(row.clicked)
      ? row.clicked.filter((c: any) => !/^unique/i.test(c.type || "")).reduce((n: number, c: any) => n + (Number(c.count) || 0), 0)
      : Number(row.clicked) || 0;
  }
  return out;
}

/** Which templates to add and take out so that a group has exactly `wanted`. */
export const groupChange = (now: string[], wanted: string[]) => ({ add: wanted.filter((id) => !now.includes(id)), remove: now.filter((id) => !wanted.includes(id)) });
