"use client";

import { useEffect, useState } from "react";
import { getClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { getMyPlan } from "@/lib/business-api";
import { useUser } from "./use-user";

/**
 * The signed-in user's EFFECTIVE plan + expiry. Reads the backend
 * `/api/me/plan` (not `profiles.plan` directly) so a Free user who belongs to a
 * Business team correctly resolves to Business everywhere. `owner` is true only
 * for a paying owner (so member surfaces can hide billing/renew).
 */
export function useSubscription() {
  const { user, loading } = useUser();
  const userId = user?.id; // the user object changes on every session refresh
  const [plan, setPlan] = useState<string>("free");
  const [proUntil, setProUntil] = useState<string | null>(null);
  const [owner, setOwner] = useState(false);
  const [admin, setAdmin] = useState(false);
  const [features, setFeatures] = useState({ referrals: false, students: false, auto_renew: false });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!userId || !isSupabaseConfigured()) {
      setReady(true);
      return;
    }
    let cancelled = false;
    getMyPlan()
      .then((d) => {
        if (cancelled) return;
        setPlan(d.plan || "free");
        setProUntil(d.pro_until);
        setOwner(Boolean(d.owner));
        setAdmin(Boolean(d.admin));
        if (d.features) setFeatures(d.features);
        setReady(true);
      })
      .catch(async () => {
        // Backend unavailable → fall back to the user's own profile plan.
        try {
          const { data } = await (await getClient())
            .from("profiles")
            .select("plan, pro_until")
            .eq("id", userId)
            .maybeSingle();
          if (cancelled) return;
          setPlan((data?.plan as string | undefined) ?? "free");
          setProUntil((data?.pro_until as string | undefined) ?? null);
          setOwner(((data?.plan as string | undefined) ?? "free") !== "free");
        } finally {
          if (!cancelled) setReady(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [userId, loading]);

  return { plan, proUntil, owner, admin, features, ready, loggedIn: Boolean(user) };
}
