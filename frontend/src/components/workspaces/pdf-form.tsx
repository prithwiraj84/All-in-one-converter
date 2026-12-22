"use client";

import { useEffect, useState, type CSSProperties } from "react";
import Link from "next/link";
import { FileInput } from "lucide-react";
import { baseName } from "@/lib/canvas";
import { BASELINE, LINE_HEIGHT, pdfBlob, PdfText } from "@/lib/docs/pdf-text";
import { Button } from "@/components/ui/button";
import { ToggleField } from "@/components/generators/generator-ui";
import { Busy, PdfPage, PdfStart, SaveButton, StartOver, usePdfFile, useWidth, WorkspaceCard, type OpenPdf } from "./workspace-ui";

/** The parts of a pdf.js form annotation used here. */
interface Widget {
  id: string;
  subtype: string;
  fieldType?: "Tx" | "Btn" | "Ch" | "Sig";
  fieldName?: string;
  alternativeText?: string;
  fieldValue?: string | string[] | null;
  rect: number[];
  readOnly?: boolean;
  hidden?: boolean;
  multiLine?: boolean;
  maxLen?: number | null;
  checkBox?: boolean;
  radioButton?: boolean;
  exportValue?: string;
  buttonValue?: string | null;
  combo?: boolean;
  multiSelect?: boolean;
  options?: { exportValue: string; displayValue: string }[];
  defaultAppearanceData?: { fontSize?: number };
}

interface Field extends Widget {
  page: number;
  box: { x: number; y: number; w: number; h: number };
}

type Values = Record<string, string | boolean>;

async function findFields(pdf: OpenPdf): Promise<{ fields: Field[]; values: Values }> {
  const fields: Field[] = [];
  const values: Values = {};
  for (let page = 0; page < pdf.sizes.length; page++) {
    const p = await pdf.doc.getPage(page + 1);
    const view = p.getViewport({ scale: 1 });
    for (const w of (await p.getAnnotations()) as Widget[]) {
      if (w.subtype !== "Widget" || !w.fieldName || w.hidden || w.fieldType === "Sig" || !w.fieldType) continue;
      const [ax, ay, bx, by] = view.convertToViewportRectangle(w.rect) as number[];
      fields.push({ ...w, page, box: { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) } });
      const current = Array.isArray(w.fieldValue) ? w.fieldValue[0] : w.fieldValue;
      if (w.checkBox) values[w.fieldName] = Boolean(current) && current !== "Off";
      else if (!(w.fieldName in values)) values[w.fieldName] = current && current !== "Off" ? String(current) : "";
    }
  }
  return { fields, values };
}

export function FillPdfForm({ slug }: { slug: string }) {
  const state = usePdfFile();
  const { pdf } = state;
  const [form, setForm] = useState<Field[] | null>(null);
  const [values, setValues] = useState<Values>({});
  const [lock, setLock] = useState(false);
  const [area, width] = useWidth<HTMLDivElement>();

  useEffect(() => {
    setForm(null);
    if (!pdf) return;
    let cancelled = false;
    findFields(pdf)
      .then((r) => {
        if (cancelled) return;
        setForm(r.fields);
        setValues(r.values);
      })
      .catch(() => !cancelled && setForm([]));
    return () => {
      cancelled = true;
    };
  }, [pdf]);

  async function make() {
    const lib = await import("pdf-lib");
    const out = await lib.PDFDocument.load(await pdf!.file.arrayBuffer());
    const acro = out.getForm();
    if (acro.hasXFA()) acro.deleteXFA();
    const font = await out.embedFont(lib.StandardFonts.Helvetica);
    const text = new PdfText(out);
    const byHand: { fields: Field[]; value: string }[] = [];
    for (const [name, value] of Object.entries(values)) {
      const field = acro.getFieldMaybe(name);
      const mine = form!.filter((f) => f.fieldName === name);
      if (!field || field.isReadOnly()) continue;
      if (field instanceof lib.PDFTextField) {
        const typed = String(value);
        let native = true;
        try {
          font.encodeText(typed.replace(/\n/g, " "));
        } catch {
          native = false; // Hindi, Bengali, ₹… the form's own font can't show them
        }
        if (field.isRichFormatted()) field.disableRichFormatting();
        field.setText(native ? typed || undefined : undefined);
        if (!native) byHand.push({ fields: mine, value: typed });
      } else if (field instanceof lib.PDFCheckBox) {
        if (value) field.check();
        else field.uncheck();
      } else if (field instanceof lib.PDFRadioGroup) {
        const widget = mine.find((f) => f.buttonValue === value);
        const options = field.getOptions();
        // pdf.js and pdf-lib can name the same button differently; fall back to its position.
        const pick = options.includes(String(value)) ? String(value) : widget ? options[mine.indexOf(widget)] : undefined;
        if (pick) field.select(pick);
      } else if (field instanceof lib.PDFDropdown || field instanceof lib.PDFOptionList) {
        const options = field.getOptions();
        const label = mine[0]?.options?.find((o) => o.exportValue === value)?.displayValue ?? String(value);
        const pick = [label, String(value)].find((v) => options.includes(v));
        if (pick) field.select(pick);
        else if (!value) field.clear();
      }
    }
    acro.updateFieldAppearances(font);
    if (lock) acro.flatten();
    for (const { fields, value } of byHand) {
      for (const f of fields) {
        const view = (await pdf!.doc.getPage(f.page + 1)).getViewport({ scale: 1 });
        const size = Math.min(f.multiLine ? 11 : 14, f.box.h * 0.72);
        const lines = f.multiLine ? await text.wrap(value, f.box.w - 4, { size }) : [value];
        const top = f.multiLine ? 2 : (f.box.h - size * LINE_HEIGHT) / 2;
        for (const [n, line] of lines.entries()) {
          const [x, y] = view.convertToPdfPoint(f.box.x + 2, f.box.y + top + size * (n * LINE_HEIGHT + BASELINE.sans)) as number[];
          await text.line(out.getPage(f.page), line, x, y, { size, rotate: view.rotation });
        }
      }
    }
    return { blob: pdfBlob(await out.save({ updateFieldAppearances: false })), filename: `${baseName(pdf!.file.name)}-filled.pdf` };
  }

  const shown = Math.min(width - 16, 800);
  return (
    <WorkspaceCard slug={slug} icon={FileInput} title="Fill PDF Form" description={pdf ? pdf.file.name : "Type into the form and save it"} actions={pdf && <StartOver onClick={state.close} />}>
      {!pdf ? (
        <PdfStart slug={slug} title="Fill PDF Form" state={state} />
      ) : !form ? (
        <Busy>Looking for the boxes to fill…</Busy>
      ) : !form.length ? (
        <div className="mx-auto max-w-md space-y-4 py-8 text-center">
          <p className="font-display text-lg font-semibold">This PDF has no fillable boxes</p>
          <p className="text-sm text-muted-foreground">It is probably a scan or a plain document. You can still complete it: Edit PDF lets you type and tick anywhere on the page.</p>
          <Button asChild variant="gradient"><Link href="/edit-pdf">Open Edit PDF</Link></Button>
        </div>
      ) : (
        <div className="space-y-5">
          <p className="text-sm text-muted-foreground">Click a highlighted box and type. Press Tab to go to the next one.</p>
          <div ref={area} className="space-y-4 rounded-xl bg-surface p-2 sm:p-4">
            {width > 0 && pdf.sizes.map((size, page) => {
              const scale = shown / size.w;
              return (
                <div key={page} className="relative mx-auto shadow-md" style={{ width: shown }}>
                  <PdfPage doc={pdf.doc} index={page} size={size} width={shown} />
                  {form.filter((f) => f.page === page).map((f) => (
                    <FormInput key={f.id} field={f} scale={scale} value={values[f.fieldName!]} onChange={(v) => setValues((all) => ({ ...all, [f.fieldName!]: v }))} />
                  ))}
                </div>
              );
            })}
          </div>
          <div className="mx-auto max-w-md space-y-3">
            <ToggleField label="Lock my answers" hint="The boxes become plain text that can't be changed in a PDF reader." checked={lock} onChange={setLock} />
            <SaveButton slug={slug} label="Download the filled form" make={make} />
          </div>
        </div>
      )}
    </WorkspaceCard>
  );
}

function FormInput({ field: f, scale, value, onChange }: { field: Field; scale: number; value: string | boolean | undefined; onChange: (v: string | boolean) => void }) {
  const box: CSSProperties = { left: f.box.x * scale, top: f.box.y * scale, width: f.box.w * scale, height: f.box.h * scale };
  const label = f.alternativeText || f.fieldName!;
  const cls = "absolute rounded-[2px] border border-primary/40 bg-[#e8f0fe] text-black outline-none focus:border-primary focus:bg-white focus:ring-2 focus:ring-primary/40 disabled:bg-transparent";
  if (f.checkBox || f.radioButton) {
    const on = f.checkBox ? Boolean(value) : value === f.buttonValue;
    return (
      <input
        type={f.checkBox ? "checkbox" : "radio"}
        name={f.fieldName}
        aria-label={f.radioButton ? `${label}: ${f.buttonValue}` : label}
        checked={on}
        disabled={f.readOnly}
        onChange={(e) => onChange(f.checkBox ? e.target.checked : (f.buttonValue ?? ""))}
        className="absolute cursor-pointer accent-[hsl(var(--primary))]"
        style={box}
      />
    );
  }
  const font = { fontSize: Math.max(9, Math.min((f.multiLine ? 11 : 13) * scale, f.box.h * scale * 0.72)) };
  if (f.fieldType === "Ch") {
    return (
      <select aria-label={label} value={String(value ?? "")} disabled={f.readOnly} onChange={(e) => onChange(e.target.value)} className={cls} style={{ ...box, ...font }}>
        <option value="" />
        {f.options?.map((o) => <option key={o.exportValue} value={o.exportValue}>{o.displayValue}</option>)}
      </select>
    );
  }
  if (f.fieldType !== "Tx") return null;
  const shared = {
    "aria-label": label, title: label, disabled: f.readOnly, maxLength: f.maxLen || undefined, value: String(value ?? ""),
    className: `${cls} px-1`, style: { ...box, ...font },
  };
  return f.multiLine ? (
    <textarea {...shared} className={`${shared.className} resize-none leading-tight`} onChange={(e) => onChange(e.target.value)} />
  ) : (
    <input {...shared} type="text" autoComplete="off" onChange={(e) => onChange(e.target.value)} />
  );
}
