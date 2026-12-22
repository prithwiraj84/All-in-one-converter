"use client";

import { useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A crop area as fractions (0–1) of the picture. */
export interface CropBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Handle = "move" | "nw" | "ne" | "sw" | "se" | "n" | "s" | "e" | "w";

const HANDLES: { id: Handle; cls: string }[] = [
  { id: "nw", cls: "left-0 top-0 cursor-nwse-resize" },
  { id: "ne", cls: "left-full top-0 cursor-nesw-resize" },
  { id: "sw", cls: "left-0 top-full cursor-nesw-resize" },
  { id: "se", cls: "left-full top-full cursor-nwse-resize" },
  { id: "n", cls: "left-1/2 top-0 cursor-ns-resize" },
  { id: "s", cls: "left-1/2 top-full cursor-ns-resize" },
  { id: "w", cls: "left-0 top-1/2 cursor-ew-resize" },
  { id: "e", cls: "left-full top-1/2 cursor-ew-resize" },
];

const MIN = 0.03;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Largest centred box with this shape. `ratio` and `picture` are width ÷ height. */
export function centredBox(ratio: number | null, picture: number, fill = 1): CropBox {
  if (!ratio) return { x: (1 - fill) / 2, y: (1 - fill) / 2, w: fill, h: fill };
  const w = Math.min(1, ratio / picture) * fill;
  const h = Math.min(1, picture / ratio) * fill;
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}

/**
 * Drag-to-crop frame over any picture. With `ratio` set (width ÷ height in real
 * pixels) the shape is kept while resizing. Works with mouse, touch and arrow keys.
 */
export function CropFrame({
  box, onChange, ratio = null, picture, round, guide, children, className,
}: {
  box: CropBox;
  onChange: (box: CropBox) => void;
  ratio?: number | null;
  /** Width ÷ height of the picture itself. */
  picture: number;
  round?: boolean;
  /** Drawn inside the frame, e.g. a face outline. */
  guide?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const area = useRef<HTMLDivElement>(null);
  const drag = useRef<{ handle: Handle; x: number; y: number; from: CropBox } | null>(null);

  function start(e: PointerEvent, handle: Handle) {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { handle, x: e.clientX, y: e.clientY, from: box };
  }

  function move(e: PointerEvent) {
    const d = drag.current;
    const rect = area.current?.getBoundingClientRect();
    if (!d || !rect) return;
    const dx = (e.clientX - d.x) / rect.width;
    const dy = (e.clientY - d.y) / rect.height;
    onChange(d.handle === "move" ? shift(d.from, dx, dy) : resize(d.from, d.handle, dx, dy, ratio ? ratio / picture : null));
  }

  function key(e: KeyboardEvent) {
    const step = e.shiftKey ? 0.05 : 0.01;
    const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!by) return;
    e.preventDefault();
    onChange(e.altKey ? resize(box, "se", by[0], by[1], ratio ? ratio / picture : null) : shift(box, by[0], by[1]));
  }

  const end = () => (drag.current = null);
  const pct = (v: number) => `${v * 100}%`;
  return (
    <div ref={area} className={cn("relative select-none overflow-hidden", className)}>
      {children}
      <div
        role="group"
        aria-label="Crop area. Drag to move, or use the arrow keys."
        tabIndex={0}
        onKeyDown={key}
        onPointerDown={(e) => start(e, "move")}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        className={cn(
          "absolute cursor-move touch-none border-2 border-white shadow-[0_0_0_9999px_rgba(15,23,42,.55)] outline-none focus-visible:ring-2 focus-visible:ring-primary",
          round && "rounded-full",
        )}
        style={{ left: pct(box.x), top: pct(box.y), width: pct(box.w), height: pct(box.h) }}
      >
        {guide}
        {HANDLES.filter((h) => !ratio || h.id.length === 2).map((h) => (
          <span
            key={h.id}
            onPointerDown={(e) => start(e, h.id)}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            // The visible dot is small, the touch area is finger-sized.
            className={cn("absolute grid h-9 w-9 -translate-x-1/2 -translate-y-1/2 touch-none place-items-center", h.cls)}
          >
            <span className="h-3.5 w-3.5 rounded-full border-2 border-primary bg-white shadow" />
          </span>
        ))}
      </div>
    </div>
  );
}

function shift(b: CropBox, dx: number, dy: number): CropBox {
  return { ...b, x: clamp(b.x + dx, 0, 1 - b.w), y: clamp(b.y + dy, 0, 1 - b.h) };
}

/** `shape` is the box's width ÷ height measured in fractions, when it is locked. */
function resize(b: CropBox, handle: Handle, dx: number, dy: number, shape: number | null): CropBox {
  let left = b.x;
  let top = b.y;
  let right = b.x + b.w;
  let bottom = b.y + b.h;
  if (handle.includes("w")) left = clamp(left + dx, 0, right - MIN);
  if (handle.includes("e")) right = clamp(right + dx, left + MIN, 1);
  if (handle.includes("n")) top = clamp(top + dy, 0, bottom - MIN);
  if (handle.includes("s")) bottom = clamp(bottom + dy, top + MIN, 1);
  if (!shape) return { x: left, y: top, w: right - left, h: bottom - top };
  // Keep the shape: the opposite corner stays where it is.
  const maxW = handle.includes("w") ? b.x + b.w : 1 - b.x;
  const maxH = handle.includes("n") ? b.y + b.h : 1 - b.y;
  const w = clamp(Math.max(right - left, (bottom - top) * shape), MIN, Math.min(maxW, maxH * shape));
  const h = w / shape;
  return { x: handle.includes("w") ? b.x + b.w - w : b.x, y: handle.includes("n") ? b.y + b.h - h : b.y, w, h };
}
