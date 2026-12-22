/** What the PDF editor can place on a page, and how it is written into the file. */
import type { PDFImage, PDFPage } from "pdf-lib";
import type { PdfDoc } from "@/lib/pdfjs";
import { BASELINE, hexToRgb, LINE_HEIGHT, PdfText, type FontFamily } from "./pdf-text";

export type ShapeKind = "rect" | "ellipse" | "highlight" | "white" | "line" | "arrow" | "tick" | "cross";

interface Base {
  id: string;
  /** 0-based page. */
  page: number;
  /** Position and size in points from the top-left of the page as displayed. */
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}
export interface TextItem extends Base {
  kind: "text";
  text: string;
  size: number;
  font: FontFamily;
  bold: boolean;
  /** "Change text": hides the original line. */
  cover?: { x: number; y: number; w: number; h: number; color: string };
}
export interface ImageItem extends Base {
  kind: "image";
  src: string;
}
export interface ShapeItem extends Base {
  kind: ShapeKind;
  stroke: number;
}
export interface InkItem extends Base {
  kind: "ink";
  stroke: number;
  /** Points as fractions of the item's own box. */
  points: [number, number][];
}
export type Item = TextItem | ImageItem | ShapeItem | InkItem;

export const isText = (i: Item | undefined): i is TextItem => i?.kind === "text";

/** The lines of a tick, cross, arrow or straight line, as fractions of the box. */
export function strokes(kind: ShapeKind): [number, number][][] {
  if (kind === "tick") return [[[0.08, 0.55], [0.38, 0.88], [0.94, 0.1]]];
  if (kind === "cross") return [[[0.1, 0.1], [0.9, 0.9]], [[0.9, 0.1], [0.1, 0.9]]];
  return [[[0, 0], [1, 1]]];
}

export function arrowHead(x1: number, y1: number, x2: number, y2: number, stroke: number): [number, number][] {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const size = Math.min(6 + stroke * 3, Math.hypot(x2 - x1, y2 - y1) * 0.6);
  return [2.6, -2.6].map((a) => [x2 + size * Math.cos(angle + a), y2 + size * Math.sin(angle + a)]);
}

export async function annotatePdf(file: Blob, view: PdfDoc, items: Item[]): Promise<Uint8Array> {
  const lib = await import("pdf-lib");
  const out = await lib.PDFDocument.load(await file.arrayBuffer());
  const text = new PdfText(out);
  const pictures = new Map<string, PDFImage>();

  for (const index of [...new Set(items.map((i) => i.page))]) {
    const page = out.getPage(index);
    const viewport = (await view.getPage(index + 1)).getViewport({ scale: 1 });
    const turn = viewport.rotation;
    const unit = 1 / viewport.scale; // some large plans use a bigger unit than a point
    const at = (x: number, y: number) => viewport.convertToPdfPoint(x, y) as [number, number];
    const rotate = lib.degrees(turn);

    const polyline = (p: PDFPage, points: [number, number][], color: string, width: number) => {
      const [first, ...rest] = points.map(([x, y]) => at(x, y));
      if (!first) return;
      p.pushOperators(
        lib.pushGraphicsState(),
        lib.setLineWidth(width * unit),
        lib.setLineCap(lib.LineCapStyle.Round),
        lib.setLineJoin(lib.LineJoinStyle.Round),
        lib.setStrokingRgbColor(...hexToRgb(color)),
        lib.moveTo(...first),
        ...(rest.length ? rest : [first]).map(([x, y]) => lib.lineTo(x, y)),
        lib.stroke(),
        lib.popGraphicsState(),
      );
    };
    const block = (b: { x: number; y: number; w: number; h: number }, color: string, multiply = false) => {
      const [x, y] = at(b.x, b.y + b.h);
      page.drawRectangle({
        x, y, width: b.w * unit, height: b.h * unit, rotate, color: lib.rgb(...hexToRgb(color)),
        blendMode: multiply ? lib.BlendMode.Multiply : undefined,
      });
    };

    for (const item of items.filter((i) => i.page === index)) {
      const { x, y, w, h, color } = item;
      const box = ([fx, fy]: [number, number]): [number, number] => [x + fx * w, y + fy * h];
      switch (item.kind) {
        case "text": {
          if (item.cover) block(item.cover, item.cover.color);
          for (const [n, line] of item.text.split("\n").entries()) {
            const [px, py] = at(x, y + item.size * (n * LINE_HEIGHT + BASELINE[item.font]));
            await text.line(page, line, px, py, { size: item.size * unit, font: item.font, bold: item.bold, color, rotate: turn });
          }
          break;
        }
        case "image": {
          let image = pictures.get(item.src);
          if (!image) {
            image = item.src.startsWith("data:image/jpeg") ? await out.embedJpg(item.src) : await out.embedPng(item.src);
            pictures.set(item.src, image);
          }
          const [px, py] = at(x, y + h);
          page.drawImage(image, { x: px, y: py, width: w * unit, height: h * unit, rotate });
          break;
        }
        case "highlight":
          block(item, color, true);
          break;
        case "white":
          block(item, color);
          break;
        case "rect":
          polyline(page, [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], color, item.stroke);
          break;
        case "ellipse": {
          const [cx, cy] = at(x + w / 2, y + h / 2);
          page.drawEllipse({
            x: cx, y: cy, xScale: (w / 2) * unit, yScale: (h / 2) * unit, rotate,
            borderColor: lib.rgb(...hexToRgb(color)), borderWidth: item.stroke * unit,
          });
          break;
        }
        case "ink":
          polyline(page, item.points.map(box), color, item.stroke);
          break;
        default: {
          for (const line of strokes(item.kind)) polyline(page, line.map(box), color, item.stroke);
          if (item.kind === "arrow") {
            const [a, b] = arrowHead(x, y, x + w, y + h, item.stroke);
            polyline(page, [a, [x + w, y + h], b], color, item.stroke);
          }
        }
      }
    }
  }
  return out.save();
}
