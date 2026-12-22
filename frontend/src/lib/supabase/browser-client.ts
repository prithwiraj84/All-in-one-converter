import { createBrowserClient } from "@supabase/ssr";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./env";

/**
 * Browser-side Supabase client (one shared instance). Reads public env vars only.
 * Importing this file loads the whole library, so only the sign-in and dashboard
 * pages do. Everything else uses getClient() from ./client.
 */
export function createClient() {
  return createBrowserClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
}
