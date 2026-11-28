import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./supabase/env";
import {
  DEFAULT_SITE_SETTINGS,
  SITE_SETTINGS_TAG,
  mergeSiteSettings,
  type SiteSettings,
} from "./site-settings-shared";

export * from "./site-settings-shared";

/**
 * Server-side read of the admin's website settings (name, icon, colors,
 * announcement). Cached for 5 minutes and refreshed straight away when an admin
 * saves (see /api/site-settings/revalidate). Never throws: if Supabase is
 * missing, slow or the table isn't created yet, the built-in defaults are used.
 */
export async function getSiteSettings(): Promise<SiteSettings> {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) return DEFAULT_SITE_SETTINGS;
  const headers: Record<string, string> = { apikey: SUPABASE_PUBLISHABLE_KEY };
  // Legacy anon keys are JWTs and also go in Authorization; new sb_ keys must not.
  if (!SUPABASE_PUBLISHABLE_KEY.startsWith("sb_")) headers.Authorization = `Bearer ${SUPABASE_PUBLISHABLE_KEY}`;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/site_settings?id=eq.1&select=data,updated_at`, {
      headers,
      next: { revalidate: 300, tags: [SITE_SETTINGS_TAG] },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return DEFAULT_SITE_SETTINGS;
    const rows = (await res.json()) as { data: Partial<SiteSettings>; updated_at: string }[];
    if (!rows.length) return DEFAULT_SITE_SETTINGS;
    return mergeSiteSettings({ ...rows[0].data, updated_at: rows[0].updated_at });
  } catch {
    return DEFAULT_SITE_SETTINGS;
  }
}
