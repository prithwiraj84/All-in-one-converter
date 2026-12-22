"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  File as FileIcon,
  Loader2,
  RotateCcw,
  Bell,
  BellRing,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import { getTool } from "@/lib/tools-registry";
import { isClientTool } from "@/lib/client-tools";
import { useToolRunner } from "@/hooks/use-tool-runner";
import { useUser } from "@/hooks/use-user";
import { usePlan } from "@/hooks/use-plan";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { downloadUrl, triggerDownload } from "@/lib/api";
import {
  clearPendingDownload,
  getPendingDownload,
  type PendingDownload,
} from "@/lib/pending-download";
import { cn, formatBytes } from "@/lib/utils";
import { saveBlob, zipFiles } from "@/lib/generators/shared";
import { formatRetention } from "@/lib/plans";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { Loader } from "@/components/shared/loader";
import { FileDropzone } from "./file-dropzone";
import { DownloadGate } from "./download-gate";
import { AdUnit } from "@/components/ads/ad-unit";
import { ToolOptionsForm, defaultOptionValues, type OptionValues } from "./tool-options-form";
import { ImportSources } from "./import-sources";
import { ShareButton } from "./share-dialog";
import { FavoriteButton, FeedbackThumbs } from "./result-extras";
import { setDropTarget, takePendingFiles } from "@/lib/pending-files";

/** Numbered step heading ("① Add your file") — ticks green once done. */
function StepLabel({ n, done, children }: { n: number; done?: boolean; children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
      <span
        className={cn(
          "grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold",
          done ? "bg-success text-white" : "bg-primary/10 text-primary",
        )}
      >
        {done ? <Check className="h-3.5 w-3.5" /> : n}
      </span>
      {children}
    </p>
  );
}

export function ToolWorkspace({ slug }: { slug: string }) {
  const tool = getTool(slug);
  const [files, setFiles] = useState<File[]>([]);
  const [options, setOptions] = useState<OptionValues>(() => defaultOptionValues(tool?.options));
  const { state, run, cancel, reset } = useToolRunner(tool);
  const { user, loading: authLoading } = useUser();
  const { limits, tasksToday, storageUsed, loggedIn, ready: planReady, bumpTasks } = usePlan();

  // Per-file upload cap follows the user's plan (Free 10 MB · Pro 1 GB).
  const maxMb = Math.round(limits.maxFileBytes / (1024 * 1024));

  // Tools are free to try, but downloading requires an account — for BOTH
  // server and in-browser results. When Supabase isn't configured (dev), don't
  // gate (the sign-in buttons would just error) — treat as allowed.
  const canDownload = !isSupabaseConfigured() || Boolean(user);
  const isClientResult = Boolean(state.result?.client);
  const allowDownload = canDownload;
  const resolveDl = (path: string) => (isClientResult ? path : downloadUrl(path));

  // Files dropped elsewhere on the site (or imported) for this tool.
  useEffect(() => {
    if (!tool) return;
    const handed = takePendingFiles(slug);
    if (handed?.length) setFiles(tool.multiple ? handed : handed.slice(0, 1));
  }, [slug, tool]);

  // A file dropped anywhere on this page goes into this tool.
  const busyRef = useRef(false);
  busyRef.current = state.stage === "uploading" || state.stage === "processing";
  useEffect(() => {
    if (!tool || tool.workspace) return;
    setDropTarget({
      slug,
      title: tool.title,
      accept: tool.accept,
      multiple: tool.multiple,
      deliver: (fs) => {
        if (busyRef.current) return;
        if (state.stage === "done") reset();
        setFiles((prev) => (tool.multiple ? [...prev, ...fs] : fs.slice(0, 1)));
      },
    });
    return () => setDropTarget(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, tool, state.stage]);

  // "Notify me when it's done": a system notification if the tab is hidden.
  const [notifyPerm, setNotifyPerm] = useState<NotificationPermission | "unsupported">("unsupported");
  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) setNotifyPerm(Notification.permission);
  }, []);
  const wasBusy = useRef(false);
  useEffect(() => {
    const busyNow = state.stage === "uploading" || state.stage === "processing";
    if (wasBusy.current && !busyNow && (state.stage === "done" || state.stage === "error")) {
      if (document.hidden && "Notification" in window && Notification.permission === "granted" && tool) {
        try {
          const n = new Notification(state.stage === "done" ? "Your file is ready ✅" : "Conversion failed", {
            body: state.stage === "done" ? `${tool.title} finished — come back to download it.` : `${tool.title} couldn't finish. Tap to retry.`,
            icon: "/icon-192.png",
            tag: `aio-${slug}`,
          });
          n.onclick = () => {
            window.focus();
            n.close();
          };
        } catch {
          /* some browsers only allow notifications from the service worker */
        }
      }
    }
    wasBusy.current = busyNow;
  }, [state.stage, slug, tool]);

  async function askNotify() {
    if (!("Notification" in window)) return;
    const perm = await Notification.requestPermission();
    setNotifyPerm(perm);
    if (perm === "granted") toast.success("We'll notify you when it's done — feel free to switch tabs.");
  }

  // After the OAuth round-trip the in-memory result is gone, so we restore the
  // file the user was trying to download from sessionStorage.
  const [restored, setRestored] = useState<PendingDownload | null>(null);
  useEffect(() => {
    if (!authLoading && user) {
      const p = getPendingDownload(slug);
      if (p) setRestored(p);
    }
  }, [authLoading, user, slug]);

  function handleRestoredDownload() {
    if (!restored) return;
    triggerDownload(restored.url, restored.filename);
    clearPendingDownload();
    setRestored(null);
    toast.success("Download started");
  }

  if (!tool) return null;

  const busy = state.stage === "uploading" || state.stage === "processing";
  const Icon = tool.icon;
  const clientTool = isClientTool(tool.slug);
  const hasVisibleOptions = (tool.options ?? []).some((o) => !(o.type === "select" && o.hidden));

  const mergedOptions = useMemo(() => {
    // Inject hidden defaults (e.g. fixed output format for jpg-to-png).
    const hidden: OptionValues = {};
    for (const o of tool.options ?? []) {
      if (o.type === "select" && o.hidden) hidden[o.name] = o.default;
    }
    return { ...hidden, ...options };
  }, [options, tool.options]);

  async function handleRun() {
    // In-browser tools don't touch the server, so they skip plan/quota checks
    // entirely (instant + unlimited, even when signed out). Server-bound tools
    // still enforce limits up front for fast feedback.
    if (!clientTool) {
      // Wait for a signed-in user's plan/usage to load before enforcing limits,
      // otherwise stale defaults (Free, 0 tasks) could let a quota be bypassed.
      if (loggedIn && !planReady) {
        toast.message("One moment — loading your plan…");
        return;
      }

      // ── Quota: per-file size (by plan) ──────────────────────────────
      const oversize = files.find((f) => f.size > limits.maxFileBytes);
      if (oversize) {
        toast.error(
          `"${oversize.name}" is ${formatBytes(oversize.size)} — over the ${formatBytes(
            limits.maxFileBytes,
          )} per-file limit on the ${limits.label} plan.`,
        );
        return;
      }

      // ── Quota: daily task limit (tracked for signed-in users) ───────
      if (loggedIn && Number.isFinite(limits.dailyTasks) && tasksToday >= limits.dailyTasks) {
        toast.error(
          `You've used all ${limits.dailyTasks} of today's tasks on the ${limits.label} plan. Upgrade your plan for more.`,
        );
        return;
      }

      // ── Quota: storage cap (approximate — measured on input size) ───
      const incoming = files.reduce((s, f) => s + f.size, 0);
      if (loggedIn && storageUsed + incoming > limits.storageBytes) {
        toast.error(
          `This would exceed your ${formatBytes(limits.storageBytes)} storage on the ${limits.label} plan (${formatBytes(
            storageUsed,
          )} already used). Files auto-delete after ${formatRetention(limits.retentionMinutes)}, or upgrade your plan.`,
        );
        return;
      }
    }

    let token: string | undefined;
    try {
      const supabase = createClient();
      const { data } = await supabase.auth.getSession();
      token = data.session?.access_token;
    } catch {
      /* anonymous usage is allowed */
    }

    const result = await run(files, mergedOptions, token);

    // Only *server* tasks count against quota/history. A client result never
    // hit the backend; one that fell back to the server (result.client unset)
    // is recorded authoritatively there — bump the local count for those.
    if (result && result.status !== "failed" && !result.client && loggedIn) {
      bumpTasks();
    }
  }

  function handleReset() {
    reset();
    setFiles([]);
  }

  // Several files made in the browser: zip them here for "Download all".
  const manyLocal = isClientResult && !state.result?.download_url && (state.result?.files?.length ?? 0) > 1;
  async function downloadAll() {
    try {
      const entries = await Promise.all(
        (state.result?.files ?? []).map(async (f, i, all) => ({
          // Two photos can share a name; number the later ones so neither is lost.
          name: all.findIndex((o) => o.name === f.name) === i ? f.name : `${i + 1}-${f.name}`,
          data: new Uint8Array(await (await fetch(f.download_url)).arrayBuffer()),
        })),
      );
      saveBlob(await zipFiles(entries), `${slug}.zip`);
    } catch {
      toast.error("Couldn't build the ZIP file. Save the files one by one instead.");
    }
  }
  const note = typeof state.result?.meta?.note === "string" ? state.result.meta.note : null;

  return (
    <div className="space-y-4">
      {/* Post-login restore: the file they tried to download before signing in */}
      {restored && (state.stage === "idle" || state.stage === "error") && (
        <div className="flex flex-col gap-3 rounded-2xl border-2 border-success/30 bg-success/5 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-success/15 text-success">
              <CheckCircle2 className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold leading-tight">Welcome back — your file is ready!</p>
              <p className="text-xs text-muted-foreground">
                {restored.filename ?? "Your processed file"}
              </p>
            </div>
          </div>
          <Button variant="gradient" onClick={handleRestoredDownload}>
            <Download className="h-4 w-4" /> Download
          </Button>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
      {/* header */}
      <div className="flex items-center gap-3 border-b border-border bg-surface/60 px-6 py-4">
        <span className="grid h-10 w-10 place-items-center rounded-lg bg-brand-gradient text-white">
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-base font-semibold leading-tight">{tool.title}</h2>
          <p className="text-xs text-muted-foreground">{tool.description}</p>
        </div>
        <FavoriteButton slug={tool.slug} title={tool.title} />
      </div>

      <div className="p-6">
        <AnimatePresence mode="wait">
          {/* ── DONE ─────────────────────────────────────────── */}
          {state.stage === "done" && state.result ? (
            <motion.div
              key="done"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="space-y-5"
            >
              <div className="flex flex-col items-center gap-3 rounded-xl bg-success/5 py-8 text-center">
                <motion.span
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ type: "spring", stiffness: 260, damping: 18 }}
                  className="grid h-14 w-14 place-items-center rounded-full bg-success/15 text-success"
                >
                  <CheckCircle2 className="h-8 w-8" />
                </motion.span>
                <div>
                  <p className="font-display text-lg font-semibold">All done!</p>
                  <p className="text-sm text-muted-foreground">
                    {isClientResult
                      ? "Processed privately in your browser — it never left your device."
                      : "Your file was processed successfully."}
                  </p>
                  {note && <p className="mx-auto mt-2 max-w-sm px-4 text-sm font-medium">{note}</p>}
                </div>
              </div>

              {tool.resultType === "text" ? (
                <div className="space-y-2">
                  <Textarea
                    readOnly
                    value={state.result.text ?? ""}
                    className="min-h-[220px] font-mono text-xs leading-relaxed"
                  />
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => {
                      navigator.clipboard.writeText(state.result?.text ?? "");
                      toast.success("Copied to clipboard");
                    }}
                  >
                    <Copy className="h-4 w-4" /> Copy text
                  </Button>
                </div>
              ) : state.result.files && state.result.files.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-sm font-medium">
                    {state.result.files.length} files ready
                  </p>
                  <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                    {state.result.files.map((f) => (
                      <li key={f.download_url} className="flex items-center gap-3 px-3.5 py-2.5">
                        <FileIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{f.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {formatBytes(f.size)}
                            {f.note && ` · ${f.note}`}
                          </p>
                        </div>
                        {allowDownload && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="shrink-0"
                            onClick={() => triggerDownload(resolveDl(f.download_url), f.name)}
                          >
                            <Download className="h-3.5 w-3.5" /> Save
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-1 rounded-xl border border-border p-4 text-center">
                  <p className="text-sm font-medium">
                    {state.result.output_filename ?? "output"}
                  </p>
                  {state.result.output_size ? (
                    <p className="text-xs text-muted-foreground">
                      {formatBytes(state.result.output_size)}
                    </p>
                  ) : null}
                </div>
              )}

              <div className="flex flex-col gap-2 sm:flex-row">
                {tool.resultType === "file" &&
                  state.result.download_url &&
                  (authLoading ? (
                    <Button variant="gradient" size="lg" className="flex-1" disabled>
                      <Loader2 className="h-4 w-4 animate-spin" /> Preparing…
                    </Button>
                  ) : allowDownload ? (
                    <Button
                      variant="gradient"
                      size="lg"
                      className="flex-1"
                      onClick={() =>
                        triggerDownload(
                          resolveDl(state.result!.download_url!),
                          state.result!.output_filename,
                        )
                      }
                    >
                      <Download className="h-4 w-4" />
                      {state.result.files && state.result.files.length > 0
                        ? "Download all (.zip)"
                        : "Download"}
                    </Button>
                  ) : null)}
                {manyLocal && !authLoading && allowDownload && (
                  <Button variant="gradient" size="lg" className="flex-1" onClick={downloadAll}>
                    <Download className="h-4 w-4" /> Download all (.zip)
                  </Button>
                )}
                <Button variant="outline" size="lg" className="flex-1" onClick={handleReset}>
                  <RotateCcw className="h-4 w-4" /> Convert another
                </Button>
              </div>

              {tool.resultType === "file" && state.result.download_url && allowDownload && !authLoading && !isClientResult && user && (
                <ShareButton
                  downloadUrl={state.result.download_url}
                  filename={state.result.output_filename ?? "file"}
                  size="lg"
                  className="w-full"
                />
              )}

              <FeedbackThumbs tool={tool.slug} />

              {/* Ad shown to free/consented users only (Pro users see nothing). */}
              <AdUnit minHeight={100} />

              {/* Free to try, sign in to download (server AND in-browser results) */}
              {tool.resultType === "file" &&
                (state.result.download_url || manyLocal) &&
                !authLoading &&
                !canDownload && (
                  <DownloadGate
                    // In-browser results are local blobs that can't survive the
                    // sign-in redirect, so don't promise a restore for them — the
                    // user just re-runs (instant) once signed in.
                    pending={
                      isClientResult
                        ? null
                        : {
                            slug,
                            url: downloadUrl(state.result.download_url!),
                            filename: state.result.output_filename,
                            createdAt: Date.now(),
                          }
                    }
                    redirectTo={`/${slug}`}
                  />
                )}
            </motion.div>
          ) : busy ? (
            /* ── BUSY ───────────────────────────────────────── */
            <motion.div
              key="busy"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center gap-5 py-10 text-center"
            >
              <Loader size={64} />
              <div className="w-full max-w-sm space-y-2">
                <p className="font-medium">
                  {state.stage === "uploading"
                    ? "Uploading your files…"
                    : state.stageLabel
                      ? state.stageLabel.charAt(0).toUpperCase() + state.stageLabel.slice(1) + "…"
                      : "Processing…"}
                </p>
                {(() => {
                  const pct = state.stage === "uploading" ? state.progress : state.processing;
                  if (pct != null) {
                    return (
                      <>
                        <Progress value={pct} />
                        <p className="text-xs text-muted-foreground">{Math.round(pct)}%</p>
                      </>
                    );
                  }
                  // Processing with no measurable percentage yet → indeterminate.
                  return (
                    <>
                      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-muted">
                        <div className="h-full w-full animate-pulse rounded-full bg-brand-gradient opacity-70" />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Crunching the bytes — this won&apos;t take long.
                      </p>
                    </>
                  );
                })()}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {notifyPerm === "default" && (
                  <Button variant="outline" size="sm" onClick={askNotify}>
                    <Bell className="h-4 w-4" /> Notify me when it&apos;s done
                  </Button>
                )}
                {notifyPerm === "granted" && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <BellRing className="h-3.5 w-3.5" /> We&apos;ll notify you — you can switch tabs.
                  </span>
                )}
                <Button variant="ghost" size="sm" onClick={cancel}>
                  Cancel
                </Button>
              </div>
              {user && (
                <p className="text-xs text-muted-foreground">
                  Long conversions also email you when they finish (change this in Settings).
                </p>
              )}
            </motion.div>
          ) : (
            /* ── IDLE / ERROR ───────────────────────────────── */
            <motion.div
              key="idle"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="space-y-5"
            >
              <StepLabel n={1} done={files.length > 0}>
                Add your {tool.multiple ? "files" : "file"}
              </StepLabel>
              <FileDropzone
                files={files}
                onChange={setFiles}
                accept={tool.accept}
                multiple={tool.multiple}
                maxSizeMb={maxMb}
              />
              <ImportSources
                accept={tool.accept}
                multiple={tool.multiple}
                onFiles={(fs) => setFiles((prev) => (tool.multiple ? [...prev, ...fs] : fs.slice(0, 1)))}
              />

              {hasVisibleOptions && files.length > 0 && (
                <>
                  <StepLabel n={2}>Choose options</StepLabel>
                  <ToolOptionsForm options={tool.options!} values={options} onChange={setOptions} />
                </>
              )}

              {state.stage === "error" && state.error && (
                <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                  <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{state.error}</span>
                </div>
              )}

              {files.length > 0 && (
                <StepLabel n={hasVisibleOptions ? 3 : 2}>Click to {tool.actionLabel.toLowerCase()}</StepLabel>
              )}
              <Button
                variant="gradient"
                size="xl"
                className="w-full"
                onClick={handleRun}
                disabled={files.length === 0 || (loggedIn && !planReady && !clientTool)}
              >
                <Sparkles className="h-4 w-4" />
                {tool.actionLabel}
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                {files.length === 0
                  ? `Add ${tool.multiple ? "your files" : "a file"} above to get started — it's free.`
                  : tool.browserOnly
                    ? "This tool works in your browser. Your files are not uploaded."
                    : clientTool
                      ? `Done in your browser when it can open the file. Otherwise it's sent encrypted to our server and deleted within ${formatRetention(limits.retentionMinutes)}.`
                      : `Files are encrypted in transit and deleted automatically within ${formatRetention(limits.retentionMinutes)}.`}
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      </div>
    </div>
  );
}
