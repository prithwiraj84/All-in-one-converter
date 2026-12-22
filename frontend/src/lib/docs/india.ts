/** Indian money, GST and tax-id rules used by the invoice and rent receipt makers. */

const plain = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 123456.5 → "1,23,456.50" */
export const money = (n: number) => plain.format(n);
export const rupees = (n: number) => `₹${Number.isInteger(n) ? n.toLocaleString("en-IN") : money(n)}`;
/** Rounded to paise; the nudge undoes binary fractions such as 1.005. */
export const paise = (n: number) => Math.round((n + Math.sign(n) * 1e-9) * 100) / 100;

const ONES = "Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen".split(" ");
const TENS = "_ _ Twenty Thirty Forty Fifty Sixty Seventy Eighty Ninety".split(" ");

function words(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ` ${ONES[n % 10]}` : "");
  for (const [size, name] of [[1e7, "Crore"], [1e5, "Lakh"], [1e3, "Thousand"], [100, "Hundred"]] as const) {
    if (n >= size) return `${words(Math.floor(n / size))} ${name}${n % size ? ` ${words(n % size)}` : ""}`;
  }
  return "";
}

/** 1250.5 → "Rupees One Thousand Two Hundred Fifty and Fifty Paise Only" */
export function amountInWords(amount: number): string {
  const all = Math.round(Math.abs(amount) * 100);
  const [r, p] = [Math.floor(all / 100), all % 100];
  return `Rupees ${words(r)}${p ? ` and ${words(p)} Paise` : ""} Only`;
}

/** GST state codes (the first two digits of a GSTIN). */
export const STATES: [string, string][] = [
  ["35", "Andaman and Nicobar Islands"], ["37", "Andhra Pradesh"], ["12", "Arunachal Pradesh"], ["18", "Assam"], ["10", "Bihar"],
  ["04", "Chandigarh"], ["22", "Chhattisgarh"], ["26", "Dadra and Nagar Haveli and Daman and Diu"], ["07", "Delhi"], ["30", "Goa"],
  ["24", "Gujarat"], ["06", "Haryana"], ["02", "Himachal Pradesh"], ["01", "Jammu and Kashmir"], ["20", "Jharkhand"], ["29", "Karnataka"],
  ["32", "Kerala"], ["38", "Ladakh"], ["31", "Lakshadweep"], ["23", "Madhya Pradesh"], ["27", "Maharashtra"], ["14", "Manipur"],
  ["17", "Meghalaya"], ["15", "Mizoram"], ["13", "Nagaland"], ["21", "Odisha"], ["34", "Puducherry"], ["03", "Punjab"], ["08", "Rajasthan"],
  ["11", "Sikkim"], ["33", "Tamil Nadu"], ["36", "Telangana"], ["16", "Tripura"], ["09", "Uttar Pradesh"], ["05", "Uttarakhand"], ["19", "West Bengal"],
];
export const stateName = (code: string) => STATES.find(([c]) => c === code)?.[1] ?? "";

/** Union territories without their own legislature charge UTGST instead of SGST. */
export const isUtgst = (code: string) => ["04", "26", "31", "35", "38"].includes(code);

export const PAN = /^[A-Z]{5}\d{4}[A-Z]$/;

/** Checks the shape and the check digit, which catches most typing mistakes. */
export function validGstin(value: string): boolean {
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(value)) return false;
  const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const p = chars.indexOf(value[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return chars[(36 - (sum % 36)) % 36] === value[14];
}

/** "2026-12-22" → "22 Dec 2026" */
export function niceDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return "";
  return `${d} ${new Date(y, m - 1, d).toLocaleString("en-GB", { month: "short" })} ${y}`;
}

/** Today as yyyy-mm-dd in the visitor's own time zone. */
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
