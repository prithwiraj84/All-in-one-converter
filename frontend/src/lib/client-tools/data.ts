/** CSV ↔ JSON in the browser. Excel files go to the server. */
import { baseName } from "@/lib/canvas";
import { ClientToolError, type ClientFile, type ClientOptions } from "./types";

/** Split CSV text into rows (quotes, line breaks inside quotes, any common separator). */
export function parseCsv(input: string): string[][] {
  const src = input.replace(/^\uFEFF/, "");
  const firstLine = src.slice(0, src.search(/\r|\n/) === -1 ? undefined : src.search(/\r|\n/)).replace(/"[^"]*"/g, "");
  const separator = [",", ";", "\t", "|"].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endRow = () => {
    row.push(cell);
    if (row.length > 1 || row[0] !== "") rows.push(row);
    row = [];
    cell = "";
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === separator) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      endRow();
    } else cell += c;
  }
  if (cell !== "" || row.length) endRow();
  return rows;
}

/** "42" → 42, but "007", phone numbers with + and very long ids stay text. */
function typed(value: string): string | number | null {
  if (value === "") return null;
  return /^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(value) ? Number(value) : value;
}

function flatten(item: Record<string, unknown>, prefix = ""): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(item)) {
    if (value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length) {
      Object.assign(out, flatten(value as Record<string, unknown>, `${prefix}${key}.`));
    } else out[prefix + key] = Array.isArray(value) || (value && typeof value === "object") ? JSON.stringify(value) : value;
  }
  return out;
}

export function csvToRecords(input: string): Record<string, unknown>[] {
  const [header, ...rows] = parseCsv(input);
  if (!header) throw new ClientToolError("The file is empty.");
  const names = header.map((h, i) => h.trim() || `column_${i + 1}`);
  return rows.map((r) => Object.fromEntries(names.map((n, i) => [n, typed(r[i] ?? "")])));
}

export function recordsToCsv(data: unknown): string {
  let list = data;
  if (list && typeof list === "object" && !Array.isArray(list)) {
    const lists = Object.values(list).filter((v): v is unknown[] => Array.isArray(v) && typeof v[0] === "object");
    list = lists.length === 1 ? lists[0] : [list]; // {"items": [...]} → the list inside
  }
  if (!Array.isArray(list) || !list.length) throw new ClientToolError("The JSON must contain a list of records.");
  const cell = (v: unknown) => {
    const s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  let rows: unknown[][];
  if (list.every(Array.isArray)) rows = list as unknown[][];
  else {
    const records = list.map((r) => (r && typeof r === "object" && !Array.isArray(r) ? flatten(r as Record<string, unknown>) : { value: r }));
    const header = [...new Set(records.flatMap((r) => Object.keys(r)))];
    rows = [header, ...records.map((r) => header.map((h) => (r as Record<string, unknown>)[h]))];
  }
  return rows.map((r) => r.map(cell).join(",")).join("\r\n");
}

export async function convertData(files: File[], options: ClientOptions): Promise<ClientFile[] | null> {
  const file = files[0];
  const target = String(options.target ?? "json");
  const from = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (target === "xlsx" || from === "xlsx") return null; // Excel → server
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text: string;
  try {
    text = new TextDecoder(bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : "utf-8", { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder("windows-1252").decode(bytes); // older Excel exports
  }
  let rows: number;
  let blob: Blob;
  if (target === "json") {
    const records = csvToRecords(text);
    rows = records.length;
    blob = new Blob([JSON.stringify(records, null, 2)], { type: "application/json" });
  } else {
    let data: unknown;
    try {
      data = JSON.parse(text.replace(/^\uFEFF/, ""));
    } catch (err) {
      throw new ClientToolError(`This isn't valid JSON: ${(err as Error).message}`);
    }
    const csv = recordsToCsv(data);
    rows = csv.split("\r\n").length - 1;
    blob = new Blob(["\uFEFF", csv], { type: "text/csv" }); // the mark makes Excel show every language correctly
  }
  return [{ blob, filename: `${baseName(file.name)}.${target}`, note: `${rows.toLocaleString()} row${rows === 1 ? "" : "s"} converted.` }];
}
