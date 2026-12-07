"use client";

import { Sparkles } from "lucide-react";
import { UpgradeButton } from "@/components/upgrade-button";
import { usePlans } from "@/providers/plans-provider";
import { formatMb, type CatalogPlan } from "@/lib/plan-catalog";

/** The plan to suggest when upgrading: the one with a badge (e.g. "Most
 *  popular"), otherwise the first plan on sale. */
export function useFeaturedPlan(): CatalogPlan | null {
  const { plans } = usePlans();
  return plans.find((p) => p.purchasable && p.badge) ?? plans.find((p) => p.purchasable) ?? null;
}

/** "1 GB files, 2 GB storage, unlimited tasks" — from the plan's real limits. */
export function upgradePitch(p: CatalogPlan): string {
  const tasks = p.daily_tasks == null ? "unlimited tasks" : `${p.daily_tasks} tasks a day`;
  return `${formatMb(p.max_file_mb)} files, ${formatMb(p.storage_mb)} storage, ${tasks}`;
}

export function FeaturedUpgradeButton({ className }: { className?: string }) {
  const plan = useFeaturedPlan();
  if (!plan) return null;
  return (
    <UpgradeButton plan={plan.key} variant="gradient" className={className}>
      <Sparkles className="h-4 w-4" /> Upgrade to {plan.name} — {upgradePitch(plan)}
    </UpgradeButton>
  );
}
