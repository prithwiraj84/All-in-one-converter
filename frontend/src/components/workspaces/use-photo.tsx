"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FlipHorizontal2, RotateCcw, RotateCw } from "lucide-react";
import { decodeImage, drawScaled, makeCanvas } from "@/lib/canvas";
import { Button } from "@/components/ui/button";
import { RangeField } from "@/components/generators/generator-ui";
import type { CropBox } from "./crop-frame";

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/bmp", "image/gif"];
const MAX_SIDE = 5000;

interface Turn {
  quarter: number;
  fine: number;
  flip: boolean;
}
const STRAIGHT: Turn = { quarter: 0, fine: 0, flip: false };

export interface Photo {
  name: string;
  type: string;
  /** The picture after turning and flipping. */
  canvas: HTMLCanvasElement;
  url: string;
}

/** One photo with turn, flip and straighten. All edits start from the original pixels. */
export function usePhoto() {
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [turn, setTurn] = useState<Turn>(STRAIGHT);
  const original = useRef<{ bmp: ImageBitmap; name: string; type: string } | null>(null);
  const url = useRef<string | null>(null);

  const show = useCallback(async (t: Turn) => {
    const o = original.current;
    if (!o) return;
    const scale = Math.min(1, MAX_SIDE / Math.max(o.bmp.width, o.bmp.height));
    const w = o.bmp.width * scale;
    const h = o.bmp.height * scale;
    const angle = ((t.quarter * 90 + t.fine) * Math.PI) / 180;
    const sideways = t.quarter % 2 === 1;
    const { canvas, ctx } = makeCanvas(sideways ? h : w, sideways ? w : h, o.type === "image/jpeg" ? "#ffffff" : undefined);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(angle);
    // Straightening leaves empty corners; enlarge just enough to hide them.
    const f = Math.abs((t.fine * Math.PI) / 180);
    const zoom = Math.max(Math.cos(f) + (h / w) * Math.sin(f), Math.cos(f) + (w / h) * Math.sin(f));
    ctx.scale(zoom * (t.flip ? -1 : 1), zoom);
    ctx.drawImage(o.bmp, -w / 2, -h / 2, w, h);
    // A smaller copy is enough on screen and keeps phones responsive.
    const shown = Math.min(1, 1400 / Math.max(canvas.width, canvas.height));
    const preview = makeCanvas(canvas.width * shown, canvas.height * shown);
    preview.ctx.drawImage(canvas, 0, 0, preview.canvas.width, preview.canvas.height);
    const blob = await new Promise<Blob | null>((r) => preview.canvas.toBlob(r, o.type === "image/jpeg" ? "image/jpeg" : "image/png", 0.9));
    if (!blob || original.current !== o) return;
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = URL.createObjectURL(blob);
    setPhoto({ name: o.name, type: o.type, canvas, url: url.current });
  }, []);

  const load = useCallback(
    async (file: File) => {
      setError(null);
      const bmp = await decodeImage(file);
      if (!bmp) {
        setError("That photo couldn't be opened. If it came from an iPhone, use HEIC to JPG first.");
        return false;
      }
      original.current?.bmp.close?.();
      original.current = { bmp, name: file.name, type: file.type };
      setTurn(STRAIGHT);
      await show(STRAIGHT);
      return true;
    },
    [show],
  );

  const adjust = useCallback(
    (change: Partial<Turn>) =>
      setTurn((t) => {
        const next = { ...t, ...change };
        void show(next);
        return next;
      }),
    [show],
  );

  const close = useCallback(() => {
    original.current?.bmp.close?.();
    original.current = null;
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
    setPhoto(null);
    setError(null);
  }, []);

  useEffect(() => () => void (url.current && URL.revokeObjectURL(url.current)), []);
  return { photo, error, turn, load, adjust, close };
}

export type PhotoState = ReturnType<typeof usePhoto>;

/** Cut a frame out of a picture at an exact size in pixels. */
export function cutOut(source: HTMLCanvasElement, box: CropBox, width: number, height: number, background: string | null = "#ffffff"): HTMLCanvasElement {
  const part = makeCanvas(source.width * box.w, source.height * box.h, background ?? undefined);
  part.ctx.drawImage(source, -source.width * box.x, -source.height * box.y);
  if (background) return drawScaled(part.canvas, width, height, background);
  const out = makeCanvas(width, height);
  out.ctx.drawImage(part.canvas, 0, 0, out.canvas.width, out.canvas.height);
  return out.canvas;
}

export function TurnControls({ state, straighten = true }: { state: PhotoState; straighten?: boolean }) {
  const { turn, adjust } = state;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => adjust({ quarter: (turn.quarter + 3) % 4 })}><RotateCcw /> Left</Button>
        <Button type="button" variant="outline" size="sm" onClick={() => adjust({ quarter: (turn.quarter + 1) % 4 })}><RotateCw /> Right</Button>
        <Button type="button" variant="outline" size="sm" onClick={() => adjust({ flip: !turn.flip })}><FlipHorizontal2 /> Flip</Button>
      </div>
      {straighten && (
        <RangeField id="straighten" label="Straighten" value={turn.fine} min={-15} max={15} step={0.5} onChange={(fine) => adjust({ fine })} format={(v) => `${v}°`} />
      )}
    </div>
  );
}
