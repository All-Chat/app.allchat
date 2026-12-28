/** "Card 2: Interested, Card 3: Buy now (link)" for the report and the Excel file. The same tap again is named once. */
export const tapWords = (taps: { card: number; button: string; kind: string }[] | undefined) =>
  [...new Set((taps || []).map((t) => `Card ${t.card}: ${t.button || "Button"}${t.kind === "link" ? " (link)" : ""}`))].join(", ");
