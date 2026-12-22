const KEY = "aio-recent-tools";

/** The tools opened most recently on this device, newest first. */
export function recentTools(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(list) ? list.filter((s): s is string => typeof s === "string") : [];
  } catch {
    return [];
  }
}

export function rememberTool(slug: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([slug, ...recentTools().filter((s) => s !== slug)].slice(0, 8)));
  } catch {
    /* storage blocked */
  }
}

export function forgetRecentTools(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* storage blocked */
  }
}
