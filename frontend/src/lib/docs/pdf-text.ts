/**
 * Text for generated PDFs in any language. pdf-lib's built-in fonts only cover
 * Western European letters, so anything else (₹, Hindi, Bengali, Tamil…) is
 * drawn by the browser — which shapes every script correctly — and placed as a
 * sharp picture. Everything else stays real, selectable text.
 */
import type { PDFDocument, PDFFont, PDFImage, PDFPage } from "pdf-lib";

export type FontFamily = "sans" | "serif" | "mono";

export const CSS_FONT: Record<FontFamily, string> = {
  sans: 'Helvetica, Arial, "Liberation Sans", "Noto Sans", sans-serif',
  serif: '"Times New Roman", Times, "Liberation Serif", "Noto Serif", serif',
  mono: '"Courier New", Courier, "Liberation Mono", monospace',
};

export const LINE_HEIGHT = 1.2;
/** Distance from the top of a line to its baseline, as a share of the font size. */
export const BASELINE: Record<FontFamily, number> = { sans: 0.947, serif: 0.938, mono: 0.867 };

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16) || 0;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export interface TextStyle {
  size: number;
  font?: FontFamily;
  bold?: boolean;
  color?: string;
}

const PIXELS = 4; // canvas pixels per point: 288 per inch

export class PdfText {
  private fonts = new Map<string, PDFFont>();
  private images = new Map<string, { image: PDFImage; w: number; h: number }>();
  private measurer = document.createElement("canvas").getContext("2d")!;

  constructor(private doc: PDFDocument) {}

  private async font(family: FontFamily, bold: boolean): Promise<PDFFont> {
    const key = `${family}${bold}`;
    let font = this.fonts.get(key);
    if (!font) {
      const { StandardFonts: F } = await import("pdf-lib");
      const name = {
        sans: [F.Helvetica, F.HelveticaBold],
        serif: [F.TimesRoman, F.TimesRomanBold],
        mono: [F.Courier, F.CourierBold],
      }[family][bold ? 1 : 0];
      font = await this.doc.embedFont(name);
      this.fonts.set(key, font);
    }
    return font;
  }

  private css(style: TextStyle, scale = 1): string {
    return `${style.bold ? "bold " : ""}${style.size * scale}px ${CSS_FONT[style.font ?? "sans"]}`;
  }

  private static native(font: PDFFont, text: string): boolean {
    try {
      font.encodeText(text);
      return true;
    } catch {
      return false;
    }
  }

  /** "₹1,200" → ["₹", "1,200"], so that only the sign becomes a picture. */
  private static rupee(text: string): string[] | null {
    return text !== "₹" && text.includes("₹") ? text.split(/(₹)/).filter(Boolean) : null;
  }

  async width(text: string, style: TextStyle): Promise<number> {
    if (!text) return 0;
    const font = await this.font(style.font ?? "sans", Boolean(style.bold));
    if (PdfText.native(font, text)) return font.widthOfTextAtSize(text, style.size);
    const parts = PdfText.rupee(text);
    if (parts) {
      let sum = 0;
      for (const part of parts) sum += await this.width(part, style);
      return sum;
    }
    this.measurer.font = this.css(style, PIXELS);
    return this.measurer.measureText(text).width / PIXELS;
  }

  /** Break text into lines no wider than `max` points (long words are split). */
  async wrap(text: string, max: number, style: TextStyle): Promise<string[]> {
    const lines: string[] = [];
    for (const paragraph of text.replace(/\r/g, "").replace(/\t/g, "    ").split("\n")) {
      let line = "";
      for (let word of paragraph.split(" ")) {
        const joined = line ? `${line} ${word}` : word;
        if ((await this.width(joined, style)) <= max) {
          line = joined;
          continue;
        }
        if (line) lines.push(line);
        while (word && (await this.width(word, style)) > max) {
          const chars = [...word];
          let n = chars.length - 1;
          while (n > 1 && (await this.width(chars.slice(0, n).join(""), style)) > max) n--;
          lines.push(chars.slice(0, n).join(""));
          word = chars.slice(n).join("");
          if (n < 1) break;
        }
        line = word;
      }
      lines.push(line);
    }
    return lines;
  }

  /**
   * Draw one line. `x`, `y` is the left end of the baseline in PDF coordinates;
   * `rotate` (degrees) turns it around that point for rotated pages.
   */
  async line(page: PDFPage, text: string, x: number, y: number, style: TextStyle & { rotate?: number; opacity?: number }) {
    if (!text.trim()) return;
    const { rgb, degrees } = await import("pdf-lib");
    const family = style.font ?? "sans";
    const font = await this.font(family, Boolean(style.bold));
    const rotate = style.rotate ? degrees(style.rotate) : undefined;
    if (PdfText.native(font, text)) {
      page.drawText(text, {
        x, y, font, size: style.size, rotate, opacity: style.opacity, color: rgb(...hexToRgb(style.color ?? "#111827")),
      });
      return;
    }
    const parts = PdfText.rupee(text);
    if (parts) {
      const turn = ((style.rotate ?? 0) * Math.PI) / 180;
      let along = 0;
      for (const part of parts) {
        await this.line(page, part, x + Math.cos(turn) * along, y + Math.sin(turn) * along, style);
        along += await this.width(part, style);
      }
      return;
    }
    const pic = await this.picture(text, style);
    // The picture hangs below the baseline by its descent; move along the page's own "down".
    const drop = style.size * 0.45;
    const a = ((style.rotate ?? 0) * Math.PI) / 180;
    page.drawImage(pic.image, {
      x: x + Math.sin(a) * drop, y: y - Math.cos(a) * drop, width: pic.w, height: pic.h, rotate, opacity: style.opacity,
    });
  }

  private async picture(text: string, style: TextStyle) {
    const key = JSON.stringify([text, style.size, style.font, style.bold, style.color]);
    const known = this.images.get(key);
    if (known) return known;
    this.measurer.font = this.css(style, PIXELS);
    const width = Math.ceil(this.measurer.measureText(text).width) + PIXELS * 2;
    const height = Math.ceil(style.size * 1.75 * PIXELS);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, height);
    const ctx = canvas.getContext("2d")!;
    ctx.font = this.css(style, PIXELS);
    ctx.fillStyle = style.color ?? "#111827";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(text, 0, height - style.size * 0.45 * PIXELS);
    const image = await this.doc.embedPng(canvas.toDataURL("image/png"));
    const made = { image, w: canvas.width / PIXELS, h: canvas.height / PIXELS };
    this.images.set(key, made);
    return made;
  }
}

/** pdf-lib output as a Blob. */
export function pdfBlob(data: Uint8Array): Blob {
  return new Blob([new Uint8Array(data)], { type: "application/pdf" });
}
