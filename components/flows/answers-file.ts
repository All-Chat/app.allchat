import type { FlowAnswer } from "@/lib/meta-flows";

export type AnswerRow = { id: string; phone: string; at: string; answers: FlowAnswer[] };
export const when = (at: string) => new Date(at).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

/** The answers as a file for Excel: one line per customer, the questions as columns. */
export function downloadAnswers(name: string, rows: AnswerRow[], flowName?: (r: AnswerRow) => string) {
  const columns = [...new Set(rows.flatMap((r) => r.answers.map((a) => a.q)))];
  // A cell that starts like a formula must stay text in Excel
  const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  const lines = [[...(flowName ? ["Flow"] : []), "Phone", "Time", ...columns], ...rows.map((r) => [...(flowName ? [flowName(r)] : []), r.phone, when(r.at), ...columns.map((q) => r.answers.find((a) => a.q === q)?.a || "")])];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff", lines.map((l) => l.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
  a.download = `${name.replace(/[^\w-]+/g, "-")}-answers.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
