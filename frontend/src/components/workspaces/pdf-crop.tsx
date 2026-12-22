"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Crop } from "lucide-react";
import { baseName } from "@/lib/canvas";
import { pdfBlob } from "@/lib/docs/pdf-text";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/generators/generator-ui";
import { CropFrame, type CropBox } from "./crop-frame";
import { PdfPage, PdfStart, SaveButton, StartOver, usePdfFile, useWidth, WorkspaceCard } from "./workspace-ui";

const START: CropBox = { x: 0.06, y: 0.05, w: 0.88, h: 0.9 };

export function CropPdf({ slug }: { slug: string }) {
  const state = usePdfFile();
  const { pdf } = state;
  const [box, setBox] = useState(START);
  const [page, setPage] = useState(0);
  const [scope, setScope] = useState<"all" | "one">("all");
  const [area, width] = useWidth<HTMLDivElement>();
  useEffect(() => {
    setBox(START);
    setPage(0);
  }, [pdf]);

  async function make() {
    const { PDFDocument } = await import("pdf-lib");
    const out = await PDFDocument.load(await pdf!.file.arrayBuffer());
    for (let i = 0; i < out.getPageCount(); i++) {
      if (scope === "one" && i !== page) continue;
      const view = (await pdf!.doc.getPage(i + 1)).getViewport({ scale: 1 });
      // Two opposite corners, in the file's own coordinates (handles turned pages).
      const [ax, ay] = view.convertToPdfPoint(box.x * view.width, box.y * view.height) as number[];
      const [bx, by] = view.convertToPdfPoint((box.x + box.w) * view.width, (box.y + box.h) * view.height) as number[];
      const crop = [Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay)] as const;
      const p = out.getPage(i);
      p.setCropBox(...crop);
      p.setTrimBox(...crop);
      p.setBleedBox(...crop);
      p.setArtBox(...crop);
    }
    return { blob: pdfBlob(await out.save()), filename: `${baseName(pdf!.file.name)}-cropped.pdf` };
  }

  const size = pdf?.sizes[page];
  // Leave room so a tall page and the controls fit on one screen.
  const shown = size ? Math.min(width, 620, (720 * size.w) / size.h) : 0;
  return (
    <WorkspaceCard slug={slug} icon={Crop} title="Crop PDF" description={pdf ? pdf.file.name : "Trim margins or keep one part of the page"} actions={pdf && <StartOver onClick={state.close} />}>
      {!pdf || !size ? (
        <PdfStart slug={slug} title="Crop PDF" state={state} />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div ref={area} className="flex justify-center rounded-xl bg-surface py-4">
            {shown > 0 && (
              <CropFrame box={box} onChange={setBox} picture={size.w / size.h} className="shadow-md">
                <PdfPage key={page} doc={pdf.doc} index={page} size={size} width={shown} />
              </CropFrame>
            )}
          </div>
          <div className="space-y-4">
            {pdf.sizes.length > 1 && (
              <>
                <div className="flex items-center justify-between">
                  <Button variant="outline" size="icon" aria-label="Previous page" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft /></Button>
                  <span className="text-sm font-medium">Page {page + 1} of {pdf.sizes.length}</span>
                  <Button variant="outline" size="icon" aria-label="Next page" disabled={page === pdf.sizes.length - 1} onClick={() => setPage(page + 1)}><ChevronRight /></Button>
                </div>
                <Segmented className="w-full" value={scope} onChange={setScope} options={[{ value: "all", label: "All pages" }, { value: "one", label: "This page" }]} />
              </>
            )}
            <p className="text-sm text-muted-foreground">
              New size: <strong className="text-foreground">{Math.round((size.w * box.w * 25.4) / 72)} × {Math.round((size.h * box.h * 25.4) / 72)} mm</strong>
            </p>
            <Button variant="outline" size="sm" onClick={() => setBox({ x: 0, y: 0, w: 1, h: 1 })}>Select the whole page</Button>
            <SaveButton slug={slug} label="Download PDF" make={make} />
          </div>
        </div>
      )}
    </WorkspaceCard>
  );
}
