import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./supabase/env";
import { DEFAULT_PLANS, PLANS_TAG, normalizePlans, type CatalogPlan } from "./plan-catalog";

/**
 * Server-side read of the plan catalog (public: prices and limits). Cached for
 * 5 minutes and refreshed right away when an admin edits a plan. Never throws:
 * falls back to the built-in plans if Supabase is unreachable or the table is
 * missing.
 */
export async function getPlanCatalog(): Promise<CatalogPlan[]> {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) return DEFAULT_PLANS;
  const headers: Record<string, string> = { apikey: SUPABASE_PUBLISHABLE_KEY };
  if (!SUPABASE_PUBLISHABLE_KEY.startsWith("sb_")) headers.Authorization = `Bearer ${SUPABASE_PUBLISHABLE_KEY}`;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/plans?select=*&order=sort_order.asc`, {
      headers,
      next: { revalidate: 300, tags: [PLANS_TAG] },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return DEFAULT_PLANS;
    return normalizePlans((await res.json()) as Partial<CatalogPlan>[]);
  } catch {
    return DEFAULT_PLANS;
  }
}
