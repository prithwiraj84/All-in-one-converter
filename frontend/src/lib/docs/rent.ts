import { amountInWords, niceDate, rupees } from "./india";
import { Sheet } from "./sheet";

export interface RentData {
  tenant: string;
  landlord: string;
  pan: string;
  address: string;
  rent: number;
  /** yyyy-mm */
  from: string;
  to: string;
  mode: string;
  /** Day of the month written as the receipt date. */
  day: number;
  start: number;
}

/** Cash receipts above this usually carry a revenue stamp. */
export const STAMP_ABOVE = 5000;

/** Every month from `from` to `to`, at most five years. */
export function rentMonths(from: string, to: string): [number, number][] {
  const [y1, m1] = from.split("-").map(Number);
  const [y2, m2] = to.split("-").map(Number);
  const months: [number, number][] = [];
  if (!y1 || !y2) return months;
  for (let n = y1 * 12 + m1 - 1; n <= y2 * 12 + m2 - 1 && months.length < 60; n++) months.push([Math.floor(n / 12), (n % 12) + 1]);
  return months;
}

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

export async function buildRentReceipts(d: RentData): Promise<Blob> {
  const s = await Sheet.create(undefined, 34);
  s.doc.setTitle("Rent receipts");
  const gap = 14;
  const h = (s.bottom - s.margin - gap * 2) / 3;
  const pad = 16;
  const width = s.inner - pad * 2;
  const stamp = d.mode === "cash" && d.rent > STAMP_ABOVE;
  const months = rentMonths(d.from, d.to);
  for (const [i, [y, m]] of months.entries()) {
    if (i && i % 3 === 0) s.addPage();
    const top = s.margin + (i % 3) * (h + gap);
    const x = s.left + pad;
    const last = new Date(y, m, 0).getDate();
    const label = new Date(y, m - 1, 1).toLocaleString("en-GB", { month: "long" });
    await s.box(s.left, top, s.inner, h, { stroke: "#475569", line: 0.9 });
    await s.put("RENT RECEIPT", x, top + 14, { size: 14, bold: true, align: "center", width });
    await s.put(`Receipt no. ${d.start + i}`, x, top + 38, { size: 10 });
    await s.put(`Date: ${niceDate(iso(y, m, Math.min(d.day || last, last)))}`, x, top + 38, { size: 10, align: "right", width });
    const paid = { bank: "by bank transfer", upi: "by UPI", cheque: "by cheque", cash: "in cash" }[d.mode] ?? "";
    const text = `Received from ${d.tenant || "[tenant's name]"} the sum of ${rupees(d.rent)} (${amountInWords(d.rent)}) ${paid} as rent for ${label} ${y} (1 ${label} to ${last} ${label} ${y}) for the property at ${d.address.replace(/\s*\n\s*/g, ", ") || "[address]"}.`;
    // Long addresses get smaller letters instead of running into the signature.
    let size = 11;
    while (size > 8 && (await s.heightOf(text, width, { size }, 1.5)) > h - 150) size -= 0.5;
    await s.block(text, x, top + 62, width, { size }, 1.5);
    const foot = top + h - 74;
    await s.put(`Landlord: ${d.landlord || "[landlord's name]"}`, x, foot + 34, { size: 10, bold: true });
    if (d.pan) await s.put(`PAN: ${d.pan}`, x, foot + 49, { size: 10 });
    await s.rule(s.right - pad - 170, s.right - pad, foot + 46);
    await s.put("Landlord's signature", s.right - pad - 170, foot + 50, { size: 8.5, color: "#64748b", align: "center", width: 170 });
    if (stamp) {
      await s.box(s.right - pad - 250, foot, 62, 56, { stroke: "#94a3b8", dash: [3, 3] });
      await s.block("Revenue\nstamp", s.right - pad - 250, foot + 17, 62, { size: 8, color: "#64748b", align: "center" });
    }
  }
  return s.blob();
}
