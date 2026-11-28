/**
 * Supabase project URL + browser key. The new publishable key
 * (sb_publishable_…) replaces the legacy anon key, which Supabase retires in
 * early 2027; either works, and the publishable key wins when both are set.
 * Both env vars are referenced literally so Next.js inlines them at build time.
 */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

export const SUPABASE_PUBLISHABLE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
