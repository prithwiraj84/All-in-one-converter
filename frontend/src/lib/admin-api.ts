import { API_BASE } from "./api";
import { sessionToken } from "./business-api";
import type { SiteSettings } from "./site-settings-shared";
import type { CatalogPlan } from "./plan-catalog";

export interface SystemStats {
  available: boolean;
  cpu_percent?: number;
  cpu_count?: number;
  load_avg?: number[] | null;
  memory_used?: number | null;
  memory_total?: number | null;
  memory_percent?: number | null;
  disk_used?: number | null;
  disk_total?: number | null;
  disk_percent?: number | null;
  process_memory?: number;
  uptime_seconds?: number;
  threads?: number;
}

export interface SupaSystem {
  available: boolean;
  cpus?: number;
  load1?: number | null;
  cpu_percent?: number | null;
  memory_used?: number | null;
  memory_total?: number | null;
  memory_percent?: number | null;
  disk_used?: number | null;
  disk_total?: number | null;
  disk_percent?: number | null;
  db_size?: number | null;
}

export interface OverviewResp {
  stats: {
    users: number | null;
    plans: Record<string, number | null>;
    conversions: number | null;
    conversions_today: number | null;
    files: number | null;
    storage_used: number | null;
  };
  system: SystemStats;
  supabase_system: SupaSystem | null;
  integrations: Record<string, boolean | string>;
  limits: Record<string, number | string>;
}

export interface AdminUser {
  id: string;
  email: string;
  name: string | null;
  plan: string;
  pro_until: string | null;
  created_at: string;
  conversions: number;
  last_active: string | null;
}

export interface ToolUse {
  tool: string;
  uses: number;
}

export interface LogEntry {
  ts: number;
  level: string;
  source: string;
  message: string;
}

export interface ObservabilityResp {
  sentry: {
    enabled: boolean;
    active: boolean;
    dsn_masked: string | null;
    environment: string;
    traces_sample_rate: number;
  };
  metrics: {
    enabled: boolean;
    available?: boolean;
    reason?: string;
    endpoint?: string;
    total_requests?: number;
    by_status?: Record<string, number>;
    error_rate?: number;
    endpoints?: { handler: string; count: number; avg_ms: number }[];
  };
}

/** A failed admin request, carrying the HTTP status so the UI can tailor its message. */
export class AdminError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Turns a FastAPI error body into one readable sentence. */
async function errorMessage(res: Response): Promise<string | null> {
  try {
    const body = await res.json();
    const d = body?.detail;
    if (typeof d === "string") return d;
    if (Array.isArray(d) && d.length) {
      const first = d[0];
      const field = Array.isArray(first?.loc) ? first.loc[first.loc.length - 1] : null;
      const msg = String(first?.msg ?? "Invalid value").replace(/^Value error, /, "");
      return field && !/^(body|query|path)$/.test(String(field)) ? `${humanField(String(field))}: ${msg}` : msg;
    }
  } catch {
    /* not JSON */
  }
  return null;
}

function humanField(f: string): string {
  return f.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

/** Admin API call, authenticated with the signed-in user's session. The backend
 *  only allows users whose email is listed in ADMIN_EMAILS. */
export async function adminFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await sessionToken();
  const res = await fetch(`${API_BASE}/api/admin${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      ...(init?.headers || {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (res.ok) return res.json() as Promise<T>;
  const detail = await errorMessage(res);
  if (res.status === 401) throw new AdminError("Your session has expired — please sign in again.", 401);
  // A bare "Not found" is the disabled panel; anything else is a missing record.
  if (res.status === 404 && (!detail || detail === "Not found")) {
    throw new AdminError("The admin panel is turned off. Set ADMIN_EMAILS on the backend to enable it.", 404);
  }
  if (res.status === 403) throw new AdminError(detail || "This account doesn't have admin access.", 403);
  throw new AdminError(detail || `Request failed (${res.status}).`, res.status);
}

function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  return adminFetch<T>(path, {
    method,
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
}

function query(params: Record<string, string | number | null | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== "") qs.set(k, String(v));
  const out = qs.toString();
  return out ? `?${out}` : "";
}

/** A plan key from Admin Panel → Plans ("free", "pro", or one you created). */
export type PlanName = string;

/* ── records ──────────────────────────────────────────────────── */
export interface FileRow {
  id: string;
  user_id: string;
  user_email: string | null;
  filename: string;
  size: number;
  type: string | null;
  tool?: string | null;
  status: string;
  created_at: string;
  expires_at: string | null;
}

export interface ConversionRow {
  id: string;
  user_id: string;
  user_email?: string | null;
  tool: string;
  source_file: string | null;
  output_file?: string | null;
  status: string;
  error?: string | null;
  created_at: string;
}

export interface PaymentRow {
  id: string;
  order_id: string;
  /** null once the customer's account was deleted (records are kept for tax law). */
  user_id: string | null;
  user_email?: string | null;
  plan: string;
  amount: number;
  currency: string;
  created_at: string;
  /** Coupon used for this payment, if any. */
  coupon_code?: string | null;
  discount_amount?: number;
}

export type CouponStatus = "active" | "paused" | "scheduled" | "expired" | "used_up";

/** Everything an admin can set on a coupon. Amounts are in paise (₹1 = 100). */
export interface CouponInput {
  code: string;
  description: string;
  discount_type: "percent" | "fixed";
  discount_value: number;
  max_discount: number | null;
  plans: string[];
  starts_at: string | null;
  expires_at: string | null;
  max_redemptions: number | null;
  max_per_user: number | null;
  first_purchase_only: boolean;
  allowed_emails: string[];
  auto_apply: boolean;
  active: boolean;
  /** Only verified students can use it. */
  students_only: boolean;
}

export interface CouponRow extends CouponInput {
  id: string;
  created_at: string;
  updated_at: string;
  uses: number;
  discount_total: number;
  revenue: number;
  status: CouponStatus;
}

export interface RedemptionRow {
  id: string;
  code: string;
  user_id: string | null;
  user_email: string | null;
  payment_id: string;
  plan: string;
  original_amount: number;
  discount_amount: number;
  final_amount: number;
  currency: string;
  created_at: string;
}

export interface AdminPlan extends CatalogPlan {
  /** People on this plan right now (expired paid plans count as Free). */
  subscribers: number;
  created_at?: string;
  updated_at?: string;
}

export type PlanInput = Omit<CatalogPlan, "key"> & { key?: string };

export interface Delta {
  value: number;
  previous: number;
}

export type RevenueRange = "7d" | "30d" | "90d" | "12m";

export interface RevenueReport {
  range: RevenueRange;
  granularity: "day" | "month";
  currency: string;
  start: string;
  end: string;
  plans: { key: string; name: string }[];
  series: { key: string; label: string; plans: Record<string, number>; ads: number; orders: number; signups: number }[];
  kpis: {
    revenue: Delta;
    plan_revenue: Delta;
    ad_revenue: Delta;
    orders: Delta;
    avg_order: Delta;
    new_customers: Delta;
    signups: Delta;
    conversion_rate: Delta;
    discount: Delta;
    free_activations: Delta;
  };
  funnel: { signups: number; paid: number };
  customers: { total_users: number; paying_now: number; rate: number };
  by_plan: { key: string; name: string; revenue: number; orders: number }[];
  coupons: { code: string; uses: number; revenue: number; discount: number }[];
  recent: (PaymentRow & { user_email?: string | null })[];
  ads: { adsense_api: boolean; entries: number; last_sync?: string | null };
}

export interface AdRevenueEntry {
  id: string;
  period_start: string;
  period_end: string;
  amount: number;
  currency: string;
  source: "manual" | "adsense";
  note: string;
  created_at: string;
}

export interface AdRevenueInput {
  period_start: string;
  period_end: string;
  amount: number;
  note: string;
}

export interface BillingSettings {
  legal_name: string;
  address: string;
  state: string;
  gstin: string;
  pan: string;
  sac: string;
  gst_rate: number;
  invoice_prefix: string;
  email: string;
  phone: string;
}

export interface AdminInvoice {
  number: string;
  payment_id: string;
  user_id: string | null;
  issued_at: string;
  buyer: { name?: string | null; email?: string | null; company?: string; gstin?: string };
  plan: string;
  amount: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  gst_rate: number;
  currency: string;
}

export interface AutoRenewRow {
  user_id: string;
  user_email: string | null;
  plan: string;
  status: string;
  auto_renew: boolean;
  razorpay_subscription_id: string;
  created_at: string;
}

export interface ReferralSettings {
  enabled: boolean;
  reward_plan: string;
  friend_days: number;
  referrer_days: number;
  trigger: "signup" | "purchase";
  monthly_cap: number;
  max_account_age_hours: number;
}

export interface ReferralRow {
  id: string;
  referrer_id: string | null;
  referrer_email: string | null;
  referred_id: string;
  referred_email: string | null;
  status: "pending" | "rewarded" | "rejected";
  reason: string;
  referrer_days: number;
  friend_days: number;
  created_at: string;
  rewarded_at: string | null;
}

export interface StudentSettings {
  enabled: boolean;
  domains: string[];
  valid_months: number;
  /** Plan given free while verified ("" = none, coupons only). */
  free_plan: string;
}

export interface StudentRow {
  id: string;
  email: string;
  name: string | null;
  student_email: string;
  student_until: string | null;
  plan: string;
}

export interface EmailStatus {
  provider: "resend" | "smtp" | null;
  fallback_smtp: boolean;
  sender: string;
  sender_domain: string | null;
  ready: boolean;
  problems: string[];
}

export interface EmailTestResult {
  sent: boolean;
  to: string;
  seconds: number;
  error: string | null;
  hint: string | null;
  status: EmailStatus;
}

export interface FeedbackSummary {
  days: number;
  total: number;
  tools: { tool: string; up: number; down: number; total: number; satisfaction: number; reasons: Record<string, number> }[];
  comments: { tool: string; rating: number; reason: string; comment: string; user_email?: string | null; created_at: string }[];
}

export interface TeamMemberRow {
  id: string;
  team_id: string;
  email: string;
  role: string;
  status: string;
  created_at: string;
}

export interface TeamRow {
  id: string;
  name: string;
  owner_id: string;
  owner_email: string | null;
  created_at: string;
  members: TeamMemberRow[];
}

export interface ApiKeyRow {
  id: string;
  user_id: string;
  user_email: string | null;
  name: string;
  key_prefix: string;
  last_used_at: string | null;
  revoked: boolean;
  created_at: string;
}

export interface UserDetail {
  profile: AdminUser & { avatar_url?: string | null; updated_at?: string };
  conversions: ConversionRow[];
  files: FileRow[];
  payments: PaymentRow[];
}

export interface NewUser {
  email: string;
  name?: string;
  password?: string;
  plan: PlanName;
  days?: number;
}

export interface UserChanges {
  name?: string;
  email?: string;
  plan?: PlanName;
  days?: number;
}

/* ── calls ────────────────────────────────────────────────────── */
export const adminApi = {
  users: (q?: string, plan?: string) => adminFetch<{ users: AdminUser[] }>(`/users${query({ q, plan })}`),
  user: (id: string) => adminFetch<UserDetail>(`/users/${id}`),
  createUser: (body: NewUser) => send<{ id: string; email: string; invited: boolean }>("POST", "/users", body),
  updateUser: (id: string, body: UserChanges) => send<AdminUser>("PATCH", `/users/${id}`, body),
  deleteUser: (id: string) => send<{ ok: true }>("DELETE", `/users/${id}`),

  files: (q?: string) => adminFetch<{ files: FileRow[] }>(`/files${query({ q })}`),
  deleteFile: (id: string) => send<{ ok: true }>("DELETE", `/files/${id}`),
  deleteExpiredFiles: () => send<{ deleted: number }>("DELETE", "/files/expired"),
  conversions: (q?: string) => adminFetch<{ conversions: ConversionRow[] }>(`/conversions${query({ q })}`),
  deleteConversion: (id: string) => send<{ ok: true }>("DELETE", `/conversions/${id}`),

  teams: () => adminFetch<{ teams: TeamRow[] }>("/teams"),
  renameTeam: (id: string, name: string) => send<{ ok: true }>("PATCH", `/teams/${id}`, { name }),
  deleteTeam: (id: string) => send<{ ok: true }>("DELETE", `/teams/${id}`),
  removeMember: (teamId: string, memberId: string) =>
    send<{ ok: true }>("DELETE", `/teams/${teamId}/members/${memberId}`),

  apiKeys: (q?: string) => adminFetch<{ keys: ApiKeyRow[] }>(`/api-keys${query({ q })}`),
  revokeKey: (id: string) => send<{ ok: true }>("POST", `/api-keys/${id}/revoke`),
  deleteKey: (id: string) => send<{ ok: true }>("DELETE", `/api-keys/${id}`),

  payments: () => adminFetch<{ payments: PaymentRow[]; totals: Record<string, number> }>("/payments"),

  coupons: () =>
    adminFetch<{ coupons: CouponRow[]; prices: Record<string, number>; plan_names: Record<string, string> }>("/coupons"),
  createCoupon: (body: CouponInput) => send<CouponRow>("POST", "/coupons", body),
  updateCoupon: (id: string, body: Partial<CouponInput>) => send<CouponRow>("PATCH", `/coupons/${id}`, body),
  deleteCoupon: (id: string) => send<{ ok: true }>("DELETE", `/coupons/${id}`),
  couponRedemptions: (id: string) => adminFetch<{ redemptions: RedemptionRow[] }>(`/coupons/${id}/redemptions`),

  plans: () =>
    adminFetch<{ plans: AdminPlan[]; currency: string; server_max_upload_mb: number }>("/plans"),
  createPlan: (body: PlanInput & { key: string }) => send<CatalogPlan>("POST", "/plans", body),
  updatePlan: (key: string, body: Partial<PlanInput>) => send<CatalogPlan>("PATCH", `/plans/${key}`, body),
  deletePlan: (key: string) => send<{ ok: true }>("DELETE", `/plans/${key}`),
  reorderPlans: (keys: string[]) => send<{ ok: true }>("POST", "/plans/reorder", { keys }),

  revenue: (range: RevenueRange) => adminFetch<RevenueReport>(`/revenue${query({ range })}`),
  adRevenue: () =>
    adminFetch<{ entries: AdRevenueEntry[]; adsense: { configured: boolean; last_sync: string | null }; currency: string }>(
      "/ad-revenue",
    ),
  addAdRevenue: (body: AdRevenueInput) => send<AdRevenueEntry>("POST", "/ad-revenue", body),
  editAdRevenue: (id: string, body: AdRevenueInput) => send<AdRevenueEntry>("PATCH", `/ad-revenue/${id}`, body),
  deleteAdRevenue: (id: string) => send<{ ok: true }>("DELETE", `/ad-revenue/${id}`),
  syncAdsense: () => send<{ imported: number }>("POST", "/ad-revenue/sync"),

  billingSettings: () => adminFetch<{ settings: BillingSettings; states: Record<string, string> }>("/settings/billing"),
  saveBillingSettings: (body: BillingSettings) =>
    send<{ settings: BillingSettings; states: Record<string, string> }>("PUT", "/settings/billing", body),
  invoices: () => adminFetch<{ invoices: AdminInvoice[]; ready: boolean }>("/invoices"),
  autoRenew: () => adminFetch<{ subscriptions: AutoRenewRow[] }>("/subscriptions"),

  referrals: () =>
    adminFetch<{ settings: ReferralSettings; referrals: ReferralRow[]; plans: { key: string; name: string }[] }>("/referrals"),
  saveReferralSettings: (body: ReferralSettings) => send<{ settings: ReferralSettings }>("PUT", "/settings/referrals", body),
  rejectReferral: (id: string) => send<{ ok: true }>("POST", `/referrals/${id}/reject`),

  students: () =>
    adminFetch<{ settings: StudentSettings; students: StudentRow[]; plans: { key: string; name: string }[] }>("/students"),
  saveStudentSettings: (body: StudentSettings) => send<{ settings: StudentSettings }>("PUT", "/settings/students", body),
  revokeStudent: (userId: string) => send<{ ok: true }>("DELETE", `/students/${userId}`),

  feedback: (days = 90) => adminFetch<FeedbackSummary>(`/feedback${query({ days })}`),
  emailStatus: () => adminFetch<EmailStatus>("/email"),
  sendTestEmail: (to?: string) => send<EmailTestResult>("POST", "/email/test", { to: to || null }),

  site: () => adminFetch<SiteSettings>("/site"),
  saveSite: (body: Omit<SiteSettings, "icon" | "updated_at">) => send<SiteSettings>("PUT", "/site", body),
  uploadIcon: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return adminFetch<SiteSettings>("/site/icon", { method: "POST", body: form });
  },
  resetIcon: () => send<SiteSettings>("DELETE", "/site/icon"),
};

/** Download an admin-only file (e.g. an invoice PDF). */
export async function adminDownload(path: string, filename: string): Promise<void> {
  const token = await sessionToken();
  const res = await fetch(`${API_BASE}/api/admin${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) {
    const detail = await errorMessage(res);
    throw new AdminError(detail || `Download failed (${res.status}).`, res.status);
  }
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Ask the website to show freshly saved settings now (instead of within 5 min). */
export async function refreshLiveSite(): Promise<boolean> {
  try {
    const token = await sessionToken();
    const res = await fetch("/api/site-settings/revalidate", {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    return res.ok;
  } catch {
    return false;
  }
}
