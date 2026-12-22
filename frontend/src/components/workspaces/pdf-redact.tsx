"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { CheckCircle2, Download, Highlighter, Loader2, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { downloadUrl, triggerDownload } from "@/lib/api";
import { getTool } from "@/lib/tools-registry";
import type { JobResult } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useServerRun } from "@/hooks/use-server-run";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Notice, Segmented, useDownloadAccess } from "@/components/generators/generator-ui";
import { DownloadGate } from "@/components/tools/download-gate";
import { PdfPage, PdfStart, StartOver, usePdfFile, useWidth, WorkspaceCard, type OpenPdf } from "./workspace-ui";

interface Box { page: number; x: number; y: number; w: number; h: number }

export function RedactPdf({ slug }: { slug: string }) {
  const state = usePdfFile();
  const { pdf } = state;
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [words, setWords] = useState("");
  const [marking, setMarking] = useState(true);
  const [result, setResult] = useState<JobResult | null>(null);
  const [area, width] = useWidth<HTMLDivElement>();
  const { run, busy } = useServerRun();
  const { canDownload } = useDownloadAccess();
  useEffect(() => {
    setBoxes([]);
    setWords("");
    setResult(null);
  }, [pdf]);

  async function redact() {
    const res = await run(getTool(slug)!, [pdf!.file], {
      boxes: JSON.stringify(boxes.map((b) => ({ ...b, x: +b.x.toFixed(2), y: +b.y.toFixed(2), w: +b.w.toFixed(2), h: +b.h.toFixed(2) }))),
      words,
    });
    if (res) {
      setResult(res);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  const url = result?.download_url ? downloadUrl(result.download_url) : null;
  return (
    <WorkspaceCard slug={slug} icon={Highlighter} title="Redact PDF" description={pdf ? pdf.file.name : "Remove private details for good"} actions={pdf && <StartOver onClick={state.close} />}>
      {!pdf ? (
        <PdfStart slug={slug} title="Redact PDF" state={state} note="Your PDF opens in your browser. It is sent to our server only when you press Redact." />
      ) : result && url ? (
        <div className="mx-auto max-w-md space-y-4 py-6 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-success" />
          <p className="font-display text-lg font-semibold">Your redacted PDF is ready</p>
          <p className="text-sm text-muted-foreground">{String(result.meta?.note ?? "")} Open it and check every page before you share it.</p>
          {canDownload ? (
            <Button variant="gradient" size="lg" className="w-full" onClick={() => triggerDownload(url, result.output_filename)}><Download className="h-4 w-4" /> Download</Button>
          ) : (
            <DownloadGate pending={{ slug, url, filename: result.output_filename, createdAt: Date.now() }} redirectTo={`/${slug}`} />
          )}
          <Button variant="outline" className="w-full" onClick={() => setResult(null)}>Change the marks</Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div ref={area} className="order-2 space-y-4 rounded-xl bg-surface p-2 sm:p-4 lg:order-1">
            {width > 0 && pdf.sizes.map((_, page) => (
              <MarkPage key={page} pdf={pdf} page={page} width={Math.min(width - 16, 760)} boxes={boxes} marking={marking} onAdd={(b) => setBoxes((all) => [...all, b])} onRemove={(b) => setBoxes((all) => all.filter((o) => o !== b))} />
            ))}
          </div>
          <div className="order-1 lg:order-2">
            <div className="space-y-4 lg:sticky lg:top-24">
              <p className="text-sm">Drag a box over anything you want removed.</p>
              {/* On touch screens a finger either marks or scrolls. */}
              <Segmented
                className="sticky top-20 z-10 hidden w-full [@media(hover:none)]:flex"
                value={marking ? "mark" : "scroll"}
                onChange={(v) => setMarking(v === "mark")}
                options={[{ value: "mark", label: "Mark" }, { value: "scroll", label: "Scroll" }]}
              />
              <div className="space-y-1.5">
                <Label htmlFor="redact-words">Or remove these words on every page</Label>
                <Textarea id="redact-words" value={words} onChange={(e) => setWords(e.target.value)} placeholder={"One per line, for example\nAsha Roy\n1234 5678 9012"} />
                <p className="text-xs text-muted-foreground">Words can&apos;t be found in scans. Draw boxes there.</p>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span>{boxes.length} box{boxes.length === 1 ? "" : "es"} marked</span>
                <Button variant="ghost" size="sm" disabled={!boxes.length} onClick={() => setBoxes((b) => b.slice(0, -1))}><Undo2 className="h-4 w-4" /> Undo</Button>
              </div>
              <Button variant="gradient" size="lg" className="w-full" disabled={busy || (!boxes.length && !words.trim())} onClick={() => void redact().catch(() => toast.error("Please try again."))}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} {busy ? "Removing…" : "Redact PDF"}
              </Button>
              <Notice tone="info">Everything under a mark is deleted from the file. Keep your original, because this can&apos;t be undone.</Notice>
            </div>
          </div>
        </div>
      )}
    </WorkspaceCard>
  );
}

function MarkPage({ pdf, page, width, boxes, marking, onAdd, onRemove }: { pdf: OpenPdf; page: number; width: number; boxes: Box[]; marking: boolean; onAdd: (b: Box) => void; onRemove: (b: Box) => void }) {
  const size = pdf.sizes[page];
  const scale = width / size.w;
  const layer = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<[number, number, number, number] | null>(null);
  const at = (e: PointerEvent) => {
    const r = layer.current!.getBoundingClientRect();
    return [Math.min(size.w, Math.max(0, (e.clientX - r.left) / scale)), Math.min(size.h, Math.max(0, (e.clientY - r.top) / scale))] as const;
  };
  const box = draft && { page, x: Math.min(draft[0], draft[2]), y: Math.min(draft[1], draft[3]), w: Math.abs(draft[2] - draft[0]), h: Math.abs(draft[3] - draft[1]) };
  const style = (b: Box) => ({ left: b.x * scale, top: b.y * scale, width: b.w * scale, height: b.h * scale });
  return (
    <div className="relative mx-auto shadow-md" style={{ width }}>
      <PdfPage doc={pdf.doc} index={page} size={size} width={width} />
      <div
        ref={layer}
        data-testid={`page-layer-${page + 1}`}
        className={cn("absolute inset-0", marking && "cursor-crosshair touch-none")}
        onPointerDown={(e) => {
          if (e.button !== 0 || !marking) return;
          e.preventDefault();
          layer.current!.setPointerCapture(e.pointerId);
          const [x, y] = at(e);
          setDraft([x, y, x, y]);
        }}
        onPointerMove={(e) => draft && setDraft([draft[0], draft[1], ...at(e)])}
        onPointerUp={() => {
          if (box && box.w > 3 && box.h > 3) onAdd(box);
          setDraft(null);
        }}
        onPointerCancel={() => setDraft(null)}
      >
        {boxes.filter((b) => b.page === page).map((b, i) => (
          <span key={i} className="absolute bg-black" style={style(b)}>
            <button type="button" aria-label="Remove this box" onPointerDown={(e) => e.stopPropagation()} onClick={() => onRemove(b)} className="absolute -right-3 -top-3 grid h-7 w-7 place-items-center rounded-full bg-white text-destructive shadow">
              <X className="h-4 w-4" />
            </button>
          </span>
        ))}
        {box && <span className="absolute bg-black/60" style={style(box)} />}
      </div>
    </div>
  );
}
