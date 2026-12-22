"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { FileUp } from "lucide-react";
import { toast } from "sonner";
import { fileMatches, getDropTarget } from "@/lib/pending-files";
import { cn } from "@/lib/utils";

const DropDialog = dynamic(() => import("./drop-dialog").then((m) => m.DropDialog), { ssr: false });

function hasFiles(e: DragEvent): boolean {
  return Array.from(e.dataTransfer?.types ?? []).includes("Files");
}

/**
 * Drop a file anywhere on the site. On a tool page it goes straight into that
 * tool (if the type fits); elsewhere a dialog lists every tool that can open it.
 */
export function DropAnywhere() {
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

  const target = typeof window !== "undefined" ? getDropTarget() : null;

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

      {dropped && <DropDialog files={dropped} onClose={() => setDropped(null)} />}
    </>
  );
}
