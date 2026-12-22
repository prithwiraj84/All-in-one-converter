"use client";

import { useCallback, useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { ImagePlus, Loader2, Trash2, X, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { decodeImage, makeCanvas } from "@/lib/canvas";
import { openPdf, renderPage } from "@/lib/pdfjs";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { friendly, SaveButton, WorkspaceCard } from "./workspace-ui";

/** Form contents that survive a reload. Kept in this browser only. */
export function useDraft<T extends object>(key: string, empty: T) {
  const name = `aio-draft-${key}`;
  const blank = useRef(empty);
  const [data, setData] = useState<T>(() => {
    try {
      return { ...empty, ...JSON.parse(localStorage.getItem(name) ?? "{}") };
    } catch {
      return empty;
    }
  });
  const touched = useRef(false);
  const set = useCallback((change: Partial<T> | ((d: T) => Partial<T>)) => {
    touched.current = true;
    setData((d) => ({ ...d, ...(typeof change === "function" ? change(d) : change) }));
  }, []);

  useEffect(() => {
    if (!touched.current) return;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(name, JSON.stringify(data));
      } catch {
        /* storage is full or blocked: the form still works, it just isn't remembered */
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [data, name]);

  const clear = useCallback(() => {
    touched.current = false;
    localStorage.removeItem(name);
    setData(blank.current);
    toast.success("Your details were deleted from this device.");
  }, [name]);
  return { data, set, clear };
}

/** Form on the left, the real PDF on the right. */
export function DocMaker({
  slug, icon, title, description, build, version, filename, saveLabel, onClear, disabled, children, aside,
}: {
  slug: string;
  icon: LucideIcon;
  title: string;
  description: string;
  build: () => Promise<Blob>;
  /** Changes whenever the PDF would. */
  version: string;
  filename: string;
  saveLabel: string;
  onClear: () => void;
  disabled?: boolean;
  children: ReactNode;
  aside?: ReactNode;
}) {
  const [sure, setSure] = useState(false);
  return (
    <WorkspaceCard
      slug={slug} icon={icon} title={title} description={description}
      actions={
        <Button variant="outline" size="sm" onBlur={() => setSure(false)} onClick={() => { if (sure) onClear(); setSure(!sure); }}>
          <Trash2 /> {sure ? "Delete everything?" : "Clear"}
        </Button>
      }
    >
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,430px)]">
        <div className="min-w-0 space-y-7">{children}</div>
        <div className="min-w-0">
          <div className="space-y-4 lg:sticky lg:top-24">
            <Preview build={build} version={version} />
            {aside}
            <SaveButton slug={slug} label={saveLabel} disabled={disabled} make={async () => ({ blob: await build(), filename })} />
            <p className="text-center text-xs text-muted-foreground">Your details are saved in this browser only, so they are here next time. On a shared computer, press Clear when you finish.</p>
          </div>
        </div>
      </div>
    </WorkspaceCard>
  );
}

function Preview({ build, version }: { build: () => Promise<Blob>; version: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(build);
  latest.current = build;

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    const timer = window.setTimeout(async () => {
      try {
        const doc = await openPdf(await latest.current());
        const pages: HTMLCanvasElement[] = [];
        for (let i = 0; i < Math.min(doc.numPages, 6) && !cancelled; i++) {
          const canvas = await renderPage(doc, i, 1.6);
          canvas.className = "w-full border border-border bg-white shadow-sm";
          pages.push(canvas);
        }
        void doc.destroy();
        if (cancelled) return;
        host.current?.replaceChildren(...pages);
        setError(null);
      } catch (err) {
        console.error(err);
        if (!cancelled) setError(friendly(err));
      } finally {
        if (!cancelled) setBusy(false);
      }
    }, 450);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [version]);

  return (
    <div className="relative rounded-xl bg-surface p-3">
      <div ref={host} role="img" aria-label="Preview of your document" className={cn("max-h-[62vh] min-h-64 space-y-3 overflow-y-auto transition-opacity", busy && "opacity-60")} />
      {busy && <Loader2 className="absolute right-5 top-5 h-5 w-5 animate-spin text-primary" aria-label="Updating" />}
      {error && <p className="absolute inset-x-4 top-1/2 text-center text-sm text-destructive">{error}</p>}
    </div>
  );
}

export function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div>
        <h3 className="font-display text-sm font-semibold">{title}</h3>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

export function Field({
  id, label, value, onChange, hint, error, className, ...rest
}: { id: string; label: string; value: string; onChange: (v: string) => void; hint?: string; error?: string | false } & Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "id">) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} maxLength={200} onChange={(e) => onChange(e.target.value)} aria-invalid={Boolean(error)} aria-describedby={error || hint ? `${id}-note` : undefined} {...rest} />
      {(error || hint) && <p id={`${id}-note`} className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")}>{error || hint}</p>}
    </div>
  );
}

/** Keeps what is being typed ("12." or an empty box) while reporting a number. */
export function NumberField({ value, onChange, max = 1e10, ...rest }: { id: string; label: string; value: number; onChange: (n: number) => void; max?: number; hint?: string; className?: string; placeholder?: string }) {
  const [draft, setDraft] = useState(value ? String(value) : "");
  useEffect(() => {
    setDraft((d) => (Number(d) === value ? d : value ? String(value) : ""));
  }, [value]);
  return (
    <Field
      {...rest} value={draft} inputMode="decimal"
      onChange={(v) => {
        const clean = v.replace(/,/g, "");
        if (!/^\d*\.?\d*$/.test(clean) || Number(clean) > max) return;
        setDraft(clean);
        onChange(Number(clean) || 0);
      }}
    />
  );
}

export function AreaField({ id, label, value, onChange, rows = 3, hint, placeholder }: { id: string; label: string; value: string; onChange: (v: string) => void; rows?: number; hint?: string; placeholder?: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Textarea id={id} value={value} rows={rows} maxLength={4000} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className="min-h-0" />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** A logo, shrunk so that it fits in the saved draft. */
export function PictureField({ label, value, onChange }: { label: string; value: string; onChange: (dataUrl: string) => void }) {
  async function pick(file?: File) {
    if (!file) return;
    const bmp = await decodeImage(file);
    if (!bmp) return void toast.error("That picture couldn't be opened. Try a PNG or JPG.");
    const k = Math.min(1, 600 / Math.max(bmp.width, bmp.height));
    const { canvas, ctx } = makeCanvas(bmp.width * k, bmp.height * k);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    onChange(canvas.toDataURL("image/png"));
  }
  if (value) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-border bg-white p-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={value} alt={label} className="h-10 max-w-40 object-contain" />
        <Button variant="ghost" size="sm" className="ml-auto text-slate-600" onClick={() => onChange("")}><X /> Remove</Button>
      </div>
    );
  }
  return (
    <Button asChild variant="outline" className="w-full">
      <label className="cursor-pointer"><ImagePlus /> {label}<input type="file" accept="image/*" className="sr-only" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} /></label>
    </Button>
  );
}
