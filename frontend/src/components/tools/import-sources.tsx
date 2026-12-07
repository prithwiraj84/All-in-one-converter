"use client";

import * as React from "react";
import Link from "next/link";
import { Link2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useUser } from "@/hooks/use-user";
import { importFromUrl } from "@/lib/account-api";
import { dropboxEnabled, googleDriveEnabled, pickFromDropbox, pickFromGoogleDrive } from "@/lib/cloud-pickers";
import { fileMatches } from "@/lib/pending-files";

function DriveIcon() {
  return (
    <svg viewBox="0 0 87.3 78" className="h-4 w-4" aria-hidden>
      <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da" />
      <path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0-1.2 4.5h27.5z" fill="#00ac47" />
      <path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z" fill="#ea4335" />
      <path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d" />
      <path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc" />
      <path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00" />
    </svg>
  );
}

function DropboxIcon() {
  return (
    <svg viewBox="0 0 43 40" className="h-4 w-4" aria-hidden>
      <path fill="#0061FF" d="M12.5 0 0 8.1l8.7 6.9 12.6-7.8zM0 21.9l12.5 8.2 8.8-7.3-12.6-7.8zm21.3.9 8.8 7.3 12.4-8.2-8.6-6.9zM42.5 8.1 30.1 0l-8.8 7.2L34 15zM21.4 24.3l-8.9 7.3-3.8-2.5v2.8L21.4 40l12.5-8.1v-2.8l-3.8 2.5z" />
    </svg>
  );
}

const EXT_BY_MIME: Record<string, string> = {
  "application/pdf": ".pdf", "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif",
  "image/bmp": ".bmp", "image/tiff": ".tiff", "video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov",
  "audio/mpeg": ".mp3", "audio/wav": ".wav", "application/zip": ".zip",
};

/**
 * "Or import from: Link · Google Drive · Dropbox" under a tool's dropzone.
 * Imported files are checked against the tool's accepted types, then added
 * exactly like files picked from the device.
 */
export function ImportSources({
  accept,
  multiple,
  onFiles,
}: {
  accept: string[];
  multiple: boolean;
  onFiles: (files: File[]) => void;
}) {
  const { user } = useUser();
  const [linkOpen, setLinkOpen] = React.useState(false);
  const [url, setUrl] = React.useState("");
  const [busy, setBusy] = React.useState<"link" | "drive" | "dropbox" | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  function deliver(files: File[]) {
    if (!files.length) return;
    const ok = files.filter((f) => fileMatches(f, accept));
    if (!ok.length) {
      toast.error(`“${files[0].name}” isn't a file type this tool accepts.`);
      return;
    }
    if (ok.length < files.length) toast.message(`${files.length - ok.length} file(s) skipped — wrong type for this tool.`);
    onFiles(multiple ? ok : ok.slice(0, 1));
    toast.success(ok.length === 1 ? `Added “${ok[0].name}”.` : `Added ${ok.length} files.`);
  }

  async function fromLink(e: React.FormEvent) {
    e.preventDefault();
    setBusy("link");
    setError(null);
    try {
      const file = await importFromUrl(url.trim());
      setLinkOpen(false);
      setUrl("");
      deliver([file]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function fromCloud(kind: "drive" | "dropbox") {
    setBusy(kind);
    try {
      const files =
        kind === "drive"
          ? await pickFromGoogleDrive({ multiple, mimeTypes: accept })
          : await pickFromDropbox({ multiple, extensions: accept.map((m) => EXT_BY_MIME[m]).filter(Boolean) });
      deliver(files);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const btn = "h-9 gap-1.5 rounded-full px-3 text-xs font-medium";
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-muted-foreground">
      <span>Or import from:</span>
      <Button type="button" variant="outline" size="sm" className={btn} onClick={() => setLinkOpen(true)} disabled={!!busy}>
        <Link2 className="h-4 w-4" /> Link
      </Button>
      {googleDriveEnabled() && (
        <Button type="button" variant="outline" size="sm" className={btn} onClick={() => fromCloud("drive")} disabled={!!busy}>
          {busy === "drive" ? <Loader2 className="h-4 w-4 animate-spin" /> : <DriveIcon />} Google Drive
        </Button>
      )}
      {dropboxEnabled() && (
        <Button type="button" variant="outline" size="sm" className={btn} onClick={() => fromCloud("dropbox")} disabled={!!busy}>
          {busy === "dropbox" ? <Loader2 className="h-4 w-4 animate-spin" /> : <DropboxIcon />} Dropbox
        </Button>
      )}

      <Dialog open={linkOpen} onOpenChange={(o) => !busy && setLinkOpen(o)}>
        <DialogContent>
          <form onSubmit={fromLink} className="flex min-h-0 flex-1 flex-col">
            <DialogHeader>
              <DialogTitle>Import from a link</DialogTitle>
              <DialogDescription>
                Paste a direct link to a file, or a public Google Drive or Dropbox share link.
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="space-y-3">
              {user ? (
                <>
                  <Input
                    type="url"
                    required
                    autoFocus
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://example.com/report.pdf"
                    aria-label="File link"
                  />
                  {error && <p className="text-sm text-red-600">{error}</p>}
                  <p className="text-xs text-slate-500">The link must be public. Your plan&apos;s file size limit applies.</p>
                </>
              ) : (
                <p className="text-sm text-slate-600">
                  <Link href={`/login?redirectedFrom=${encodeURIComponent(typeof window !== "undefined" ? window.location.pathname : "/")}`} className="font-semibold text-primary hover:underline">
                    Sign in
                  </Link>{" "}
                  (free) to import files from a link.
                </p>
              )}
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setLinkOpen(false)} disabled={busy === "link"}>
                Cancel
              </Button>
              {user && (
                <Button type="submit" disabled={busy === "link" || !url.trim()}>
                  {busy === "link" && <Loader2 className="h-4 w-4 animate-spin" />} Import
                </Button>
              )}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
