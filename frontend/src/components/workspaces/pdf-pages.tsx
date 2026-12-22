"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, FileMinus2, FileOutput, FilePlus2, LayoutGrid, RotateCw, Square, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { baseName } from "@/lib/canvas";
import { parsePageList } from "@/lib/client-tools/pdf-extra";
import { pdfBlob } from "@/lib/docs/pdf-text";
import { zipFiles } from "@/lib/generators/shared";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleField } from "@/components/generators/generator-ui";
import { Busy, FileStart, friendly, PdfPage, PdfStart, readPdf, SaveButton, StartOver, usePdfFile, WorkspaceCard, type OpenPdf } from "./workspace-ui";

const THUMB = 132;
/** Two columns on a small phone leave less room than a sideways page needs. */
const CELL = "grid h-36 w-36 scale-75 place-items-center min-[360px]:scale-90 sm:scale-100";

/** Fits a page thumbnail in a square cell, whatever its shape. */
function Thumb({ pdf, page, rotate = 0 }: { pdf: OpenPdf; page: number; rotate?: number }) {
  const size = pdf.sizes[page];
  const width = size.w > size.h ? THUMB : (THUMB * size.w) / size.h;
  return (
    <span className={CELL}>
      <PdfPage doc={pdf.doc} index={page} size={size} width={width} rotate={rotate} className="shadow transition-transform" />
    </span>
  );
}

/* ── Organize ─────────────────────────────────────────────────────── */

interface Entry {
  id: number;
  /** Index into the list of opened files; -1 is a blank page. */
  source: number;
  page: number;
  rotate: number;
}

export function OrganizePdf({ slug }: { slug: string }) {
  const [sources, setSources] = useState<OpenPdf[]>([]);
  const [pages, setPages] = useState<Entry[]>([]);
  const [past, setPast] = useState<Entry[][]>([]);
  const [busy, setBusy] = useState(false);
  const [dragged, setDragged] = useState<number | null>(null);
  const nextId = useRef(1);
  const opened = useRef<OpenPdf[]>([]);
  opened.current = sources;
  useEffect(() => () => opened.current.forEach((s) => void s.doc.destroy()), []);

  const change = (next: Entry[]) => {
    setPast((p) => [...p.slice(-40), pages]);
    setPages(next);
  };

  async function addFiles(files: File[]) {
    setBusy(true);
    const found: OpenPdf[] = [];
    for (const file of files) {
      try {
        found.push(await readPdf(file));
      } catch (err) {
        toast.error(`${file.name}: ${friendly(err)}`);
      }
    }
    if (found.length) {
      const base = sources.length;
      if (pages.length) setPast((p) => [...p.slice(-40), pages]);
      setSources((s) => [...s, ...found]);
      setPages((p) => [...p, ...found.flatMap((f, i) => f.sizes.map((_, page) => ({ id: nextId.current++, source: base + i, page, rotate: 0 })))]);
    }
    setBusy(false);
  }

  function move(id: number, to: number) {
    const from = pages.findIndex((p) => p.id === id);
    if (from < 0 || to < 0 || to >= pages.length || from === to) return;
    const next = [...pages];
    next.splice(to, 0, ...next.splice(from, 1));
    change(next);
  }

  function reset() {
    sources.forEach((s) => void s.doc.destroy());
    setSources([]);
    setPages([]);
    setPast([]);
  }

  async function make() {
    const { PDFDocument, degrees } = await import("pdf-lib");
    const out = await PDFDocument.create();
    const files = await Promise.all(sources.map(async (s) => PDFDocument.load(await s.file.arrayBuffer())));
    // Copy each file's pages in one go so shared fonts and pictures aren't duplicated.
    const copies = await Promise.all(files.map((f, i) => {
      const used = pages.filter((p) => p.source === i);
      return out.copyPages(f, used.map((p) => p.page)).then((c) => new Map(used.map((p, n) => [p.id, c[n]])));
    }));
    for (const p of pages) {
      if (p.source < 0) {
        const near = pages.find((o) => o.source >= 0);
        const size = near ? sources[near.source].sizes[near.page] : { w: 595, h: 842 };
        out.addPage([size.w, size.h]);
        continue;
      }
      const page = out.addPage(copies[p.source].get(p.id)!);
      if (p.rotate) page.setRotation(degrees((page.getRotation().angle + p.rotate) % 360));
    }
    return { blob: pdfBlob(await out.save()), filename: `${baseName(sources[0].file.name)}-organized.pdf` };
  }

  return (
    <WorkspaceCard
      slug={slug}
      icon={LayoutGrid}
      title="Organize PDF"
      description={pages.length ? `${pages.length} page${pages.length === 1 ? "" : "s"}` : "Reorder, rotate, delete and add pages"}
      actions={pages.length > 0 && <StartOver onClick={reset} label="Start over" />}
    >
      {!sources.length ? (
        busy ? <Busy>Opening your PDF…</Busy> : <FileStart slug={slug} title="Organize PDF" accept={["application/pdf"]} multiple onFiles={(f) => void addFiles(f)} />
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <label className="cursor-pointer">
                <FilePlus2 className="h-4 w-4" /> Add another PDF
                <input type="file" accept="application/pdf,.pdf" multiple className="sr-only" onChange={(e) => { void addFiles([...(e.target.files ?? [])]); e.target.value = ""; }} />
              </label>
            </Button>
            <Button variant="outline" size="sm" onClick={() => change([...pages, { id: nextId.current++, source: -1, page: 0, rotate: 0 }])}>
              <Square className="h-4 w-4" /> Add a blank page
            </Button>
            <Button variant="outline" size="sm" onClick={() => change(pages.map((p) => ({ ...p, rotate: (p.rotate + 90) % 360 })))}>
              <RotateCw className="h-4 w-4" /> Turn all
            </Button>
            <Button variant="ghost" size="sm" disabled={!past.length} onClick={() => { setPages(past[past.length - 1]); setPast((p) => p.slice(0, -1)); }}>
              <Undo2 className="h-4 w-4" /> Undo
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">Drag a page to move it, or use its arrows.</p>
          <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {pages.map((p, i) => (
              <li
                key={p.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", String(p.id));
                  setDragged(p.id);
                }}
                onDragOver={(e) => dragged !== null && e.preventDefault()}
                onDrop={(e) => {
                  if (dragged === null) return;
                  e.preventDefault();
                  move(dragged, i);
                  setDragged(null);
                }}
                onDragEnd={() => setDragged(null)}
                className={cn("flex cursor-grab flex-col items-center gap-2 rounded-xl border border-border bg-surface p-2 active:cursor-grabbing", dragged === p.id && "opacity-40")}
              >
                {p.source < 0 ? (
                  <span className={CELL}><span className="grid h-32 w-24 place-items-center bg-white text-xs text-slate-400 shadow">Blank</span></span>
                ) : (
                  <Thumb pdf={sources[p.source]} page={p.page} rotate={p.rotate} />
                )}
                <div className="flex w-full items-center justify-between">
                  <MiniButton label={`Move page ${i + 1} earlier`} icon={ArrowLeft} onClick={() => move(p.id, i - 1)} disabled={i === 0} />
                  <MiniButton label={`Turn page ${i + 1}`} icon={RotateCw} onClick={() => change(pages.map((o) => (o.id === p.id ? { ...o, rotate: (o.rotate + 90) % 360 } : o)))} />
                  <span className="text-xs font-semibold">{i + 1}</span>
                  <MiniButton label={`Delete page ${i + 1}`} icon={Trash2} onClick={() => change(pages.filter((o) => o.id !== p.id))} disabled={pages.length === 1} />
                  <MiniButton label={`Move page ${i + 1} later`} icon={ArrowRight} onClick={() => move(p.id, i + 1)} disabled={i === pages.length - 1} />
                </div>
              </li>
            ))}
          </ol>
          {busy && <Busy>Adding pages…</Busy>}
          <div className="mx-auto max-w-md"><SaveButton slug={slug} label="Download PDF" make={make} /></div>
        </div>
      )}
    </WorkspaceCard>
  );
}

function MiniButton({ label, icon: Icon, onClick, disabled }: { label: string; icon: typeof ArrowLeft; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} className="grid h-8 w-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30">
      <Icon className="h-4 w-4" />
    </button>
  );
}

/* ── Delete / extract ─────────────────────────────────────────────── */

export function DeletePages({ slug }: { slug: string }) {
  return <PickPages slug={slug} mode="delete" />;
}

export function ExtractPages({ slug }: { slug: string }) {
  return <PickPages slug={slug} mode="extract" />;
}

function PickPages({ slug, mode }: { slug: string; mode: "delete" | "extract" }) {
  const state = usePdfFile();
  const { pdf } = state;
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [separate, setSeparate] = useState(false);
  const [range, setRange] = useState("");
  const [rangeError, setRangeError] = useState<string | null>(null);
  const removing = mode === "delete";
  const title = removing ? "Delete PDF Pages" : "Extract PDF Pages";
  const total = pdf?.sizes.length ?? 0;
  const keep = useMemo(
    () => Array.from({ length: total }, (_, i) => i).filter((i) => picked.has(i) !== removing),
    [picked, removing, total],
  );
  useEffect(() => {
    setPicked(new Set());
    setRange("");
    setRangeError(null);
  }, [pdf]);

  function toggle(i: number) {
    setPicked((p) => {
      const next = new Set(p);
      if (!next.delete(i)) next.add(i);
      return next;
    });
  }

  function applyRange(text: string) {
    setRange(text);
    setRangeError(null);
    if (!text.trim()) return void setPicked(new Set());
    try {
      setPicked(new Set(parsePageList(text, total)));
    } catch (err) {
      setRangeError((err as Error).message);
    }
  }

  async function make() {
    const { PDFDocument } = await import("pdf-lib");
    const src = await PDFDocument.load(await pdf!.file.arrayBuffer());
    const name = baseName(pdf!.file.name);
    const build = async (indices: number[]) => {
      const out = await PDFDocument.create();
      for (const p of await out.copyPages(src, indices)) out.addPage(p);
      return out.save();
    };
    if (separate && !removing && keep.length > 1) {
      const files = [];
      for (const i of keep) files.push({ name: `${name}-page-${i + 1}.pdf`, data: await build([i]) });
      return { blob: await zipFiles(files), filename: `${name}-pages.zip` };
    }
    return { blob: pdfBlob(await build(keep)), filename: `${name}-${removing ? "trimmed" : "pages"}.pdf` };
  }

  return (
    <WorkspaceCard
      slug={slug}
      icon={removing ? FileMinus2 : FileOutput}
      title={title}
      description={pdf ? pdf.file.name : removing ? "Click the pages you don't want" : "Click the pages you need"}
      actions={pdf && <StartOver onClick={state.close} />}
    >
      {!pdf ? (
        <PdfStart slug={slug} title={title} state={state} />
      ) : (
        <div className="space-y-5">
          <div className="max-w-md space-y-1.5">
            <Label htmlFor="page-range">{removing ? "Click the pages to delete, or type them" : "Click the pages to keep, or type them"}</Label>
            <Input id="page-range" value={range} onChange={(e) => applyRange(e.target.value)} placeholder="1-3, 5" inputMode="numeric" />
            {rangeError && <p role="alert" className="text-xs text-destructive">{rangeError}</p>}
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {pdf.sizes.map((_, i) => {
              const on = picked.has(i);
              return (
                <li key={i}>
                  <button
                    type="button"
                    aria-pressed={on}
                    aria-label={`Page ${i + 1}`}
                    onClick={() => toggle(i)}
                    className={cn(
                      "relative flex w-full flex-col items-center gap-2 rounded-xl border-2 bg-surface p-2 transition-colors",
                      on ? (removing ? "border-destructive bg-destructive/5" : "border-primary bg-primary/5") : "border-transparent hover:border-border",
                    )}
                  >
                    <span className={cn(on && removing && "opacity-40")}><Thumb pdf={pdf} page={i} /></span>
                    <span className="text-xs font-semibold">{i + 1}</span>
                    {on && (
                      <span className={cn("absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full text-white", removing ? "bg-destructive" : "bg-primary")}>
                        {removing ? <Trash2 className="h-4 w-4" /> : <Check className="h-4 w-4" />}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="mx-auto max-w-md space-y-3">
            {!removing && picked.size > 1 && <ToggleField label="Save each page as its own PDF" hint="You get them together in a ZIP file." checked={separate} onChange={setSeparate} />}
            <p className="text-center text-sm text-muted-foreground" aria-live="polite">
              {!picked.size
                ? "No pages selected yet."
                : keep.length
                  ? `Your new PDF will have ${keep.length} of ${total} pages.`
                  : "You've selected every page. Leave at least one."}
            </p>
            <SaveButton slug={slug} label="Download PDF" make={make} disabled={!picked.size || !keep.length || Boolean(rangeError)} />
          </div>
        </div>
      )}
    </WorkspaceCard>
  );
}
