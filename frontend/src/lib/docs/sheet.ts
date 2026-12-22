/** A small page layout helper for the PDFs we build: positions are measured from the top left, in points. */
import type { PDFDocument, PDFImage, PDFPage } from "pdf-lib";
import { BASELINE, hexToRgb, LINE_HEIGHT, pdfBlob, PdfText, type TextStyle } from "./pdf-text";

export const A4: [number, number] = [595.28, 841.89];

export interface PutStyle extends TextStyle {
  align?: "left" | "right" | "center";
  /** Room for `align`, starting at x. */
  width?: number;
}

export class Sheet {
  page!: PDFPage;
  pages: PDFPage[] = [];
  /** Where the next thing goes, moving down the page. */
  y = 0;

  private constructor(readonly doc: PDFDocument, readonly text: PdfText, readonly size: [number, number], readonly margin: number) {
    this.addPage();
  }

  static async create(size: [number, number] = A4, margin = 40): Promise<Sheet> {
    const { PDFDocument } = await import("pdf-lib");
    const doc = await PDFDocument.create();
    doc.setCreator("All in one converter");
    return new Sheet(doc, new PdfText(doc), size, margin);
  }

  get left() { return this.margin; }
  get right() { return this.size[0] - this.margin; }
  get bottom() { return this.size[1] - this.margin; }
  get inner() { return this.size[0] - this.margin * 2; }

  addPage() {
    this.page = this.doc.addPage(this.size);
    this.pages.push(this.page);
    this.y = this.margin;
  }

  /** Start a new page unless `height` still fits. Returns true when it did. */
  need(height: number): boolean {
    if (this.y + height <= this.bottom) return false;
    this.addPage();
    return true;
  }

  /** One line of text; `top` is the top of the line. */
  async put(text: string, x: number, top: number, style: PutStyle) {
    if (style.align && style.align !== "left") {
      const spare = (style.width ?? 0) - (await this.text.width(text, style));
      x += style.align === "right" ? spare : spare / 2;
    }
    await this.text.line(this.page, text, x, this.size[1] - top - style.size * BASELINE[style.font ?? "sans"], style);
  }

  async heightOf(text: string, width: number, style: TextStyle, leading = LINE_HEIGHT): Promise<number> {
    return text ? (await this.text.wrap(text, width, style)).length * style.size * leading : 0;
  }

  /** Wrapped text at a fixed place; returns its height. */
  async block(text: string, x: number, top: number, width: number, style: PutStyle, leading = LINE_HEIGHT): Promise<number> {
    if (!text) return 0;
    const lines = await this.text.wrap(text, width, style);
    for (const [i, line] of lines.entries()) await this.put(line, x, top + i * style.size * leading, { ...style, width });
    return lines.length * style.size * leading;
  }

  /** Wrapped text at the cursor, continuing on the next page when it's full. */
  async flow(text: string, x: number, width: number, style: PutStyle, leading = LINE_HEIGHT) {
    if (!text) return;
    const step = style.size * leading;
    for (const line of await this.text.wrap(text, width, style)) {
      this.need(step);
      await this.put(line, x, this.y, { ...style, width });
      this.y += step;
    }
  }

  async box(x: number, top: number, w: number, h: number, opts: { fill?: string; stroke?: string; line?: number; dash?: number[] }) {
    const { rgb } = await import("pdf-lib");
    this.page.drawRectangle({
      x, y: this.size[1] - top - h, width: w, height: h,
      color: opts.fill ? rgb(...hexToRgb(opts.fill)) : undefined,
      borderColor: opts.stroke ? rgb(...hexToRgb(opts.stroke)) : undefined,
      borderWidth: opts.stroke ? (opts.line ?? 0.75) : 0,
      borderDashArray: opts.dash,
    });
  }

  async rule(x1: number, x2: number, top: number, color = "#cbd5e1", line = 0.75) {
    const { rgb } = await import("pdf-lib");
    const y = this.size[1] - top;
    this.page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness: line, color: rgb(...hexToRgb(color)) });
  }

  embed(dataUrl: string): Promise<PDFImage> {
    return dataUrl.startsWith("data:image/jpeg") ? this.doc.embedJpg(dataUrl) : this.doc.embedPng(dataUrl);
  }

  /** Scaled to fit the space, keeping its shape. Returns the drawn size. */
  picture(image: PDFImage, x: number, top: number, maxW: number, maxH: number, align: "left" | "right" = "left") {
    const k = Math.min(maxW / image.width, maxH / image.height);
    const [w, h] = [image.width * k, image.height * k];
    this.page.drawImage(image, { x: align === "right" ? x + maxW - w : x, y: this.size[1] - top - h, width: w, height: h });
    return { w, h };
  }

  async blob(): Promise<Blob> {
    return pdfBlob(await this.doc.save());
  }
}
