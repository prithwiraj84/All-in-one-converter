"use client";

import { useEffect } from "react";

/** Registers the service worker that makes the site installable as an app and
 *  shows a friendly page when the device is offline. Production only, so local
 *  development never serves stale pages. */
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const register = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        /* installability is a bonus; never surface this */
      });
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, []);
  return null;
}
