"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { Check, Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getInstallState, promptInstall, subscribeInstallState, type InstallState } from "@/lib/pwa-install";
import { useSiteSettings } from "@/providers/site-settings-provider";

const IosInstallDialog = dynamic(() => import("./ios-install-dialog").then((m) => m.IosInstallDialog), { ssr: false });

export function useInstallState(): InstallState {
  return React.useSyncExternalStore(subscribeInstallState, getInstallState, () => "unavailable" as InstallState);
}

/**
 * "Install app" button. On Chrome / Edge / Android it opens the browser's own
 * install dialog; on iPhone / iPad it explains Share → Add to Home Screen.
 * Renders nothing when the device can't install the site (or already has).
 */
export function InstallAppButton({
  className,
  variant = "outline",
  size = "sm",
  showInstalled = false,
}: {
  className?: string;
  variant?: "outline" | "gradient" | "ghost" | "default";
  size?: "sm" | "default" | "lg";
  /** Show an "Installed" note instead of nothing when already installed. */
  showInstalled?: boolean;
}) {
  const state = useInstallState();
  const { site_name } = useSiteSettings();
  const [iosOpen, setIosOpen] = React.useState(false);

  if (state === "installed") {
    return showInstalled ? (
      <span className={cn("inline-flex items-center gap-1.5 text-sm font-medium text-emerald-600", className)}>
        <Check className="h-4 w-4" /> Installed on this device
      </span>
    ) : null;
  }
  if (state === "unavailable") return null;

  async function onClick() {
    if (state === "ios") {
      setIosOpen(true);
      return;
    }
    if (await promptInstall()) toast.success(`${site_name} is installed — find it on your home screen or app list.`);
  }

  return (
    <>
      <Button type="button" variant={variant} size={size} className={className} onClick={onClick}>
        <Download className="h-4 w-4" /> Install app
      </Button>
      {iosOpen && <IosInstallDialog siteName={site_name} onClose={() => setIosOpen(false)} />}
    </>
  );
}
