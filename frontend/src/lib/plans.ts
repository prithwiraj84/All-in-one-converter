import {
  DEFAULT_PLANS,
  formatMinutes,
  formatRupees,
  periodLabel,
  resolvePlan,
  type CatalogPlan,
} from "./plan-catalog";

const MB = 1024 * 1024;

/** Minutes a Free-plan file is retained (used for optimistic local records). */
export const RETENTION_MINUTES = 60;

export interface PlanLimits {
  label: string;
  /** Total retained storage allowed. */
  storageBytes: number;
  /** Largest single file that may be processed. */
  maxFileBytes: number;
  /** Conversions allowed per calendar day. `Infinity` = unlimited. */
  dailyTasks: number;
  /** Minutes a processed file is kept before auto-deletion. */
  retentionMinutes: number;
  /** Short price label for UI. */
  priceLabel: string;
}

/* The catalog the app is using right now. The root layout loads it from
   Supabase (Admin Panel → Plans) and PlansProvider sets it here, so helpers
   that aren't React components can read limits too. */
let catalog: CatalogPlan[] = DEFAULT_PLANS;

export function setPlanCatalog(plans: CatalogPlan[]): void {
  catalog = plans;
}

export function limitsFromPlan(p: CatalogPlan): PlanLimits {
  return {
    label: p.name,
    storageBytes: p.storage_mb * MB,
    maxFileBytes: p.max_file_mb * MB,
    dailyTasks: p.daily_tasks == null ? Infinity : p.daily_tasks,
    retentionMinutes: p.retention_minutes,
    priceLabel: p.price > 0 ? `${formatRupees(p.price)}/${periodLabel(p.period_days)}` : "Free",
  };
}

/** Limits for a plan, defaulting to Free for unknown/missing plans. Pass
 *  `plans` when you have a fresher list (e.g. on the server). */
export function planLimits(plan?: string | null, plans: CatalogPlan[] = catalog): PlanLimits {
  return limitsFromPlan(resolvePlan(plans, plan));
}

/** Render a task quota, showing "Unlimited" for the infinite tier. */
export function formatTaskQuota(n: number): string {
  return Number.isFinite(n) ? String(n) : "Unlimited";
}

/** Render a retention window: "1 day" / "3 hours" / "60 minutes". */
export function formatRetention(minutes: number): string {
  return formatMinutes(minutes);
}
