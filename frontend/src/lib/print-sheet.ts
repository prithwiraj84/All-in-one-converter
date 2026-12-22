/** Lays pictures out on paper at their real size, as a JPG or PDF. */
import { finishJpeg, makeCanvas, toBlob } from "./canvas";
import { pdfBlob } from "./docs/pdf-text";

export const PRINT_DPI = 300;
export const mmToPx = (mm: number, dpi = PRINT_DPI) => Math.round((mm / 25.4) * dpi);

export const PAPERS: Record<string, { label: string; mm: [number, number] }> = {
  "4x6": { label: "4 × 6 inch photo paper", mm: [101.6, 152.4] },
  "5x7": { label: "5 × 7 inch photo paper", mm: [127, 177.8] },
  a4: { label: "A4 paper", mm: [210, 297] },
};

/** How many photos fit, trying the paper both ways round. */
export function planSheet(paper: [number, number], photo: [number, number], margin = 4, gap = 2) {
  const fit = ([pw, ph]: [number, number]) => ({
    paper: [pw, ph] as [number, number],
    cols: Math.max(0, Math.floor((pw - margin * 2 + gap) / (photo[0] + gap))),
    rows: Math.max(0, Math.floor((ph - margin * 2 + gap) / (photo[1] + gap))),
  });
  const tall = fit(paper);
  const wide = fit([paper[1], paper[0]]);
  return { ...(wide.cols * wide.rows > tall.cols * tall.rows ? wide : tall), gap };
}

export function drawSheet(photo: HTMLCanvasElement, mm: [number, number], paper: [number, number], copies: number): HTMLCanvasElement {
  const plan = planSheet(paper, mm);
  const { canvas, ctx } = makeCanvas(mmToPx(plan.paper[0]), mmToPx(plan.paper[1]), "#ffffff");
  const [w, h, gap] = [mmToPx(mm[0]), mmToPx(mm[1]), mmToPx(plan.gap)];
  const left = (canvas.width - plan.cols * w - (plan.cols - 1) * gap) / 2;
  const top = (canvas.height - plan.rows * h - (plan.rows - 1) * gap) / 2;
  ctx.strokeStyle = "#cbd5e1"; // thin cutting line
  ctx.lineWidth = 1;
  for (let i = 0; i < Math.min(copies, plan.cols * plan.rows); i++) {
    const x = Math.round(left + (i % plan.cols) * (w + gap));
    const y = Math.round(top + Math.floor(i / plan.cols) * (h + gap));
    ctx.drawImage(photo, x, y, w, h);
    ctx.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1);
  }
  return canvas;
}

export async function sheetFile(canvas: HTMLCanvasElement, format: "pdf" | "jpg"): Promise<Blob> {
  const jpg = await finishJpeg(await toBlob(canvas, "image/jpeg", 0.95), { dpi: PRINT_DPI });
  if (format === "jpg") return jpg;
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  const size: [number, number] = [(canvas.width / PRINT_DPI) * 72, (canvas.height / PRINT_DPI) * 72];
  doc.addPage(size).drawImage(await doc.embedJpg(await jpg.arrayBuffer()), { x: 0, y: 0, width: size[0], height: size[1] });
  return pdfBlob(await doc.save());
}
