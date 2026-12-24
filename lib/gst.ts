/** GST rules for the bills of "Add balance". Safe for the browser. */

/** GST state code and name */
export const STATES: [string, string][] = [
  ["35", "Andaman and Nicobar Islands"], ["37", "Andhra Pradesh"], ["12", "Arunachal Pradesh"], ["18", "Assam"], ["10", "Bihar"], ["04", "Chandigarh"],
  ["22", "Chhattisgarh"], ["26", "Dadra and Nagar Haveli and Daman and Diu"], ["07", "Delhi"], ["30", "Goa"], ["24", "Gujarat"], ["06", "Haryana"],
  ["02", "Himachal Pradesh"], ["01", "Jammu and Kashmir"], ["20", "Jharkhand"], ["29", "Karnataka"], ["32", "Kerala"], ["38", "Ladakh"], ["31", "Lakshadweep"],
  ["23", "Madhya Pradesh"], ["27", "Maharashtra"], ["14", "Manipur"], ["17", "Meghalaya"], ["15", "Mizoram"], ["13", "Nagaland"], ["21", "Odisha"],
  ["34", "Puducherry"], ["03", "Punjab"], ["08", "Rajasthan"], ["11", "Sikkim"], ["33", "Tamil Nadu"], ["36", "Telangana"], ["16", "Tripura"],
  ["09", "Uttar Pradesh"], ["05", "Uttarakhand"], ["19", "West Bengal"],
];
export const stateName = (code: string) => STATES.find(([c]) => c === code)?.[1] || "";

const round2 = (n: number) => Math.round(n * 100) / 100;

/** A GST number has a check letter at the end, so a typing mistake is found. */
export function gstinOk(gstin: string): boolean {
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin) || !stateName(gstin.slice(0, 2))) return false;
  const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const p = chars.indexOf(gstin[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return chars[(36 - (sum % 36)) % 36] === gstin[14];
}

/** Same state: half CGST and half SGST. Another state: all IGST. */
export function taxSplit(gst: number, sellerState: string, buyerState: string) {
  if (sellerState !== buyerState) return { cgst: 0, sgst: 0, igst: gst };
  const cgst = round2(gst / 2);
  return { cgst, sgst: round2(gst - cgst), igst: 0 };
}

/** "26-27" for 24 December 2026: the Indian financial year starts on 1 April. */
export function financialYear(d: Date): string {
  const [y, m] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" }).format(d).split("-").map(Number);
  const from = m >= 4 ? y : y - 1;
  return `${String(from).slice(2)}-${String(from + 1).slice(2)}`;
}

const ONES = "Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen".split(" ");
const TENS = "x x Twenty Thirty Forty Fifty Sixty Seventy Eighty Ninety".split(" ");
function words(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ` ${ONES[n % 10]}` : "");
  for (const [size, name] of [[10_000_000, "Crore"], [100_000, "Lakh"], [1000, "Thousand"], [100, "Hundred"]] as [number, string][])
    if (n >= size) return `${words(Math.floor(n / size))} ${name}${n % size ? ` ${words(n % size)}` : ""}`;
  return "";
}
export function amountInWords(amount: number): string {
  const paise = Math.round(amount * 100);
  const rest = paise % 100;
  return `Rupees ${words(Math.floor(paise / 100))}${rest ? ` and ${words(rest)} Paise` : ""} Only`;
}

/** Bills are printed with a font that only has English letters. */
export const englishOnly = (s: string) => /^[\x20-\x7E\u00A0-\u00FF\n]*$/.test(s);
export const emailOk = (s: string) => /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(s) && s.length <= 200;
