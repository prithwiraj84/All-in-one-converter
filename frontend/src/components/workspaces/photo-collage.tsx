"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Grid2x2, ImagePlus, Shuffle, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { decodeImage, makeCanvas, toBlob } from "@/lib/canvas";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ColorField, RangeField, SelectField } from "@/components/generators/generator-ui";
import { PHOTO_TYPES } from "./use-photo";
import { FileStart, SaveButton, StartOver, WorkspaceCard } from "./workspace-ui";

interface Pic {
  id: number;
  source: HTMLCanvasElement;
  zoom: number;
  /** Where the visible part sits, 0 to 1 on each axis. */
  px: number;
  py: number;
}
interface Cell { x: number; y: number; w: number; h: number }

const MAX = 9;
const SHAPES: Record<string, { label: string; size: [number, number] }> = {
  square: { label: "Square (Instagram)", size: [2400, 2400] },
  portrait: { label: "Portrait 4:5", size: [2160, 2700] },
  story: { label: "Story 9:16", size: [1620, 2880] },
  wide: { label: "Wide 16:9", size: [2880, 1620] },
  a4: { label: "A4 page", size: [2480, 3508] },
};

/** Rows (or columns) of equal cells: [1, 2] is one big photo above two small ones. */
function split(parts: number[], down: boolean): Cell[] {
  return parts.flatMap((n, i) =>
    Array.from({ length: n }, (_, k) => {
      const [a, b] = [i / parts.length, k / n];
      return down ? { x: b, y: a, w: 1 / n, h: 1 / parts.length } : { x: a, y: b, w: 1 / parts.length, h: 1 / n };
    }),
  );
}

const LAYOUTS: Record<number, number[][]> = {
  1: [[1]], 2: [[1, 1], [2]], 3: [[1, 2], [2, 1], [3], [1, 1, 1]], 4: [[2, 2], [1, 3], [3, 1], [1, 2, 1]], 5: [[2, 3], [3, 2], [1, 2, 2], [1, 4]],
  6: [[3, 3], [2, 2, 2], [1, 2, 3], [2, 4]], 7: [[2, 3, 2], [3, 4], [1, 3, 3]], 8: [[4, 4], [2, 3, 3], [3, 2, 3]], 9: [[3, 3, 3], [4, 5], [2, 3, 4]],
};

export function PhotoCollage({ slug }: { slug: string }) {
  const [pics, setPics] = useState<Pic[]>([]);
  const [layout, setLayout] = useState(0);
  const [shape, setShape] = useState("square");
  const [gap, setGap] = useState(12);
  const [radius, setRadius] = useState(0);
  const [background, setBackground] = useState("#ffffff");
  const [active, setActive] = useState<number | null>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ i: number; x: number; y: number; from: Pic } | null>(null);
  const nextId = useRef(1);

  // Every split works as rows and as columns.
  const options = useMemo(
    () => (LAYOUTS[pics.length] ?? []).flatMap((parts) => [split(parts, true), split(parts, false)]).filter((cells, i, all) => all.findIndex((o) => JSON.stringify(o) === JSON.stringify(cells)) === i),
    [pics.length],
  );
  const cells = options[Math.min(layout, options.length - 1)] ?? [];
  const size = SHAPES[shape].size;

  async function add(files: File[]) {
    const room = MAX - pics.length;
    if (files.length > room) toast.message(`A collage can hold ${MAX} photos, so only the first ${room} were added.`);
    const found: Pic[] = [];
    for (const file of files.slice(0, room)) {
      const bmp = await decodeImage(file);
      if (!bmp) {
        toast.error(`“${file.name}” couldn't be opened.`);
        continue;
      }
      const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
      const { canvas, ctx } = makeCanvas(bmp.width * k, bmp.height * k);
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      bmp.close?.();
      found.push({ id: nextId.current++, source: canvas, zoom: 1, px: 0.5, py: 0.5 });
    }
    if (found.length) {
      setPics((p) => [...p, ...found]);
      setLayout(0);
    }
  }

  function draw(width: number): HTMLCanvasElement {
    const k = width / size[0];
    const { canvas, ctx } = makeCanvas(width, size[1] * k, background);
    // Spacing is measured on a 600-wide picture so it looks the same at any size.
    const g = (gap * width) / 600;
    const inner = { w: canvas.width - g, h: canvas.height - g };
    cells.forEach((c, i) => {
      const pic = pics[i];
      if (!pic) return;
      const box = { x: g + c.x * inner.w, y: g + c.y * inner.h, w: c.w * inner.w - g, h: c.h * inner.h - g };
      const cover = Math.max(box.w / pic.source.width, box.h / pic.source.height) * pic.zoom;
      const [w, h] = [pic.source.width * cover, pic.source.height * cover];
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(box.x, box.y, box.w, box.h, Math.min((radius * width) / 600, box.w / 2, box.h / 2));
      ctx.clip();
      ctx.drawImage(pic.source, box.x + (box.w - w) * pic.px, box.y + (box.h - h) * pic.py, w, h);
      ctx.restore();
      if (active === i && width < 1300) {
        ctx.strokeStyle = "#4f46e5";
        ctx.lineWidth = 4;
        ctx.strokeRect(box.x + 2, box.y + 2, box.w - 4, box.h - 4);
      }
    });
    return canvas;
  }

  useEffect(() => {
    const target = view.current;
    if (!target || !pics.length) return;
    const frame = requestAnimationFrame(() => {
      const c = draw(1200);
      target.width = c.width;
      target.height = c.height;
      target.getContext("2d")!.drawImage(c, 0, 0);
    });
    return () => cancelAnimationFrame(frame);
  });

  const patch = (i: number, change: Partial<Pic>) => setPics((all) => all.map((p, n) => (n === i ? { ...p, ...change } : p)));

  function down(e: PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const [x, y] = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
    const i = cells.findIndex((c) => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h);
    if (i < 0) return;
    setActive(i);
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { i, x: e.clientX, y: e.clientY, from: pics[i] };
  }

  function move(e: PointerEvent<HTMLCanvasElement>) {
    const d = drag.current;
    if (!d) return;
    const r = e.currentTarget.getBoundingClientRect();
    const c = cells[d.i];
    const [bw, bh] = [c.w * r.width, c.h * r.height];
    const cover = Math.max(bw / d.from.source.width, bh / d.from.source.height) * d.from.zoom;
    const spare = [d.from.source.width * cover - bw, d.from.source.height * cover - bh];
    const next = (from: number, delta: number, room: number) => (room < 1 ? from : Math.min(1, Math.max(0, from - delta / room)));
    patch(d.i, { px: next(d.from.px, e.clientX - d.x, spare[0]), py: next(d.from.py, e.clientY - d.y, spare[1]) });
  }

  const chosen = active !== null ? pics[active] : undefined;
  return (
    <WorkspaceCard slug={slug} icon={Grid2x2} title="Photo Collage Maker" description={pics.length ? `${pics.length} photo${pics.length === 1 ? "" : "s"}` : "2 to 9 photos in one picture"} actions={pics.length > 0 && <StartOver onClick={() => { setPics([]); setActive(null); }} label="Start over" />}>
      {!pics.length ? (
        <FileStart slug={slug} title="Photo Collage Maker" accept={PHOTO_TYPES} multiple onFiles={(f) => void add(f)} note="Your photos are opened in your browser. They are not uploaded." />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-3">
            <div className="grid place-items-center rounded-xl bg-surface p-3">
              <canvas ref={view} aria-label="Your collage" onPointerDown={down} onPointerMove={move} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)} className="max-h-[75vh] max-w-full cursor-move touch-none shadow-md" />
            </div>
            <p className="text-xs text-muted-foreground">Drag inside a photo to choose which part shows. Click a photo to zoom, move or remove it.</p>
          </div>
          <div className="space-y-5">
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm" className={cn(pics.length >= MAX && "pointer-events-none opacity-50")}>
                <label className="cursor-pointer"><ImagePlus /> Add photos<input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ""; }} /></label>
              </Button>
              <Button variant="outline" size="sm" onClick={() => setPics((p) => [...p.slice(1), p[0]])}><Shuffle /> Swap places</Button>
            </div>
            {chosen && (
              <div className="space-y-3 rounded-xl border border-border p-3">
                <RangeField id="zoom" label={`Zoom photo ${active! + 1}`} value={chosen.zoom} min={1} max={4} step={0.05} onChange={(zoom) => patch(active!, { zoom })} format={(v) => `${v.toFixed(2)}×`} />
                <Button variant="ghost" size="sm" className="text-destructive" onClick={() => { setPics((p) => p.filter((_, i) => i !== active)); setActive(null); setLayout(0); }}><Trash2 /> Remove this photo</Button>
              </div>
            )}
            <div>
              <p className="mb-2 text-sm font-medium">Layout</p>
              <div className="flex flex-wrap gap-2">
                {options.map((o, i) => (
                  <button key={i} type="button" aria-label={`Layout ${i + 1}`} aria-pressed={layout === i} onClick={() => setLayout(i)} className={cn("relative h-12 w-12 rounded-md border-2 bg-white", layout === i ? "border-primary" : "border-border")}>
                    {o.map((c, n) => <span key={n} className="absolute rounded-[2px] bg-slate-300" style={{ left: `calc(${c.x * 100}% + 2px)`, top: `calc(${c.y * 100}% + 2px)`, width: `calc(${c.w * 100}% - 4px)`, height: `calc(${c.h * 100}% - 4px)` }} />)}
                  </button>
                ))}
              </div>
            </div>
            <SelectField id="collage-shape" label="Shape" value={shape} onChange={setShape} options={Object.entries(SHAPES).map(([value, s]) => ({ value, label: s.label }))} />
            <RangeField id="gap" label="Spacing" value={gap} min={0} max={40} onChange={setGap} />
            <RangeField id="radius" label="Round corners" value={radius} min={0} max={60} onChange={setRadius} />
            <ColorField id="collage-bg" label="Background" value={background} onChange={setBackground} />
            <SaveButton slug={slug} label="Download collage" make={async () => ({ blob: await toBlob(draw(size[0]), "image/jpeg", 0.93), filename: "collage.jpg" })} />
          </div>
        </div>
      )}
    </WorkspaceCard>
  );
}
