"use client";

import * as React from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

/* ── palette & formatting ───────────────────────────────────── */
/** Plan colors in catalog order; ads get their own warm color. */
export const SERIES_COLORS = ["#2563eb", "#7c3aed", "#0d9488", "#db2777", "#ea580c", "#4f46e5", "#0891b2"];
export const ADS_COLOR = "#f59e0b";

/** One fixed color per plan everywhere (Free is grey; paid plans follow catalog order). */
export function planColorMap(keys: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  let i = 0;
  for (const k of keys) out[k] = k === "free" ? "#94a3b8" : SERIES_COLORS[i++ % SERIES_COLORS.length];
  return out;
}

/** ₹ amounts in paise → "₹99.50", "₹26,413", "₹12.3k", "₹1.2L", "₹3.4Cr".
 *  Paise only show on small amounts. */
export function money(paise: number, compact = false): string {
  const r = paise / 100;
  if (!compact || Math.abs(r) < 1000) {
    const showPaise = !Number.isInteger(r) && Math.abs(r) < 1000;
    return `₹${(showPaise ? r : Math.round(r)).toLocaleString("en-IN", { maximumFractionDigits: showPaise ? 2 : 0 })}`;
  }
  const trim = (n: number) => (n >= 100 ? n.toFixed(0) : n.toFixed(1)).replace(/\.0$/, "");
  if (Math.abs(r) < 100_000) return `₹${trim(r / 1000)}k`;
  if (Math.abs(r) < 10_000_000) return `₹${trim(r / 100_000)}L`;
  return `₹${trim(r / 10_000_000)}Cr`;
}

export function percent(x: number, digits = 1): string {
  return `${(x * 100).toFixed(digits).replace(/\.0$/, "")}%`;
}

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * exp >= v) return m * exp;
  return 10 * exp;
}

function useWidth<T extends HTMLElement>(): [React.RefObject<T>, number] {
  const ref = React.useRef<T>(null);
  const [width, setWidth] = React.useState(0);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

/* ── change vs previous period ──────────────────────────────── */
export function DeltaBadge({ value, previous, invert = false }: { value: number; previous: number; invert?: boolean }) {
  if (previous === 0 && value === 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-xs font-medium text-slate-400">
        <Minus className="h-3 w-3" /> no change
      </span>
    );
  }
  if (previous === 0) {
    return <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-emerald-600">new</span>;
  }
  const change = (value - previous) / Math.abs(previous);
  const up = change >= 0;
  const good = invert ? !up : up;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-semibold", good ? "text-emerald-600" : "text-red-600")}>
      <Icon className="h-3.5 w-3.5" />
      {Math.abs(change) >= 10 ? `${Math.round(Math.abs(change))}×` : percent(Math.abs(change), 0)}
    </span>
  );
}

/* ── stacked bar chart ──────────────────────────────────────── */
export interface ChartSeries {
  key: string;
  label: string;
  color: string;
}

export interface ChartPoint {
  label: string;
  values: Record<string, number>;
}

/**
 * Responsive stacked bars with a hover / tap tooltip and arrow-key navigation.
 * Values are plain numbers; `format` turns them into labels (e.g. money).
 */
export function StackedBarChart({
  data,
  series,
  format,
  height = 260,
  emptyText = "No data for this period yet.",
  ariaLabel,
}: {
  data: ChartPoint[];
  series: ChartSeries[];
  format: (n: number, compact?: boolean) => string;
  height?: number;
  emptyText?: string;
  ariaLabel: string;
}) {
  const [wrapRef, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = React.useState<number | null>(null);
  const totals = data.map((d) => series.reduce((s, x) => s + (d.values[x.key] || 0), 0));
  const max = niceMax(Math.max(0, ...totals));
  const padL = 48;
  const padR = 8;
  const padT = 12;
  const padB = 26;
  const innerW = Math.max(0, width - padL - padR);
  const innerH = height - padT - padB;
  const slot = data.length ? innerW / data.length : 0;
  const barW = Math.max(2, Math.min(36, slot * 0.68));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const labelEvery = Math.max(1, Math.ceil(data.length / Math.max(1, Math.floor(innerW / 56))));
  const allZero = totals.every((t) => t === 0);

  function pick(clientX: number) {
    const el = wrapRef.current;
    if (!el || !slot) return;
    const x = clientX - el.getBoundingClientRect().left - padL;
    const i = Math.floor(x / slot);
    setActive(i >= 0 && i < data.length ? i : null);
  }

  const tip = active != null ? data[active] : null;
  const tipLeft = active != null ? padL + slot * active + slot / 2 : 0;

  return (
    <div
      ref={wrapRef}
      className="relative w-full select-none outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
      style={{ height }}
      role="img"
      aria-label={ariaLabel}
      tabIndex={0}
      onMouseMove={(e) => pick(e.clientX)}
      onMouseLeave={() => setActive(null)}
      onTouchStart={(e) => pick(e.touches[0].clientX)}
      onTouchMove={(e) => pick(e.touches[0].clientX)}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") setActive((a) => Math.min(data.length - 1, (a ?? -1) + 1));
        if (e.key === "ArrowLeft") setActive((a) => Math.max(0, (a ?? data.length) - 1));
        if (e.key === "Escape") setActive(null);
      }}
      onBlur={() => setActive(null)}
    >
      {width > 0 && (
        <svg width={width} height={height} className="block overflow-visible">
          {ticks.map((t) => {
            const y = padT + innerH - (t / max) * innerH;
            return (
              <g key={t}>
                <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="#e2e8f0" strokeDasharray={t === 0 ? undefined : "3 4"} />
                <text x={padL - 8} y={y + 4} textAnchor="end" className="fill-slate-400 text-[11px]">
                  {format(t, true)}
                </text>
              </g>
            );
          })}
          {data.map((d, i) => {
            const x = padL + slot * i + (slot - barW) / 2;
            let y = padT + innerH;
            return (
              <g key={d.label + i} opacity={active == null || active === i ? 1 : 0.45}>
                {active === i && (
                  <rect x={padL + slot * i} y={padT} width={slot} height={innerH} fill="#f1f5f9" rx={4} />
                )}
                {series.map((s, si) => {
                  const v = d.values[s.key] || 0;
                  if (!v) return null;
                  const h = Math.max(1, (v / max) * innerH);
                  y -= h;
                  const isTop = series.slice(si + 1).every((n) => !(d.values[n.key] || 0));
                  return (
                    <rect
                      key={s.key}
                      x={x}
                      y={y}
                      width={barW}
                      height={h}
                      fill={s.color}
                      rx={isTop ? Math.min(4, barW / 2) : 0}
                    />
                  );
                })}
              </g>
            );
          })}
          {data.map((d, i) =>
            i % labelEvery === 0 || i === data.length - 1 ? (
              <text
                key={`x${i}`}
                x={padL + slot * i + slot / 2}
                y={height - 8}
                textAnchor="middle"
                className="fill-slate-400 text-[11px]"
              >
                {i % labelEvery === 0 ? d.label : ""}
              </text>
            ) : null,
          )}
        </svg>
      )}
      {allZero && width > 0 && (
        <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-slate-400">{emptyText}</p>
      )}
      {tip && active != null && (
        <div
          className="pointer-events-none absolute top-1 z-10 min-w-[10rem] rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs shadow-lg backdrop-blur"
          style={{
            left: Math.min(Math.max(tipLeft, 80), width - 80),
            transform: "translateX(-50%)",
          }}
        >
          <p className="mb-1 font-semibold text-slate-900">{tip.label}</p>
          {(totals[active] ? series.filter((s) => tip.values[s.key]) : series).map((s) => (
            <p key={s.key} className="flex items-center justify-between gap-4 text-slate-600">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
                {s.label}
              </span>
              <span className="font-medium text-slate-900">{format(tip.values[s.key] || 0)}</span>
            </p>
          ))}
          {series.length > 1 && (
            <p className="mt-1 flex justify-between gap-4 border-t border-slate-100 pt-1 font-semibold text-slate-900">
              <span>Total</span>
              <span>{format(totals[active])}</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function Legend({ series }: { series: ChartSeries[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5">
      {series.map((s) => (
        <span key={s.key} className="inline-flex items-center gap-1.5 text-xs text-slate-600">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />
          {s.label}
        </span>
      ))}
    </div>
  );
}

/* ── horizontal bar list ────────────────────────────────────── */
export function BarList({
  items,
  format,
  empty = "Nothing yet.",
}: {
  items: { key: string; label: string; value: number; color?: string; sub?: string }[];
  format: (n: number) => string;
  empty?: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (!items.length) return <p className="py-6 text-center text-sm text-slate-400">{empty}</p>;
  return (
    <ul className="space-y-3">
      {items.map((i) => (
        <li key={i.key}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate font-medium text-slate-800">{i.label}</span>
            <span className="shrink-0 font-semibold text-slate-900">{format(i.value)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full transition-[width] duration-500"
              style={{ width: `${(i.value / max) * 100}%`, background: i.color ?? SERIES_COLORS[0] }}
            />
          </div>
          {i.sub && <p className="mt-1 text-xs text-slate-400">{i.sub}</p>}
        </li>
      ))}
    </ul>
  );
}

/* ── KPI card ───────────────────────────────────────────────── */
export function KpiCard({
  label,
  value,
  delta,
  invert,
  hint,
  icon: Icon,
  accent = "text-primary bg-primary/10",
}: {
  label: string;
  value: React.ReactNode;
  delta?: { value: number; previous: number };
  /** For numbers where going down is good (e.g. discounts given). */
  invert?: boolean;
  hint?: string;
  icon?: React.ComponentType<{ className?: string }>;
  accent?: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        {Icon && (
          <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg", accent)}>
            <Icon className="h-4 w-4" />
          </span>
        )}
      </div>
      <p className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-[1.7rem]">{value}</p>
      <div className="mt-1 flex min-h-5 flex-wrap items-center gap-x-1.5 text-xs text-slate-400">
        {delta && <DeltaBadge value={delta.value} previous={delta.previous} invert={invert} />}
        {hint && <span>{hint}</span>}
      </div>
    </div>
  );
}
