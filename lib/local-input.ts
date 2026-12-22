/** A date as the "YYYY-MM-DDTHH:mm" a datetime-local box needs, in the person's own timezone. */
export function toLocalInput(d: Date): string {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
