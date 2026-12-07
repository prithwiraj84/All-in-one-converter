"use client";

/**
 * Google Drive and Dropbox, entirely in the visitor's browser:
 *  - pick files from Google Drive (Google Picker) or Dropbox (Chooser),
 *  - save a result back to Google Drive.
 * The site only asks Google for the `drive.file` permission — access to the
 * files the person picks or saves here, nothing else — and keeps the token in
 * memory for this tab only. Buttons appear only when the keys are configured.
 */
const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "";
const GOOGLE_API_KEY = process.env.NEXT_PUBLIC_GOOGLE_API_KEY ?? "";
const GOOGLE_APP_ID = process.env.NEXT_PUBLIC_GOOGLE_APP_ID ?? "";
const DROPBOX_APP_KEY = process.env.NEXT_PUBLIC_DROPBOX_APP_KEY ?? "";
const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";

export const googleDriveEnabled = () => Boolean(GOOGLE_CLIENT_ID && GOOGLE_API_KEY);
export const dropboxEnabled = () => Boolean(DROPBOX_APP_KEY);

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    google?: any;
    gapi?: any;
    Dropbox?: any;
  }
}

function loadScript(src: string, attrs: Record<string, string> = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded) return resolve();
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("Couldn't load " + src)));
      return;
    }
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    Object.entries(attrs).forEach(([k, v]) => s.setAttribute(k, v));
    s.onload = () => {
      s.dataset.loaded = "1";
      resolve();
    };
    s.onerror = () => reject(new Error("Couldn't load " + src));
    document.head.appendChild(s);
  });
}

/* ── Google ───────────────────────────────────────────────────── */
let googleToken: { value: string; expires: number } | null = null;

async function googleAccessToken(): Promise<string> {
  if (googleToken && googleToken.expires > Date.now() + 60_000) return googleToken.value;
  await loadScript("https://accounts.google.com/gsi/client");
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: DRIVE_SCOPE,
      callback: (resp: any) => {
        if (resp.error || !resp.access_token) return reject(new Error("Google sign-in was cancelled."));
        googleToken = { value: resp.access_token, expires: Date.now() + Number(resp.expires_in || 3000) * 1000 };
        resolve(resp.access_token);
      },
      error_callback: () => reject(new Error("Google sign-in was cancelled.")),
    });
    client.requestAccessToken({ prompt: googleToken ? "" : "consent" });
  });
}

// Google Docs files have no binary of their own — export them as Office files.
const GOOGLE_EXPORTS: Record<string, [string, string]> = {
  "application/vnd.google-apps.document": ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", ".docx"],
  "application/vnd.google-apps.spreadsheet": ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ".xlsx"],
  "application/vnd.google-apps.presentation": ["application/vnd.openxmlformats-officedocument.presentationml.presentation", ".pptx"],
  "application/vnd.google-apps.drawing": ["image/png", ".png"],
};

async function downloadDriveFile(token: string, doc: any): Promise<File> {
  const exportAs = GOOGLE_EXPORTS[doc.mimeType];
  const url = exportAs
    ? `https://www.googleapis.com/drive/v3/files/${doc.id}/export?mimeType=${encodeURIComponent(exportAs[0])}`
    : `https://www.googleapis.com/drive/v3/files/${doc.id}?alt=media`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Couldn't download “${doc.name}” from Google Drive.`);
  const name = exportAs && !doc.name.toLowerCase().endsWith(exportAs[1]) ? doc.name + exportAs[1] : doc.name;
  return new File([await res.blob()], name, { type: exportAs ? exportAs[0] : doc.mimeType });
}

/** Opens the Google Drive picker; resolves with the chosen files ([] if closed). */
export async function pickFromGoogleDrive(opts: { multiple: boolean; mimeTypes?: string[] }): Promise<File[]> {
  const token = await googleAccessToken();
  await loadScript("https://apis.google.com/js/api.js");
  await new Promise<void>((resolve) => window.gapi.load("picker", { callback: resolve }));
  const g = window.google.picker;
  const docs: any[] = await new Promise((resolve) => {
    const view = new g.DocsView(g.ViewId.DOCS).setIncludeFolders(true).setSelectFolderEnabled(false);
    if (opts.mimeTypes?.length) view.setMimeTypes(opts.mimeTypes.join(","));
    let builder = new g.PickerBuilder()
      .addView(view)
      .setOAuthToken(token)
      .setDeveloperKey(GOOGLE_API_KEY)
      .setCallback((data: any) => {
        if (data[g.Response.ACTION] === g.Action.PICKED) resolve(data[g.Response.DOCUMENTS] || []);
        if (data[g.Response.ACTION] === g.Action.CANCEL) resolve([]);
      });
    if (GOOGLE_APP_ID) builder = builder.setAppId(GOOGLE_APP_ID);
    if (opts.multiple) builder = builder.enableFeature(g.Feature.MULTISELECT_ENABLED);
    builder.build().setVisible(true);
  });
  return Promise.all(docs.map((d) => downloadDriveFile(token, { id: d.id, name: d.name, mimeType: d.mimeType })));
}

/** Uploads a file to the person's Google Drive; resolves with a link to it. */
export async function saveToGoogleDrive(blob: Blob, filename: string): Promise<string | null> {
  const token = await googleAccessToken();
  const boundary = "aio" + Math.random().toString(36).slice(2);
  const meta = { name: filename, mimeType: blob.type || "application/octet-stream" };
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n`,
    `--${boundary}\r\nContent-Type: ${meta.mimeType}\r\n\r\n`,
    blob,
    `\r\n--${boundary}--`,
  ]);
  const res = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": `multipart/related; boundary=${boundary}` },
    body,
  });
  if (!res.ok) throw new Error("Google Drive didn't accept the file. Please try again.");
  const out = await res.json();
  return out.webViewLink ?? null;
}

/* ── Dropbox ──────────────────────────────────────────────────── */
/** Opens the Dropbox chooser; resolves with the chosen files ([] if closed). */
export async function pickFromDropbox(opts: { multiple: boolean; extensions?: string[] }): Promise<File[]> {
  await loadScript("https://www.dropbox.com/static/api/2/dropins.js", { id: "dropboxjs", "data-app-key": DROPBOX_APP_KEY });
  const chosen: any[] = await new Promise((resolve) => {
    window.Dropbox.choose({
      success: (files: any[]) => resolve(files),
      cancel: () => resolve([]),
      linkType: "direct",
      multiselect: opts.multiple,
      ...(opts.extensions?.length ? { extensions: opts.extensions } : {}),
    });
  });
  return Promise.all(
    chosen.map(async (f) => {
      const res = await fetch(f.link);
      if (!res.ok) throw new Error(`Couldn't download “${f.name}” from Dropbox.`);
      const blob = await res.blob();
      return new File([blob], f.name, { type: blob.type });
    }),
  );
}
/* eslint-enable @typescript-eslint/no-explicit-any */
