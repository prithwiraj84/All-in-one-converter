/** Turns a photo of a signature on paper into clean ink. Runs on the visitor's device. */

/**
 * Compares each pixel with the average around it, so shadows and yellowish
 * paper disappear and only the pen strokes stay.
 */
export function extractInk(source: HTMLCanvasElement, opts: { background: "transparent" | "white"; color?: [number, number, number] }): HTMLCanvasElement {
  const { width: w, height: h } = source;
  const src = source.getContext("2d")!.getImageData(0, 0, w, h);
  const d = src.data;
  // Running sums make the average of any square a four-number lookup.
  const sums = new Float64Array((w + 1) * (h + 1));
  const lum = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const a = d[i + 3] / 255;
      const l = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) * a + 255 * (1 - a);
      lum[y * w + x] = l;
      row += l;
      sums[(y + 1) * (w + 1) + x + 1] = sums[y * (w + 1) + x + 1] + row;
    }
  }
  const r = Math.max(8, Math.round(Math.max(w, h) / 14));
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const ctx = out.getContext("2d")!;
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const total = sums[y1 * (w + 1) + x1] - sums[y0 * (w + 1) + x1] - sums[y1 * (w + 1) + x0] + sums[y0 * (w + 1) + x0];
      const around = total / ((y1 - y0) * (x1 - x0)) || 1;
      const ink = Math.min(1, Math.max(0, (0.9 - lum[y * w + x] / around) / 0.22));
      const i = (y * w + x) * 4;
      const [cr, cg, cb] = opts.color ?? [d[i] * 0.55, d[i + 1] * 0.55, d[i + 2] * 0.55];
      if (opts.background === "white") {
        img.data[i] = 255 + (cr - 255) * ink;
        img.data[i + 1] = 255 + (cg - 255) * ink;
        img.data[i + 2] = 255 + (cb - 255) * ink;
        img.data[i + 3] = 255;
      } else {
        img.data[i] = cr;
        img.data[i + 1] = cg;
        img.data[i + 2] = cb;
        img.data[i + 3] = ink * 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

/** Cut away the empty space around see-through ink. Null if there is no ink. */
export function trimInk(source: HTMLCanvasElement, pad = 6): HTMLCanvasElement | null {
  const { width: w, height: h } = source;
  const d = source.getContext("2d")!.getImageData(0, 0, w, h).data;
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 40) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  x0 = Math.max(0, x0 - pad);
  y0 = Math.max(0, y0 - pad);
  x1 = Math.min(w - 1, x1 + pad);
  y1 = Math.min(h - 1, y1 + pad);
  const out = document.createElement("canvas");
  out.width = x1 - x0 + 1;
  out.height = y1 - y0 + 1;
  out.getContext("2d")!.drawImage(source, -x0, -y0);
  return out;
}
