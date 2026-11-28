"use client";

import * as React from "react";
import { Check, Download, PlusSquare, Share } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogClose,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { getInstallState, promptInstall, subscribeInstallState, type InstallState } from "@/lib/pwa-install";
import { useSiteSettings } from "@/providers/site-settings-provider";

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
      <Dialog open={iosOpen} onOpenChange={setIosOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add {site_name} to your Home Screen</DialogTitle>
            <DialogDescription>It opens like an app — no App Store needed. Takes 10 seconds.</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <ol className="space-y-4 text-sm text-slate-700">
              <li className="flex items-start gap-3">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-bold text-primary">1</span>
                <span>
                  Tap the <Share className="mx-0.5 inline h-4 w-4 -translate-y-0.5 text-primary" /> <b>Share</b> button in
                  Safari (bottom of the screen on iPhone, top on iPad).
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-bold text-primary">2</span>
                <span>
                  Scroll down and tap <PlusSquare className="mx-0.5 inline h-4 w-4 -translate-y-0.5 text-primary" />{" "}
                  <b>Add to Home Screen</b>.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-bold text-primary">3</span>
                <span>
                  Tap <b>Add</b>. The app icon appears on your Home Screen.
                </span>
              </li>
            </ol>
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button>Got it</Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
