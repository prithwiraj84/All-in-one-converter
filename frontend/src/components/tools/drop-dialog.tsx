"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fileMatches, setPendingFiles } from "@/lib/pending-files";
import { TOOLS, type Tool } from "@/lib/tools-registry";
import { formatBytes } from "@/lib/utils";

const PHOTOS = ["image/jpeg", "image/png", "image/webp", "image/bmp", "image/gif"];

/** The file types a tool can start from; none for generators and calculators. */
function opens(t: Tool): string[] {
  if (t.accept.length || !t.workspace) return t.accept;
  if (/pdf/.test(t.workspace)) return ["application/pdf"];
  return /photo|image|signature/.test(t.workspace) ? PHOTOS : [];
}

/** "What do you want to do?": every tool that can open these files. */
export function DropDialog({ files, onClose }: { files: File[]; onClose: () => void }) {
  const router = useRouter();
  const suggestions = React.useMemo(
    () =>
      TOOLS.filter(
        (t) => opens(t).length > 0 && (files.length === 1 || t.multiple) && files.every((f) => fileMatches(f, opens(t))),
      ).sort((a, b) => Number(Boolean(b.popular || b.featured)) - Number(Boolean(a.popular || a.featured))),
    [files],
  );

  function open(slug: string) {
    setPendingFiles(slug, files);
    onClose();
    router.push(`/${slug}`);
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide>
        <DialogHeader>
          <DialogTitle>What do you want to do?</DialogTitle>
          <DialogDescription>
            {files.length === 1
              ? `${files[0].name} · ${formatBytes(files[0].size)}`
              : `${files.length} files`}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {suggestions.length ? (
            <ul className="grid gap-2 sm:grid-cols-2 [&>li]:min-w-0">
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
  );
}
