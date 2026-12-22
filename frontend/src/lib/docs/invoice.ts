import { amountInWords, isUtgst, money, niceDate, paise, stateName } from "./india";
import { Sheet } from "./sheet";

export interface InvoiceItem {
  name: string;
  hsn: string;
  qty: number;
  unit: string;
  rate: number;
  /** Percent. */
  discount: number;
  gst: number;
}

export interface InvoiceData {
  kind: "tax" | "supply" | "plain" | "proforma";
  number: string;
  date: string;
  due: string;
  seller: { name: string; address: string; gstin: string; state: string; phone: string; email: string };
  buyer: { name: string; address: string; gstin: string; state: string; phone: string };
  shipTo: string;
  /** Place of supply (state code). Empty = the buyer's state. */
  place: string;
  /** Exports and SEZ supplies are always inter-state. */
  supply: "normal" | "igst" | "lut";
  composition: boolean;
  reverse: boolean;
  inclusive: boolean;
  roundOff: boolean;
  items: InvoiceItem[];
  upi: string;
  bank: string;
  notes: string;
  terms: string;
  logo: string;
  signature: string;
  color: string;
}

export const INVOICE_TITLES: Record<InvoiceData["kind"], string> = {
  tax: "Tax Invoice",
  supply: "Bill of Supply",
  plain: "Invoice",
  proforma: "Proforma Invoice",
};

export const charges = (d: InvoiceData) => (d.kind === "tax" || d.kind === "proforma") && d.supply !== "lut";
export const isIntra = (d: InvoiceData) => d.supply === "normal" && d.seller.state !== "" && (d.place || d.buyer.state || d.seller.state) === d.seller.state;

/** All the numbers on the invoice. Tax is rounded to paise per line, so lines always add up to the totals. */
export function invoiceTotals(d: InvoiceData) {
  const taxed = charges(d);
  const intra = isIntra(d);
  const inclusive = d.inclusive && taxed && !d.reverse;
  const lines = d.items.map((item) => {
    const gross = paise(item.qty * item.rate * (1 - item.discount / 100));
    const rate = taxed ? item.gst : 0;
    const share = inclusive ? rate / (100 + rate) : rate / 100;
    const half = paise((gross * share) / 2);
    const tax = intra ? half * 2 : paise(gross * share);
    const taxable = inclusive ? paise(gross - tax) : gross;
    return { ...item, rate, price: item.rate, taxable, tax: paise(tax), total: paise(taxable + (d.reverse ? 0 : tax)) };
  });
  const groups = new Map<string, { hsn: string; rate: number; taxable: number; tax: number }>();
  for (const l of lines) {
    const key = `${l.hsn}|${l.rate}`;
    const g = groups.get(key) ?? { hsn: l.hsn, rate: l.rate, taxable: 0, tax: 0 };
    groups.set(key, { ...g, taxable: paise(g.taxable + l.taxable), tax: paise(g.tax + l.tax) });
  }
  const taxable = paise(lines.reduce((n, l) => n + l.taxable, 0));
  const tax = paise(lines.reduce((n, l) => n + l.tax, 0));
  const exact = paise(taxable + (d.reverse ? 0 : tax));
  const total = d.roundOff ? Math.round(exact) : exact;
  return { lines, groups: [...groups.values()], taxable, tax, total, round: paise(total - exact), taxed, intra };
}

/** The standard UPI payment link, read by every UPI app. */
export function upiLink(d: InvoiceData, total: number): string {
  const q = [["pa", d.upi.trim()], ["pn", d.seller.name], ["am", total.toFixed(2)], ["cu", "INR"], ["tn", `Invoice ${d.number}`]];
  return `upi://pay?${q.map(([k, v]) => `${k}=${encodeURIComponent(v).replace("%40", "@")}`).join("&")}`;
}

const GREY = "#64748b";

export async function buildInvoice(d: InvoiceData): Promise<Blob> {
  const s = await Sheet.create();
  const t = invoiceTotals(d);
  const title = INVOICE_TITLES[d.kind];
  s.doc.setTitle(`${title} ${d.number}`.trim());
  const { left, right, inner } = s;
  const half = (inner - 20) / 2;

  // Seller on the left, document details on the right.
  let y = s.y;
  if (d.logo) y += s.picture(await s.embed(d.logo), left, y, 150, 52).h + 8;
  y += await s.block(d.seller.name || "Your business name", left, y, half + 40, { size: 14, bold: true });
  const contact = [d.seller.phone, d.seller.email].filter(Boolean).join("  |  ");
  y += await s.block([d.seller.address, contact].filter(Boolean).join("\n"), left, y + 2, half + 20, { size: 9, color: "#334155" }, 1.3);
  if (d.seller.gstin) y += 2 + (await s.block(`GSTIN: ${d.seller.gstin}`, left, y + 4, half, { size: 9, bold: true }));
  const sellerEnd = y + 4;

  await s.put(title.toUpperCase(), left, s.margin, { size: 17, bold: true, color: d.color, align: "right", width: inner });
  let ry = s.margin + 28;
  const place = d.supply === "normal" ? d.place || d.buyer.state || d.seller.state : "";
  const facts: [string, string][] = [
    ["Number", d.number], ["Date", niceDate(d.date)], ["Due date", d.due ? niceDate(d.due) : ""],
    ["Place of supply", place && d.kind !== "plain" ? `${stateName(place)} (${place})` : ""],
    ["Reverse charge", d.kind === "tax" ? (d.reverse ? "Yes" : "No") : ""],
  ];
  for (const [k, v] of facts) {
    if (!v) continue;
    await s.put(k, right - 230, ry, { size: 9, color: GREY });
    ry += Math.max(14, 3 + (await s.block(v, right - 150, ry, 150, { size: 9, bold: true, align: "right" })));
  }
  s.y = Math.max(sellerEnd, ry) + 8;

  const banner =
    d.supply !== "normal" && d.kind === "tax"
      ? `Supply meant for export or supply to SEZ unit or SEZ developer for authorised operations ${d.supply === "lut" ? "under bond or letter of undertaking without payment of integrated tax" : "on payment of integrated tax"}`
      : d.kind === "supply" && d.composition ? "Composition taxable person, not eligible to collect tax on supplies"
      : d.kind === "proforma" ? "This is a quotation, not a tax invoice" : "";
  if (banner) {
    const h = await s.block(banner, left, s.y, inner, { size: 8.5, bold: true, align: "center" });
    s.y += h + 8;
  }
  await s.rule(left, right, s.y, d.color, 1.2);
  s.y += 10;

  // Customer and delivery address.
  const party = [d.buyer.address, d.buyer.phone, d.buyer.state && `State: ${stateName(d.buyer.state)} (${d.buyer.state})`].filter(Boolean).join("\n");
  await s.put("BILL TO", left, s.y, { size: 8, bold: true, color: GREY });
  let by = s.y + 12;
  by += await s.block(d.buyer.name || "Customer name", left, by, half, { size: 11, bold: true });
  by += await s.block(party, left, by + 1, half, { size: 9, color: "#334155" }, 1.3);
  if (d.buyer.gstin) by += 2 + (await s.block(`GSTIN: ${d.buyer.gstin}`, left, by + 3, half, { size: 9, bold: true }));
  let sy = s.y;
  if (d.shipTo.trim()) {
    await s.put("DELIVER TO", left + half + 20, sy, { size: 8, bold: true, color: GREY });
    sy += 12 + (await s.block(d.shipTo, left + half + 20, sy + 12, half, { size: 9, color: "#334155" }, 1.3));
  }
  s.y = Math.max(by, sy) + 14;

  // Items.
  const discounted = d.items.some((i) => i.discount > 0);
  type Col = { label: string; w: number; right?: boolean; value: (l: (typeof t.lines)[number], i: number) => string };
  const cols: Col[] = [
    { label: "#", w: 20, value: (_, i) => String(i + 1) },
    { label: "Item", w: 0, value: (l) => l.name },
    ...(d.items.some((i) => i.hsn) ? [{ label: "HSN/SAC", w: 52, value: (l: { hsn: string }) => l.hsn }] : []),
    { label: "Qty", w: 52, right: true, value: (l) => `${l.qty.toLocaleString("en-IN")}${l.unit ? ` ${l.unit}` : ""}` },
    { label: "Price", w: 62, right: true, value: (l) => money(l.price) },
    ...(discounted ? [{ label: "Disc.", w: 34, right: true, value: (l: { discount: number }) => (l.discount ? `${l.discount}%` : "") }] : []),
    ...(t.taxed
      ? [
          { label: "Taxable", w: 66, right: true, value: (l: { taxable: number }) => money(l.taxable) },
          { label: "GST", w: 58, right: true, value: (l: { rate: number; tax: number }) => `${money(l.tax)}\n(${l.rate}%)` },
        ]
      : []),
    { label: "Amount", w: 70, right: true, value: (l) => money(l.total) },
  ];
  cols[1].w = inner - cols.reduce((n, c) => n + c.w, 0);
  const header = async () => {
    await s.box(left, s.y, inner, 20, { fill: d.color });
    let x = left;
    for (const c of cols) {
      await s.put(c.label, x + 4, s.y + 5, { size: 8.5, bold: true, color: "#ffffff", align: c.right ? "right" : "left", width: c.w - 8 });
      x += c.w;
    }
    s.y += 20;
  };
  await header();
  for (const [i, line] of t.lines.entries()) {
    const cell = { size: 9 };
    const heights = await Promise.all(cols.map((c) => s.heightOf(c.value(line, i), c.w - 8, cell)));
    const h = Math.max(...heights, 11) + 10;
    if (s.need(h)) await header();
    let x = left;
    for (const c of cols) {
      await s.block(c.value(line, i), x + 4, s.y + 5, c.w - 8, { ...cell, align: c.right ? "right" : "left" });
      x += c.w;
    }
    s.y += h;
    await s.rule(left, right, s.y, "#e2e8f0");
  }

  // Totals, with the tax split required on a tax invoice.
  const second = isUtgst(d.place || d.seller.state) ? "UTGST" : "SGST";
  const halfTax = paise(t.tax / 2);
  const sums: [string, string][] = t.taxed
    ? [["Taxable value", money(t.taxable)], ...((t.intra ? [["CGST", money(halfTax)], [second, money(halfTax)]] : [["IGST", money(t.tax)]]) as [string, string][])]
    : [["Total", money(t.taxable)]];
  if (d.reverse && t.taxed) sums.push(["Tax payable by the customer", ""]);
  if (t.round) sums.push(["Round off", (t.round > 0 ? "+" : "") + money(t.round)]);
  s.need(sums.length * 15 + 78);
  s.y += 8;
  const sx = right - 230;
  const top = s.y;
  for (const [k, v] of sums) {
    await s.put(k, sx, s.y, { size: 9.5, color: "#334155" });
    await s.put(v, sx, s.y, { size: 9.5, align: "right", width: 230 });
    s.y += 15;
  }
  await s.box(sx - 8, s.y + 1, 238, 24, { fill: d.color });
  await s.put("Total", sx, s.y + 6, { size: 11.5, bold: true, color: "#ffffff" });
  await s.put(`₹${money(t.total)}`, sx, s.y + 6, { size: 11.5, bold: true, color: "#ffffff", align: "right", width: 224 });
  s.y += 32;
  await s.put("Amount in words", left, top, { size: 8, bold: true, color: GREY });
  const wordsH = await s.block(amountInWords(t.total), left, top + 12, sx - left - 24, { size: 9.5, bold: true });
  s.y = Math.max(s.y, top + 20 + wordsH);

  // Tax summary by HSN and rate.
  if (t.taxed && t.tax > 0) {
    s.need(34 + t.groups.length * 15);
    const heads = ["HSN/SAC", "Taxable", ...(t.intra ? ["CGST rate", "CGST", `${second} rate`, second] : ["IGST rate", "IGST"]), "Total tax"];
    const w = inner / heads.length;
    const row = async (cells: string[], bold = false) => {
      for (const [i, c] of cells.entries()) await s.put(c, left + i * w + 4, s.y + 3, { size: 8, bold, color: bold ? GREY : undefined, align: i ? "right" : "left", width: w - 8 });
      s.y += 15;
      await s.rule(left, right, s.y, "#e2e8f0");
    };
    await row(heads, true);
    for (const g of t.groups) {
      if (s.need(15)) await row(heads, true);
      const h = money(paise(g.tax / 2));
      await row([g.hsn || "-", money(g.taxable), ...(t.intra ? [`${g.rate / 2}%`, h, `${g.rate / 2}%`, h] : [`${g.rate}%`, money(g.tax)]), money(g.tax)]);
    }
    s.y += 12;
  }

  // Payment details on the left, signature on the right.
  const payable = d.upi.trim() && t.total > 0 && d.supply === "normal";
  const footH = Math.max(payable ? 108 : 0, 12 + (await s.heightOf(d.bank, half - (payable ? 100 : 0), { size: 9 }, 1.3)), 84);
  s.need(footH + 6);
  const fy = s.y;
  let bx = left;
  if (payable) {
    const { toCanvas } = await import("bwip-js/browser");
    const canvas = document.createElement("canvas");
    toCanvas(canvas, { bcid: "qrcode", text: upiLink(d, t.total), scale: 6, eclevel: "M" } as Parameters<typeof toCanvas>[1]);
    s.page.drawImage(await s.embed(canvas.toDataURL("image/png")), { x: left, y: s.size[1] - fy - 84, width: 84, height: 84 });
    await s.put("Scan to pay by UPI", left, fy + 88, { size: 8, color: GREY, align: "center", width: 84 });
    bx += 98;
  }
  if (d.bank.trim() || payable) {
    await s.put("PAYMENT DETAILS", bx, fy, { size: 8, bold: true, color: GREY });
    await s.block([payable && `UPI: ${d.upi.trim()}`, d.bank].filter(Boolean).join("\n"), bx, fy + 12, left + half - bx + 30, { size: 9 }, 1.3);
  }
  await s.put(`For ${d.seller.name || "your business"}`, right - 190, fy, { size: 9, align: "right", width: 190 });
  if (d.signature) s.picture(await s.embed(d.signature), right - 150, fy + 14, 150, 48, "right");
  await s.rule(right - 150, right, fy + 68, "#94a3b8");
  await s.put("Authorised signatory", right - 190, fy + 72, { size: 8.5, color: GREY, align: "right", width: 190 });
  s.y = fy + footH + 6;

  for (const [label, text] of [["Notes", d.notes], ["Terms", d.terms]]) {
    if (!text.trim()) continue;
    s.need(30);
    s.y += 4;
    await s.put(label.toUpperCase(), left, s.y, { size: 8, bold: true, color: GREY });
    s.y += 12;
    await s.flow(text, left, inner, { size: 9, color: "#334155" }, 1.3);
  }

  for (const [i, page] of s.pages.entries()) {
    if (s.pages.length < 2) break;
    s.page = page;
    await s.put(`${d.number ? `${d.number}, page` : "Page"} ${i + 1} of ${s.pages.length}`, left, s.size[1] - 26, { size: 8, color: GREY, align: "center", width: inner });
  }
  return s.blob();
}
