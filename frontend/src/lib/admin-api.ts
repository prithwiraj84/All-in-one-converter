import { API_BASE } from "./api";
import { sessionToken } from "./business-api";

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
  if (res.status === 401) throw new AdminError("Your session has expired — please sign in again.", 401);
  if (res.status === 403) throw new AdminError("This account doesn't have admin access.", 403);
  if (res.status === 404) {
    throw new AdminError("The admin panel is turned off. Set ADMIN_EMAILS on the backend to enable it.", 404);
  }
  if (!res.ok) throw new AdminError(`Request failed (${res.status}).`, res.status);
  return res.json() as Promise<T>;
}

export type PlanName = "free" | "pro" | "business";

/** Admin override of a user's plan. Paid plans get a `days`-long grant (default 365). */
export async function setUserPlan(
  userId: string,
  plan: PlanName,
  days?: number,
): Promise<{ ok: boolean; user_id: string; plan: string; pro_until: string | null }> {
  return adminFetch("/set-plan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user_id: userId, plan, days }),
  });
}
