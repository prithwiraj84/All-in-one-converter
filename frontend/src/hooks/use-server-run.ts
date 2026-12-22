"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { runTool } from "@/lib/api";
import { formatBytes } from "@/lib/utils";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type { Tool } from "@/lib/tools-registry";
import type { JobResult } from "@/lib/types";
import { usePlan } from "./use-plan";

export async function accessToken(): Promise<string | undefined> {
  if (!isSupabaseConfigured()) return undefined;
  try {
    return (await createClient().auth.getSession()).data.session?.access_token;
  } catch {
    return undefined; // tools can be tried without an account
  }
}

/** For workspaces: send files to the server under the same plan limits as the upload form. */
export function useServerRun() {
  const { limits, tasksToday, loggedIn, ready, bumpTasks } = usePlan();
  const [busy, setBusy] = useState(false);

  const run = useCallback(
    async (tool: Pick<Tool, "slug" | "endpoint">, files: File[], options: Record<string, string | number | boolean> = {}): Promise<JobResult | null> => {
      if (loggedIn && !ready) {
        toast.message("One moment, your plan is still loading…");
        return null;
      }
      const big = files.find((f) => f.size > limits.maxFileBytes);
      if (big) {
        toast.error(`“${big.name}” is ${formatBytes(big.size)}. The ${limits.label} plan allows ${formatBytes(limits.maxFileBytes)} per file.`);
        return null;
      }
      if (loggedIn && Number.isFinite(limits.dailyTasks) && tasksToday >= limits.dailyTasks) {
        toast.error(`You've used all ${limits.dailyTasks} of today's tasks on the ${limits.label} plan. Upgrade your plan for more.`);
        return null;
      }
      setBusy(true);
      try {
        const result = await runTool({ endpoint: tool.endpoint, files, options, token: await accessToken(), toolSlug: tool.slug });
        if (result.status === "failed") throw new Error(result.error ?? "Processing failed.");
        if (loggedIn) bumpTasks();
        return result;
      } catch (err) {
        toast.error((err as Error).message);
        return null;
      } finally {
        setBusy(false);
      }
    },
    [limits, tasksToday, loggedIn, ready, bumpTasks],
  );

  return { run, busy };
}
