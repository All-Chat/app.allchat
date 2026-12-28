/** The points of a chart over the last `days` days: each day ("2026-12-28"), or each month ("2026-12") when they are too many. today = days since 1970 */
export function chartSpots(today: number, days: number): string[] {
  const all = Array.from({ length: days }, (_, i) => new Date((today - days + 1 + i) * 86400_000).toISOString());
  return days > 90 ? [...new Set(all.map((d) => d.slice(0, 7)))] : all.map((d) => d.slice(0, 10));
}
