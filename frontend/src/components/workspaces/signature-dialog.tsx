"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Eraser, Keyboard, PenLine, Upload } from "lucide-react";
import { toast } from "sonner";
import { decodeImage, drawScaled } from "@/lib/canvas";
import { extractInk, trimInk } from "@/lib/ink";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Segmented } from "@/components/generators/generator-ui";

export interface SignatureImage {
  src: string;
  /** Width ÷ height. */
  ratio: number;
}

const INKS = ["#111827", "#1d3fbb", "#b91c1c"];
const HANDS = [
  '"Segoe Script", "Snell Roundhand", "Dancing Script", cursive',
  '"Brush Script MT", "Apple Chancery", "Lucida Handwriting", cursive',
  '"Ink Free", "Bradley Hand", "Noteworthy", "Comic Sans MS", cursive',
];
const W = 1200;
const H = 440;

const asImage = (c: HTMLCanvasElement): SignatureImage => ({ src: c.toDataURL("image/png"), ratio: c.width / c.height });

export function SignatureDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (s: SignatureImage) => void }) {
  const [mode, setMode] = useState<"draw" | "type" | "photo">("draw");
  const [ink, setInk] = useState(INKS[0]);
  const [name, setName] = useState("");
  const [hand, setHand] = useState(0);
  const [photo, setPhoto] = useState<SignatureImage | null>(null);
  const [lines, setLines] = useState<[number, number][][]>([]);
  const pad = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);

  function paint(target: HTMLCanvasElement | null) {
    const ctx = target?.getContext("2d");
    if (!target || !ctx) return;
    ctx.clearRect(0, 0, target.width, target.height);
    ctx.strokeStyle = ctx.fillStyle = ink;
    ctx.lineWidth = 9;
    ctx.lineCap = ctx.lineJoin = "round";
    for (const line of lines) {
      ctx.beginPath();
      if (line.length < 3) {
        ctx.arc(line[0][0], line[0][1], 5, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.moveTo(...line[0]);
      // Curves through the midpoints: smoother than joining the raw points.
      for (let i = 1; i < line.length - 1; i++) {
        ctx.quadraticCurveTo(...line[i], (line[i][0] + line[i + 1][0]) / 2, (line[i][1] + line[i + 1][1]) / 2);
      }
      ctx.lineTo(...line[line.length - 1]);
      ctx.stroke();
    }
  }
  useEffect(() => paint(pad.current));

  function point(e: PointerEvent): [number, number] {
    const r = pad.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  }

  async function onPhoto(file?: File) {
    if (!file) return;
    const bmp = await decodeImage(file);
    if (!bmp) return void toast.error("That picture couldn't be opened. Use a JPG or PNG.");
    const scale = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
    const clean = trimInk(extractInk(drawScaled(bmp, bmp.width * scale, bmp.height * scale), { background: "transparent" }));
    if (!clean) return void toast.error("No signature was found. Sign with a dark pen on white paper and try again.");
    setPhoto(asImage(clean));
  }

  function finish() {
    if (mode === "photo") return void (photo && onDone(photo));
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    if (mode === "draw") paint(canvas);
    else {
      const ctx = canvas.getContext("2d")!;
      let size = 190;
      ctx.font = `${size}px ${HANDS[hand]}`;
      size *= Math.min(1, (W * 0.88) / ctx.measureText(name.trim()).width);
      ctx.font = `${size}px ${HANDS[hand]}`;
      ctx.fillStyle = ink;
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      ctx.fillText(name.trim(), W / 2, H / 2);
    }
    const trimmed = trimInk(canvas);
    if (trimmed) onDone(asImage(trimmed));
  }

  const ready = mode === "draw" ? lines.length > 0 : mode === "type" ? name.trim().length > 0 : Boolean(photo);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Your signature</DialogTitle>
          <DialogDescription>It stays on this device and is gone when you close the page.</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <Segmented
            className="w-full"
            value={mode}
            onChange={setMode}
            options={[
              { value: "draw", label: "Draw", icon: PenLine },
              { value: "type", label: "Type", icon: Keyboard },
              { value: "photo", label: "Photo", icon: Upload },
            ]}
          />
          {mode === "draw" && (
            <div className="relative overflow-hidden rounded-xl border-2 border-dashed border-border bg-white">
              <canvas
                ref={pad}
                width={W}
                height={H}
                aria-label="Draw your signature here"
                className="block w-full cursor-crosshair touch-none"
                style={{ aspectRatio: `${W} / ${H}` }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drawing.current = true;
                  const p = point(e);
                  setLines((l) => [...l, [p]]);
                }}
                onPointerMove={(e) => {
                  if (!drawing.current) return;
                  const p = point(e);
                  setLines((l) => [...l.slice(0, -1), [...l[l.length - 1], p]]);
                }}
                onPointerUp={() => (drawing.current = false)}
                onPointerCancel={() => (drawing.current = false)}
              />
              {!lines.length && (
                <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-slate-400">Sign here with your finger or mouse</p>
              )}
              {lines.length > 0 && (
                <Button variant="outline" size="sm" className="absolute right-2 top-2" onClick={() => setLines([])}>
                  <Eraser className="h-4 w-4" /> Clear
                </Button>
              )}
            </div>
          )}
          {mode === "type" && (
            <div className="space-y-3">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Type your name" aria-label="Your name" maxLength={60} />
              <div className="grid gap-2">
                {HANDS.map((h, i) => (
                  <button
                    key={h}
                    type="button"
                    aria-pressed={hand === i}
                    onClick={() => setHand(i)}
                    className={cn("min-h-16 truncate rounded-xl border bg-white px-4 text-3xl", hand === i ? "border-primary ring-1 ring-primary" : "border-border")}
                    style={{ fontFamily: h, color: ink }}
                  >
                    {name.trim() || "Your name"}
                  </button>
                ))}
              </div>
            </div>
          )}
          {mode === "photo" && (
            <label className="grid min-h-44 cursor-pointer place-items-center rounded-xl border-2 border-dashed border-border bg-white p-4 text-center">
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => void onPhoto(e.target.files?.[0])} />
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photo.src} alt="Your signature" className="max-h-36" />
              ) : (
                <span className="text-sm text-muted-foreground">
                  <Upload className="mx-auto mb-2 h-6 w-6 text-primary" />
                  Choose a photo of your signature on white paper. The paper is removed for you.
                </span>
              )}
            </label>
          )}
          {mode !== "photo" && (
            <div className="flex items-center gap-2" role="radiogroup" aria-label="Ink colour">
              {INKS.map((c, i) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={ink === c}
                  aria-label={["Black ink", "Blue ink", "Red ink"][i]}
                  onClick={() => setInk(c)}
                  className={cn("h-9 w-9 rounded-full border-2 border-white shadow", ink === c && "ring-2 ring-primary")}
                  style={{ background: c }}
                />
              ))}
            </div>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="gradient" onClick={finish} disabled={!ready}>Use this signature</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
