"use client";

import { useEffect } from "react";
import { rememberTool } from "@/lib/recent-tools";

/** Puts this tool under "Recently used" on the app's home screen. Stays on the device. */
export function RememberTool({ slug }: { slug: string }) {
  useEffect(() => rememberTool(slug), [slug]);
  return null;
}
