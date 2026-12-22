"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { runTool } from "@/lib/api";
import { accessToken } from "@/lib/supabase/client";
import type { Tool } from "@/lib/tools-registry";
import type { JobResult } from "@/lib/types";
import { bumpTasks, planProblem } from "./use-plan";

/** For workspaces: send files to the server under the same plan limits as the upload form. */
export function useServerRun() {
  const [busy, setBusy] = useState(false);

  const run = useCallback(
    async (tool: Pick<Tool, "slug" | "endpoint">, files: File[], options: Record<string, string | number | boolean> = {}): Promise<JobResult | null> => {
      setBusy(true);
      try {
        const problem = await planProblem(files);
        if (problem) throw new Error(problem);
        const result = await runTool({ endpoint: tool.endpoint, files, options, token: await accessToken(), toolSlug: tool.slug });
        if (result.status === "failed") throw new Error(result.error ?? "Processing failed.");
        bumpTasks();
        return result;
      } catch (err) {
        toast.error((err as Error).message);
        return null;
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  return { run, busy };
}
