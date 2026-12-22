"use client";

import { useEffect, useMemo, useState } from "react";
import { Crop } from "lucide-react";
import { baseName, makeCanvas, toBlob } from "@/lib/canvas";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Notice, SelectField } from "@/components/generators/generator-ui";
import { centredBox, CropFrame, type CropBox } from "./crop-frame";
import { cutOut, PHOTO_TYPES, TurnControls, usePhoto } from "./use-photo";
import { FileStart, SaveButton, StartOver, WorkspaceCard } from "./workspace-ui";

const SHAPES: { id: string; label: string; ratio: number | null }[] = [
  { id: "free", label: "Free", ratio: null },
  { id: "square", label: "Square 1:1", ratio: 1 },
  { id: "circle", label: "Circle", ratio: 1 },
  { id: "45", label: "Portrait 4:5", ratio: 4 / 5 },
  { id: "916", label: "Story 9:16", ratio: 9 / 16 },
  { id: "169", label: "Wide 16:9", ratio: 16 / 9 },
  { id: "43", label: "Photo 4:3", ratio: 4 / 3 },
  { id: "32", label: "Print 3:2", ratio: 3 / 2 },
  { id: "exact", label: "Exact size", ratio: null },
];

export function CropImage({ slug }: { slug: string }) {
  const state = usePhoto();
  const { photo } = state;
  const [shape, setShape] = useState("free");
  const [box, setBox] = useState<CropBox>(centredBox(null, 1, 0.9));
  const [exact, setExact] = useState({ w: 800, h: 600 });
  const [format, setFormat] = useState("same");
  const picture = photo ? photo.canvas.width / photo.canvas.height : 1;
  const ratio = shape === "exact" ? Math.max(1, exact.w) / Math.max(1, exact.h) : (SHAPES.find((s) => s.id === shape)?.ratio ?? null);

  useEffect(() => setBox(centredBox(ratio, picture, 0.9)), [ratio, picture, shape]);

  const size = useMemo(
    () => (shape === "exact" ? exact : photo ? { w: Math.round(photo.canvas.width * box.w), h: Math.round(photo.canvas.height * box.h) } : { w: 0, h: 0 }),
    [shape, exact, photo, box],
  );

  async function make() {
    const round = shape === "circle";
    let mime = format === "same" ? (["image/png", "image/webp"].includes(photo!.type) ? photo!.type : "image/jpeg") : format;
    if (round && mime === "image/jpeg") mime = "image/png"; // JPG has no see-through corners
    let canvas = cutOut(photo!.canvas, box, size.w, size.h, mime === "image/jpeg" ? "#ffffff" : null);
    if (round) {
      const cut = makeCanvas(canvas.width, canvas.height);
      cut.ctx.beginPath();
      cut.ctx.ellipse(canvas.width / 2, canvas.height / 2, canvas.width / 2, canvas.height / 2, 0, 0, Math.PI * 2);
      cut.ctx.clip();
      cut.ctx.drawImage(canvas, 0, 0);
      canvas = cut.canvas;
    }
    const blob = await toBlob(canvas, mime, 0.95);
    const ext = { "image/png": "png", "image/webp": "webp" }[blob.type] ?? "jpg";
    return { blob, filename: `${baseName(photo!.name)}-cropped.${ext}` };
  }

  return (
    <WorkspaceCard slug={slug} icon={Crop} title="Crop Image" description={photo?.name ?? "Square, circle, 16:9 or any size"} actions={photo && <StartOver onClick={state.close} label="Different photo" />}>
      {!photo ? (
        <div className="space-y-4">
          {state.error && <Notice tone="error">{state.error}</Notice>}
          <FileStart slug={slug} title="Crop Image" accept={PHOTO_TYPES} onFiles={(f) => void state.load(f[0])} note="Your photo is opened in your browser. It is not uploaded." />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="grid place-items-center rounded-xl bg-surface p-3">
            <CropFrame box={box} onChange={setBox} ratio={ratio} picture={picture} round={shape === "circle"}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.url} alt="Your photo" className="max-h-[70vh] w-auto max-w-full" draggable={false} />
            </CropFrame>
          </div>
          <div className="space-y-5">
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Shape">
              {SHAPES.map((s) => (
                <button key={s.id} type="button" role="radio" aria-checked={shape === s.id} onClick={() => setShape(s.id)} className={cn("min-h-11 rounded-lg border px-1.5 text-xs font-medium", shape === s.id ? "border-primary bg-primary/5 text-primary" : "border-border text-muted-foreground hover:text-foreground")}>
                  {s.label}
                </button>
              ))}
            </div>
            {shape === "exact" && (
              <div className="grid grid-cols-2 gap-3">
                {(["w", "h"] as const).map((k) => (
                  <div key={k} className="space-y-1.5">
                    <Label htmlFor={`exact-${k}`}>{k === "w" ? "Width" : "Height"} (pixels)</Label>
                    <Input id={`exact-${k}`} type="number" min={1} max={8000} value={exact[k] || ""} onChange={(e) => setExact((x) => ({ ...x, [k]: Math.min(8000, Math.max(0, Math.round(Number(e.target.value)))) }))} />
                  </div>
                ))}
              </div>
            )}
            <TurnControls state={state} />
            <SelectField id="crop-format" label="Save as" value={format} onChange={setFormat} options={[{ label: "Same as the original", value: "same" }, { label: "JPG", value: "image/jpeg" }, { label: "PNG", value: "image/png" }, { label: "WebP", value: "image/webp" }]} />
            <p className="text-sm text-muted-foreground">New size: <strong className="text-foreground">{size.w} × {size.h} pixels</strong></p>
            <SaveButton slug={slug} label="Download photo" make={make} disabled={!size.w || !size.h} />
          </div>
        </div>
      )}
    </WorkspaceCard>
  );
}
