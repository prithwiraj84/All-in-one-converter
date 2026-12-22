/** A single output produced in the browser. */
export interface ClientFile {
  blob: Blob;
  filename: string;
  /** One short sentence for the result screen, e.g. "48.7 KB — under your limit." */
  note?: string;
}

export type ClientOptions = Record<string, string | number | boolean>;

/** Returns outputs, or `null` to signal "fall back to the server". */
export type ClientHandler = (
  files: File[],
  options: ClientOptions,
  onProgress?: (percent: number) => void,
) => Promise<ClientFile[] | null>;

/** A message meant for the visitor (shown as is, no server fallback). */
export class ClientToolError extends Error {}
