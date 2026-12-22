"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Diff } from "lucide-react";
import type { Change } from "diff";
import { documentText, renderPage } from "@/lib/pdfjs";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Notice, Segmented, ToggleField } from "@/components/generators/generator-ui";
import { Busy, FileStart, friendly, readPdf, SaveButton, StartOver, WorkspaceCard, type OpenPdf } from "./workspace-ui";

type Side = "before" | "after";

export function ComparePdf({ slug }: { slug: string }) {
  const [files, setFiles] = useState<Partial<Record<Side, OpenPdf>>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [changes, setChanges] = useState<Change[] | null>(null);
  const [view, setView] = useState<"text" | "pages">("text");
  const { before, after } = files;
  const opened = useRef(files);
  opened.current = files;
  useEffect(() => () => Object.values(opened.current).forEach((f) => void f?.doc.destroy()), []);

  async function add(picked: File[]) {
    setLoading(true);
    setError(null);
    const next = { ...files };
    try {
      for (const file of picked.slice(0, 2)) {
        const side: Side = next.before ? "after" : "before";
        void next[side]?.doc.destroy();
        next[side] = await readPdf(file);
      }
    } catch (err) {
      setError(friendly(err));
    }
    setFiles(next);
    setLoading(false);
  }

  useEffect(() => {
    if (!before || !after) return;
    let cancelled = false;
    setChanges(null);
    void (async () => {
      const [a, b, { diffWordsWithSpace, diffLines }] = await Promise.all([documentText(before.doc), documentText(after.doc), import("diff")]);
      if (cancelled) return;
      const [x, y] = [a, b].map((pages) => pages.join("\n\n").replace(/[ \t]+/g, " "));
      if (!x.trim() && !y.trim()) {
        setChanges([]);
        setView("pages"); // two scans: only the pictures can be compared
        return;
      }
      // Very different documents take long word by word; fall back to whole lines.
      setChanges(diffWordsWithSpace(x, y, { timeout: 6000 }) ?? diffLines(x, y));
    })().catch((err) => !cancelled && setError(friendly(err)));
    return () => {
      cancelled = true;
    };
  }, [before, after]);

  const count = useMemo(() => {
    const words = (kind: "added" | "removed") => (changes ?? []).filter((c) => c[kind]).reduce((n, c) => n + (c.value.match(/\S+/g)?.length ?? 0), 0);
    return { added: words("added"), removed: words("removed") };
  }, [changes]);

  function reset() {
    Object.values(files).forEach((f) => void f?.doc.destroy());
    setFiles({});
    setChanges(null);
    setError(null);
    setView("text");
  }

  async function report() {
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const body = changes!.map((c) => (c.added ? `<ins>${esc(c.value)}</ins>` : c.removed ? `<del>${esc(c.value)}</del>` : esc(c.value))).join("");
    const html = `<!doctype html><meta charset="utf-8"><title>Comparison</title><style>body{font:15px/1.6 system-ui,sans-serif;max-width:50rem;margin:2rem auto;padding:0 1rem;color:#111827}pre{white-space:pre-wrap;font:inherit}ins{background:#bbf7d0;text-decoration:none}del{background:#fecaca}</style><h1>Comparison</h1><p>Before: ${esc(before!.file.name)}<br>After: ${esc(after!.file.name)}</p><p>${count.added} words added, ${count.removed} words removed</p><pre>${body}</pre>`;
    return { blob: new Blob([html], { type: "text/html" }), filename: "comparison.html" };
  }

  return (
    <WorkspaceCard slug={slug} icon={Diff} title="Compare PDFs" description={before && after ? `${before.file.name} → ${after.file.name}` : "Find every change between two versions"} actions={(before || after) && <StartOver onClick={reset} label="Start over" />}>
      <div className="space-y-5">
        {error && <Notice tone="error">{error}</Notice>}
        {loading ? (
          <Busy>Opening your PDF…</Busy>
        ) : !before || !after ? (
          <>
            <p className="text-center text-sm font-medium">{before ? `Now add the newer version of “${before.file.name}”` : "Add both PDFs, the older version first"}</p>
            <FileStart key={before ? "after" : "before"} slug={slug} title="Compare PDFs" accept={["application/pdf"]} multiple={!before} onFiles={(f) => void add(f)} note="Both files are opened in your browser. They are not uploaded." />
          </>
        ) : (
          <>
            <Segmented className="w-full max-w-sm" value={view} onChange={setView} options={[{ value: "text", label: "Words" }, { value: "pages", label: "Pages side by side" }]} />
            {view === "pages" ? (
              <PageCompare before={before} after={after} />
            ) : !changes ? (
              <Busy>Comparing…</Busy>
            ) : !changes.length ? (
              <Notice tone="info">These PDFs are scans, so there are no words to compare. Use “Pages side by side”, or run both through Searchable PDF (OCR) first.</Notice>
            ) : (
              <>
                <p className="text-sm font-medium" aria-live="polite">
                  {count.added || count.removed ? (
                    <><span className="rounded bg-green-200 px-1.5 text-green-950">{count.added} words added</span> <span className="rounded bg-red-200 px-1.5 text-red-950">{count.removed} words removed</span></>
                  ) : (
                    "The words in both files are the same."
                  )}
                </p>
                <TextDiff changes={changes} />
                <div className="mx-auto max-w-md"><SaveButton slug={slug} label="Download the report" make={report} /></div>
              </>
            )}
          </>
        )}
      </div>
    </WorkspaceCard>
  );
}

/** Long unchanged stretches are folded so the changes are easy to find. */
function TextDiff({ changes }: { changes: Change[] }) {
  const [open, setOpen] = useState<Set<number>>(new Set());
  return (
    <div className="max-h-[70vh] overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-border bg-white p-4 text-sm leading-relaxed text-slate-800">
      {changes.map((c, i) => {
        if (c.added) return <ins key={i} className="rounded-sm bg-green-200 text-green-950 no-underline">{c.value}</ins>;
        if (c.removed) return <del key={i} className="rounded-sm bg-red-200 text-red-950">{c.value}</del>;
        if (c.value.length < 700 || open.has(i)) return <span key={i}>{c.value}</span>;
        return (
          <span key={i}>
            {i > 0 && c.value.slice(0, 220)}
            <button type="button" onClick={() => setOpen((o) => new Set(o).add(i))} className="mx-1 rounded-md border border-border bg-surface px-2 py-0.5 text-xs font-medium text-primary">
              Show {(c.value.match(/\S+/g)?.length ?? 0).toLocaleString()} unchanged words
            </button>
            {i < changes.length - 1 && c.value.slice(-220)}
          </span>
        );
      })}
    </div>
  );
}

function PageCompare({ before, after }: { before: OpenPdf; after: OpenPdf }) {
  const [page, setPage] = useState(0);
  const [mark, setMark] = useState(true);
  const [changed, setChanged] = useState<number | null>(null);
  const left = useRef<HTMLCanvasElement>(null);
  const right = useRef<HTMLCanvasElement>(null);
  const total = Math.max(before.sizes.length, after.sizes.length);

  useEffect(() => {
    let cancelled = false;
    setChanged(null);
    void (async () => {
      const draw = async (f: OpenPdf) => (page < f.sizes.length ? renderPage(f.doc, page, 1100 / f.sizes[page].w) : null);
      const [a, b] = [await draw(before), await draw(after)];
      if (cancelled || !left.current || !right.current) return;
      let share: number | null = null;
      if (a && b) {
        const w = Math.min(a.width, b.width);
        const h = Math.min(a.height, b.height);
        const ctx = b.getContext("2d")!;
        const old = a.getContext("2d")!.getImageData(0, 0, w, h).data;
        const img = ctx.getImageData(0, 0, w, h);
        // Compare small squares, so faint edge differences between fonts don't count.
        const cell = 6;
        let hits = 0;
        const flagged: [number, number][] = [];
        for (let y = 0; y < h; y += cell) {
          for (let x = 0; x < w; x += cell) {
            let sum = 0;
            let n = 0;
            for (let yy = y; yy < Math.min(h, y + cell); yy++) {
              for (let xx = x; xx < Math.min(w, x + cell); xx++, n++) {
                const i = (yy * w + xx) * 4;
                sum += Math.abs(old[i] - img.data[i]) + Math.abs(old[i + 1] - img.data[i + 1]) + Math.abs(old[i + 2] - img.data[i + 2]);
              }
            }
            if (sum / (n * 3) > 18) {
              hits++;
              flagged.push([x, y]);
            }
          }
        }
        share = hits / ((w * h) / cell ** 2);
        if (mark) {
          ctx.fillStyle = "rgba(239,68,68,.35)";
          for (const [x, y] of flagged) ctx.fillRect(x, y, cell, cell);
        }
      }
      for (const [target, source] of [[left.current, a], [right.current, b]] as const) {
        target.width = source?.width ?? 1100;
        target.height = source?.height ?? 1500;
        if (source) target.getContext("2d")!.drawImage(source, 0, 0);
      }
      setChanged(share);
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [page, mark, before, after]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" size="icon" aria-label="Previous page" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft /></Button>
        <span className="text-sm font-medium">Page {page + 1} of {total}</span>
        <Button variant="outline" size="icon" aria-label="Next page" disabled={page === total - 1} onClick={() => setPage(page + 1)}><ChevronRight /></Button>
        <span className="text-sm text-muted-foreground" aria-live="polite">
          {changed === null ? "" : changed === 0 ? "This page looks the same." : `Differences on ${changed < 0.01 ? "less than 1" : Math.round(changed * 100)}% of this page.`}
        </span>
      </div>
      <ToggleField label="Mark the differences in red" checked={mark} onChange={setMark} />
      <div className="grid gap-4 md:grid-cols-2">
        {([["Before", before, left], ["After", after, right]] as const).map(([label, file, ref]) => (
          <figure key={label} className="space-y-2">
            <figcaption className="truncate text-xs font-semibold text-muted-foreground">{label}: {file.file.name}</figcaption>
            <canvas ref={ref} className={cn("w-full rounded-lg border border-border bg-white", page >= file.sizes.length && "opacity-30")} />
            {page >= file.sizes.length && <p className="text-xs text-muted-foreground">This file has no page {page + 1}.</p>}
          </figure>
        ))}
      </div>
    </div>
  );
}
