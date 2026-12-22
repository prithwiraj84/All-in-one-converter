/** Passwords from the browser's secure random source. */

/** A whole number from 0 to n-1, every one equally likely. */
export function randomBelow(n: number): number {
  const limit = Math.floor(2 ** 32 / n) * n;
  const box = new Uint32Array(1);
  do crypto.getRandomValues(box);
  while (box[0] >= limit); // plain "%" would favour the first characters
  return box[0] % n;
}

const pick = (s: string) => s[randomBelow(s.length)];
const SETS = { upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ", lower: "abcdefghijklmnopqrstuvwxyz", digits: "0123456789", symbols: "!@#$%^&*()-_=+[]{};:,.?" };
export type CharSet = keyof typeof SETS;
const ALIKE = /[Il1O0o|]/g;

export function randomPassword(length: number, sets: CharSet[], avoidAlike: boolean): { value: string; bits: number } {
  const groups = sets.map((s) => (avoidAlike ? SETS[s].replace(ALIKE, "") : SETS[s]));
  const pool = groups.join("");
  if (!pool) return { value: "", bits: 0 };
  let value = "";
  // Redraw until every chosen kind appears; forcing one in would make the rest predictable.
  do value = Array.from({ length }, () => pick(pool)).join("");
  while (length >= groups.length && !groups.every((g) => [...value].some((c) => g.includes(c))));
  return { value, bits: length * Math.log2(pool.length) };
}

const C = "bcdfghjkmnprstvwz";
const V = "aeiou";

/** Made-up words such as "Kibem-tovag-7-zurid": quick to type, still random. */
export function easyPassword(count: number): { value: string; bits: number } {
  const made = Array.from({ length: count }, () => pick(C) + pick(V) + pick(C) + pick(V) + pick(C));
  const cap = randomBelow(count);
  made[cap] = made[cap][0].toUpperCase() + made[cap].slice(1);
  made.splice(1 + randomBelow(count), 0, String(randomBelow(10)));
  const word = Math.log2(C.length ** 3 * V.length ** 2);
  return { value: made.join("-"), bits: count * word + Math.log2(count * count * 10) };
}

export function pin(length: number): { value: string; bits: number } {
  return { value: Array.from({ length }, () => pick(SETS.digits)).join(""), bits: length * Math.log2(10) };
}

export function strength(bits: number): { label: string; share: number; tone: string } {
  if (bits < 40) return { label: "Weak", share: 25, tone: "bg-red-500" };
  if (bits < 60) return { label: "Fair", share: 50, tone: "bg-amber-500" };
  if (bits < 80) return { label: "Strong", share: 75, tone: "bg-lime-600" };
  return { label: "Very strong", share: 100, tone: "bg-green-600" };
}
