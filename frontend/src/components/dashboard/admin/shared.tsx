"use client";

import * as React from "react";
import { AlertTriangle, Crown, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { adminApi } from "@/lib/admin-api";
import { usePlans } from "@/providers/plans-provider";

/* ── formatting ─────────────────────────────────────────────── */
export function fmtNum(n: number | null | undefined): string {
  return n == null ? "—" : n.toLocaleString();
}
export function fmtDate(s?: string | null): string {
  if (!s) return "—";
  return new Date(s).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}
export function fmtDateTime(s?: string | null): string {
  if (!s) return "—";
  return new Date(s).toLocaleString("en-US", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}
/** Amounts are stored in the smallest unit (paise / cents). */
export function fmtMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(amount / 100);
  } catch {
    return `${(amount / 100).toFixed(2)} ${currency}`;
  }
}

/* ── layout primitives ──────────────────────────────────────── */
export function Card({ title, children, actions }: { title: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-700">{title}</h3>
        {actions}
      </div>
      {children}
    </div>
  );
}

export function PlanBadge({ plan }: { plan: string }) {
  if (plan === "free") return <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Free</span>;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-brand-gradient px-2 py-0.5 text-xs font-semibold capitalize text-white">
      <Crown className="h-3 w-3" /> {plan}
    </span>
  );
}

const PILL = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  red: "bg-red-50 text-red-700 ring-red-600/20",
  amber: "bg-amber-50 text-amber-800 ring-amber-600/20",
  slate: "bg-slate-50 text-slate-600 ring-slate-500/20",
  blue: "bg-blue-50 text-blue-700 ring-blue-600/20",
} as const;

export function Pill({ tone = "slate", children }: { tone?: keyof typeof PILL; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium capitalize ring-1 ring-inset", PILL[tone])}>
      {children}
    </span>
  );
}

export function statusTone(status: string): keyof typeof PILL {
  if (["completed", "ready", "active", "accepted"].includes(status)) return "green";
  if (["failed", "deleted", "revoked"].includes(status)) return "red";
  if (["processing", "queued", "invited", "uploaded"].includes(status)) return "amber";
  return "slate";
}

/** Search box that reports its value 350 ms after the admin stops typing. */
export function SearchInput({
  placeholder,
  onSearch,
  className,
}: {
  placeholder: string;
  onSearch: (q: string) => void;
  className?: string;
}) {
  const [value, setValue] = React.useState("");
  const cb = React.useRef(onSearch);
  cb.current = onSearch;
  React.useEffect(() => {
    const t = setTimeout(() => cb.current(value.trim()), 350);
    return () => clearTimeout(t);
  }, [value]);
  return (
    <label className={cn("relative block", className)}>
      <span className="sr-only">{placeholder}</span>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        type="search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
        className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-base outline-none transition-colors placeholder:text-slate-400 focus:border-slate-900 sm:text-sm"
      />
    </label>
  );
}

/** Horizontal-scrolling table wrapper (tables stay readable on phones). */
export function TableShell({ children, minWidth = 720 }: { children: React.ReactNode; minWidth?: number }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <table className="w-full text-left text-sm" style={{ minWidth }}>
        {children}
      </table>
    </div>
  );
}

export function THead({ cols }: { cols: (string | { label: string; right?: boolean })[] }) {
  return (
    <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
      <tr>
        {cols.map((c) => {
          const col = typeof c === "string" ? { label: c } : c;
          return (
            <th key={col.label} className={cn("whitespace-nowrap px-4 py-3 font-medium", col.right && "text-right")}>
              {col.label}
            </th>
          );
        })}
      </tr>
    </thead>
  );
}

export function EmptyRow({ cols, loading, children }: { cols: number; loading?: boolean; children: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={cols} className="px-4 py-12 text-center text-slate-400">
        {loading ? (
          <span className="inline-flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </span>
        ) : (
          children
        )}
      </td>
    </tr>
  );
}

export function ErrorNote({ error }: { error: Error | null }) {
  if (!error) return null;
  return (
    <p className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error.message}
    </p>
  );
}

/* ── data loading ───────────────────────────────────────────── */
/** Loads a list and reloads when `deps` change. `reload()` refetches in place. */
export function useAdminData<T>(load: () => Promise<T>, deps: React.DependencyList) {
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<Error | null>(null);
  const [loading, setLoading] = React.useState(true);
  const loader = React.useRef(load);
  loader.current = load;
  const seq = React.useRef(0);

  const reload = React.useCallback(async () => {
    const id = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      const out = await loader.current();
      if (id === seq.current) setData(out);
    } catch (e) {
      if (id === seq.current) setError(e as Error);
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  React.useEffect(() => void reload(), deps);
  return { data, error, loading, reload, setData };
}

/* ── confirmation dialog ────────────────────────────────────── */
interface ConfirmOptions {
  title: string;
  description: React.ReactNode;
  confirmLabel?: string;
  destructive?: boolean;
  /** Runs when confirmed; the dialog shows a spinner and stays open until it settles. */
  action: () => Promise<unknown>;
}

/** `confirm({...})` opens a friendly "Are you sure?" dialog. Render `dialog` once. */
export function useConfirm() {
  const [opts, setOpts] = React.useState<ConfirmOptions | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const confirm = React.useCallback((o: ConfirmOptions) => {
    setError(null);
    setOpts(o);
  }, []);

  async function run() {
    if (!opts) return;
    setBusy(true);
    setError(null);
    try {
      await opts.action();
      setOpts(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const dialog = (
    <Dialog open={!!opts} onOpenChange={(open) => !open && !busy && setOpts(null)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{opts?.title}</DialogTitle>
          <DialogDescription asChild>
            <div>{opts?.description}</div>
          </DialogDescription>
        </DialogHeader>
        {error && (
          <DialogBody>
            <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>
          </DialogBody>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpts(null)} disabled={busy}>
            Cancel
          </Button>
          <Button variant={opts?.destructive ? "destructive" : "default"} onClick={run} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {opts?.confirmLabel ?? "Confirm"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  return { confirm, dialog };
}

/** Small labelled form field. */
export function Field({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  hint?: React.ReactNode;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium text-slate-800">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export interface PlanOption {
  key: string;
  name: string;
  price: number;
  period_days: number;
}

/** Every plan, fresh from the admin API (so just-created plans appear), with
 *  the site's catalog as an instant fallback. */
export function usePlanOptions(): PlanOption[] {
  const { plans } = usePlans();
  const [options, setOptions] = React.useState<PlanOption[]>(() =>
    plans.map(({ key, name, price, period_days }) => ({ key, name, price, period_days })),
  );
  React.useEffect(() => {
    let alive = true;
    adminApi
      .plans()
      .then((r) => alive && setOptions(r.plans.map(({ key, name, price, period_days }) => ({ key, name, price, period_days }))))
      .catch(() => {
        /* keep the fallback */
      });
    return () => {
      alive = false;
    };
  }, []);
  return options;
}

export const PLAN_DURATIONS = [
  { days: 30, label: "1 month" },
  { days: 90, label: "3 months" },
  { days: 365, label: "1 year" },
] as const;
