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
import { fileMatches } from "@/lib/pending-files";

/**
 * "Or import from: Link" under a tool's dropzone.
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
  const [busy, setBusy] = React.useState(false);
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
    setBusy(true);
    setError(null);
    try {
      const file = await importFromUrl(url.trim());
      setLinkOpen(false);
      setUrl("");
      deliver([file]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const btn = "h-9 gap-1.5 rounded-full px-3 text-xs font-medium";
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-muted-foreground">
      <span>Or import from:</span>
      <Button type="button" variant="outline" size="sm" className={btn} onClick={() => setLinkOpen(true)} disabled={busy}>
        <Link2 className="h-4 w-4" /> Link
      </Button>

      <Dialog open={linkOpen} onOpenChange={(o) => !busy && setLinkOpen(o)}>
        <DialogContent>
          <form onSubmit={fromLink} className="flex min-h-0 flex-1 flex-col">
            <DialogHeader>
              <DialogTitle>Import from a link</DialogTitle>
              <DialogDescription>
                Paste a direct link to a file — one that downloads the file, not a web page.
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
              <Button type="button" variant="outline" onClick={() => setLinkOpen(false)} disabled={busy}>
                Cancel
              </Button>
              {user && (
                <Button type="submit" disabled={busy || !url.trim()}>
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />} Import
                </Button>
              )}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
