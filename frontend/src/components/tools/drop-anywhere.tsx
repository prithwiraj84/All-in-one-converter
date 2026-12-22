"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, FileUp } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TOOLS, type Tool } from "@/lib/tools-registry";
import { fileMatches, getDropTarget, setPendingFiles } from "@/lib/pending-files";
import { cn, formatBytes } from "@/lib/utils";

const PHOTOS = ["image/jpeg", "image/png", "image/webp", "image/bmp", "image/gif"];

/** The file types a tool can start from; none for generators and calculators. */
function opens(t: Tool): string[] {
  if (t.accept.length || !t.workspace) return t.accept;
  if (/pdf/.test(t.workspace)) return ["application/pdf"];
  return /photo|image|signature/.test(t.workspace) ? PHOTOS : [];
}

function hasFiles(e: DragEvent): boolean {
  return Array.from(e.dataTransfer?.types ?? []).includes("Files");
}

/**
 * Drop a file anywhere on the site. On a tool page it goes straight into that
 * tool (if the type fits); elsewhere a dialog lists every tool that can open it.
 */
export function DropAnywhere() {
  const router = useRouter();
  const [dragging, setDragging] = React.useState(false);
  const [dropped, setDropped] = React.useState<File[] | null>(null);

  React.useEffect(() => {
    let depth = 0;
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth += 1;
      setDragging(true);
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault(); // allow dropping anywhere
    };
    const drop = (e: DragEvent) => {
      depth = 0;
      setDragging(false);
      // A dropzone already took it (react-dropzone calls preventDefault).
      if (!hasFiles(e) || e.defaultPrevented) return;
      e.preventDefault();
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (!files.length) return;
      const t = getDropTarget();
      if (t && files.every((f) => fileMatches(f, t.accept))) {
        t.deliver(t.multiple ? files : files.slice(0, 1));
        toast.success(files.length === 1 ? `Added “${files[0].name}”.` : `Added ${files.length} files.`);
        return;
      }
      setDropped(files);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, []);

  const suggestions = React.useMemo(() => {
    if (!dropped) return [];
    return TOOLS.filter(
      (t) =>
        opens(t).length > 0 && (dropped.length === 1 || t.multiple) && dropped.every((f) => fileMatches(f, opens(t))),
    ).sort((a, b) => Number(Boolean(b.popular || b.featured)) - Number(Boolean(a.popular || a.featured)));
  }, [dropped]);

  const target = typeof window !== "undefined" ? getDropTarget() : null;

  function open(slug: string) {
    if (!dropped) return;
    setPendingFiles(slug, dropped);
    setDropped(null);
    router.push(`/${slug}`);
  }

  return (
    <>
      {/* Visual hint only — it lets the drop reach whatever is underneath. */}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none fixed inset-0 z-[70] flex items-center justify-center bg-primary/10 backdrop-blur-[1px] transition-opacity duration-150",
          dragging ? "opacity-100" : "opacity-0",
        )}
      >
        <div className="m-4 flex flex-col items-center gap-2 rounded-3xl border-2 border-dashed border-primary bg-white/95 px-10 py-8 text-center shadow-2xl">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-brand-gradient text-white">
            <FileUp className="h-7 w-7" />
          </span>
          <p className="font-display text-lg font-semibold text-slate-900">
            {target ? `Drop to add to ${target.title}` : "Drop your file anywhere"}
          </p>
          <p className="text-sm text-slate-500">
            {target ? "Or drop a different file type to see other tools." : "We'll show you everything you can do with it."}
          </p>
        </div>
      </div>

      <Dialog open={!!dropped} onOpenChange={(o) => !o && setDropped(null)}>
        <DialogContent wide>
          <DialogHeader>
            <DialogTitle>What do you want to do?</DialogTitle>
            <DialogDescription>
              {dropped?.length === 1
                ? `${dropped[0].name} · ${formatBytes(dropped[0].size)}`
                : `${dropped?.length ?? 0} files`}
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            {suggestions.length ? (
              <ul className="grid gap-2 sm:grid-cols-2">
                {suggestions.map((t) => (
                  <li key={t.slug}>
                    <button
                      type="button"
                      onClick={() => open(t.slug)}
                      className="group flex w-full items-center gap-3 rounded-xl border border-slate-200 p-3 text-left transition-colors hover:border-primary/40 hover:bg-primary/5"
                    >
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-brand-gradient text-white">
                        <t.icon className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-slate-900">{t.title}</span>
                        <span className="block truncate text-xs text-slate-500">{t.description}</span>
                      </span>
                      <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 group-hover:text-primary" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-8 text-center text-sm text-slate-500">
                None of our tools can open this file type yet.
              </p>
            )}
          </DialogBody>
        </DialogContent>
      </Dialog>
    </>
  );
}
