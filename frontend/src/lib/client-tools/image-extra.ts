/**
 * More in-browser image tools: exact file sizes, HEIC, SVG, watermark, and
 * removing hidden data without touching the picture itself.
 */
import { baseName, decodeImage, drawScaled, fitJpeg, formatKb, makeCanvas, toBlob } from "@/lib/canvas";
import { CSS_FONT } from "@/lib/docs/pdf-text";
import { ClientToolError, type ClientFile, type ClientOptions } from "./types";

type Progress = ((percent: number) => void) | undefined;

/** Compress every picture to at most `target_kb` kilobytes. */
export async function compressToSize(files: File[], options: ClientOptions, onProgress?: Progress): Promise<ClientFile[] | null> {
  const kb = Math.max(3, Math.min(20_000, Number(options.target_kb) || 50));
  const out: ClientFile[] = [];
  for (const [i, file] of files.entries()) {
    const bmp = await decodeImage(file);
    if (!bmp) return null; // HEIC/TIFF → server
    const blob = await fitJpeg(bmp, kb * 1024);
    bmp.close?.();
    if (!blob) return null;
    out.push({ blob, filename: `${baseName(file.name)}-${kb}kb.jpg`, note: `${formatKb(blob.size)} — under your ${kb} KB limit.` });
    onProgress?.(((i + 1) / files.length) * 100);
  }
  return out;
}

/** iPhone photos: Safari can read HEIC itself, other browsers use the server. */
export async function heicToJpg(files: File[], options: ClientOptions): Promise<ClientFile[] | null> {
  const png = options.target === "png";
  const out: ClientFile[] = [];
  for (const file of files) {
    const bmp = await decodeImage(file);
    if (!bmp) return null;
    const { canvas, ctx } = makeCanvas(bmp.width, bmp.height, png ? undefined : "#ffffff");
    ctx.drawImage(bmp, 0, 0);
    bmp.close?.();
    out.push({
      blob: await toBlob(canvas, png ? "image/png" : "image/jpeg", 0.92),
      filename: `${baseName(file.name)}.${png ? "png" : "jpg"}`,
    });
  }
  return out;
}

export async function svgToPng(files: File[], options: ClientOptions): Promise<ClientFile[] | null> {
  const wanted = Math.round(Number(options.width) || 1024);
  if (wanted < 16 || wanted > 8192) throw new ClientToolError("Choose a width between 16 and 8192 pixels.");
  const out: ClientFile[] = [];
  for (const file of files) {
    const doc = new DOMParser().parseFromString(await file.text(), "image/svg+xml");
    const svg = doc.documentElement;
    if (svg.nodeName !== "svg" || doc.querySelector("parsererror")) {
      throw new ClientToolError(`“${file.name}” isn't a valid SVG file.`);
    }
    const box = (svg.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
    const px = (v: string | null) => (v && !v.includes("%") ? parseFloat(v) || 0 : 0);
    const w = px(svg.getAttribute("width")) || box[2] || 300;
    const h = px(svg.getAttribute("height")) || box[3] || 150;
    if (box.length !== 4 || box.some(Number.isNaN)) svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    const width = wanted;
    const height = Math.round((h / w) * width);
    if (height < 1 || height > 16_384) throw new ClientToolError(`“${file.name}” would be too tall. Choose a smaller width.`);
    svg.setAttribute("width", String(width));
    svg.setAttribute("height", String(height));
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }));
    try {
      const img = new Image();
      img.src = url; // as an image, any script inside the SVG can't run
      await img.decode();
      const { canvas, ctx } = makeCanvas(width, height, options.background === "white" ? "#ffffff" : undefined);
      ctx.drawImage(img, 0, 0, width, height);
      out.push({ blob: await toBlob(canvas, "image/png"), filename: `${baseName(file.name)}.png`, note: `${width} × ${height} pixels` });
    } catch (err) {
      if (err instanceof ClientToolError) throw err;
      throw new ClientToolError(`“${file.name}” couldn't be drawn. It may use features browsers don't support.`);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return out;
}

export async function watermarkImages(files: File[], options: ClientOptions, onProgress?: Progress): Promise<ClientFile[] | null> {
  const text = String(options.text ?? "").trim();
  if (!text) throw new ClientToolError("Type the watermark text first.");
  const position = String(options.position ?? "tile");
  const alpha = Math.max(5, Math.min(100, Number(options.opacity) || 35)) / 100;
  const share = { small: 0.03, medium: 0.05, large: 0.09 }[String(options.size)] ?? 0.05;
  const out: ClientFile[] = [];
  for (const [i, file] of files.entries()) {
    const bmp = await decodeImage(file);
    if (!bmp) throw new ClientToolError(`Your browser can't open “${file.name}”. Convert it to JPG first.`);
    const { canvas, ctx } = makeCanvas(bmp.width, bmp.height);
    ctx.drawImage(bmp, 0, 0);
    bmp.close?.();
    const { width: w, height: h } = canvas;
    let size = Math.max(12, Math.min(w, h) * share * 1.4);
    ctx.font = `bold ${size}px ${CSS_FONT.sans}`;
    const widest = position === "tile" ? w * 0.7 : w * 0.92;
    const measured = ctx.measureText(text).width;
    if (measured > widest) size *= widest / measured;
    ctx.font = `bold ${size}px ${CSS_FONT.sans}`;
    const textWidth = ctx.measureText(text).width;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = options.color === "black" ? "#000000" : "#ffffff";
    ctx.strokeStyle = options.color === "black" ? "rgba(255,255,255,.6)" : "rgba(0,0,0,.55)"; // readable on any photo
    ctx.lineWidth = Math.max(1, size / 18);
    ctx.lineJoin = "round";
    ctx.textBaseline = "middle";
    const draw = (x: number, y: number) => {
      ctx.strokeText(text, x, y);
      ctx.fillText(text, x, y);
    };
    if (position === "tile") {
      const reach = Math.hypot(w, h);
      ctx.translate(w / 2, h / 2);
      ctx.rotate(-Math.PI / 6);
      const stepX = textWidth + size * 2.5;
      const stepY = size * 4;
      for (let y = -reach / 2, row = 0; y < reach / 2; y += stepY, row++) {
        for (let x = -reach / 2 - (row % 2 ? stepX / 2 : 0); x < reach / 2; x += stepX) draw(x, y);
      }
    } else {
      const pad = size * 0.8;
      const x = position.endsWith("left") ? pad : position.endsWith("right") ? w - textWidth - pad : (w - textWidth) / 2;
      const y = position.startsWith("top") ? pad + size / 2 : position.startsWith("bottom") ? h - pad - size / 2 : h / 2;
      draw(x, y);
    }
    const mime = file.type === "image/png" || file.type === "image/webp" ? file.type : "image/jpeg";
    const blob = await toBlob(canvas, mime, 0.92);
    const ext = { "image/png": "png", "image/webp": "webp", "image/jpeg": "jpg" }[blob.type] ?? "png";
    out.push({ blob, filename: `${baseName(file.name)}-watermark.${ext}` });
    onProgress?.(((i + 1) / files.length) * 100);
  }
  return out;
}

/* ── Hidden data ──────────────────────────────────────────────────
   The compressed picture is copied byte for byte; only the blocks that hold
   camera, location, author and editing details are left out. */

const text = (d: Uint8Array, at: number, n: number) => String.fromCharCode(...d.subarray(at, at + n));

/** Rotation flag (1–8) and whether a location is stored, from an Exif block. */
export function readExif(tiff: Uint8Array): { orientation: number; gps: boolean; camera: boolean } {
  const found = { orientation: 1, gps: false, camera: false };
  if (tiff.length < 8) return found;
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const little = text(tiff, 0, 2) === "II";
  const start = view.getUint32(4, little);
  if (start + 2 > tiff.length) return found;
  const count = view.getUint16(start, little);
  for (let i = 0; i < count; i++) {
    const at = start + 2 + i * 12;
    if (at + 12 > tiff.length) break;
    const tag = view.getUint16(at, little);
    if (tag === 0x0112) found.orientation = view.getUint16(at + 8, little) || 1;
    if (tag === 0x8825) found.gps = true;
    if (tag === 0x010f || tag === 0x0110) found.camera = true;
  }
  return found;
}

function orientationBlock(orientation: number): Uint8Array<ArrayBuffer> {
  // APP1 "Exif", little-endian, one entry: orientation. Without it a phone photo would turn sideways.
  return new Uint8Array([
    0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x49, 0x49, 0x2a, 0, 8, 0, 0, 0, 1, 0,
    0x12, 0x01, 3, 0, 1, 0, 0, 0, orientation, 0, 0, 0, 0, 0, 0, 0,
  ]);
}

interface Cleaned {
  parts: Uint8Array<ArrayBuffer>[];
  removed: Set<string>;
}

export function cleanJpeg(d: Uint8Array<ArrayBuffer>): Cleaned | null {
  if (d[0] !== 0xff || d[1] !== 0xd8) return null;
  const parts = [d.slice(0, 2)];
  const removed = new Set<string>();
  let orientation = 1;
  let at = 2;
  const kept: Uint8Array<ArrayBuffer>[] = [];
  while (at + 4 <= d.length) {
    if (d[at] !== 0xff) return null;
    const marker = d[at + 1];
    if (marker === 0xff) {
      at++; // padding
      continue;
    }
    if (marker === 0xda) break; // the picture itself starts here
    const size = (d[at + 2] << 8) | d[at + 3];
    if (size < 2 || at + 2 + size > d.length) return null;
    const segment = d.slice(at, at + 2 + size);
    const name = text(d, at + 4, 12);
    if (marker === 0xe1 && name.startsWith("Exif")) {
      const exif = readExif(d.slice(at + 10, at + 2 + size));
      orientation = exif.orientation;
      if (exif.gps) removed.add("location");
      if (exif.camera) removed.add("camera details");
      removed.add("date and settings");
    } else if (marker === 0xe1) removed.add("editing details");
    else if (marker === 0xe2 && !name.startsWith("ICC_PROFILE")) removed.add("extra previews");
    else if (marker === 0xed) removed.add("captions and author");
    else if (marker === 0xfe) removed.add("comments");
    else if (marker >= 0xe3 && marker <= 0xef && marker !== 0xee) removed.add("app data");
    else kept.push(segment); // JFIF, colour profile, Adobe transform, picture tables
    at += 2 + size;
  }
  if (at + 4 > d.length) return null;
  // Everything after the end-of-image marker (e.g. a hidden motion-photo video) goes too.
  let end = d.length;
  for (let i = at; i + 1 < d.length; i++) {
    if (d[i] === 0xff && d[i + 1] === 0xd9) {
      end = i + 2;
      break;
    }
  }
  if (d.length - end > 16) removed.add("attached video or data");
  if (orientation > 1 && orientation <= 8) {
    const jfif = kept[0]?.[1] === 0xe0 ? 1 : 0;
    kept.splice(jfif, 0, orientationBlock(orientation));
  }
  parts.push(...kept, d.slice(at, end));
  return { parts, removed };
}

export function cleanPng(d: Uint8Array<ArrayBuffer>): Cleaned | null {
  if (text(d, 1, 3) !== "PNG") return null;
  const view = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const parts = [d.slice(0, 8)];
  const removed = new Set<string>();
  let at = 8;
  while (at + 12 <= d.length) {
    const size = view.getUint32(at) + 12;
    const type = text(d, at + 4, 4);
    if (at + size > d.length) return null;
    if (["eXIf", "tEXt", "zTXt", "iTXt", "tIME", "caBX"].includes(type)) removed.add(type === "eXIf" ? "camera and location" : "text notes");
    else parts.push(d.slice(at, at + size));
    at += size;
    if (type === "IEND") break;
  }
  return { parts, removed };
}

export function cleanWebp(d: Uint8Array<ArrayBuffer>): Cleaned | null {
  if (text(d, 0, 4) !== "RIFF" || text(d, 8, 4) !== "WEBP") return null;
  const view = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const removed = new Set<string>();
  let at = 12;
  while (at + 8 <= d.length) {
    const type = text(d, at, 4);
    const size = 8 + view.getUint32(at + 4, true);
    const padded = size + (size % 2);
    if (at + size > d.length) return null;
    if (type === "EXIF") removed.add("camera and location");
    else if (type === "XMP ") removed.add("editing details");
    else {
      const chunk = d.slice(at, at + padded);
      if (type === "VP8X") chunk[8] &= ~0x0c; // no Exif, no XMP any more
      chunks.push(chunk);
    }
    at += padded;
  }
  const header = d.slice(0, 12);
  new DataView(header.buffer).setUint32(4, 4 + chunks.reduce((n, c) => n + c.length, 0), true);
  return { parts: [header, ...chunks], removed };
}

export async function removeMetadata(files: File[]): Promise<ClientFile[] | null> {
  const out: ClientFile[] = [];
  for (const file of files) {
    const data = new Uint8Array(await file.arrayBuffer());
    const cleaned = cleanJpeg(data) ?? cleanPng(data) ?? cleanWebp(data);
    if (!cleaned) throw new ClientToolError(`“${file.name}” isn't a JPG, PNG or WebP photo. For iPhone photos, use HEIC to JPG first.`);
    const ext = file.name.split(".").pop() ?? "jpg";
    out.push({
      blob: new Blob(cleaned.parts, { type: file.type || "image/jpeg" }),
      filename: `${baseName(file.name)}-clean.${ext}`,
      note: cleaned.removed.size ? `Removed: ${[...cleaned.removed].join(", ")}.` : "No hidden data was found. This photo was already clean.",
    });
  }
  return out;
}

/** Used by JPG to PDF: any picture as an upright JPEG, or null if unreadable here. */
export async function asJpeg(file: File, maxSide = 6000): Promise<{ data: Uint8Array<ArrayBuffer>; w: number; h: number } | null> {
  const bmp = await decodeImage(file);
  if (!bmp) return null;
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = drawScaled(bmp, bmp.width * scale, bmp.height * scale);
  bmp.close?.();
  const blob = await toBlob(canvas, "image/jpeg", 0.92);
  return { data: new Uint8Array(await blob.arrayBuffer()), w: canvas.width, h: canvas.height };
}
