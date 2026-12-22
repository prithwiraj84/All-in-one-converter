"use client";

import { useEffect, useRef, useState } from "react";
import { IdCard } from "lucide-react";
import { makeCanvas } from "@/lib/canvas";
import { CSS_FONT } from "@/lib/docs/pdf-text";
import { ID_CARD_MM } from "@/lib/photo-presets";
import { mmToPx, sheetFile } from "@/lib/print-sheet";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Notice, Segmented, SelectField, ToggleField } from "@/components/generators/generator-ui";
import { centredBox, CropFrame, type CropBox } from "./crop-frame";
import { cutOut, PHOTO_TYPES, TurnControls, usePhoto, type PhotoState } from "./use-photo";
import { FileStart, SaveButton, StartOver, WorkspaceCard } from "./workspace-ui";

const RATIO = ID_CARD_MM[0] / ID_CARD_MM[1];
const START: CropBox = { x: 0.05, y: 0.05, w: 0.9, h: 0.9 };

export function IdCardSheet({ slug }: { slug: string }) {
  const front = usePhoto();
  const back = usePhoto();
  const [boxes, setBoxes] = useState<[CropBox, CropBox]>([START, START]);
  const [layout, setLayout] = useState<"below" | "beside">("below");
  const [scale, setScale] = useState("1");
  const [grey, setGrey] = useState(false);
  const [purpose, setPurpose] = useState("");
  const [format, setFormat] = useState<"pdf" | "jpg">("pdf");
  const preview = useRef<HTMLCanvasElement>(null);

  useSetBox(front, (b) => setBoxes(([, k]) => [b, k]));
  useSetBox(back, (b) => setBoxes(([f]) => [f, b]));

  // Side by side only fits at the real size.
  const size = layout === "beside" ? Math.min(1.05, Number(scale)) : Number(scale);

  function draw(): HTMLCanvasElement {
    const { canvas, ctx } = makeCanvas(mmToPx(210), mmToPx(297), "#ffffff");
    const [w, h] = [mmToPx(ID_CARD_MM[0] * size), mmToPx(ID_CARD_MM[1] * size)];
    const gap = mmToPx(8);
    const sides = [front, back].flatMap((s, i) => (s.photo ? [{ photo: s.photo, box: boxes[i] }] : []));
    const row = layout === "beside";
    const total = row ? sides.length * w + (sides.length - 1) * gap : w;
    if (grey) ctx.filter = "grayscale(1) contrast(1.05)";
    sides.forEach((s, i) => {
      const x = (canvas.width - total) / 2 + (row ? i * (w + gap) : 0);
      const y = mmToPx(25) + (row ? 0 : i * (h + gap));
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, mmToPx(3 * size));
      ctx.save();
      ctx.clip();
      ctx.drawImage(cutOut(s.photo.canvas, s.box, w, h), x, y);
      ctx.restore();
      ctx.filter = "none";
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 2;
      ctx.stroke();
      if (purpose.trim()) {
        ctx.clip();
        ctx.translate(x + w / 2, y + h / 2);
        ctx.rotate(-0.42);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        let font = h * 0.11;
        ctx.font = `bold ${font}px ${CSS_FONT.sans}`;
        font *= Math.min(1, (w * 0.92) / ctx.measureText(purpose).width);
        ctx.font = `bold ${font}px ${CSS_FONT.sans}`;
        ctx.fillStyle = "rgba(185,28,28,.55)";
        ctx.strokeStyle = "rgba(255,255,255,.55)";
        ctx.lineWidth = font / 14;
        for (const line of [-0.3, 0.08, 0.46]) {
          ctx.strokeText(purpose, 0, h * line);
          ctx.fillText(purpose, 0, h * line);
        }
      }
      ctx.restore();
      if (grey) ctx.filter = "grayscale(1) contrast(1.05)";
    });
    return canvas;
  }

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const target = preview.current;
      if (!target) return;
      const full = draw();
      target.width = full.width / 4;
      target.height = full.height / 4;
      target.getContext("2d")!.drawImage(full, 0, 0, target.width, target.height);
    });
    return () => cancelAnimationFrame(frame);
  });

  const any = front.photo || back.photo;
  return (
    <WorkspaceCard slug={slug} icon={IdCard} title="ID Card on One A4 Page" description="Aadhaar, PAN, voter ID, licence or any card" actions={any && <StartOver onClick={() => { front.close(); back.close(); }} label="Start over" />}>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <Side slug={slug} label="Front" state={front} box={boxes[0]} onBox={(b) => setBoxes(([, k]) => [b, k])} />
          <Side slug={slug} label="Back" catchDrops={Boolean(front.photo)} state={back} box={boxes[1]} onBox={(b) => setBoxes(([f]) => [f, b])} />
        </div>
        <div className="space-y-4">
          <Segmented className="w-full" value={layout} onChange={setLayout} options={[{ value: "below", label: "One below the other" }, { value: "beside", label: "Side by side" }]} />
          <SelectField
            id="card-scale" label="Printed size" value={String(size === Number(scale) ? scale : "1")} onChange={setScale}
            options={[{ value: "1", label: "Real card size" }, ...(layout === "below" ? [{ value: "1.5", label: "1.5 times larger" }, { value: "2", label: "2 times larger" }] : [])]}
          />
          <div className="space-y-1.5">
            <Label htmlFor="purpose">Print a purpose across the card (optional)</Label>
            <Input id="purpose" value={purpose} maxLength={60} placeholder="For SIM card only, 22/12/2026" onChange={(e) => setPurpose(e.target.value)} />
            <p className="text-xs text-muted-foreground">A copy marked like this is hard to use for anything else.</p>
          </div>
          <ToggleField label="Black and white" checked={grey} onChange={setGrey} />
          <div className="grid place-items-center rounded-xl border border-border bg-surface p-3">
            <canvas ref={preview} aria-label="Preview of the A4 page" className="max-h-80 max-w-full bg-white shadow" style={{ aspectRatio: "210 / 297" }} />
          </div>
          <SelectField id="card-format" label="File" value={format} onChange={(v) => setFormat(v as "pdf")} options={[{ value: "pdf", label: "PDF" }, { value: "jpg", label: "JPG" }]} />
          <SaveButton slug={slug} label="Download the A4 page" disabled={!any} make={async () => ({ blob: await sheetFile(draw(), format), filename: `id-card-a4.${format}` })} />
          <Notice tone="info">Your card never leaves this device. If a full number isn&apos;t needed, use the masked Aadhaar from the UIDAI website. Print at “Actual size” for the real card size.</Notice>
        </div>
      </div>
    </WorkspaceCard>
  );
}

/** A fresh frame whenever a new or turned photo arrives. */
function useSetBox(state: PhotoState, set: (b: CropBox) => void) {
  const { photo } = state;
  const picture = photo ? photo.canvas.width / photo.canvas.height : 0;
  useEffect(() => {
    if (picture) set(centredBox(RATIO, picture, 0.95));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picture]);
}

function Side({ slug, label, catchDrops = true, state, box, onBox }: { slug: string; label: string; catchDrops?: boolean; state: PhotoState; box: CropBox; onBox: (b: CropBox) => void }) {
  const { photo } = state;
  return (
    <section className="space-y-3" aria-label={label}>
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">{label} side</h3>
        {photo && <StartOver onClick={state.close} label="Change" />}
      </div>
      {state.error && <Notice tone="error">{state.error}</Notice>}
      {!photo ? (
        <FileStart slug={slug} catchDrops={catchDrops} title={`the ${label.toLowerCase()} side`} accept={PHOTO_TYPES} onFiles={(f) => void state.load(f[0])} note={`Take a straight, well-lit photo of the ${label.toLowerCase()}. It is not uploaded.`} />
      ) : (
        <>
          <div className="grid place-items-center rounded-xl bg-surface p-3">
            <CropFrame box={box} onChange={onBox} ratio={RATIO} picture={photo.canvas.width / photo.canvas.height}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.url} alt={`${label} of the card`} className="max-h-[45vh] w-auto max-w-full" draggable={false} />
            </CropFrame>
          </div>
          <TurnControls state={state} />
        </>
      )}
    </section>
  );
}
