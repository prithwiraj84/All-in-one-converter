"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, SquareUserRound, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { downloadUrl } from "@/lib/api";
import { finishJpeg, jpegWithin, toBlob } from "@/lib/canvas";
import { PRINT_PHOTOS } from "@/lib/photo-presets";
import { drawSheet, mmToPx, PAPERS, planSheet, PRINT_DPI, sheetFile } from "@/lib/print-sheet";
import { useServerRun } from "@/hooks/use-server-run";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Notice, Segmented, SelectField } from "@/components/generators/generator-ui";
import { centredBox, CropFrame, type CropBox } from "./crop-frame";
import { cutOut, PHOTO_TYPES, TurnControls, usePhoto } from "./use-photo";
import { FileStart, SaveButton, StartOver, WorkspaceCard } from "./workspace-ui";

export function PassportPhoto({ slug }: { slug: string }) {
  const state = usePhoto();
  const { photo } = state;
  const [presetId, setPresetId] = useState(PRINT_PHOTOS[0].id);
  const [custom, setCustom] = useState<[number, number]>([35, 45]);
  const [box, setBox] = useState<CropBox>({ x: 0, y: 0, w: 1, h: 1 });
  const [want, setWant] = useState<"sheet" | "single">("sheet");
  const [paper, setPaper] = useState("4x6");
  const [format, setFormat] = useState<"pdf" | "jpg">("pdf");
  const [maxKb, setMaxKb] = useState("");
  const { run, busy } = useServerRun();
  const preview = useRef<HTMLCanvasElement>(null);

  const isCustom = presetId === "custom";
  const preset = PRINT_PHOTOS.find((p) => p.id === presetId);
  const mm = useMemo<[number, number]>(() => (isCustom ? [Math.max(10, custom[0]), Math.max(10, custom[1])] : preset!.mm), [isCustom, custom, preset]);
  const px = useMemo<[number, number]>(() => preset?.px ?? [mmToPx(mm[0]), mmToPx(mm[1])], [preset, mm]);
  const head = preset?.head ?? [0.65, 0.8];
  const ratio = px[0] / px[1];
  const picture = photo ? photo.canvas.width / photo.canvas.height : 1;
  const plan = planSheet(PAPERS[paper].mm, mm);
  const copies = plan.cols * plan.rows;

  useEffect(() => setBox(centredBox(ratio, picture, 0.85)), [ratio, picture]);

  useEffect(() => {
    const target = preview.current;
    if (!photo || !target) return;
    const frame = requestAnimationFrame(() => {
      const single = cutOut(photo.canvas, box, px[0], px[1]);
      const source = want === "sheet" ? drawSheet(single, mm, PAPERS[paper].mm, copies) : single;
      target.width = source.width;
      target.height = source.height;
      target.getContext("2d")!.drawImage(source, 0, 0);
    });
    return () => cancelAnimationFrame(frame);
  }, [photo, box, px, mm, want, paper, copies]);

  /** Sends only the framed part of the photo; the result replaces it here. */
  async function whiten() {
    const part = cutOut(photo!.canvas, box, Math.min(1600, photo!.canvas.width * box.w), Math.min(1600, photo!.canvas.width * box.w) / ratio);
    const file = new File([await toBlob(part, "image/jpeg", 0.95)], "photo.jpg", { type: "image/jpeg" });
    const result = await run({ slug, endpoint: "/api/ai/remove-background" }, [file], { model: "portrait", background: "white", edges: false });
    if (!result?.download_url) return;
    try {
      const blob = await (await fetch(downloadUrl(result.download_url))).blob();
      if (await state.load(new File([blob], photo!.name, { type: blob.type || "image/png" }))) toast.success("Background changed. Check the hair and ears before you use it.");
    } catch {
      toast.error("The new photo couldn't be loaded. Please try again.");
    }
  }

  async function make() {
    const single = cutOut(photo!.canvas, box, px[0], px[1]);
    if (want === "sheet") {
      return { blob: await sheetFile(drawSheet(single, mm, PAPERS[paper].mm, copies), format), filename: `passport-photos-${paper}.${format}` };
    }
    const limit = Number(maxKb) > 0 ? Number(maxKb) * 1024 : Infinity;
    const jpg = await jpegWithin(single, limit, 0.2);
    if (!jpg) throw new Error("The photo can't be made that small. Allow a few more KB.");
    return { blob: await finishJpeg(jpg, { dpi: PRINT_DPI }), filename: `passport-photo-${px[0]}x${px[1]}.jpg` };
  }

  return (
    <WorkspaceCard slug={slug} icon={SquareUserRound} title="Passport Photo Maker" description={photo?.name ?? "Correct size, white background, print sheet"} actions={photo && <StartOver onClick={state.close} label="Different photo" />}>
      {!photo ? (
        <div className="space-y-4">
          {state.error && <Notice tone="error">{state.error}</Notice>}
          <FileStart slug={slug} title="Passport Photo Maker" accept={PHOTO_TYPES} onFiles={(f) => void state.load(f[0])} note="Stand facing a window, in front of a plain wall, and have someone take the photo from about 1.5 metres away." />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-4">
            <div className="grid place-items-center rounded-xl bg-surface p-3">
              <CropFrame box={box} onChange={setBox} ratio={ratio} picture={picture} guide={<FaceGuide head={head} ratio={ratio} />}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.url} alt="Your photo" className="max-h-[60vh] w-auto max-w-full" draggable={false} />
              </CropFrame>
            </div>
            <p className="text-sm text-muted-foreground">Move and resize the frame until the top of the head and the chin touch the outline.</p>
            <TurnControls state={state} />
          </div>
          <div className="space-y-4">
            <SelectField id="photo-size" label="Photo size" value={presetId} onChange={setPresetId} options={[...PRINT_PHOTOS.map((p) => ({ label: p.label, value: p.id })), { label: "Custom size", value: "custom" }]} />
            {isCustom && (
              <div className="grid grid-cols-2 gap-3">
                {[0, 1].map((i) => (
                  <div key={i} className="space-y-1.5">
                    <Label htmlFor={`mm-${i}`}>{i ? "Height" : "Width"} (mm)</Label>
                    <Input id={`mm-${i}`} type="number" min={10} max={150} value={custom[i] || ""} onChange={(e) => setCustom((c) => (i ? [c[0], Math.min(150, Number(e.target.value))] : [Math.min(150, Number(e.target.value)), c[1]]))} />
                  </div>
                ))}
              </div>
            )}
            {preset?.note && <p className="text-xs text-muted-foreground">{preset.note}</p>}
            <Button variant="outline" className="w-full" onClick={() => void whiten()} disabled={busy}>
              {busy ? <Loader2 className="animate-spin" /> : <Wand2 />} {busy ? "Working…" : "Make the background white"}
            </Button>
            <p className="text-xs text-muted-foreground">This step sends the framed photo to our server. Everything else stays on your device.</p>
            <Segmented className="w-full" value={want} onChange={setWant} options={[{ value: "sheet", label: "Print sheet" }, { value: "single", label: "One photo" }]} />
            {want === "sheet" ? (
              <div className="grid grid-cols-2 gap-3">
                <SelectField id="paper" label="Paper" value={paper} onChange={setPaper} options={Object.entries(PAPERS).map(([value, p]) => ({ value, label: p.label }))} />
                <SelectField id="sheet-format" label="File" value={format} onChange={(v) => setFormat(v as "pdf")} options={[{ value: "pdf", label: "PDF" }, { value: "jpg", label: "JPG" }]} />
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="max-kb">Largest file size in KB (optional)</Label>
                <Input id="max-kb" type="number" min={5} value={maxKb} placeholder="e.g. 250" onChange={(e) => setMaxKb(e.target.value)} />
              </div>
            )}
            <div className="grid place-items-center rounded-xl border border-border bg-surface p-3">
              <canvas ref={preview} aria-label="Preview" className="max-h-64 max-w-full bg-white shadow" />
            </div>
            <p className="text-xs text-muted-foreground">
              {want === "sheet" ? `${copies} photos of ${mm[0]} × ${mm[1]} mm. Print at “Actual size” or 100%, not “Fit to page”.` : `${px[0]} × ${px[1]} pixels`}
            </p>
            <SaveButton slug={slug} label={want === "sheet" ? "Download the sheet" : "Download the photo"} make={make} disabled={!copies && want === "sheet"} />
            <Notice tone="info">Sizes were checked in December 2026. Read the current rules on the official website before you submit a photo.</Notice>
          </div>
        </div>
      )}
    </WorkspaceCard>
  );
}

/** Oval between the smallest and largest head size the rules allow. */
function FaceGuide({ head, ratio }: { head: [number, number] | number[]; ratio: number }) {
  const h = ((head[0] + head[1]) / 2) * 100;
  const top = Math.max(4, (100 - h) * 0.42);
  const w = (h * 0.72) / ratio;
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0">
      <span className="absolute left-1/2 -translate-x-1/2 rounded-[50%] border-2 border-dashed border-white/90 shadow-[0_0_0_1px_rgba(15,23,42,.4)]" style={{ top: `${top}%`, height: `${h}%`, width: `${Math.min(96, w)}%` }} />
      <span className="absolute bottom-0 left-1/2 top-0 w-px bg-white/50" />
    </span>
  );
}
