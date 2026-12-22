import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for static assets and image files,
     * so the auth session is refreshed on every page navigation. The health
     * check is skipped too: the host calls it every few seconds.
     */
    "/((?!_next/static|_next/image|favicon.ico|healthz$|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
