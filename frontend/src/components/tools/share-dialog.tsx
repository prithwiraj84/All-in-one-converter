"use client";

import * as React from "react";
import { Check, Copy, Link2, Loader2, Lock, MessageCircle, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { createShare, type ShareLink } from "@/lib/account-api";

const EXPIRY = [
  { hours: 1, label: "1 hour" },
  { hours: 24, label: "1 day" },
  { hours: 72, label: "3 days" },
  { hours: 168, label: "7 days" },
];

/** Create a share link for a converted file: expiry, optional password and
 *  download limit; then copy it or send it on WhatsApp. */
export function ShareDialog({
  downloadUrl,
  filename,
  open,
  onOpenChange,
}: {
  downloadUrl: string;
  filename: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [hours, setHours] = React.useState(24);
  const [password, setPassword] = React.useState("");
  const [limit, setLimit] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [link, setLink] = React.useState<ShareLink | null>(null);
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setLink(null);
      setError(null);
      setPassword("");
      setLimit("");
      setCopied(false);
    }
  }, [open]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setLink(
        await createShare({
          download_url: downloadUrl,
          hours,
          password: password.trim() || undefined,
          max_downloads: limit ? Number(limit) : null,
        }),
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
      toast.success("Link copied");
    } catch {
      toast.message(link.url);
    }
  }

  const expires = link ? new Date(link.expires_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "";
  const whatsapp = link
    ? `https://wa.me/?text=${encodeURIComponent(`${filename}: ${link.url}${link.has_password ? " (password needed)" : ""}`)}`
    : "#";

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent>
        {link ? (
          <>
            <DialogHeader>
              <DialogTitle>Your share link is ready</DialogTitle>
              <DialogDescription>
                Works until {expires}
                {link.has_password ? " · password protected" : ""}
                {link.max_downloads ? ` · ${link.max_downloads} download${link.max_downloads === 1 ? "" : "s"}` : ""}.
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="space-y-3">
              <div className="flex gap-2">
                <Input readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} aria-label="Share link" />
                <Button type="button" variant="outline" onClick={copy} className="shrink-0">
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Copied" : "Copy"}
                </Button>
              </div>
              <Button asChild variant="outline" className="w-full border-emerald-200 text-emerald-700 hover:bg-emerald-50">
                <a href={whatsapp} target="_blank" rel="noopener noreferrer">
                  <MessageCircle className="h-4 w-4" /> Send on WhatsApp
                </a>
              </Button>
              {link.has_password && (
                <p className="text-xs text-slate-500">Send the password separately — it isn&apos;t included in the link.</p>
              )}
            </DialogBody>
            <DialogFooter>
              <Button onClick={() => onOpenChange(false)}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={create} className="flex min-h-0 flex-1 flex-col">
            <DialogHeader>
              <DialogTitle>Share “{filename}”</DialogTitle>
              <DialogDescription>
                Anyone with the link can download this file until it expires. Links never last longer than the file itself.
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1.5 text-sm font-medium text-slate-800">
                  Link works for
                  <Select value={hours} onChange={(e) => setHours(Number(e.target.value))}>
                    {EXPIRY.map((x) => (
                      <option key={x.hours} value={x.hours}>
                        {x.label}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="space-y-1.5 text-sm font-medium text-slate-800">
                  Download limit (optional)
                  <Input type="number" min={1} max={1000} value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="No limit" />
                </label>
              </div>
              <label className="block space-y-1.5 text-sm font-medium text-slate-800">
                <span className="flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5" /> Password (optional)
                </span>
                <Input
                  type="text"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={4}
                  maxLength={64}
                  autoComplete="off"
                  placeholder="At least 4 characters"
                />
              </label>
              {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />} Create link
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** "Share" button that opens the dialog (for My Files rows and results). */
export function ShareButton({
  downloadUrl,
  filename,
  size = "sm",
  className,
}: {
  downloadUrl: string;
  filename: string;
  size?: "sm" | "lg" | "default";
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button type="button" variant="outline" size={size} className={className} onClick={() => setOpen(true)}>
        <Share2 className="h-3.5 w-3.5" /> Share
      </Button>
      <ShareDialog downloadUrl={downloadUrl} filename={filename} open={open} onOpenChange={setOpen} />
    </>
  );
}
