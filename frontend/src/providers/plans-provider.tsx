"use client";

import * as React from "react";
import { DEFAULT_PLANS, findPlan, resolvePlan, type CatalogPlan } from "@/lib/plan-catalog";
import { setPlanCatalog } from "@/lib/plans";

const PlansContext = React.createContext<CatalogPlan[]>(DEFAULT_PLANS);

/** Makes the plan catalog (loaded once on the server) available to client
 *  components: limits, prices, features and plan names. */
export function PlansProvider({ value, children }: { value: CatalogPlan[]; children: React.ReactNode }) {
  setPlanCatalog(value); // keeps planLimits() in sync for non-React helpers
  return <PlansContext.Provider value={value}>{children}</PlansContext.Provider>;
}

export function usePlans() {
  const plans = React.useContext(PlansContext);
  return React.useMemo(
    () => ({
      plans,
      get: (key: string | null | undefined) => findPlan(plans, key),
      resolve: (key: string | null | undefined) => resolvePlan(plans, key),
    }),
    [plans],
  );
}
