"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { SubscriptionPlan } from "@/lib/types";
import { formatRetention, planLimits, type PlanLimits } from "@/lib/plans";
import { getClient } from "@/lib/supabase/client";
import { getMyPlan } from "@/lib/business-api";
import { startOfTodayISO } from "@/lib/conversions";
import { formatBytes } from "@/lib/utils";
import { currentUser, useUser } from "./use-user";

interface Usage {
  plan: SubscriptionPlan;
  /** Conversions already run today (for the daily quota). */
  tasksToday: number;
  /** Bytes of retained (non-expired) output currently stored. */
  storageUsed: number;
}

const GUEST: Usage = { plan: "free", tasksToday: 0, storageUsed: 0 };
/** Usage older than this is loaded again when another tool opens. */
const FRESH_MS = 30_000;
/** The longest an upload waits for the plan. */
const WAIT_MS = 3_000;

/* One copy for the whole page, so every component shares a single request and
   moving to another tool doesn't start again from nothing. */
let known: { userId: string; at: number; usage: Usage } | null = null;
let request: { userId: string; done: Promise<void> } | null = null;
const listeners = new Set<() => void>();

function save(next: typeof known) {
  known = next;
  listeners.forEach((l) => l());
}

async function fetchUsage(userId: string): Promise<Usage> {
  const supabase = await getClient();
  const [me, profile, tasks, files] = await Promise.all([
    // Effective plan (a team can upgrade it), with a profile fallback.
    getMyPlan().catch(() => null),
    supabase.from("profiles").select("plan").eq("id", userId).maybeSingle(),
    supabase.from("conversions").select("id", { count: "exact", head: true }).gte("created_at", startOfTodayISO()),
    supabase.from("files").select("size, expires_at"),
  ]);
  // Without the server's answer, "free" could still be a team member's plan.
  const plan = me?.plan ?? (profile.data?.plan === "free" ? null : profile.data?.plan);
  if (!plan) throw new Error("The plan couldn't be loaded.");
  const now = Date.now();
  return {
    plan: plan as SubscriptionPlan,
    tasksToday: tasks.count ?? 0,
    storageUsed: (files.data ?? [])
      .filter((f) => !f.expires_at || new Date(f.expires_at).getTime() > now)
      .reduce((sum, f) => sum + (f.size ?? 0), 0),
  };
}

/** Loads the plan unless it's already here or on its way. Never rejects: if it
 *  can't be loaded it stays unknown, and the server's own checks decide. */
function load(userId: string): Promise<void> {
  if (known?.userId === userId && Date.now() - known.at < FRESH_MS) return Promise.resolve();
  if (request?.userId === userId) return request.done;
  const mine = {
    userId,
    done: fetchUsage(userId)
      .then((usage) => {
        if (request === mine) save({ userId, at: Date.now(), usage });
      })
      .catch(() => {})
      .finally(() => {
        if (request === mine) request = null;
      }),
  };
  request = mine;
  return mine.done;
}

/** Count a finished server task now, before the next load. */
export function bumpTasks() {
  if (known) save({ ...known, usage: { ...known.usage, tasksToday: known.usage.tasksToday + 1 } });
}

function overLimit({ plan, tasksToday, storageUsed }: Usage, files: File[]): string | null {
  const limits = planLimits(plan);
  const big = files.find((f) => f.size > limits.maxFileBytes);
  if (big) {
    return `“${big.name}” is ${formatBytes(big.size)}. The ${limits.label} plan allows ${formatBytes(limits.maxFileBytes)} per file.`;
  }
  if (tasksToday >= limits.dailyTasks) {
    return `You've used all ${limits.dailyTasks} of today's tasks on the ${limits.label} plan. Upgrade your plan for more.`;
  }
  if (storageUsed + files.reduce((sum, f) => sum + f.size, 0) > limits.storageBytes) {
    return `This would go over your ${formatBytes(limits.storageBytes)} of storage on the ${limits.label} plan (${formatBytes(storageUsed)} already used). Files are deleted automatically after ${formatRetention(limits.retentionMinutes)}, or upgrade your plan.`;
  }
  return null;
}

/**
 * Why these files can't be sent on the visitor's plan, or null to go ahead.
 * Waits a moment for a plan that's still loading. After that the files are sent
 * anyway, because the server checks every limit itself. This check only saves
 * people from waiting for an upload that would be refused.
 */
export async function planProblem(files: File[]): Promise<string | null> {
  const check = async () => {
    const user = await currentUser();
    if (!user) return overLimit(GUEST, files);
    const answer = () => (known?.userId === user.id ? overLimit(known.usage, files) : null);
    if (known?.userId === user.id && !answer()) return null;
    await load(user.id); // not here yet, or a "no" that may be out of date
    return answer();
  };
  return Promise.race([check(), new Promise<null>((r) => setTimeout(() => r(null), WAIT_MS))]);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** The visitor's plan limits, for display. Free until `ready` says they're known. */
export function usePlan(): { limits: PlanLimits; ready: boolean } {
  const { user, loading } = useUser();
  const userId = user?.id;
  const current = useSyncExternalStore(subscribe, () => known, () => null);

  useEffect(() => {
    if (userId) void load(userId);
  }, [userId]);

  const usage = userId ? (current?.userId === userId ? current.usage : null) : GUEST;
  return { limits: planLimits(usage?.plan), ready: !loading && Boolean(usage) };
}
