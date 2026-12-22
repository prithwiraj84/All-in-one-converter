"use client";

import { useEffect, useState } from "react";
import { Smartphone, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { InstallAppButton, useInstallState } from "./install-app-button";

const KEY = "aio-install-card-closed";

/** Suggests the app on phones that can install it. Closing it is remembered. */
export function InstallCard({ className }: { className?: string }) {
  const state = useInstallState();
  const [closed, setClosed] = useState(true);
  useEffect(() => {
    try {
      setClosed(localStorage.getItem(KEY) === "1");
    } catch {
      setClosed(false);
    }
  }, []);
  if (closed || (state !== "prompt" && state !== "ios")) return null;

  function close() {
    setClosed(true);
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* storage blocked */
    }
  }

  return (
    <div className={cn("flex items-center gap-3 rounded-2xl border border-border bg-white/90 p-3 text-left shadow-card", className)}>
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
        <Smartphone className="h-5 w-5" />
      </span>
      <p className="min-w-0 flex-1 text-sm">
        <span className="block font-semibold">Get the app</span>
        <span className="block text-muted-foreground">Opens from your home screen.</span>
      </p>
      <InstallAppButton variant="default" />
      <button type="button" onClick={close} aria-label="Close" className="-mr-1 grid h-10 w-8 shrink-0 place-items-center text-muted-foreground">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
