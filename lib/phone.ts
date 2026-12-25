/**
 * One rule for phone numbers in the whole app: digits only, with the country code. The price of a message depends on the
 * country, so a number without its code would be charged (and sent) wrongly: 98765 43210 looks like Iran (+98).
 * Safe for the browser.
 */
import { COUNTRIES, countryOf } from "@/lib/meta-rates";

/** Digits after the country code, [least, most]. Only countries where the usual 7 to 10 is not right. */
const LENGTH: Record<string, [number, number]> = {
  "1": [10, 10], "7": [10, 10], "52": [10, 10], "57": [10, 10], "63": [10, 10], "90": [10, 10], "91": [10, 10], "92": [10, 10], "234": [10, 10],
  "86": [11, 11], "55": [10, 11], "54": [10, 11], "62": [8, 11], "49": [7, 11], "43": [7, 11],
};
const lengthOf = (code: string) => LENGTH[code] || [7, 10];
const digitsOf = (v: unknown) => String(v ?? "").replace(/\D/g, "");

/** The full number. `code` is the country for numbers written without one; numbers with + or 00 keep their own. */
export function fullNumber(raw: unknown, code = "91"): string {
  let s = String(raw ?? "").trim();
  // Excel: 9.87654E+11 or 919876543210.0
  if (/^\d+(\.\d+)?e\+?\d+$/i.test(s) || /^\d+\.\d{1,2}$/.test(s)) s = Number(s).toFixed(0);
  const whole = /^[^\d]*\+/.test(s) || /^[^\d]*00/.test(s);
  const d = digitsOf(s).replace(/^0+/, "");
  if (!d || whole) return d;
  const cc = digitsOf(code) || "91";
  const [least, most] = lengthOf(cc);
  if (d.startsWith(cc) && d.length - cc.length >= least) return d;
  return d.length <= most ? cc + d : d;
}

/** Can this full number be real? Checks the length for its country. */
export function numberOk(full: string): boolean {
  if (!/^\d{8,15}$/.test(full)) return false;
  const code = codeOf(full);
  if (!code) return true;
  const [least, most] = lengthOf(code), rest = full.length - code.length;
  return rest >= least && (least !== most || rest === most);
}

/** The country code a full number starts with, "" when unknown. */
export function codeOf(full: unknown): string {
  const d = digitsOf(full);
  return countryOf(d)?.codes.filter((c) => d.startsWith(c)).sort((a, b) => b.length - a.length)[0] || "";
}

export type CountryChoice = { code: string; name: string };
/** Every country, for lists. Kazakhstan is dialled like Russia. */
export const ALL_COUNTRIES: CountryChoice[] = COUNTRIES.filter((c) => c.iso !== "KZ").map((c) => ({ code: c.codes[0], name: c.iso === "RU" ? "Russia, Kazakhstan" : c.name }));
