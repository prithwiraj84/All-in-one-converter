import { NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { API_BASE } from "@/lib/api";
import { SITE_SETTINGS_TAG } from "@/lib/site-settings-shared";

/**
 * Called by the Admin Panel right after it saves the site settings or icon, so
 * the new name / icon / banner shows immediately instead of within 5 minutes.
 * The caller's session is checked against the backend's admin list first.
 */
export async function POST(req: Request) {
  const auth = req.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) {
    return NextResponse.json({ ok: false, detail: "Sign in required." }, { status: 401 });
  }
  let check: Response;
  try {
    check = await fetch(`${API_BASE}/api/admin/site`, {
      headers: { Authorization: auth },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    return NextResponse.json({ ok: false, detail: "Couldn't reach the backend." }, { status: 502 });
  }
  if (!check.ok) {
    return NextResponse.json({ ok: false, detail: "Admin access required." }, { status: 403 });
  }
  revalidateTag(SITE_SETTINGS_TAG);
  revalidatePath("/", "layout");
  return NextResponse.json({ ok: true });
}
