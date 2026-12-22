import { revalidateTag } from "next/cache";

import { PLANS_TAG } from "@/lib/plan-catalog";
import { SITE_SETTINGS_TAG } from "@/lib/site-settings-shared";

export const dynamic = "force-dynamic";

let refreshed = false;

/**
 * Light health check for the host (Render) and the backend's keep-awake ping.
 *
 * Free hosts have no permanent disk, so every restart brings back the pages as
 * they were at build time — with old prices or site settings if an admin has
 * changed them since. The host calls this before it sends visitors here, so the
 * first call after a start marks that content as outdated.
 *
 * `commit` tells scripts/indexnow.mjs when a new version is live.
 */
export async function GET() {
  if (!refreshed) {
    refreshed = true;
    revalidateTag(SITE_SETTINGS_TAG);
    revalidateTag(PLANS_TAG);
  }
  return Response.json({ status: "ok", commit: process.env.RENDER_GIT_COMMIT ?? null }, { headers: { "Cache-Control": "no-store" } });
}
