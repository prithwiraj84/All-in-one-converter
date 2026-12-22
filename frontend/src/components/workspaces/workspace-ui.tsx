"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { Loader2, RotateCcw, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { usePlan } from "@/hooks/use-plan";
import { setDropTarget, takePendingFiles } from "@/lib/pending-files";
import { openPdf, PdfOpenError, renderPage, type PdfDoc } from "@/lib/pdfjs";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { FileDropzone } from "@/components/tools/file-dropzone";
import { FavoriteButton, FeedbackThumbs } from "@/components/tools/result-extras";
import { DownloadArea, Notice } from "@/components/generators/generator-ui";
import { saveBlob } from "@/lib/generators/shared";

/** Card with the tool's title bar. `actions` sit on the right of the bar, or in
 *  a row of their own on phones, where they would squeeze the title. */
export function WorkspaceCard({
  slug, icon: Icon, title, description, actions, children, className, cardRef,
}: {
  slug: string;
  icon: LucideIcon;
  title: string;
  description: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  cardRef?: Ref<HTMLDivElement>;
}) {
  return (
    // overflow-clip (not hidden) keeps the corners round without breaking sticky toolbars.
    <div ref={cardRef} className="scroll-mt-20 overflow-clip rounded-2xl border border-border bg-card text-left shadow-card">
      <div className="flex flex-wrap items-center gap-3 border-b border-border bg-surface/60 px-4 py-3.5 sm:px-6">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-brand-gradient text-white">
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-base font-semibold leading-tight">{title}</h2>
          <p className="truncate text-xs text-muted-foreground">{description}</p>
        </div>
        {actions && <div className="order-last w-full sm:order-none sm:w-auto [&>button]:w-full">{actions}</div>}
        <FavoriteButton slug={slug} title={title} />
      </div>
      <div className={cn("p-4 sm:p-6", className)}>{children}</div>
    </div>
  );
}

/** Upload box for workspaces, with "drop anywhere on the page" support. */
export function FileStart({
  slug, title, accept, multiple = false, onFiles, catchDrops = true, note = "Your file is opened in your browser. It is not uploaded.",
}: {
  slug: string;
  title: string;
  accept: string[];
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  /** Take files dropped anywhere on the page (one box per page at a time). */
  catchDrops?: boolean;
  note?: string;
}) {
  const { limits, ready } = usePlan();
  const handler = useRef(onFiles);
  handler.current = onFiles;

  useEffect(() => {
    if (!catchDrops) return;
    const handed = takePendingFiles(slug);
    if (handed?.length) handler.current(multiple ? handed : handed.slice(0, 1));
    setDropTarget({ slug, title, accept, multiple, deliver: (fs) => handler.current(multiple ? fs : fs.slice(0, 1)) });
    return () => setDropTarget(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, title, multiple, catchDrops]);

  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <FileDropzone
        files={[]}
        onChange={(fs) => fs.length && onFiles(fs)}
        accept={accept}
        multiple={multiple}
        maxSizeMb={Math.round(limits.maxFileBytes / (1024 * 1024))}
        checkSize={ready}
      />
      <p className="text-center text-xs text-muted-foreground">{note}</p>
    </div>
  );
}

export interface OpenPdf {
  file: File;
  doc: PdfDoc;
  /** Page sizes in points, as displayed (after rotation). */
  sizes: { w: number; h: number }[];
}

/** Opens one PDF at a time and cleans up after itself. */
export function usePdfFile() {
  const [pdf, setPdf] = useState<OpenPdf | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = useRef<PdfDoc | null>(null);

  const close = useCallback(() => {
    void current.current?.destroy();
    current.current = null;
    setPdf(null);
    setError(null);
  }, []);

  const open = useCallback(
    async (file: File) => {
      close();
      setLoading(true);
      try {
        const opened = await readPdf(file);
        current.current = opened.doc;
        setPdf(opened);
      } catch (err) {
        setError(err instanceof PdfOpenError ? err.message : "This PDF couldn't be opened.");
      } finally {
        setLoading(false);
      }
    },
    [close],
  );

  useEffect(() => () => void current.current?.destroy(), []);
  return { pdf, loading, error, open, close };
}

export async function readPdf(file: File): Promise<OpenPdf> {
  const doc = await openPdf(file);
  const sizes = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const v = (await doc.getPage(i)).getViewport({ scale: 1 });
    sizes.push({ w: v.width, h: v.height });
  }
  return { file, doc, sizes };
}

/** The start screen of the PDF workspaces: upload box, loading and errors. */
export function PdfStart({ slug, title, state, note }: { slug: string; title: string; state: ReturnType<typeof usePdfFile>; note?: string }) {
  if (state.loading) return <Busy>Opening your PDF…</Busy>;
  return (
    <div className="space-y-4">
      {state.error && <Notice tone="error">{state.error}</Notice>}
      <FileStart slug={slug} title={title} accept={["application/pdf"]} onFiles={(f) => void state.open(f[0])} note={note} />
    </div>
  );
}

export function Busy({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-sm text-muted-foreground" role="status">
      <Loader2 className="h-5 w-5 animate-spin text-primary" /> {children}
    </div>
  );
}

/**
 * One PDF page, drawn only when it's near the screen (long documents would
 * otherwise use up a phone's memory) and cleared again when it's far away.
 */
export function PdfPage({
  doc, index, size, width, className, rotate = 0, onDrawn,
}: {
  doc: PdfDoc;
  index: number;
  size: { w: number; h: number };
  /** Displayed width in CSS pixels. */
  width: number;
  className?: string;
  rotate?: number;
  onDrawn?: (canvas: HTMLCanvasElement) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const drawn = useRef(onDrawn);
  drawn.current = onDrawn;

  useEffect(() => {
    if (!box.current) return;
    const observer = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: "900px 0px" });
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const host = box.current;
    if (!near || !host || width < 1) return;
    let cancelled = false;
    const canvas = document.createElement("canvas");
    canvas.className = "absolute inset-0 h-full w-full";
    const scale = (width / size.w) * Math.min(window.devicePixelRatio || 1, 2);
    renderPage(doc, index, scale, canvas)
      .then(() => {
        if (cancelled) return;
        host.replaceChildren(canvas);
        drawn.current?.(canvas);
      })
      .catch(() => {
        /* the page stays white; the rest of the document still works */
      });
    return () => {
      cancelled = true;
    };
  }, [near, doc, index, width, size.w]);

  useEffect(() => {
    if (!near) box.current?.replaceChildren();
  }, [near]);

  return (
    <div
      ref={box}
      data-pdf-page={index + 1}
      className={cn("relative overflow-hidden bg-white", className)}
      style={{ width, height: (width * size.h) / size.w, transform: rotate ? `rotate(${rotate}deg)` : undefined }}
    />
  );
}

/** Width of an element, kept up to date. Works for elements that appear later, too. */
export function useWidth<T extends HTMLElement>() {
  const [element, ref] = useState<T | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!element) return;
    const observer = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return [ref, width] as const;
}

/** The final button: builds the file on click, then saves it (sign-in required, as for every tool). */
export function SaveButton({
  slug, label, make, disabled, onDone,
}: {
  slug: string;
  label: string;
  make: () => Promise<{ blob: Blob; filename: string } | null>;
  disabled?: boolean;
  onDone?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  async function run() {
    setBusy(true);
    try {
      const file = await make();
      if (!file) return;
      saveBlob(file.blob, file.filename);
      setSaved(true);
      onDone?.();
    } catch (err) {
      console.error(err);
      toast.error(friendly(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <DownloadArea slug={slug}>
      <Button variant="gradient" size="lg" className="w-full" onClick={run} disabled={busy || disabled}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
        {busy ? "Working…" : label}
      </Button>
      {saved && <FeedbackThumbs tool={slug} />}
    </DownloadArea>
  );
}

export function StartOver({ onClick, label = "Different file" }: { onClick: () => void; label?: string }) {
  return (
    <Button variant="outline" size="sm" onClick={onClick}>
      <RotateCcw className="h-4 w-4" /> {label}
    </Button>
  );
}

/** Error messages people can act on; library errors get a general sentence. */
export function friendly(err: unknown): string {
  const message = err instanceof Error ? err.message : "";
  if (/encrypted/i.test(message)) return "This PDF is locked. Remove the lock with Unlock PDF first.";
  if (/^[A-Z“][^{}<>]{8,220}[.!?]$/.test(message) && !/pdf-lib|undefined|null/i.test(message)) return message;
  return "Something went wrong while making the file. Please try again.";
}
