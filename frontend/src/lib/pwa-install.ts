/**
 * Tracks whether this site can be installed as an app on the current device.
 *
 * Chrome / Edge / Samsung Internet fire `beforeinstallprompt`; an inline
 * script in the root layout (PWA_EARLY_SCRIPT) catches it before React loads
 * and parks it on `window.__aioInstallPrompt`. iPhone/iPad Safari has no
 * prompt — people add the site from the Share menu, so we show instructions.
 */

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface Window {
    __aioInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

export type InstallState = "unavailable" | "prompt" | "ios" | "installed";

/** Runs in <head> before hydration so an early prompt event isn't missed. */
export const PWA_EARLY_SCRIPT = `window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__aioInstallPrompt=e;window.dispatchEvent(new Event("aio-install-change"));});window.addEventListener("appinstalled",function(){window.__aioInstallPrompt=null;window.dispatchEvent(new Event("aio-install-change"));});`;

function isStandalone(): boolean {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function getInstallState(): InstallState {
  if (typeof window === "undefined") return "unavailable";
  if (isStandalone()) return "installed";
  if (window.__aioInstallPrompt) return "prompt";
  if (isIos()) return "ios";
  return "unavailable";
}

export function subscribeInstallState(onChange: () => void): () => void {
  window.addEventListener("aio-install-change", onChange);
  const mq = window.matchMedia?.("(display-mode: standalone)");
  mq?.addEventListener?.("change", onChange);
  return () => {
    window.removeEventListener("aio-install-change", onChange);
    mq?.removeEventListener?.("change", onChange);
  };
}

/** Shows the browser's install dialog. Resolves true if the person installed. */
export async function promptInstall(): Promise<boolean> {
  const evt = window.__aioInstallPrompt;
  if (!evt) return false;
  await evt.prompt();
  const { outcome } = await evt.userChoice;
  // A prompt event can only be used once.
  window.__aioInstallPrompt = null;
  window.dispatchEvent(new Event("aio-install-change"));
  return outcome === "accepted";
}
