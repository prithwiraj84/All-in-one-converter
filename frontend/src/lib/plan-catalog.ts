/**
 * Plan catalog shared by the website and the admin panel. Plans and all their
 * limits are edited in Admin Panel → Plans and stored in the Supabase `plans`
 * table; these built-ins (identical to the backend's) are used until it exists.
 * Safe to import from client and server code.
 */

export interface CatalogPlan {
  key: string;
  name: string;
  description: string;
  /** Price per period in paise (₹1 = 100). 0 = free. */
  price: number;
  period_days: number;
  max_file_mb: number;
  storage_mb: number;
  /** Conversions per day; null = unlimited. */
  daily_tasks: number | null;
  retention_minutes: number;
  show_ads: boolean;
  api_access: boolean;
  team_access: boolean;
  /** Bullet lines on the pricing card. */
  features: string[];
  cta: string;
  /** e.g. "Most popular" — a plan with a badge is highlighted. */
  badge: string;
  visible: boolean;
  purchasable: boolean;
  sort_order: number;
  /** Plan to compare with for a "Save X%" badge (e.g. a yearly plan → its monthly plan). */
  compare_to?: string | null;
}

export const FREE_PLAN = "free";
export const PLANS_TAG = "plans";

export const DEFAULT_PLANS: CatalogPlan[] = [
  {
    key: "free", name: "Free", description: "Everything you need for everyday file tasks.",
    price: 0, period_days: 30, max_file_mb: 10, storage_mb: 100, daily_tasks: 5, retention_minutes: 60,
    show_ads: true, api_access: false, team_access: false,
    features: [
      "Access to all 100+ tools", "Up to 10 MB per file", "100 MB total storage",
      "5 conversions per day", "Files auto-delete after 60 min", "Ad-supported",
    ],
    cta: "Start Free", badge: "", visible: true, purchasable: false, sort_order: 0,
  },
  {
    key: "pro", name: "Pro", description: "For professionals who convert files every day.",
    price: 9900, period_days: 30, max_file_mb: 1024, storage_mb: 2048, daily_tasks: null, retention_minutes: 1440,
    show_ads: false, api_access: false, team_access: false,
    features: [
      "Everything in Free", "Up to 1 GB per file", "2 GB total storage", "Unlimited conversions",
      "Files kept for 1 day", "No ads, ever",
    ],
    cta: "Upgrade to Pro", badge: "Most popular", visible: true, purchasable: true, sort_order: 1,
  },
  {
    key: "business", name: "Business", description: "For teams that need scale, an API and shared access.",
    price: 49900, period_days: 30, max_file_mb: 5120, storage_mb: 20480, daily_tasks: null, retention_minutes: 1440,
    show_ads: false, api_access: true, team_access: true,
    features: [
      "Everything in Pro", "20 GB total storage", "Team workspaces & roles", "REST API access",
      "Priority email support", "Custom limits & volume pricing",
    ],
    cta: "Upgrade to Business", badge: "", visible: true, purchasable: true, sort_order: 2,
  },
];

const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

/** Fill gaps and sort, so a partial or odd row can never break a page. */
export function normalizePlans(rows: Partial<CatalogPlan>[] | null | undefined): CatalogPlan[] {
  if (!rows || rows.length === 0) return DEFAULT_PLANS;
  const out = rows
    .filter((r): r is Partial<CatalogPlan> & { key: string } => typeof r?.key === "string" && r.key.length > 0)
    .map((r): CatalogPlan => {
      const price = Math.max(0, num(r.price, 0));
      return {
        key: r.key,
        name: r.name?.trim() || r.key,
        description: r.description ?? "",
        price,
        period_days: num(r.period_days, 30),
        max_file_mb: num(r.max_file_mb, 10),
        storage_mb: num(r.storage_mb, 100),
        daily_tasks: r.daily_tasks == null ? null : num(r.daily_tasks, 5),
        retention_minutes: num(r.retention_minutes, 60),
        show_ads: Boolean(r.show_ads),
        api_access: Boolean(r.api_access),
        team_access: Boolean(r.team_access),
        features: Array.isArray(r.features) ? r.features.filter((f) => typeof f === "string" && f.trim()) : [],
        cta: r.cta ?? "",
        badge: r.badge ?? "",
        visible: r.visible !== false,
        purchasable: Boolean(r.purchasable) && price > 0 && r.key !== FREE_PLAN,
        sort_order: num(r.sort_order, 0),
        compare_to: typeof r.compare_to === "string" && r.compare_to ? r.compare_to : null,
      };
    });
  if (!out.some((p) => p.key === FREE_PLAN)) out.unshift(DEFAULT_PLANS[0]);
  return out.sort((a, b) => a.sort_order - b.sort_order || a.price - b.price || a.key.localeCompare(b.key));
}

export function findPlan(plans: CatalogPlan[], key: string | null | undefined): CatalogPlan | undefined {
  return plans.find((p) => p.key === key);
}

/** The plan, or Free for unknown keys. */
export function resolvePlan(plans: CatalogPlan[], key: string | null | undefined): CatalogPlan {
  return findPlan(plans, key) ?? findPlan(plans, FREE_PLAN) ?? DEFAULT_PLANS[0];
}

/* ── formatting ─────────────────────────────────────────────── */
export function formatMb(mb: number): string {
  if (mb >= 1024 * 1024 && mb % (1024 * 1024) === 0) return `${mb / (1024 * 1024)} TB`;
  if (mb >= 1024 && mb % 1024 === 0) return `${mb / 1024} GB`;
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${mb} MB`;
}

export function formatMinutes(minutes: number): string {
  if (minutes > 0 && minutes % 1440 === 0) {
    const d = minutes / 1440;
    return `${d} day${d === 1 ? "" : "s"}`;
  }
  if (minutes > 0 && minutes % 60 === 0) {
    const h = minutes / 60;
    return `${h} hour${h === 1 ? "" : "s"}`;
  }
  return `${minutes} minutes`;
}

/** "month", "year", "week" or "30 days". */
export function periodLabel(days: number): string {
  if (days === 30 || days === 31) return "month";
  if (days === 365) return "year";
  if (days === 7) return "week";
  if (days === 1) return "day";
  return `${days} days`;
}

/** "₹99" — paise in, whole rupees when possible. */
export function formatRupees(paise: number): string {
  const rupees = paise / 100;
  return `₹${rupees.toLocaleString("en-IN", { maximumFractionDigits: Number.isInteger(rupees) ? 0 : 2 })}`;
}

/** "Save 17%" for a plan compared per day with the plan it's linked to, or null. */
export function savingsPercent(plan: CatalogPlan, plans: CatalogPlan[]): number | null {
  const other = plan.compare_to ? findPlan(plans, plan.compare_to) : undefined;
  if (!other || !other.price || !plan.price || !other.period_days || !plan.period_days) return null;
  const perDay = plan.price / plan.period_days;
  const otherPerDay = other.price / other.period_days;
  const pct = Math.round((1 - perDay / otherPerDay) * 100);
  return pct >= 1 ? pct : null;
}

/** Plain-language file deletion promise for the legal pages and FAQ. */
export function retentionSummary(plans: CatalogPlan[]): string {
  const free = resolvePlan(plans, FREE_PLAN).retention_minutes;
  const paid = plans.filter((p) => p.price > 0).map((p) => p.retention_minutes);
  const freeText = `${formatMinutes(free)} on the Free plan`;
  if (paid.length === 0) return `within ${formatMinutes(free)}`;
  const lo = Math.min(...paid);
  const hi = Math.max(...paid);
  return lo === hi
    ? `within ${freeText} and ${formatMinutes(lo)} on paid plans`
    : `within ${freeText} and between ${formatMinutes(lo)} and ${formatMinutes(hi)} on paid plans (shown on each plan)`;
}

/** The longest any plan keeps files (for "never longer than" promises). */
export function maxRetention(plans: CatalogPlan[]): number {
  return Math.max(...plans.map((p) => p.retention_minutes));
}
