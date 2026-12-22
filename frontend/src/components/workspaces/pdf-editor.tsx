"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKey, type PointerEvent, type ReactNode } from "react";
import {
  ArrowUpRight, Bold, CalendarDays, Check, Circle, Copy, Download, Eraser, Highlighter, ImagePlus, Layers, Minus,
  MousePointer2, Pencil, Redo2, Signature, Square, TextCursorInput, Trash2, Type, Undo2, X, ZoomIn, ZoomOut, type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { baseName, decodeImage, drawScaled, makeCanvas } from "@/lib/canvas";
import { annotatePdf, arrowHead, isText, strokes, type Item, type ShapeKind, type TextItem } from "@/lib/docs/pdf-annotate";
import { CSS_FONT, LINE_HEIGHT, pdfBlob, type FontFamily } from "@/lib/docs/pdf-text";
import { pageTextRuns, type TextRun } from "@/lib/pdfjs";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { Notice, useDownloadAccess } from "@/components/generators/generator-ui";
import { SignatureDialog, type SignatureImage } from "./signature-dialog";
import { PdfPage, PdfStart, SaveButton, StartOver, usePdfFile, useWidth, WorkspaceCard, type OpenPdf } from "./workspace-ui";

type Tool = "select" | "text" | "change" | "ink" | ShapeKind;

const uid = () => Math.random().toString(36).slice(2, 10);
const COLORS = ["#111827", "#1d3fbb", "#dc2626", "#15803d", "#facc15", "#ffffff"];
const MAX_WIDTH = 900;

export function EditPdf({ slug }: { slug: string }) {
  return <Editor slug={slug} mode="edit" />;
}

export function SignPdf({ slug }: { slug: string }) {
  return <Editor slug={slug} mode="sign" />;
}

function Editor({ slug, mode }: { slug: string; mode: "edit" | "sign" }) {
  const state = usePdfFile();
  const title = mode === "edit" ? "Edit PDF" : "Sign PDF";
  return (
    <WorkspaceCard
      slug={slug}
      icon={mode === "edit" ? TextCursorInput : Signature}
      title={title}
      description={state.pdf ? state.pdf.file.name : mode === "edit" ? "Type, highlight, draw and change text" : "Draw, type or upload your signature"}
      actions={state.pdf && <StartOver onClick={state.close} />}
      className={state.pdf ? "p-0 sm:p-0" : undefined}
    >
      {state.pdf ? <Canvas key={state.pdf.file.name + state.pdf.file.size} slug={slug} mode={mode} pdf={state.pdf} /> : <PdfStart slug={slug} title={title} state={state} />}
    </WorkspaceCard>
  );
}

/** Items with undo and redo. Call `mark()` once before a change (not on every drag step). */
function useHistory() {
  const [items, setItems] = useState<Item[]>([]);
  const [past, setPast] = useState<Item[][]>([]);
  const [future, setFuture] = useState<Item[][]>([]);
  const now = useRef(items);
  now.current = items;
  const mark = useCallback(() => {
    setPast((p) => [...p.slice(-60), now.current]);
    setFuture([]);
  }, []);
  return {
    items,
    setItems,
    mark,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    undo: () => {
      if (!past.length) return;
      setFuture((f) => [items, ...f]);
      setItems(past[past.length - 1]);
      setPast((p) => p.slice(0, -1));
    },
    redo: () => {
      if (!future.length) return;
      setPast((p) => [...p, items]);
      setItems(future[0]);
      setFuture((f) => f.slice(1));
    },
  };
}

function Canvas({ slug, mode, pdf }: { slug: string; mode: "edit" | "sign"; pdf: OpenPdf }) {
  const history = useHistory();
  const { items, setItems, mark } = history;
  const [tool, setTool] = useState<Tool>("select");
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [color, setColor] = useState(COLORS[0]);
  const [zoom, setZoom] = useState(1);
  const [signing, setSigning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [signature, setSignature] = useState<SignatureImage | null>(null);
  const [area, areaWidth] = useWidth<HTMLDivElement>();
  const pagesRef = useRef<HTMLDivElement>(null);
  const { canDownload } = useDownloadAccess();
  const active = items.find((i) => i.id === selected);

  const patch = useCallback(
    (id: string, change: Partial<TextItem> | ((i: Item) => Item)) =>
      setItems((all) => all.map((i) => (i.id === id ? (typeof change === "function" ? change(i) : ({ ...i, ...change } as Item)) : i))),
    [setItems],
  );
  const add = useCallback(
    (item: Item) => {
      mark();
      setItems((all) => [...all, item]);
      setSelected(item.id);
    },
    [mark, setItems],
  );
  const remove = useCallback(
    (id: string) => {
      mark();
      setItems((all) => all.filter((i) => i.id !== id));
      setSelected(null);
      setEditing(null);
    },
    [mark, setItems],
  );

  /** Empty text boxes left behind by a stray click are removed when editing ends. */
  function stopEditing(id: string) {
    setEditing((e) => (e === id ? null : e));
    setItems((all) => all.filter((i) => i.id !== id || !isText(i) || i.text.trim() || i.cover));
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest?.("input, textarea, select, [role=dialog]");
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z" && !typing) {
        e.preventDefault();
        if (e.shiftKey) history.redo();
        else history.undo();
      } else if (mod && e.key.toLowerCase() === "y" && !typing) {
        e.preventDefault();
        history.redo();
      } else if (e.key === "Escape") {
        setEditing(null);
        setSelected(null);
        setTool("select");
      } else if (!typing && selected && (e.key === "Delete" || e.key === "Backspace")) {
        e.preventDefault();
        remove(selected);
      } else if (!typing && selected && e.key.startsWith("Arrow")) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        if (!e.repeat) mark();
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        patch(selected, (i) => ({ ...i, x: i.x + dx, y: i.y + dy }));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /** The page most of the screen is showing, and the middle of its visible part. */
  function visibleSpot() {
    let best = { page: 0, y: 100, seen: 0 };
    pagesRef.current?.querySelectorAll<HTMLElement>("[data-page]").forEach((el) => {
      const r = el.getBoundingClientRect();
      const top = Math.max(r.top, 130);
      const bottom = Math.min(r.bottom, window.innerHeight);
      const page = Number(el.dataset.page);
      if (bottom - top > best.seen) best = { page, seen: bottom - top, y: (((top + bottom) / 2 - r.top) / r.height) * pdf.sizes[page].h };
    });
    return best;
  }

  function placeImage(img: SignatureImage, share: number) {
    const { page, y } = visibleSpot();
    const size = pdf.sizes[page];
    const w = Math.min(size.w * share, size.h * 0.5 * img.ratio);
    const h = w / img.ratio;
    add({ id: uid(), kind: "image", src: img.src, page, x: (size.w - w) / 2, y: Math.min(Math.max(0, y - h / 2), size.h - h), w, h, color });
    setTool("select");
  }

  function placeText(text: string) {
    const { page, y } = visibleSpot();
    const id = uid();
    add({ id, kind: "text", text, page, x: pdf.sizes[page].w * 0.35, y, w: 0, h: 0, size: 12, font: "sans", bold: false, color: color === "#ffffff" ? COLORS[0] : color });
    setTool("select");
  }

  async function onImage(file?: File) {
    if (!file) return;
    const bmp = await decodeImage(file);
    if (!bmp) return void toast.error("That picture couldn't be opened. Use a JPG or PNG.");
    const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    let canvas: HTMLCanvasElement;
    const png = file.type !== "image/jpeg"; // keep see-through areas
    if (png) {
      const made = makeCanvas(bmp.width * scale, bmp.height * scale);
      made.ctx.drawImage(bmp, 0, 0, made.canvas.width, made.canvas.height);
      canvas = made.canvas;
    } else canvas = drawScaled(bmp, bmp.width * scale, bmp.height * scale);
    placeImage({ src: canvas.toDataURL(png ? "image/png" : "image/jpeg", 0.9), ratio: canvas.width / canvas.height }, 0.4);
  }

  function onEveryPage() {
    if (!active) return;
    mark();
    setItems((all) => [
      ...all,
      ...pdf.sizes.flatMap((s, page) =>
        page === active.page ? [] : [{ ...active, id: uid(), page, x: (active.x / pdf.sizes[active.page].w) * s.w, y: (active.y / pdf.sizes[active.page].h) * s.h } as Item],
      ),
    ]);
    toast.success(`Added to all ${pdf.sizes.length} pages`);
  }

  function choose(next: Tool) {
    setTool(next);
    setSelected(null);
    setEditing(null);
    if (next === "highlight") setColor("#facc15");
    else if (next === "tick") setColor("#15803d");
    else if (next === "cross") setColor("#dc2626");
    else if (["text", "ink", "rect", "ellipse", "line", "arrow"].includes(next) && ["#facc15", "#ffffff"].includes(color)) setColor(COLORS[0]);
  }

  async function make() {
    const data = await annotatePdf(pdf.file, pdf.doc, items);
    return { blob: pdfBlob(data), filename: `${baseName(pdf.file.name)}-${mode === "edit" ? "edited" : "signed"}.pdf` };
  }

  const tools: { id: Tool; label: string; icon: LucideIcon }[] =
    mode === "edit"
      ? [
          { id: "select", label: "Select", icon: MousePointer2 },
          { id: "text", label: "Add text", icon: Type },
          { id: "change", label: "Change text", icon: TextCursorInput },
          { id: "highlight", label: "Highlight", icon: Highlighter },
          { id: "ink", label: "Draw", icon: Pencil },
          { id: "white", label: "White-out", icon: Eraser },
          { id: "rect", label: "Box", icon: Square },
          { id: "ellipse", label: "Circle", icon: Circle },
          { id: "line", label: "Line", icon: Minus },
          { id: "arrow", label: "Arrow", icon: ArrowUpRight },
          { id: "tick", label: "Tick", icon: Check },
          { id: "cross", label: "Cross", icon: X },
        ]
      : [
          { id: "select", label: "Select", icon: MousePointer2 },
          { id: "text", label: "Text", icon: Type },
          { id: "ink", label: "Draw", icon: Pencil },
          { id: "tick", label: "Tick", icon: Check },
        ];
  const hint: Partial<Record<Tool, string>> = {
    text: "Click where the text should start, then type.",
    change: "Click a line of text to rewrite it.",
    ink: "Draw with your finger or mouse.",
    tick: "Click where you want a tick.",
    cross: "Click where you want a cross.",
  };
  const pageWidth = Math.min(areaWidth, MAX_WIDTH) * zoom;
  const swatchColor = active?.color ?? color;

  // Beside the tools on a computer; on phones the tools need that whole row.
  const saveButton = (className: string) => (
    <Button variant="gradient" className={cn("shrink-0", className)} onClick={() => { setEditing(null); setSaving(true); }} disabled={!items.length}>
      <Download className="h-4 w-4" /> Save PDF
    </Button>
  );

  return (
    <div>
      {/* Toolbar: stays under the site header while the pages scroll. */}
      <div className="sticky top-16 z-20 space-y-2 border-b border-border bg-card/95 px-3 py-2.5 backdrop-blur sm:px-4">
        <div className="flex items-center gap-2">
          <div className="-mx-1 flex min-w-0 flex-1 gap-1 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="toolbar" aria-label="Tools">
            {mode === "sign" && (
              <ToolButton icon={Signature} label={signature ? "Place signature" : "Add signature"} strong onClick={() => (signature ? placeImage(signature, 0.3) : setSigning(true))} />
            )}
            {tools.map((t) => (
              <ToolButton key={t.id} icon={t.icon} label={t.label} active={tool === t.id} onClick={() => choose(t.id)} />
            ))}
            {mode === "sign" ? (
              <>
                <ToolButton icon={CalendarDays} label="Date" onClick={() => placeText(new Date().toLocaleDateString("en-GB"))} />
                {signature && <ToolButton icon={Pencil} label="New signature" onClick={() => setSigning(true)} />}
              </>
            ) : (
              <ToolButton icon={Signature} label="Sign" onClick={() => (signature ? placeImage(signature, 0.3) : setSigning(true))} />
            )}
            <label className="flex min-h-12 min-w-[3.6rem] shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground">
              <ImagePlus className="h-4 w-4" /> Picture
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { void onImage(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          </div>
          {saveButton("hidden sm:inline-flex")}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Colour">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={swatchColor === c}
                aria-label={{ "#111827": "Black", "#1d3fbb": "Blue", "#dc2626": "Red", "#15803d": "Green", "#facc15": "Yellow", "#ffffff": "White" }[c]}
                onClick={() => {
                  setColor(c);
                  if (active) {
                    mark();
                    patch(active.id, { color: c });
                  }
                }}
                className={cn("h-7 w-7 rounded-full border border-slate-300", swatchColor === c && "ring-2 ring-primary ring-offset-1")}
                style={{ background: c }}
              />
            ))}
          </div>
          {active && (
            <ItemControls
              item={active}
              onChange={(change) => {
                mark();
                patch(active.id, change);
              }}
            />
          )}
          {active && (
            <div className="flex items-center gap-1">
              <IconButton icon={Copy} label="Make a copy" onClick={() => add({ ...active, id: uid(), x: active.x + 12, y: active.y + 12, ...(isText(active) ? { cover: undefined } : {}) } as Item)} />
              {pdf.sizes.length > 1 && !(isText(active) && active.cover) && <IconButton icon={Layers} label="Put on every page" onClick={onEveryPage} />}
              <IconButton icon={Trash2} label="Delete" onClick={() => remove(active.id)} />
            </div>
          )}
          <div className="flex w-full items-center gap-1 sm:ml-auto sm:w-auto">
            <IconButton icon={Undo2} label="Undo" onClick={history.undo} disabled={!history.canUndo} />
            <IconButton icon={Redo2} label="Redo" onClick={history.redo} disabled={!history.canRedo} />
            <IconButton icon={ZoomOut} label="Zoom out" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} disabled={zoom <= 0.5} />
            <IconButton icon={ZoomIn} label="Zoom in" onClick={() => setZoom((z) => Math.min(3, z + 0.25))} disabled={zoom >= 3} />
            {saveButton("ml-auto sm:hidden")}
          </div>
        </div>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {hint[tool] ?? (tool === "select" ? (items.length ? "Drag to move, use the corner to resize. Double-click text to change it." : mode === "sign" ? "Start with “Add signature”." : "Pick a tool to start.") : "Drag across the page.")}
        </p>
      </div>

      <div ref={area} className="overflow-x-auto bg-surface px-2 py-4 sm:px-6 sm:py-6">
        <div ref={pagesRef} className="mx-auto space-y-5" style={{ width: pageWidth || undefined }}>
          {pageWidth > 0 &&
            pdf.sizes.map((size, page) => (
              <PageLayer
                key={page}
                pdf={pdf}
                page={page}
                width={pageWidth}
                tool={tool}
                color={color}
                items={items.filter((i) => i.page === page)}
                selected={selected}
                editing={editing}
                onSelect={(id) => {
                  setSelected(id);
                  if (id !== editing) setEditing(null);
                }}
                onEdit={(id) => {
                  mark();
                  setSelected(id);
                  setEditing(id);
                }}
                onStopEditing={stopEditing}
                onCreate={(item, edit) => {
                  add(item);
                  if (edit) setEditing(item.id);
                  if (item.kind !== "ink" && item.kind !== "tick" && item.kind !== "cross" && item.kind !== "highlight") setTool("select");
                }}
                onMark={mark}
                onPatch={patch}
              />
            ))}
        </div>
      </div>

      <SignatureDialog
        open={signing}
        onClose={() => setSigning(false)}
        onDone={(s) => {
          setSignature(s);
          setSigning(false);
          placeImage(s, 0.3);
        }}
      />
      <Dialog open={saving} onOpenChange={setSaving}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Save your PDF</DialogTitle>
            <DialogDescription>
              {items.length} change{items.length === 1 ? "" : "s"} on {new Set(items.map((i) => i.page)).size} page{new Set(items.map((i) => i.page)).size === 1 ? "" : "s"}
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-3">
            {!canDownload && <Notice tone="info">Continue with Google to keep your changes. GitHub sign-in reloads this page, so you would have to redo them.</Notice>}
            <SaveButton slug={slug} label="Download PDF" make={make} />
          </DialogBody>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ToolButton({ icon: Icon, label, active, strong, onClick }: { icon: LucideIcon; label: string; active?: boolean; strong?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex min-h-12 min-w-[3.6rem] shrink-0 flex-col items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2 text-[11px] font-medium transition-colors",
        active ? "bg-primary/10 text-primary" : strong ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <Icon className="h-4 w-4" />
      {label}
    </button>
  );
}

function IconButton({ icon: Icon, label, onClick, disabled }: { icon: LucideIcon; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <Button type="button" variant="ghost" size="icon" className="h-9 w-9" onClick={onClick} disabled={disabled} aria-label={label} title={label}>
      <Icon className="h-4 w-4" />
    </Button>
  );
}

function ItemControls({ item, onChange }: { item: Item; onChange: (c: Partial<TextItem>) => void }) {
  if (isText(item)) {
    return (
      <div className="flex items-center gap-1.5">
        <Select aria-label="Font" value={item.font} onChange={(e) => onChange({ font: e.target.value as FontFamily })} className="h-9 w-28 text-xs">
          <option value="sans">Helvetica</option>
          <option value="serif">Times</option>
          <option value="mono">Courier</option>
        </Select>
        <Select aria-label="Text size" value={String(Math.round(item.size))} onChange={(e) => onChange({ size: Number(e.target.value) })} className="h-9 w-20 text-xs">
          {[...new Set([8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64, 80, Math.round(item.size)])].sort((a, b) => a - b).map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </Select>
        <Button type="button" variant={item.bold ? "default" : "ghost"} size="icon" className="h-9 w-9" aria-label="Bold" aria-pressed={item.bold} onClick={() => onChange({ bold: !item.bold })}>
          <Bold className="h-4 w-4" />
        </Button>
      </div>
    );
  }
  if (!("stroke" in item) || item.kind === "highlight" || item.kind === "white") return null;
  return (
    <Select aria-label="Line thickness" value={String(item.stroke)} onChange={(e) => onChange({ stroke: Number(e.target.value) } as never)} className="h-9 w-24 text-xs">
      {[1, 2, 3, 5, 8].map((s) => <option key={s} value={s}>{s} pt line</option>)}
    </Select>
  );
}

interface LayerProps {
  pdf: OpenPdf;
  page: number;
  width: number;
  tool: Tool;
  color: string;
  items: Item[];
  selected: string | null;
  editing: string | null;
  onSelect: (id: string | null) => void;
  onEdit: (id: string) => void;
  onStopEditing: (id: string) => void;
  onCreate: (item: Item, edit?: boolean) => void;
  onMark: () => void;
  onPatch: (id: string, change: (i: Item) => Item) => void;
}

function PageLayer({ pdf, page, width, tool, color, items, selected, editing, onSelect, onEdit, onStopEditing, onCreate, onMark, onPatch }: LayerProps) {
  const size = pdf.sizes[page];
  const scale = width / size.w;
  const layer = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [runs, setRuns] = useState<TextRun[] | null>(null);
  const [draft, setDraft] = useState<{ from: [number, number]; to: [number, number]; path: [number, number][] } | null>(null);
  const grab = useRef<{ id: string; mode: "move" | "size"; x: number; y: number; from: Item; moved: boolean } | null>(null);

  // The page's own text lines, needed only for "Change text".
  useEffect(() => {
    if (tool !== "change" || runs) return;
    let cancelled = false;
    pageTextRuns(pdf.doc, page).then((r) => !cancelled && setRuns(r)).catch(() => !cancelled && setRuns([]));
    return () => {
      cancelled = true;
    };
  }, [tool, runs, pdf.doc, page]);

  const at = (e: PointerEvent): [number, number] => {
    const r = layer.current!.getBoundingClientRect();
    return [Math.min(size.w, Math.max(0, (e.clientX - r.left) / scale)), Math.min(size.h, Math.max(0, (e.clientY - r.top) / scale))];
  };

  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    if (tool === "select" || tool === "change") return void onSelect(null);
    e.preventDefault();
    const [x, y] = at(e);
    if (tool === "text") {
      onCreate({ id: uid(), kind: "text", text: "", page, x, y: y - 9, w: 0, h: 0, size: 14, font: "sans", bold: false, color }, true);
      return;
    }
    if (tool === "tick" || tool === "cross") {
      onCreate({ id: uid(), kind: tool, page, x: x - 8, y: y - 8, w: 16, h: 16, color, stroke: 2 });
      return;
    }
    layer.current!.setPointerCapture(e.pointerId);
    setDraft({ from: [x, y], to: [x, y], path: [[x, y]] });
  }

  function moveDraft(e: PointerEvent) {
    if (!draft) return;
    const p = at(e);
    setDraft((d) => d && { ...d, to: p, path: tool === "ink" ? [...d.path, p] : d.path });
  }

  function finishDraft() {
    if (!draft) return;
    setDraft(null);
    const item = draftItem(draft);
    if (item && (item.kind === "ink" || Math.hypot(item.w, item.h) > 4)) onCreate(item);
  }

  function draftItem(d: NonNullable<typeof draft>): Item | null {
    const id = uid();
    if (tool === "ink") {
      const xs = d.path.map((p) => p[0]);
      const ys = d.path.map((p) => p[1]);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      const w = Math.max(1, Math.max(...xs) - x);
      const h = Math.max(1, Math.max(...ys) - y);
      return { id, kind: "ink", page, x, y, w, h, color, stroke: 2, points: d.path.map((p) => [(p[0] - x) / w, (p[1] - y) / h]) };
    }
    if (tool === "line" || tool === "arrow") {
      return { id, kind: tool, page, x: d.from[0], y: d.from[1], w: d.to[0] - d.from[0], h: d.to[1] - d.from[1], color, stroke: 2 };
    }
    const kind = tool as ShapeKind;
    return {
      id, kind, page, x: Math.min(d.from[0], d.to[0]), y: Math.min(d.from[1], d.to[1]), w: Math.abs(d.to[0] - d.from[0]), h: Math.abs(d.to[1] - d.from[1]),
      color: kind === "white" ? "#ffffff" : color, stroke: 2,
    };
  }

  function grabStart(e: PointerEvent, item: Item, what: "move" | "size") {
    if (editing === item.id || e.button !== 0) return;
    if (tool !== "select" && !(selected === item.id)) return;
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    grab.current = { id: item.id, mode: what, x: e.clientX, y: e.clientY, from: item, moved: false };
    onSelect(item.id);
  }

  function grabMove(e: PointerEvent) {
    const g = grab.current;
    if (!g) return;
    const dx = (e.clientX - g.x) / scale;
    const dy = (e.clientY - g.y) / scale;
    if (!g.moved) {
      if (Math.hypot(dx, dy) * scale < 3) return;
      g.moved = true;
      onMark();
    }
    onPatch(g.id, () => (g.mode === "move" ? { ...g.from, x: g.from.x + dx, y: g.from.y + dy } : resized(g.from, dx, dy)));
  }

  /** "Change text": cover the old line in the paper's colour and put an editable copy on top. */
  function rewrite(run: TextRun) {
    const colors = canvas.current ? sample(canvas.current, run, size) : { paper: "#ffffff", ink: "#111827" };
    onCreate(
      {
        id: uid(), kind: "text", text: run.text, page, x: run.x, y: run.y, w: 0, h: 0, size: run.size, font: run.serif ? "serif" : "sans", bold: run.bold, color: colors.ink,
        cover: { x: run.x - 1, y: run.y - run.size * 0.05, w: run.w + 2, h: run.size * 1.28, color: colors.paper },
      },
      true,
    );
    setRuns((all) => all && all.filter((r) => r !== run));
  }

  const drawing = tool !== "select" && tool !== "change";
  const preview = draft ? draftItem(draft) : null;
  return (
    <div data-page={page} className="relative shadow-md">
      <PdfPage doc={pdf.doc} index={page} size={size} width={width} onDrawn={(c) => (canvas.current = c)} />
      <div
        ref={layer}
        data-testid={`page-layer-${page + 1}`}
        className={cn("absolute inset-0 overflow-hidden", drawing && "cursor-crosshair touch-none")}
        onPointerDown={down}
        onPointerMove={moveDraft}
        onPointerUp={finishDraft}
        onPointerCancel={() => setDraft(null)}
      >
        {items.map((item) => (
          <ItemView
            key={item.id}
            item={item}
            scale={scale}
            selected={selected === item.id}
            editing={editing === item.id}
            interactive={tool === "select" || selected === item.id}
            onPointerDown={(e, what) => grabStart(e, item, what)}
            onPointerMove={grabMove}
            onPointerUp={() => (grab.current = null)}
            onEdit={() => onEdit(item.id)}
            onStop={() => onStopEditing(item.id)}
            onText={(text) => onPatch(item.id, (i) => ({ ...i, text }) as Item)}
          />
        ))}
        {preview && <ItemView item={preview} scale={scale} />}
        {tool === "change" &&
          runs?.map((run, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Change “${run.text.slice(0, 60)}”`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => rewrite(run)}
              className="absolute rounded-sm border border-dashed border-primary/50 hover:bg-primary/15"
              style={{ left: run.x * scale - 2, top: run.y * scale - 1, width: run.w * scale + 4, height: run.h * scale }}
            />
          ))}
        {tool === "change" && runs?.length === 0 && (
          <p className="absolute inset-x-4 top-4 rounded-lg bg-white/95 p-3 text-center text-sm shadow">
            This page is a picture, so it has no text to click. Use White-out to cover something, then Add text.
          </p>
        )}
      </div>
      <span className="pointer-events-none absolute -bottom-4 right-0 text-[10px] text-muted-foreground">{page + 1} / {pdf.sizes.length}</span>
    </div>
  );
}

function resized(item: Item, dx: number, dy: number): Item {
  if (isText(item)) return { ...item, size: Math.min(200, Math.max(5, item.size * (1 + (dx + dy) / 120))) };
  if (item.kind === "image") {
    const w = Math.max(12, item.w + Math.max(dx, dy * (item.w / item.h)));
    return { ...item, w, h: (w * item.h) / item.w };
  }
  if (item.kind === "line" || item.kind === "arrow") return { ...item, w: item.w + dx, h: item.h + dy };
  return { ...item, w: Math.max(4, item.w + dx), h: Math.max(4, item.h + dy) } as Item;
}

/** Paper and ink colours around a line of text, read from the drawn page. */
function sample(canvas: HTMLCanvasElement, run: TextRun, size: { w: number; h: number }) {
  const k = canvas.width / size.w;
  const x = Math.max(0, Math.floor(run.x * k));
  const y = Math.max(0, Math.floor(run.y * k));
  const w = Math.min(canvas.width - x, Math.max(1, Math.ceil(run.w * k)));
  const h = Math.min(canvas.height - y, Math.max(1, Math.ceil(run.size * 1.1 * k)));
  const d = canvas.getContext("2d")!.getImageData(x, y, w, h).data;
  const seen = new Map<number, number>();
  for (let i = 0; i < d.length; i += 4) {
    const key = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  const top = [...seen].sort((a, b) => b[1] - a[1])[0][0];
  const rgb = (key: number) => [(key >> 10) & 31, (key >> 5) & 31, key & 31].map((v) => Math.round((v * 255) / 31));
  const paper = rgb(top);
  const far = (c: number[]) => Math.hypot(c[0] - paper[0], c[1] - paper[1], c[2] - paper[2]);
  let ink = [17, 24, 39];
  let best = 60;
  for (const [key, n] of seen) {
    const c = rgb(key);
    if (n >= 3 && far(c) > best) {
      best = far(c);
      ink = c;
    }
  }
  const hex = (c: number[]) => `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  return { paper: hex(paper), ink: hex(ink) };
}

function ItemView({
  item, scale, selected, editing, interactive, onPointerDown, onPointerMove, onPointerUp, onEdit, onStop, onText,
}: {
  item: Item;
  scale: number;
  selected?: boolean;
  editing?: boolean;
  interactive?: boolean;
  onPointerDown?: (e: PointerEvent, what: "move" | "size") => void;
  onPointerMove?: (e: PointerEvent) => void;
  onPointerUp?: () => void;
  onEdit?: () => void;
  onStop?: () => void;
  onText?: (text: string) => void;
}) {
  // Lines may run up or left; the box around them never does.
  const box: CSSProperties = {
    left: Math.min(item.x, item.x + item.w) * scale,
    top: Math.min(item.y, item.y + item.h) * scale,
    width: Math.abs(item.w) * scale,
    height: Math.abs(item.h) * scale,
  };
  let body: ReactNode;
  if (isText(item)) {
    delete box.width;
    delete box.height;
    const font: CSSProperties = {
      fontFamily: CSS_FONT[item.font], fontSize: item.size * scale, lineHeight: LINE_HEIGHT, fontWeight: item.bold ? 700 : 400, color: item.color, whiteSpace: "pre",
    };
    body = editing ? (
      // The hidden copy gives the text box the size of its content.
      <span className="relative block" style={font}>
        <span className="invisible block min-w-[1ch] pr-[0.6em]">{`${item.text || "Type here"}\u200b`}</span>
        <textarea
          autoFocus
          value={item.text}
          placeholder="Type here"
          aria-label="Text"
          spellCheck={false}
          onChange={(e) => onText?.(e.target.value)}
          onBlur={onStop}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e: ReactKey) => e.key === "Escape" && (e.target as HTMLElement).blur()}
          className="absolute inset-0 resize-none overflow-hidden border-0 bg-white/60 p-0 outline-none"
          style={{ ...font, font: "inherit", color: "inherit" }}
          onFocus={(e) => item.cover && e.target.select()}
        />
      </span>
    ) : (
      <span className="block min-h-[1em] min-w-[1ch]" style={font}>{item.text}</span>
    );
  } else if (item.kind === "image") {
    // eslint-disable-next-line @next/next/no-img-element
    body = <img src={item.src} alt="" draggable={false} className="h-full w-full" />;
  } else if (item.kind === "highlight" || item.kind === "white") {
    body = <span className="block h-full w-full" style={{ background: item.color, mixBlendMode: item.kind === "highlight" ? "multiply" : undefined }} />;
  } else body = <Lines item={item} scale={scale} />;

  return (
    <>
      {isText(item) && item.cover && (
        <span className="absolute" style={{ left: item.cover.x * scale, top: item.cover.y * scale, width: item.cover.w * scale, height: item.cover.h * scale, background: item.cover.color }} />
      )}
      <div
        data-item={item.kind}
        className={cn(
          "absolute",
          interactive ? "cursor-move touch-none" : "pointer-events-none",
          item.kind === "highlight" && "mix-blend-multiply",
          selected && "outline outline-2 outline-offset-2 outline-primary",
        )}
        style={box}
        onPointerDown={(e) => onPointerDown?.(e, "move")}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={() => isText(item) && onEdit?.()}
      >
        {body}
        {selected && !editing && (
          <span
            aria-hidden
            className={cn("absolute grid h-9 w-9 touch-none place-items-center", item.w < 0 ? "-left-[18px] cursor-nesw-resize" : "-right-[18px] cursor-nwse-resize", item.h < 0 ? "-top-[18px]" : "-bottom-[18px]")}
            onPointerDown={(e) => onPointerDown?.(e, "size")}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
          >
            <span className="h-3.5 w-3.5 rounded-full border-2 border-primary bg-white shadow" />
          </span>
        )}
      </div>
    </>
  );
}

function Lines({ item, scale }: { item: Exclude<Item, TextItem | { kind: "image" }>; scale: number }) {
  const { w, h, stroke, color, kind } = item;
  const minX = Math.min(0, w);
  const minY = Math.min(0, h);
  const paths =
    kind === "ink"
      ? [item.points.map(([x, y]) => [x * w, y * h])]
      : kind === "rect" || kind === "ellipse"
        ? []
        : strokes(kind).map((l) => l.map(([x, y]) => [x * w, y * h]));
  if (kind === "arrow") {
    const [a, b] = arrowHead(0, 0, w, h, stroke);
    paths.push([a, [w, h], b]);
  }
  // Drawn at its real size with visible overflow, so a flat line (0 pt high) still shows.
  return (
    <svg className="absolute left-0 top-0 h-px w-px overflow-visible" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <g transform={`scale(${scale}) translate(${-minX} ${-minY})`} stroke={color} strokeWidth={stroke}>
        {kind === "rect" && <rect width={w} height={h} />}
        {kind === "ellipse" && <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} />}
        {paths.map((p, i) => {
          const points = p.map((q) => q.join(",")).join(" ");
          return (
            <g key={i}>
              <polyline points={points} />
              {/* A wider invisible line makes thin strokes easy to grab. */}
              <polyline points={points} stroke="transparent" strokeWidth={stroke + 12 / scale} pointerEvents="stroke" />
            </g>
          );
        })}
      </g>
    </svg>
  );
}
