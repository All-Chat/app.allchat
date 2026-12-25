/** Safe for the browser. */
export const pointsFor = (amount: number, rupeesPerPoint: number) => (amount > 0 && rupeesPerPoint > 0 ? Math.floor(amount / rupeesPerPoint + 1e-9) : 0);
