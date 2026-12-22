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

/**
 * Runs in <head> before anything is drawn. It catches an early install event,
 * and marks the page with `data-app` when it was opened from the home screen
 * icon, so the app's own bars show from the first frame (Tailwind's `app:`
 * variant). iPhones keep the start address from the day the icon was added, so
 * an app that opens "/" is sent to its home screen here. The empty touch listener
 * makes Safari apply `:active` styles.
 */
export const PWA_EARLY_SCRIPT = `(function(){var c=function(){window.dispatchEvent(new Event("aio-install-change"))};window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__aioInstallPrompt=e;c()});window.addEventListener("appinstalled",function(){window.__aioInstallPrompt=null;c()});var d=document.documentElement,m=window.matchMedia&&matchMedia("(display-mode: standalone)");function a(){var on=!!(m&&m.matches)||navigator.standalone===true;if(on)d.setAttribute("data-app","");else d.removeAttribute("data-app");c();return on}if(a()&&location.pathname==="/"&&!location.hash)location.replace("/app"+location.search);if(m&&m.addEventListener)m.addEventListener("change",a);d.addEventListener("touchstart",function(){},{passive:true})})();`;

/** Is the site running as an installed app (not in a browser tab)? */
export function isAppMode(): boolean {
  return document.documentElement.hasAttribute("data-app");
}

function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function getInstallState(): InstallState {
  if (typeof window === "undefined") return "unavailable";
  if (isAppMode()) return "installed";
  if (window.__aioInstallPrompt) return "prompt";
  if (isIos()) return "ios";
  return "unavailable";
}

export function subscribeInstallState(onChange: () => void): () => void {
  window.addEventListener("aio-install-change", onChange);
  return () => window.removeEventListener("aio-install-change", onChange);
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
