import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./env";

/** True when both public Supabase env vars are present. */
export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);
}

/** Is there a sign-in cookie in this browser? Lets signed-out visitors skip the
 *  Supabase library (about 60 KB) completely. */
export function hasSession(): boolean {
  return typeof document !== "undefined" && /(?:^|;\s*)sb-[^=;]+-auth-token/.test(document.cookie);
}

/** The browser client, loaded when it's first needed. */
export async function getClient() {
  return (await import("./browser-client")).createClient();
}

/** The signed-in person's access token, or undefined when nobody is signed in. */
export async function accessToken(): Promise<string | undefined> {
  if (!isSupabaseConfigured() || !hasSession()) return undefined;
  try {
    return (await (await getClient()).auth.getSession()).data.session?.access_token;
  } catch {
    return undefined; // tools can be tried without an account
  }
}
