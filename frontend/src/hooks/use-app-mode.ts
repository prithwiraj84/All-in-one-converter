"use client";

import { useSyncExternalStore } from "react";
import { isAppMode, subscribeInstallState } from "@/lib/pwa-install";

/** True when the site was opened from its home screen icon. */
export function useAppMode(): boolean {
  return useSyncExternalStore(subscribeInstallState, isAppMode, () => false);
}
