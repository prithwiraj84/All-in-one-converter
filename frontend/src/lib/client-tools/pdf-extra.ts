/** PDF ↔ images in the browser (pdf.js and pdf-lib). */
import { baseName, toBlob } from "@/lib/canvas";
import { pdfBlob } from "@/lib/docs/pdf-text";
import { asJpeg, readExif } from "./image-extra";
import { ClientToolError, type ClientFile, type ClientOptions } from "./types";

/** "1-3, 5" → 0-based page numbers in the order typed. Empty = every page. */
export function parsePageList(spec: string, count: number): number[] {
  const wanted = spec.trim();
  if (!wanted) return Array.from({ length: count }, (_, i) => i);
  const pages: number[] = [];
  for (const chunk of wanted.split(/[,\s]+/).filter(Boolean)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(chunk);
    if (!m) throw new ClientToolError(`“${chunk}” isn't a page or range. Use for example 1-3, 5.`);
    for (let p = Number(m[1]); p <= Math.min(Number(m[2] ?? m[1]), count); p++) if (p >= 1) pages.push(p - 1);
  }
  const unique = [...new Set(pages)];
  if (!unique.length) throw new ClientToolError(`There are no such pages. This PDF has ${count} page${count === 1 ? "" : "s"}.`);
  return unique;
}

export async function pdfToImages(files: File[], options: ClientOptions, onProgress?: (p: number) => void): Promise<ClientFile[] | null> {
  const { openPdf, renderPage, PdfOpenError } = await import("@/lib/pdfjs");
  const file = files[0];
  let doc;
  try {
    doc = await openPdf(file);
  } catch (err) {
    if (err instanceof PdfOpenError && /locked/.test(err.message)) throw new ClientToolError(err.message);
    return null; // let the server's engine try
  }
  try {
    const png = options.target === "png";
    const pages = parsePageList(String(options.pages ?? ""), doc.numPages);
    const scale = Math.max(50, Math.min(300, Number(options.dpi) || 150)) / 72;
    const digits = String(doc.numPages).length;
    const canvas = document.createElement("canvas");
    const out: ClientFile[] = [];
    for (const [i, page] of pages.entries()) {
      await renderPage(doc, page, scale, canvas);
      out.push({
        blob: await toBlob(canvas, png ? "image/png" : "image/jpeg", 0.92),
        filename: `${baseName(file.name)}-page-${String(page + 1).padStart(digits, "0")}.${png ? "png" : "jpg"}`,
      });
      onProgress?.(((i + 1) / pages.length) * 100);
    }
    return out;
  } finally {
    void doc.destroy();
  }
}

const PAPER: Record<string, [number, number]> = { a4: [595.28, 841.89], letter: [612, 792] };
const MARGIN: Record<string, number> = { none: 0, small: 18, big: 45 };

/** The rotation flag of a JPEG (1 = already upright). */
function jpegOrientation(d: Uint8Array): number {
  for (let at = 2; at + 4 < d.length && d[at] === 0xff && d[at + 1] !== 0xda; at += 2 + ((d[at + 2] << 8) | d[at + 3])) {
    if (d[at + 1] === 0xe1 && d[at + 4] === 0x45 && d[at + 5] === 0x78) return readExif(d.slice(at + 10)).orientation;
  }
  return 1;
}

export async function imagesToPdf(files: File[], options: ClientOptions, onProgress?: (p: number) => void): Promise<ClientFile[] | null> {
  const { PDFDocument } = await import("pdf-lib");
  const gap = MARGIN[String(options.margin)] ?? 18;
  const out = await PDFDocument.create();
  for (const [i, file] of files.entries()) {
    const raw = new Uint8Array(await file.arrayBuffer());
    // Upright JPEGs go in untouched (no quality loss); everything else is redrawn first.
    let image = null;
    if (raw[0] === 0xff && raw[1] === 0xd8 && jpegOrientation(raw) === 1) image = await out.embedJpg(raw).catch(() => null);
    if (!image) {
      const jpeg = await asJpeg(file);
      if (!jpeg) return null; // TIFF/HEIC → server
      image = await out.embedJpg(jpeg.data);
    }
    const { width: w, height: h } = image;
    let page: [number, number];
    const paper = PAPER[String(options.page_size ?? "a4")];
    if (paper) {
      const wide = options.orientation === "landscape" || (options.orientation !== "portrait" && w > h);
      page = wide ? [paper[1], paper[0]] : paper;
    } else {
      const fit = Math.min(0.75, 13_500 / Math.max(w, h));
      page = [w * fit + gap * 2, h * fit + gap * 2];
    }
    const scale = Math.min((page[0] - gap * 2) / w, (page[1] - gap * 2) / h);
    out.addPage(page).drawImage(image, {
      x: (page[0] - w * scale) / 2, y: (page[1] - h * scale) / 2, width: w * scale, height: h * scale,
    });
    onProgress?.(((i + 1) / files.length) * 100);
  }
  const name = files.length === 1 ? baseName(files[0].name) : "images";
  return [{ blob: pdfBlob(await out.save()), filename: `${name}.pdf`, note: `${files.length} page${files.length === 1 ? "" : "s"}` }];
}
