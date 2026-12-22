"use client";

import { useEffect, useMemo, useState } from "react";
import { GraduationCap, Loader2, PenTool } from "lucide-react";
import Link from "next/link";
import { drawScaled, finishJpeg, formatKb, jpegWithin, makeCanvas } from "@/lib/canvas";
import { CSS_FONT } from "@/lib/docs/pdf-text";
import { extractInk } from "@/lib/ink";
import { EXAMS, type FileRule } from "@/lib/photo-presets";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Notice, SelectField, ToggleField } from "@/components/generators/generator-ui";
import { centredBox, CropFrame, type CropBox } from "./crop-frame";
import { cutOut, PHOTO_TYPES, TurnControls, usePhoto } from "./use-photo";
import { FileStart, SaveButton, StartOver, WorkspaceCard } from "./workspace-ui";

export function ExamPhoto({ slug }: { slug: string }) {
  return <Resizer slug={slug} kind="photo" />;
}

export function SignatureResizer({ slug }: { slug: string }) {
  return <Resizer slug={slug} kind="signature" />;
}

interface Output {
  blob: Blob;
  url: string;
  w: number;
  h: number;
}

function Resizer({ slug, kind }: { slug: string; kind: "photo" | "signature" }) {
  const signature = kind === "signature";
  const title = signature ? "Signature Resizer" : "Exam Photo Resizer";
  const exams = EXAMS.filter((e) => (signature ? e.signature : e.photo));
  const state = usePhoto();
  const { photo } = state;
  const [examId, setExamId] = useState(exams[0].id);
  const [part, setPart] = useState<string>(kind);
  const exam = EXAMS.find((e) => e.id === examId)!;
  const preset = useMemo<FileRule>(() => exam.extra?.find((x) => x.id === part)?.rule ?? (exam[kind] as FileRule), [exam, part, kind]);
  const [rule, setRule] = useState<FileRule>(preset);
  const [box, setBox] = useState<CropBox>({ x: 0, y: 0, w: 1, h: 1 });
  const [clean, setClean] = useState(signature);
  const [strip, setStrip] = useState(false);
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [output, setOutput] = useState<Output | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => setRule(preset), [preset]);

  // With a name strip the face gets the space above it.
  const stripHeight = strip && !signature ? Math.round(rule.h * 0.16) : 0;
  const valid = rule.w >= 20 && rule.h >= 20 && rule.w <= 4000 && rule.h <= 4000 && rule.maxKb >= 1 && rule.minKb <= rule.maxKb;
  const ratio = valid ? rule.w / (rule.h - stripHeight) : 1;
  const picture = photo ? photo.canvas.width / photo.canvas.height : 1;
  useEffect(() => setBox(centredBox(ratio, picture, signature ? 0.95 : 0.85)), [ratio, picture, signature]);

  useEffect(() => {
    if (!photo || !valid) return;
    let cancelled = false;
    setBusy(true);
    const timer = window.setTimeout(async () => {
      try {
        let picked = cutOut(photo.canvas, box, Math.max(rule.w, 2), Math.max(rule.h - stripHeight, 2));
        if (clean) {
          // Clean at a larger size first, so thin strokes survive the shrinking.
          const k = Math.min(3, 1600 / rule.w);
          picked = drawScaled(extractInk(cutOut(photo.canvas, box, rule.w * k, (rule.h - stripHeight) * k), { background: "white" }), rule.w, rule.h - stripHeight);
        }
        const { canvas, ctx } = makeCanvas(rule.w, rule.h, "#ffffff");
        ctx.drawImage(picked, 0, 0);
        if (stripHeight) {
          ctx.fillStyle = "#000000";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          const rows = [name.trim().toUpperCase(), date].filter(Boolean);
          rows.forEach((row, i) => {
            let size = (stripHeight / Math.max(2, rows.length)) * 0.82;
            ctx.font = `bold ${size}px ${CSS_FONT.sans}`;
            size *= Math.min(1, (rule.w * 0.94) / ctx.measureText(row).width);
            ctx.font = `bold ${size}px ${CSS_FONT.sans}`;
            ctx.fillText(row, rule.w / 2, rule.h - stripHeight + (stripHeight * (i + 0.5)) / rows.length);
          });
        }
        const fitted = await jpegWithin(canvas, rule.maxKb * 1024 - 60, 0.1);
        if (cancelled) return;
        if (!fitted) {
          setProblem(`${rule.w} × ${rule.h} pixels can't fit in ${rule.maxKb} KB. Use fewer pixels.`);
          setOutput(null);
          return;
        }
        const blob = await finishJpeg(fitted, { dpi: rule.dpi ?? 200, minBytes: rule.minKb ? rule.minKb * 1024 + 200 : 0 });
        if (cancelled) return;
        setProblem(blob.size > rule.maxKb * 1024 ? "The smallest and largest sizes are too close together. Widen them a little." : null);
        setOutput((old) => {
          if (old) URL.revokeObjectURL(old.url);
          return { blob, url: URL.createObjectURL(blob), w: rule.w, h: rule.h };
        });
      } catch (err) {
        if (!cancelled) setProblem((err as Error).message);
      } finally {
        if (!cancelled) setBusy(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [photo, box, rule, clean, stripHeight, name, date, valid]);

  const number = (key: "w" | "h" | "minKb" | "maxKb", label: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`rule-${key}`}>{label}</Label>
      <Input id={`rule-${key}`} type="number" min={key === "minKb" ? 0 : 1} value={rule[key] || (key === "minKb" ? 0 : "")} onChange={(e) => setRule((r) => ({ ...r, [key]: Math.max(0, Math.round(Number(e.target.value))) }))} />
    </div>
  );

  const missing = EXAMS.filter((e) => e.livePhoto);
  return (
    <WorkspaceCard slug={slug} icon={signature ? PenTool : GraduationCap} title={title} description={photo?.name ?? "The right pixels and file size for your form"} actions={photo && <StartOver onClick={state.close} label="Different photo" />}>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          {!photo ? (
            <>
              {state.error && <Notice tone="error">{state.error}</Notice>}
              <FileStart
                slug={slug} title={title} accept={PHOTO_TYPES} onFiles={(f) => void state.load(f[0])}
                note={signature ? "Sign on white paper, take a photo in good light, and add it here. It is not uploaded." : "Your photo is opened in your browser. It is not uploaded."}
              />
            </>
          ) : (
            <>
              <div className="grid place-items-center rounded-xl bg-surface p-3">
                <CropFrame box={box} onChange={setBox} ratio={ratio} picture={picture}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo.url} alt="" className="max-h-[60vh] w-auto max-w-full" draggable={false} />
                </CropFrame>
              </div>
              <TurnControls state={state} />
            </>
          )}
        </div>
        <div className="space-y-4">
          <SelectField id="exam" label="Exam" value={examId} onChange={(v) => { setExamId(v); setPart(kind); }} options={exams.map((e) => ({ label: e.label, value: e.id }))} />
          {!signature && exam.extra && (
            <SelectField id="exam-part" label="What are you uploading?" value={part} onChange={(v) => { setPart(v); setClean(v !== "photo"); }} options={[{ label: "Photo", value: "photo" }, ...exam.extra.map((x) => ({ label: x.label, value: x.id }))]} />
          )}
          <div className="grid grid-cols-2 gap-3">
            {number("w", "Width (px)")}
            {number("h", "Height (px)")}
            {number("minKb", "Smallest (KB)")}
            {number("maxKb", "Largest (KB)")}
          </div>
          <p className="text-xs text-muted-foreground">
            From: {exam.source}. {rule.note} {!preset.fixed && exam.id !== "custom" && !/pixels/.test(rule.note ?? "") && "The notice sets the file size but no exact pixels, so these are our suggestion."}
          </p>
          <ToggleField label={signature ? "Clean the paper to pure white" : "Clean the paper (for signatures and handwriting)"} hint="Removes shadows and lines you can hardly see." checked={clean} onChange={setClean} />
          {!signature && part === "photo" && (
            <>
              <ToggleField label="Print my name and date on the photo" hint="Only if your notice asks for it. None of the exams listed here do." checked={strip} onChange={setStrip} />
              {strip && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5"><Label htmlFor="strip-name">Name</Label><Input id="strip-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></div>
                  <div className="space-y-1.5"><Label htmlFor="strip-date">Date</Label><Input id="strip-date" value={date} maxLength={20} placeholder="22-12-2026" onChange={(e) => setDate(e.target.value)} /></div>
                </div>
              )}
            </>
          )}
          {!valid && <Notice tone="error">Check the numbers: 20 to 4000 pixels, and the smallest size can&apos;t be above the largest.</Notice>}
          {problem && valid && <Notice tone="error">{problem}</Notice>}
          {photo && output && valid && !problem && (
            <div className="flex items-center gap-4 rounded-xl border border-border bg-surface p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={output.url} alt="Result" className="max-h-28 max-w-[45%] border border-border bg-white" />
              <div className="text-sm" aria-live="polite">
                <p className="font-semibold">{formatKb(output.blob.size)}</p>
                <p className="text-muted-foreground">{output.w} × {output.h} pixels, JPG</p>
                <p className="text-success">Fits {rule.minKb} to {rule.maxKb} KB</p>
              </div>
              {busy && <Loader2 className="ml-auto h-4 w-4 animate-spin text-muted-foreground" />}
            </div>
          )}
          {photo && (
            <SaveButton slug={slug} label={`Download ${signature ? "signature" : part === "photo" ? "photo" : "file"}`} disabled={!output || busy || !valid || Boolean(problem)} make={async () => ({ blob: output!.blob, filename: `${examId}-${part}-${output!.w}x${output!.h}.jpg` })} />
          )}
          <Notice tone="warn">Checked in December 2026. Exam bodies change these numbers, so compare them with your own notice before you upload.</Notice>
          {!signature && (
            <p className="text-xs text-muted-foreground">
              {missing.map((e) => e.livePhoto).join(" ")} For the signature, use the <Link href="/signature-resizer" className="font-medium text-primary underline-offset-4 hover:underline">Signature Resizer</Link>.
            </p>
          )}
        </div>
      </div>
    </WorkspaceCard>
  );
}
