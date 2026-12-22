/**
 * Files handed to a tool page from elsewhere ("drop a file anywhere").
 * Kept in memory only: they survive the
 * client-side navigation to the tool page, never a reload.
 */
let pending: { slug: string; files: File[] } | null = null;

export function setPendingFiles(slug: string, files: File[]): void {
  pending = { slug, files };
}

/** The files waiting for this tool (removed once taken). */
export function takePendingFiles(slug: string): File[] | null {
  if (!pending || pending.slug !== slug) return null;
  const files = pending.files;
  pending = null;
  return files;
}

const MIME_BY_EXT: Record<string, string> = {
  pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
  heic: "image/heic", heif: "image/heif", svg: "image/svg+xml",
  json: "application/json", tsv: "text/csv", srt: "application/x-subrip", vtt: "text/vtt",
  gif: "image/gif", bmp: "image/bmp", tif: "image/tiff", tiff: "image/tiff",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odt: "application/vnd.oasis.opendocument.text", txt: "text/plain", rtf: "application/rtf", csv: "text/csv",
  mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", opus: "audio/ogg", flac: "audio/flac", aac: "audio/aac", m4a: "audio/x-m4a",
  mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", avi: "video/x-msvideo", mkv: "video/x-matroska",
  zip: "application/zip", tar: "application/x-tar", gz: "application/gzip",
  ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2",
};

/** The file's MIME type, guessed from its extension when the browser leaves it blank. */
export function fileType(file: File): string {
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  // Windows calls a CSV "application/vnd.ms-excel" once Excel is installed.
  if (file.type && ext !== "csv") return file.type.toLowerCase();
  return MIME_BY_EXT[ext] ?? file.type.toLowerCase();
}

/** Does a file match a dropzone `accept` list (MIME types, wildcards or extensions)? */
export function fileMatches(file: File, accept: string[]): boolean {
  if (!accept.length) return true;
  const name = file.name.toLowerCase();
  const type = fileType(file);
  return accept.some((a) => {
    const rule = a.toLowerCase().trim();
    if (rule.startsWith(".")) return name.endsWith(rule);
    if (rule.endsWith("/*")) return type.startsWith(rule.slice(0, -1));
    return type === rule;
  });
}

/* The tool page currently open registers itself, so a file dropped anywhere on
   the page goes straight into it (when the type fits). */
export interface DropTarget {
  slug: string;
  title: string;
  accept: string[];
  multiple: boolean;
  deliver: (files: File[]) => void;
}

let target: DropTarget | null = null;

export function setDropTarget(t: DropTarget | null): void {
  target = t;
}

export function getDropTarget(): DropTarget | null {
  return target;
}
