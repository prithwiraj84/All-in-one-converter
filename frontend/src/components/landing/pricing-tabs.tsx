"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/** Monthly / Yearly switch above the pricing cards (both grids are rendered
 *  on the server; this only shows one). */
export function PricingTabs({
  monthly,
  yearly,
  bestSaving,
}: {
  monthly: React.ReactNode;
  yearly: React.ReactNode;
  bestSaving: number | null;
}) {
  const [tab, setTab] = React.useState<"monthly" | "yearly">("monthly");
  return (
    <>
      <div className="mt-10 flex justify-center">
        <div role="tablist" aria-label="Billing period" className="inline-flex items-center gap-1 rounded-full border border-border bg-card p-1 shadow-sm">
          {(
            [
              ["monthly", "Monthly"],
              ["yearly", "Yearly"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cn(
                "inline-flex min-h-10 items-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors",
                tab === key ? "bg-brand-gradient text-white shadow-glow" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
              {key === "yearly" && bestSaving ? (
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[11px] font-bold",
                    tab === key ? "bg-white/25 text-white" : "bg-emerald-100 text-emerald-700",
                  )}
                >
                  Save up to {bestSaving}%
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>
      <div hidden={tab !== "monthly"}>{monthly}</div>
      <div hidden={tab !== "yearly"}>{yearly}</div>
    </>
  );
}
