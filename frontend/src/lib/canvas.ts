/** Small canvas helpers shared by the image tools. All of it runs on the visitor's device. */

export function makeCanvas(width: number, height: number, background?: string) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser couldn't create the picture. Try a smaller size.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  return { canvas, ctx };
}

export function toBlob(canvas: HTMLCanvasElement, mime: string, quality = 0.92): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Your browser couldn't save the picture. Try a smaller size."))),
      mime,
      quality,
    );
  });
}

/** Decode a photo the right way up. Null when this browser can't read the format. */
export async function decodeImage(file: Blob): Promise<ImageBitmap | null> {
  try {
    return await createImageBitmap(file);
  } catch {
    return null;
  }
}

/**
 * Scale down in halves: a single big jump makes photos look jagged, which
 * matters most for the tiny sizes exam forms ask for.
 */
export function drawScaled(source: CanvasImageSource & { width: number; height: number }, width: number, height: number, background = "#ffffff") {
  let current: CanvasImageSource & { width: number; height: number } = source;
  while (current.width / 2 > width && current.height / 2 > height) {
    const half = makeCanvas(current.width / 2, current.height / 2, background);
    half.ctx.drawImage(current, 0, 0, half.canvas.width, half.canvas.height);
    current = half.canvas;
  }
  const out = makeCanvas(width, height, background);
  out.ctx.drawImage(current, 0, 0, out.canvas.width, out.canvas.height);
  return out.canvas;
}

/** Highest JPEG quality that stays within `max` bytes, or null if even the lowest is too big. */
export async function jpegWithin(canvas: HTMLCanvasElement, max: number, floor = 0.3): Promise<Blob | null> {
  const best = await toBlob(canvas, "image/jpeg", 0.96);
  if (best.size <= max) return best;
  let lo = floor;
  let hi = 0.96;
  let found: Blob | null = null;
  for (let i = 0; i < 8; i++) {
    const q = i === 0 ? floor : (lo + hi) / 2;
    const blob = await toBlob(canvas, "image/jpeg", q);
    if (blob.size <= max) {
      found = blob;
      lo = q;
    } else {
      if (i === 0) return null;
      hi = q;
    }
  }
  return found;
}

/** Shrink a picture until it fits: quality first, then its dimensions. */
export async function fitJpeg(source: ImageBitmap | HTMLCanvasElement, max: number): Promise<Blob | null> {
  for (const scale of [1, 0.85, 0.7, 0.55, 0.42, 0.32, 0.24, 0.18, 0.12, 0.08]) {
    const canvas = drawScaled(source, source.width * scale, source.height * scale);
    const blob = await jpegWithin(canvas, max, 0.35);
    if (blob) return blob;
  }
  return null;
}

/**
 * Finish a JPEG for form uploads: write its print resolution, and if the form
 * also has a minimum size, pad it with an (invisible) comment block.
 */
export async function finishJpeg(blob: Blob, opts: { dpi?: number; minBytes?: number }): Promise<Blob> {
  const src = new Uint8Array(await blob.arrayBuffer());
  if (src[0] !== 0xff || src[1] !== 0xd8) return blob;
  const data = new Uint8Array(src);
  if (opts.dpi && data[2] === 0xff && data[3] === 0xe0 && data[6] === 0x4a && data[7] === 0x46) {
    data[13] = 1; // dots per inch
    data[14] = data[16] = opts.dpi >> 8;
    data[15] = data[17] = opts.dpi & 255;
  }
  let missing = (opts.minBytes ?? 0) - data.length;
  if (missing <= 0) return new Blob([data], { type: "image/jpeg" });
  const headerEnd = data[2] === 0xff && data[3] === 0xe0 ? 4 + ((data[4] << 8) | data[5]) : 2;
  const parts: Uint8Array<ArrayBuffer>[] = [data.slice(0, headerEnd)];
  while (missing > 0) {
    const body = Math.min(Math.max(missing - 4, 1), 65_533);
    const segment = new Uint8Array(body + 4).fill(0x20);
    segment.set([0xff, 0xfe, (body + 2) >> 8, (body + 2) & 255]);
    parts.push(segment);
    missing -= segment.length;
  }
  parts.push(data.slice(headerEnd));
  return new Blob(parts, { type: "image/jpeg" });
}

export function baseName(name: string): string {
  const n = name.split(/[\\/]/).pop() ?? name;
  const dot = n.lastIndexOf(".");
  return dot <= 0 ? n : n.slice(0, dot);
}

export function formatKb(bytes: number): string {
  return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}
