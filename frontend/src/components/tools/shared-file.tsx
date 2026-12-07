"use client";

import * as React from "react";
import Link from "next/link";
import { Clock, Download, FileText, Loader2, Lock, ShieldCheck, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { shareInfo, unlockShare } from "@/lib/account-api";
import { formatBytes } from "@/lib/utils";
import { useSiteSettings } from "@/providers/site-settings-provider";

type Info = Awaited<ReturnType<typeof shareInfo>>;

const GONE: Record<string, string> = {
  expired: "This link has expired.",
  used_up: "This link has reached its download limit.",
  revoked: "The owner turned this link off.",
};

export function SharedFile({ token }: { token: string }) {
  const site = useSiteSettings();
  const [info, setInfo] = React.useState<Info | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState(false);

  React.useEffect(() => {
    shareInfo(token).then(setInfo).catch((e) => setError((e as Error).message));
  }, [token]);

  async function download(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const url = await unlockShare(token, info?.has_password ? password : null);
      window.location.href = url; // the server sends it as a download
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const unavailable = info && info.state !== "active";
  return (
    <div className="w-full overflow-hidden rounded-3xl border border-border bg-card shadow-card">
      <div className="flex flex-col items-center gap-3 border-b border-border bg-surface/60 px-6 py-8 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-brand-gradient text-white">
          {unavailable || (!info && error) ? <TriangleAlert className="h-7 w-7" /> : <FileText className="h-7 w-7" />}
        </span>
        {info ? (
          <>
            <p className="max-w-full break-words font-display text-lg font-semibold">{info.filename}</p>
            <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <span>{formatBytes(info.size)}</span>
              {!unavailable && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" /> until{" "}
                  {new Date(info.expires_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
                </span>
              )}
            </p>
          </>
        ) : error ? (
          <p className="font-display text-lg font-semibold">{error}</p>
        ) : (
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        )}
      </div>

      {info && (
        <div className="p-6">
          {unavailable ? (
            <p className="text-center text-sm text-muted-foreground">{GONE[info.state]} Ask the sender for a new one.</p>
          ) : (
            <form onSubmit={download} className="space-y-4">
              {info.has_password && (
                <label className="block space-y-1.5 text-sm font-medium">
                  <span className="flex items-center gap-1.5">
                    <Lock className="h-4 w-4" /> This file is password protected
                  </span>
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoFocus
                    required
                    placeholder="Enter the password"
                    aria-label="Password"
                  />
                </label>
              )}
              {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
              <Button type="submit" variant="gradient" size="lg" className="w-full" disabled={busy}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                {done ? "Download again" : "Download"}
              </Button>
              <p className="flex items-start gap-2 text-xs text-muted-foreground">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Shared with {site.site_name}. Only open files from people you trust.
              </p>
            </form>
          )}
        </div>
      )}
      <div className="border-t border-border px-6 py-4 text-center text-xs text-muted-foreground">
        Need to convert, compress or edit files?{" "}
        <Link href="/tools" className="font-semibold text-primary hover:underline">
          Try our free tools
        </Link>
      </div>
    </div>
  );
}
