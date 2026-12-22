/**
 * pdf.js, loaded only when a tool needs to show or read PDF pages. The files
 * are served from our own site (see scripts/copy-pdfjs.mjs), never a CDN.
 */
import type * as PdfJs from "pdfjs-dist";

export type PdfDoc = PdfJs.PDFDocumentProxy;
export type PdfPageProxy = PdfJs.PDFPageProxy;

const BASE = `/pdfjs/${process.env.PDFJS_VERSION}`;

let lib: Promise<typeof PdfJs> | null = null;

function loadLib(): Promise<typeof PdfJs> {
  lib ??= (import(/* webpackIgnore: true */ `${BASE}/pdf.min.js`) as Promise<typeof PdfJs>)
    .then((m) => {
      m.GlobalWorkerOptions.workerSrc = `${BASE}/pdf.worker.min.js`;
      return m;
    })
    .catch((err) => {
      lib = null; // let the next attempt retry (e.g. the connection dropped)
      throw err;
    });
  return lib;
}

export class PdfOpenError extends Error {}

/** Open a PDF for viewing. Throws PdfOpenError with a message people understand. */
export async function openPdf(file: Blob): Promise<PdfDoc> {
  let pdfjs: typeof PdfJs;
  try {
    pdfjs = await loadLib();
  } catch {
    throw new PdfOpenError("The PDF viewer couldn't load. Check your connection and try again.");
  }
  try {
    return await pdfjs.getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
      cMapUrl: `${BASE}/cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${BASE}/standard_fonts/`,
      wasmUrl: `${BASE}/wasm/`,
      iccUrl: `${BASE}/iccs/`,
      isEvalSupported: false,
    }).promise;
  } catch (err) {
    if ((err as Error)?.name === "PasswordException") {
      throw new PdfOpenError("This PDF is locked with a password. Remove it with Unlock PDF first, then come back.");
    }
    throw new PdfOpenError("This PDF couldn't be opened. The file may be damaged.");
  }
}

// Phones refuse very large canvases; stay under the smallest common limit.
const MAX_PIXELS = 16_000_000;

/** Draw one page (0-based) on a canvas. `scale` 1 = 72 pixels per inch. */
export async function renderPage(
  doc: PdfDoc,
  index: number,
  scale: number,
  canvas: HTMLCanvasElement = document.createElement("canvas"),
): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(index + 1);
  const unit = page.getViewport({ scale: 1 });
  const safe = Math.min(scale, Math.sqrt(MAX_PIXELS / (unit.width * unit.height)));
  const viewport = page.getViewport({ scale: safe });
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new PdfOpenError("Your browser couldn't draw this page.");
  await page.render({ canvas, canvasContext: ctx, viewport, background: "#ffffff" }).promise;
  page.cleanup();
  return canvas;
}

export interface TextRun {
  text: string;
  /** Top-left origin, in points, as the page is displayed. */
  x: number;
  y: number;
  w: number;
  h: number;
  size: number;
  bold: boolean;
  serif: boolean;
}

/** The page's horizontal text, with fragments on the same line joined up. */
export async function pageTextRuns(doc: PdfDoc, index: number): Promise<TextRun[]> {
  const pdfjs = await loadLib();
  const page = await doc.getPage(index + 1);
  const viewport = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const runs: TextRun[] = [];
  for (const item of content.items) {
    if (!("str" in item) || !item.str.trim()) continue;
    const m = pdfjs.Util.transform(viewport.transform, item.transform) as number[];
    if (Math.abs(m[1]) > 0.01 || Math.abs(m[2]) < 0.01) continue; // rotated text
    const size = Math.hypot(m[2], m[3]);
    const style = content.styles[item.fontName];
    const ascent = (style?.ascent || 0.85) * size;
    let family = `${style?.fontFamily ?? ""} ${item.fontName}`;
    try {
      family += ` ${(page.commonObjs.get(item.fontName) as { name?: string } | null)?.name ?? ""}`;
    } catch {
      /* the font isn't loaded until the page is drawn */
    }
    const run: TextRun = {
      text: item.str,
      x: m[4],
      y: m[5] - ascent,
      w: item.width,
      h: size * 1.2,
      size,
      bold: /bold|black|semibold/i.test(family),
      serif: /times|serif|roman|georgia|garamond/i.test(family) && !/sans/i.test(family),
    };
    const prev = runs[runs.length - 1];
    const gap = prev ? run.x - (prev.x + prev.w) : Infinity;
    if (prev && Math.abs(prev.y - run.y) < 1.5 && Math.abs(prev.size - run.size) < 0.6 && gap > -1 && gap < run.size * 0.9) {
      prev.text += (gap > run.size * 0.18 && !prev.text.endsWith(" ") && !run.text.startsWith(" ") ? " " : "") + run.text;
      prev.w = run.x + run.w - prev.x;
    } else runs.push(run);
  }
  return runs;
}

/** All text of the document, one string per page. */
export async function documentText(doc: PdfDoc): Promise<string[]> {
  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let text = "";
    for (const item of content.items) if ("str" in item) text += item.str + (item.hasEOL ? "\n" : "");
    pages.push(text.replace(/[ \t]+\n/g, "\n").trim());
    page.cleanup();
  }
  return pages;
}
