import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

/**
 * Redirect within this site. The Location is relative on purpose: behind a
 * hosting proxy (Render, Docker…) `request.url` holds the server's internal
 * address (e.g. https://0.0.0.0:10000), which a visitor can't open.
 */
function redirectTo(path: string) {
  return new NextResponse(null, { status: 307, headers: { Location: path } });
}

/** Only allow paths on this site, never another host ("//evil.com", "@evil.com"). */
function safePath(next: string | null): string {
  return next && /^\/(?![/\\])[^\\\s]*$/.test(next) ? next : "/dashboard";
}

/**
 * OAuth / magic-link callback handler.
 *
 * Supabase redirects here with a `code` query param after the user
 * authenticates. We exchange that code for a session (setting the auth
 * cookies) and then forward the user to `next` (default `/dashboard`).
 * Any failure sends the user back to `/login?error=auth`.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      return redirectTo(safePath(searchParams.get("next")));
    }
  }

  return redirectTo("/login?error=auth");
}
